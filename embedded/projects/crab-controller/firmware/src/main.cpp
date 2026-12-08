#include <Arduino.h>
#include <Adafruit_I2CDevice.h>
#include <Wire.h>
#include <driver/gpio.h>
#include <cstdio>
#include <cstring>
#include "crab_pins.h"
#include "sonar.h"
#include "status_led.h"
#include "status_screen.h"
#include "pca_frame.h"
#ifdef CRAB_MOTION_INTEGRATION
#include "sample_motion_calibration.h"
#if !ARDUINO_USB_CDC_ON_BOOT || !ARDUINO_USB_MODE
#error "Motion integration needs native USB CDC because GPIO44 is a feedback input."
#endif
#endif

namespace {
constexpr uint8_t address = 0x40;
constexpr uint8_t mode1 = 0x00, mode2 = 0x01, firstPwm = 0x06, prescale = 0xFE;
constexpr uint8_t sleepMode = 0x10, autoIncrement = 0x20;
constexpr uint8_t divider = crab::pcaDivider;
static_assert(I2C_BUFFER_LENGTH >= sizeof(crab::PcaRegisters) + 1, "PCA frame must fit in one I2C write");
Adafruit_I2CDevice pca(address, &Wire);
#ifdef CRAB_MOTION_INTEGRATION
constexpr uint8_t stopPin = CRAB_PROTO_STOP_GPIO, powerPin = CRAB_PROTO_POWER_GPIO;
constexpr uint32_t maxFrameGapMs = 60;
constexpr uint32_t repeatDeadlineMs = 600000;
enum class RunMode { single, stress, walkTest, endurance, clawTest };
crab::MotionSequence sequence(sample::calibration, sample::limits);
uint32_t lastFrame = 0;
uint32_t actionStartedAt = 0;
char pendingStress[25]{};
RunMode motionMode = RunMode::single;
std::size_t singleChannel = crab::servoCount;
const char* lastMotionReason = nullptr;
const char* lastRepeatReason = nullptr;
uint32_t lastRepeatCycles = 0;
uint32_t lastRepeatElapsed = 0;
bool repeating(RunMode mode) {
  return mode == RunMode::walkTest || mode == RunMode::endurance || mode == RunMode::clawTest;
}
#else
constexpr uint32_t pulseWindowMs = 700;
constexpr unsigned minBenchUs = 1400, maxBenchUs = 1600;
uint32_t enabledAt = 0;
#endif
crab::Sonar sonar(pins::TRIG_L, pins::ECHO_L, pins::TRIG_R, pins::ECHO_R);
crab::StatusLed statusLed;

bool ready = false;
bool active = false;
char command[64];
size_t used = 0;
bool overflow = false;

crab::ScreenStatus idleStatus() {
  if (!ready || digitalRead(pins::SERVO_OE_N) != HIGH) return crab::ScreenStatus::pcaFault;
#ifdef CRAB_MOTION_INTEGRATION
  if (digitalRead(stopPin) != HIGH) return crab::ScreenStatus::stopOpen;
  if (digitalRead(powerPin) != HIGH) return crab::ScreenStatus::servoPowerLow;
#endif
  if (!statusLed.operational()) return crab::ScreenStatus::ledFault;
  return crab::ScreenStatus::ready;
}

bool writeRegister(uint8_t reg, const uint8_t* bytes, size_t size) {
  return pca.write(bytes, size, true, &reg, 1);
}

bool writeByte(uint8_t reg, uint8_t value) {
  return writeRegister(reg, &value, 1);
}

int readByte(uint8_t reg) {
  uint8_t value;
  return pca.write_then_read(&reg, 1, &value, 1) ? value : -1;
}

bool configurationMatches() {
  const int mode = readByte(mode1);
  return mode >= 0 && (mode & 0x7f) == autoIncrement &&
         readByte(mode2) == 0x04 && readByte(prescale) == divider;
}

bool fullOff(uint8_t channel) {
  const uint8_t registers[] = {0, 0, 0, 0x10};
  return writeRegister(firstPwm + 4 * channel, registers, sizeof(registers));
}

void disableOutput() {
  digitalWrite(pins::SERVO_OE_N, HIGH);  // Open-drain release. The external pull-up disables PCA.
  active = false;
#ifdef CRAB_MOTION_INTEGRATION
  sequence.stop();
  if (motionMode == RunMode::stress || pendingStress[0]) statusLed.cancelLoad();
  motionMode = RunMode::single;
  singleChannel = crab::servoCount;
  pendingStress[0] = '\0';
#endif
}

void stop() {
  disableOutput();
  if (!ready) return;
  for (uint8_t channel = 0; channel < 16; ++channel) {
    if (!fullOff(channel)) {
      ready = false;
      Serial.println("ERR I2C; outputs disabled; run init");
      break;
    }
  }
}

void initialize() {
  disableOutput();
  ready = false;
  if (digitalRead(pins::SERVO_OE_N) != HIGH) {
    Serial.println("ERR OE_N held low; inspect external pull-up and PCA module");
    return;
  }
  // Disable ALLCALL, set auto-increment, program the divider while asleep.
  if (!writeByte(mode1, sleepMode | autoIncrement) || !writeByte(mode2, 0x04) ||
      !writeByte(prescale, divider)) {
    Serial.println("ERR PCA setup; check 0x40 and wiring");
    return;
  }
  for (uint8_t channel = 0; channel < 16; ++channel) {
    if (!fullOff(channel)) {
      Serial.println("ERR PCA all-off initialization");
      return;
    }
  }
  if (!writeByte(mode1, autoIncrement)) {
    Serial.println("ERR PCA wake");
    return;
  }
  delayMicroseconds(600);
  ready = configurationMatches() && digitalRead(pins::SERVO_OE_N) == HIGH;
  Serial.println(ready ? "OK PCA ready, outputs disabled" : "ERR PCA readback or OE_N");
}

#ifndef CRAB_MOTION_INTEGRATION
void pulse(const pins::Servo& servo, unsigned us) {
  if (!ready || active) {
    Serial.println("ERR PCA not ready or pulse already active");
    return;
  }
  if (digitalRead(pins::SERVO_OE_N) != HIGH) {
    ready = false;
    Serial.println("ERR OE_N not high before pulse");
    return;
  }
  if (!configurationMatches()) {
    ready = false;
    Serial.println("ERR PCA configuration changed; run init");
    return;
  }
  crab::ChannelRegisters registers{};
  if (!crab::encodeChannel(us, registers) ||
      !writeRegister(firstPwm + 4 * servo.channel, registers.data(), registers.size())) {
    ready = false;
    Serial.println("ERR PCA PWM write");
    return;
  }
  Serial.printf("ARM %s CH%u %u us for %lu ms\n", servo.id, unsigned(servo.channel), us,
                static_cast<unsigned long>(pulseWindowMs));
  if (!Serial) { stop(); return; }
  enabledAt = millis();
  active = true;
  digitalWrite(pins::SERVO_OE_N, LOW);
}
#endif

void measure(bool left) {
  const auto echo = sonar.latest(left);
  const auto age = static_cast<unsigned long>(millis() - echo.measuredAt);
  if (!echo.valid || age > 200) Serial.printf("ERR %c no valid fresh echo\n", left ? 'L' : 'R');
  else Serial.printf("OK %c distance=%u mm age=%lu ms\n", left ? 'L' : 'R',
                     unsigned(echo.millimeters), age);
}

void measureBoth() {
  const auto left = sonar.latest(true);
  const auto right = sonar.latest(false);
  const auto now = millis();
  Serial.printf("RANGE_V1 %lu %u %u %lu %lu %u %u %lu\n",
                static_cast<unsigned long>(sonar.sampleNumber(true)), unsigned(left.valid),
                unsigned(left.millimeters), static_cast<unsigned long>(now - left.measuredAt),
                static_cast<unsigned long>(sonar.sampleNumber(false)), unsigned(right.valid),
                unsigned(right.millimeters), static_cast<unsigned long>(now - right.measuredAt));
}

void scanBus() {
  disableOutput();
  if (digitalRead(pins::SERVO_OE_N) != HIGH) {
    ready = false;
    Serial.println("ERR OE_N held low");
    return;
  }
  unsigned found = 0;
  for (uint8_t candidate = 0x08; candidate <= 0x77; ++candidate) {
    Wire.beginTransmission(candidate);
    const uint8_t result = Wire.endTransmission();
    if (result == 0) {
      Serial.printf("ACK 0x%02X\n", unsigned(candidate));
      ++found;
    } else if (result != 2) {
      ready = false;
      Serial.printf("ERR scan at 0x%02X, Wire code %u; run init after inspection\n",
                    unsigned(candidate), unsigned(result));
      return;
    }
  }
  Serial.printf("SCAN complete: %u address(es)\n", found);
}

bool verifyPwmFrame(const crab::PcaRegisters& expected) {
  crab::PcaRegisters actual;
  return writeRegister(firstPwm, expected.data(), expected.size()) &&
         pca.write_then_read(&firstPwm, 1, actual.data(), actual.size()) && actual == expected;
}

#ifdef CRAB_MOTION_INTEGRATION
crab::Inputs motionInputs() {
  return {sonar.latest(true), sonar.latest(false), digitalRead(stopPin) == HIGH,
          ready, digitalRead(powerPin) == HIGH};
}

const char* motionFeedbackFault(uint32_t now, const crab::Inputs& inputs) {
  if (!Serial) return "STOP USB disconnected";
  switch (sequence.inputFault(now, inputs)) {
    case crab::InputFault::stopOpen: return "STOP STOP_OK low";
    case crab::InputFault::driver: return "STOP PCA not ready";
    case crab::InputFault::power: return "STOP SERVO_POWER_OK low";
    case crab::InputFault::leftEcho: return "STOP left echo invalid or stale";
    case crab::InputFault::leftObstacle: return "STOP left obstacle threshold";
    case crab::InputFault::rightEcho: return "STOP right echo invalid or stale";
    case crab::InputFault::rightObstacle: return "STOP right obstacle threshold";
    case crab::InputFault::none: break;
  }
  if (motionMode == RunMode::stress && !statusLed.combinedReady(now)) return "STOP combined LED window ended or faulted";
  return nullptr;
}

bool runAction(const char* name, RunMode mode = RunMode::single, std::size_t channel = crab::servoCount) {
  crab::Action action;
  if (!sample::loadAction(name, action)) {
    Serial.println("ERR unknown action");
    return false;
  }
  if (mode == RunMode::clawTest && !action.movesOnly(channel)) {
    Serial.println("ERR claw-test requires motion only on the selected claw");
    return false;
  }
  if (!ready || digitalRead(pins::SERVO_OE_N) != HIGH || !configurationMatches()) {
    ready = false;
    Serial.println("ERR PCA or ARM_REQ_N not ready; run init");
    return false;
  }
  if (!Serial || !sequence.start(millis(), motionInputs(), action)) {
    Serial.println("ERR motion preconditions not met");
    return false;
  }

  crab::PulseFrame neutral{};
  for (std::size_t i = 0; i < neutral.size(); ++i) neutral[i] = sample::calibration[i].center;
  if (mode == RunMode::clawTest) crab::keepOnlyChannel(neutral, channel);
  crab::PcaRegisters registers{};
  if (!crab::encodeFrame(neutral, registers) || !verifyPwmFrame(registers)) {
    ready = false;
    stop();
    Serial.println("ERR neutral frame readback; request held released");
    return false;
  }
  // Restart the frame clock after bus verification, while authorization is still released.
  sequence.stop();
  lastFrame = millis();
  const uint32_t cycleLimit = mode == RunMode::walkTest ? 10 : mode == RunMode::endurance ? 0 :
                              mode == RunMode::clawTest ? 5 : 1;
  if (!Serial || digitalRead(pins::SERVO_OE_N) != HIGH ||
      (mode == RunMode::stress && !statusLed.combinedReady(lastFrame)) ||
      !sequence.start(lastFrame, motionInputs(), action, cycleLimit)) {
    stop();
    Serial.println("ERR motion precondition changed during neutral preload");
    return false;
  }
  motionMode = mode;
  singleChannel = channel;
  if (repeating(mode)) lastRepeatReason = nullptr;
  actionStartedAt = lastFrame;
  active = true;
  digitalWrite(pins::SERVO_OE_N, LOW);
  return true;
}

void queueStress(const char* name) {
  crab::Action action;
  const auto feedback = motionInputs();
  if (!sample::loadAction(name, action) || !Serial || !ready || !feedback.stopReleased ||
      !feedback.powerGood || digitalRead(pins::SERVO_OE_N) != HIGH ||
      !statusLed.beginCombinedLoad(millis())) {
    Serial.println("ERR stress requires known action, healthy interlock, released request and LED driver");
    return;
  }
  std::strcpy(pendingStress, name);
}

void servicePendingStress() {
  if (!pendingStress[0]) return;
  const auto now = millis();
  const auto feedback = motionInputs();
  if (!Serial || !feedback.stopReleased || !feedback.powerGood ||
      !statusLed.combinedPending(now)) {
    disableOutput();
    return;
  }
  if (statusLed.combinedReady(now)) {
    char name[sizeof(pendingStress)];
    std::memcpy(name, pendingStress, sizeof(name));
    pendingStress[0] = '\0';
    if (!runAction(name, RunMode::stress)) statusLed.cancelLoad();
  }
}

void endAction(const char* reason) {
  const auto mode = motionMode;
  const auto cycles = sequence.completedCycles();
  const auto elapsed = millis() - actionStartedAt;
  stop();
  lastMotionReason = reason;
  if (repeating(mode)) {
    lastRepeatReason = reason;
    lastRepeatCycles = cycles;
    lastRepeatElapsed = elapsed;
    if (!Serial) return;
    Serial.printf("%s | cycles=%lu elapsed_ms=%lu\n", reason,
                  static_cast<unsigned long>(cycles), static_cast<unsigned long>(elapsed));
  } else if (Serial) {
    Serial.println(reason);
  }
}

void serviceMotion() {
  if (!active) return;
  const auto now = millis();
  if (const char* reason = motionFeedbackFault(now, motionInputs())) {
    endAction(reason);
    return;
  }
  if (sequence.state() != crab::ActionState::running || now - lastFrame > maxFrameGapMs) {
    endAction("STOP motion state or frame deadline");
    return;
  }
  if (repeating(motionMode) &&
      now - actionStartedAt >= repeatDeadlineMs) {
    endAction(motionMode == RunMode::endurance ? "OK endurance time reached" : "STOP repeated-test time limit");
    return;
  }
  if (now - lastFrame < crab::motionPeriodMs) return;
  lastFrame = now;
  // A PCA reset clears auto-increment; avoid sending a frame after that event.
  if (!configurationMatches()) {
    ready = false;
    endAction("STOP PCA configuration readback; run init");
    return;
  }
  const auto current = millis();
  const auto inputs = motionInputs();
  crab::PulseFrame pulses{};
  if (const char* reason = motionFeedbackFault(current, inputs)) {
    endAction(reason);
    return;
  }
  if (!sequence.update(current, inputs, pulses)) {
    const bool complete = sequence.state() == crab::ActionState::complete;
    endAction(complete ? "OK action complete" : "STOP action fault");
    return;
  }
  if (motionMode == RunMode::clawTest) crab::keepOnlyChannel(pulses, singleChannel);
  crab::PcaRegisters registers{};
  if (!crab::encodeFrame(pulses, registers) || !writeRegister(firstPwm, registers.data(), registers.size())) {
    ready = false;
    endAction("STOP PCA frame write; run init");
  }
}
#endif

void checkPwmFrame() {
  disableOutput();
  if (!ready || digitalRead(pins::SERVO_OE_N) != HIGH || !configurationMatches()) {
    ready = false;
    Serial.println("ERR frame check requires initialized PCA and OE_N high");
    return;
  }
  crab::PulseFrame pulses{};
  for (std::size_t i = 0; i < pulses.size(); ++i) pulses[i] = 1400 + 20 * i;
  crab::PcaRegisters registers{};
  const bool test = crab::encodeFrame(pulses, registers) && verifyPwmFrame(registers) &&
                    digitalRead(pins::SERVO_OE_N) == HIGH;
  const bool restored = crab::encodeFrame(crab::PulseFrame{}, registers) && verifyPwmFrame(registers) &&
                        digitalRead(pins::SERVO_OE_N) == HIGH;
  ready = test && restored;
  if (!restored) Serial.println("ERR full-off readback; keep F2 disconnected and inspect PCA before init");
  else if (!test) Serial.println("ERR test-frame readback; all channels restored off; run init");
  else Serial.println("OK CH0-9 and CH10-15 register readback; all channels restored off; OE_N high");
}

void dispatch(const char* line) {
  if (statusLed.loadInterlocked()) {
    if (!strcmp(line, "stop") || !strcmp(line, "led off")) {
      disableOutput();
      statusLed.cancelLoad();
    }
    return;
  }
#ifdef CRAB_MOTION_INTEGRATION
  if (active && !strcmp(line, "stop")) { endAction("STOP operator"); return; }
#endif
  if (!strcmp(line, "stop")) { stop(); Serial.println("OE_N released"); return; }
  if (active) return;
  if (!strcmp(line, "status")) {
#ifdef CRAB_MOTION_INTEGRATION
    constexpr const char* lineName = "ARM_REQ_N";
#else
    constexpr const char* lineName = "OE_N";
#endif
    Serial.printf("PCA=%s %s=%d active=%d\n", ready ? "ready" : "fault", lineName,
                  digitalRead(pins::SERVO_OE_N), active);
#ifdef CRAB_MOTION_INTEGRATION
    const auto feedback = motionInputs();
    Serial.printf("INTEGRATION STOP_OK=%d SERVO_POWER_OK=%d | calibration=%s action=%s\n",
                  feedback.stopReleased, feedback.powerGood, sample::recordSha256, sample::profileSha256);
    if (lastMotionReason) Serial.printf("LAST motion: %s\n", lastMotionReason);
    if (lastRepeatReason) {
      Serial.printf("LAST repeat: %s | cycles=%lu elapsed_ms=%lu\n", lastRepeatReason,
                    static_cast<unsigned long>(lastRepeatCycles), static_cast<unsigned long>(lastRepeatElapsed));
    }
#endif
    return;
  }
  if (!strcmp(line, "init")) { initialize(); return; }
  if (!strcmp(line, "scan")) { scanBus(); return; }
  if (!strcmp(line, "frame-check")) { checkPwmFrame(); return; }
  if (!strcmp(line, "range l")) { measure(true); return; }
  if (!strcmp(line, "range r")) { measure(false); return; }
  if (!strcmp(line, "range both")) { measureBoth(); return; }
  if (!strcmp(line, "led off")) { statusLed.enableStatus(false); return; }
  if (!strcmp(line, "led status")) { statusLed.enableStatus(true); return; }
  if (!strcmp(line, "led test")) {
    if (!statusLed.operational()) Serial.println("ERR LED driver unavailable");
    else statusLed.test(millis());
    return;
  }
#ifndef CRAB_MOTION_INTEGRATION
  unsigned loadPercent;
  char loadTail;
  if (sscanf(line, "led load %3u %c", &loadPercent, &loadTail) == 1) {
    if (digitalRead(pins::SERVO_OE_N) != HIGH || !statusLed.loadWhite(millis(), loadPercent)) {
      Serial.println("ERR LED load requires OE_N high, available driver and level 10/25/50/100");
    }
    return;
  }
#endif
  char id[32], tail;
#ifdef CRAB_MOTION_INTEGRATION
  if (sscanf(line, "run %24s %c", id, &tail) == 1) { runAction(id); return; }
  if (sscanf(line, "stress %24s %c", id, &tail) == 1) { queueStress(id); return; }
  if (sscanf(line, "walk-test %24s %c", id, &tail) == 1) { runAction(id, RunMode::walkTest); return; }
  if (sscanf(line, "endurance %24s %c", id, &tail) == 1) { runAction(id, RunMode::endurance); return; }
  char side;
  if (sscanf(line, "claw-test %c %24s %c", &side, id, &tail) == 2 && (side == 'l' || side == 'r')) {
    const char* part = side == 'l' ? "claw_left" : "claw_right";
    for (const auto& servo : pins::SERVOS) {
      if (!strcmp(servo.id, part)) { runAction(id, RunMode::clawTest, servo.channel); return; }
    }
  }
  Serial.println("Commands: status | init | scan | frame-check | stop | range l/r/both | led test/off/status | run/stress/walk-test/endurance <action> | claw-test l/r <action>");
#else
  unsigned us;
  if (sscanf(line, "pulse %31s %4u %c", id, &us, &tail) == 2 &&
      us >= minBenchUs && us <= maxBenchUs) {
    for (const auto& servo : pins::SERVOS) {
      if (!strcmp(id, servo.id)) { pulse(servo, us); return; }
    }
  }
  Serial.println("Commands: status | init | scan | frame-check | stop | range l/r/both | led test/off/status | led load 10/25/50/100 | pulse <part_id> <1400..1600>");
#endif
}
}

void setup() {
  pinMode(pins::SERVO_OE_N, INPUT);
  gpio_set_level(static_cast<gpio_num_t>(pins::SERVO_OE_N), 1);
  pinMode(pins::SERVO_OE_N, OUTPUT_OPEN_DRAIN);
  disableOutput();
#ifdef CRAB_MOTION_INTEGRATION
  pinMode(stopPin, INPUT);
  pinMode(powerPin, INPUT);
#endif
  crab::beginStatusScreen();
  sonar.begin();
  Serial.begin(115200);
  if (!statusLed.begin(pins::LED_TX)) Serial.println("ERR LED driver initialization");
  Wire.begin(pins::I2C_SDA, pins::I2C_SCL, 100000);
  pca.begin(false);
  Wire.setTimeOut(15);
  initialize();
  crab::showStatus(idleStatus());
}

void loop() {
#ifndef CRAB_MOTION_INTEGRATION
  if (active && (millis() - enabledAt >= pulseWindowMs || !Serial)) stop();
#endif
  if (!Serial) statusLed.cancelLoad();
  sonar.update();
#ifdef CRAB_MOTION_INTEGRATION
  serviceMotion();
  if (!Serial) { used = 0; overflow = false; }
#endif
  statusLed.update(millis(), active ? crab::Lamp::outputActive : ready ? crab::Lamp::ready : crab::Lamp::fault);
#ifdef CRAB_MOTION_INTEGRATION
  servicePendingStress();
#endif
  for (int count = 0; count < 16 && Serial.available(); ++count) {
    const char byte = Serial.read();
    if (byte == '\r') continue;
    if (byte == '\n') {
      command[used] = '\0';
      if (!overflow && used) dispatch(command);
      used = 0;
      overflow = false;
    } else if (used < sizeof(command) - 1 && byte >= 32 && byte <= 126) {
      command[used++] = byte;
    } else {
      overflow = true;
    }
#ifdef CRAB_MOTION_INTEGRATION
    serviceMotion();
#else
    if (active && millis() - enabledAt >= pulseWindowMs) stop();
#endif
  }
  if (!active) crab::showStatus(idleStatus());
}
