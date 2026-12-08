#include <Arduino.h>
#include <cstdio>
#include <cstring>
#include "crab_pins.h"
#include "sample_motion_calibration.h"
#include "sonar.h"

namespace {
bool reported = false;
crab::Sonar sonar(pins::TRIG_L, pins::ECHO_L, pins::TRIG_R, pins::ECHO_R);
crab::MotionSequence sequence(sample::calibration, sample::limits);
char command[48]{};
std::size_t used = 0;
bool overflow = false;
uint32_t lastLine = 0;

crab::Inputs inputs() {
  // OE is observed, while driver and power inputs are simulated for this environment.
  return {sonar.latest(true), sonar.latest(false), digitalRead(pins::SERVO_OE_N) == HIGH, true, true};
}

void report() {
  Serial.printf("DRY RUN | calibration SHA-256 %s | OE_N=%d\n",
                sample::recordSha256, digitalRead(pins::SERVO_OE_N));
  Serial.printf("action SHA-256 %s | simulated driver and power inputs\n",
                sample::profileSha256[0] ? sample::profileSha256 : "(no profile)");
  for (const auto& entry : pins::SERVOS) {
    const auto limits = sample::calibration[entry.channel];
    Serial.printf("CH%u %s linked min=%u center=%u max=%u us reversed=%u\n",
                  unsigned(entry.channel), entry.id, unsigned(limits.lower),
                  unsigned(limits.center), unsigned(limits.upper), unsigned(limits.reversed));
  }
}

void dispatch(const char* line) {
  if (!std::strcmp(line, "stop")) {
    sequence.stop();
    Serial.println("TRACE stopped");
    return;
  }
  if (!std::strcmp(line, "status")) {
    const auto current = inputs();
    Serial.printf("TRACE state=%u OE_N=%u left=%u/%u right=%u/%u (mm/valid)\n",
                  unsigned(sequence.state()), unsigned(current.stopReleased),
                  unsigned(current.left.millimeters), unsigned(current.left.valid),
                  unsigned(current.right.millimeters), unsigned(current.right.valid));
    return;
  }
  char name[25], extra;
  if (std::sscanf(line, "run %24s %c", name, &extra) == 1) {
    crab::Action action;
    if (!sample::loadAction(name, action)) {
      Serial.println("ERR unknown action or no profile");
    } else if (!sequence.start(millis(), inputs(), action)) {
      Serial.println("ERR active action, invalid limits, blocked/stale sonar or OE_N low");
    } else {
      lastLine = millis() - 100;
      Serial.printf("TRACE running %s\n", name);
    }
    return;
  }
  Serial.println("Commands: status | run <action> | stop");
}
}

void setup() {
  // Leave the external OE pull-up in control; this build has no I²C output driver.
  pinMode(pins::SERVO_OE_N, INPUT);
  Serial.begin(115200);
  sonar.begin();
}

void loop() {
  sonar.update();
  if (!Serial) {
    sequence.stop();
    used = 0;
    overflow = false;
    reported = false;
    delay(1);
    return;
  }
  if (!reported) {
    report();
    reported = true;
  }
  const auto now = millis();
  if (sequence.state() == crab::ActionState::running) {
    crab::PulseFrame output{};
    if (!sequence.update(now, inputs(), output)) {
      Serial.println(sequence.state() == crab::ActionState::complete ?
                     "TRACE complete" : "TRACE fault; run again to reauthorize");
    } else if (now - lastLine >= 100) {
      lastLine = now;
      Serial.printf("TRACE us %u %u %u %u %u %u %u %u %u %u\n",
                    unsigned(output[0]), unsigned(output[1]), unsigned(output[2]), unsigned(output[3]),
                    unsigned(output[4]), unsigned(output[5]), unsigned(output[6]), unsigned(output[7]),
                    unsigned(output[8]), unsigned(output[9]));
    }
  }
  for (int i = 0; i < 16 && Serial.available(); ++i) {
    const char value = Serial.read();
    if (value == '\r') continue;
    if (value == '\n') {
      command[used] = '\0';
      if (!overflow && used) dispatch(command);
      used = 0;
      overflow = false;
    } else if (used < sizeof(command) - 1 && value >= 32 && value <= 126) {
      command[used++] = value;
    } else {
      overflow = true;
    }
  }
  delay(1);
}
