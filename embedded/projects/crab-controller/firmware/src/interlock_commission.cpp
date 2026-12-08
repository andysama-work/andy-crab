#include <Arduino.h>
#include <driver/gpio.h>
#include <cstring>
#include "crab_pins.h"
#include "interlock_window.h"

#if !ARDUINO_USB_CDC_ON_BOOT || !ARDUINO_USB_MODE
#error "Interlock prototype uses native USB CDC; GPIO44 is reserved for feedback."
#endif

namespace {
constexpr uint8_t stopPin = CRAB_PROTO_STOP_GPIO;
constexpr uint8_t powerPin = CRAB_PROTO_POWER_GPIO;
constexpr uint8_t reqPin = pins::SERVO_OE_N;
constexpr bool available(uint8_t pin) {
  return pin != pins::I2C_SDA && pin != pins::I2C_SCL &&
         pin != pins::TRIG_L && pin != pins::TRIG_R &&
         pin != pins::ECHO_L && pin != pins::ECHO_R &&
         pin != pins::LED_TX && pin != reqPin && pin != 19 && pin != 20;
}
static_assert(available(stopPin) && available(powerPin) && stopPin != powerPin,
              "Interlock prototype pins overlap active R0.1 signals");

crab::InterlockWindow window;
char line[24]{};
std::size_t used = 0;
bool overflow = false;
crab::RequestEnd reported = crab::RequestEnd::none;

crab::Feedback readFeedback() {
  return {digitalRead(stopPin) == HIGH, digitalRead(powerPin) == HIGH, bool(Serial)};
}

const char* label(crab::RequestEnd reason) {
  switch (reason) {
    case crab::RequestEnd::timeout: return "timeout";
    case crab::RequestEnd::stopFeedback: return "STOP_OK low";
    case crab::RequestEnd::powerFeedback: return "SERVO_POWER_OK low";
    case crab::RequestEnd::disconnected: return "USB disconnected";
    case crab::RequestEnd::operatorStop: return "operator stop";
    default: return "none";
  }
}

void dispatch(const char* command) {
  if (!std::strcmp(command, "stop")) {
    digitalWrite(reqPin, HIGH);
    window.stop();
    return;
  }
  if (window.active()) return;  // Leave the request deadline independent of serial writes.
  if (!std::strcmp(command, "status")) {
    const auto feedback = readFeedback();
    Serial.printf("STOP_OK=%u SERVO_POWER_OK=%u ARM_REQ_N=%d last=%s\n",
                  unsigned(feedback.stopOk), unsigned(feedback.powerOk), digitalRead(reqPin), label(window.ended()));
    return;
  }
  if (!std::strcmp(command, "arm-test")) {
    if (window.start(millis(), readFeedback(), digitalRead(reqPin) == HIGH)) {
      reported = crab::RequestEnd::none;
      digitalWrite(reqPin, LOW);
    } else {
      Serial.println("ERR requires healthy stable feedback and ARM_REQ_N high");
    }
    return;
  }
  Serial.println("Interlock prototype: status | arm-test | stop");
}
}

void setup() {
  pinMode(reqPin, INPUT);
  gpio_set_level(static_cast<gpio_num_t>(reqPin), 1);
  pinMode(reqPin, OUTPUT_OPEN_DRAIN);
  digitalWrite(reqPin, HIGH);
  pinMode(stopPin, INPUT);
  pinMode(powerPin, INPUT);
  Serial.begin(115200);
}

void loop() {
  const auto input = readFeedback();
  window.update(millis(), input);
  if (!window.active()) digitalWrite(reqPin, HIGH);
  if (!input.connected) {
    used = 0;
    overflow = false;
    return;
  }
  if (!window.active() && reported != window.ended()) {
    reported = window.ended();
    Serial.printf("REQUEST RELEASED: %s\n", label(reported));
  }
  for (int count = 0; count < 16 && Serial.available(); ++count) {
    const char value = Serial.read();
    if (value == '\r') continue;
    if (value == '\n') {
      line[used] = '\0';
      if (!overflow && used) dispatch(line);
      overflow = false;
      used = 0;
    } else if (used < sizeof(line) - 1 && value >= 32 && value <= 126) {
      line[used++] = value;
    } else {
      overflow = true;
    }
    window.update(millis(), readFeedback());
    if (!window.active()) digitalWrite(reqPin, HIGH);
  }
}
