#include <Arduino.h>
#include "sonar.h"

namespace crab {
namespace {
constexpr uint32_t triggerIntervalUs = 60000;
portMUX_TYPE echoLock = portMUX_INITIALIZER_UNLOCKED;
}

void ARDUINO_ISR_ATTR Sonar::onEdge(void* context) {
  auto& channel = *static_cast<Channel*>(context);
  portENTER_CRITICAL_ISR(&echoLock);
  channel.capture.edge(micros(), digitalRead(channel.echo) == HIGH);
  portEXIT_CRITICAL_ISR(&echoLock);
}

void Sonar::begin() {
  for (auto& channel : channels_) {
    pinMode(channel.trigger, OUTPUT);
    digitalWrite(channel.trigger, LOW);
    pinMode(channel.echo, INPUT);
    attachInterruptArg(channel.echo, onEdge, &channel, CHANGE);
  }
}

void Sonar::update() {
  const uint32_t now = micros();
  auto& capture = channels_[active_].capture;
  portENTER_CRITICAL(&echoLock);
  // Use a fresh timestamp under the lock so an ISR cannot have advanced capture
  // beyond the timestamp with which we check its deadline.
  capture.expire(micros());
  const auto result = capture;
  if (!capture.waiting()) capture.state = EchoState::idle;
  portEXIT_CRITICAL(&echoLock);
  if (result.state == EchoState::valid || result.state == EchoState::invalid) {
    const uint32_t ageAtRead = micros() - result.finished;
    const auto measuredAt = millis() - ageAtRead / 1000;
    const bool valid = result.state == EchoState::valid;
    samples_[active_] = {measuredAt, valid ? millimeters(result.widthUs) : uint16_t{0}, valid};
    ++sampleNumbers_[active_];
  }

  if (started_ && now - lastTrigger_ < triggerIntervalUs) return;
  active_ ^= 1;
  auto& channel = channels_[active_];
  portENTER_CRITICAL(&echoLock);
  lastTrigger_ = micros();
  const bool lineHigh = digitalRead(channel.echo) == HIGH;
  channel.capture.start(lastTrigger_, lineHigh);
  if (!lineHigh) digitalWrite(channel.trigger, HIGH);
  portEXIT_CRITICAL(&echoLock);
  started_ = true;
  if (!lineHigh) {
    delayMicroseconds(12);
    digitalWrite(channel.trigger, LOW);
  }
}
}
