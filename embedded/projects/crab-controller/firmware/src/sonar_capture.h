#pragma once
#include <cstdint>

namespace crab {
enum class EchoState { idle, waitingRise, waitingFall, valid, invalid };

struct EchoCapture {
  static constexpr uint32_t timeoutUs = 25000;
  static constexpr uint32_t minPulseUs = 100;
  uint32_t started = 0;
  uint32_t riseAt = 0;
  uint32_t finished = 0;
  uint32_t widthUs = 0;
  EchoState state = EchoState::idle;

  void start(uint32_t now, bool lineHigh) {
    started = finished = now;
    widthUs = 0;
    state = lineHigh ? EchoState::invalid : EchoState::waitingRise;
  }

  bool waiting() const {
    return state == EchoState::waitingRise || state == EchoState::waitingFall;
  }

  void expire(uint32_t now) {
    if (waiting() && now - started >= timeoutUs) {
      finished = started + timeoutUs;
      state = EchoState::invalid;
    }
  }

  void edge(uint32_t now, bool high) {
    expire(now);
    if (state == EchoState::waitingRise && high) {
      riseAt = now;
      state = EchoState::waitingFall;
    } else if (state == EchoState::waitingFall && !high) {
      widthUs = now - riseAt;
      finished = now;
      state = widthUs >= minPulseUs ? EchoState::valid : EchoState::invalid;
    }
  }
};

inline uint16_t millimeters(uint32_t echoUs) {
  return (echoUs * 343 + 1000) / 2000;
}
}
