#pragma once
#include <cstdint>

namespace crab {
enum class RequestEnd { none, timeout, stopFeedback, powerFeedback, disconnected, operatorStop };

struct Feedback {
  bool stopOk, powerOk, connected;
  bool healthy() const { return stopOk && powerOk && connected; }
};

class InterlockWindow {
 public:
  static constexpr uint32_t stableMs = 100;
  static constexpr uint32_t windowMs = 600;

  void update(uint32_t now, Feedback input) {
    if (!input.healthy()) {
      healthyTracking_ = false;
      if (active_) {
        finish(!input.connected ? RequestEnd::disconnected :
               !input.stopOk ? RequestEnd::stopFeedback : RequestEnd::powerFeedback);
      }
      return;
    }
    if (!healthyTracking_) {
      healthySince_ = now;
      healthyTracking_ = true;
    }
    if (active_ && now - started_ >= windowMs) finish(RequestEnd::timeout);
  }

  bool start(uint32_t now, Feedback input, bool releasedLineHigh) {
    update(now, input);
    if (active_ || !releasedLineHigh || !healthyTracking_ || now - healthySince_ < stableMs) return false;
    started_ = now;
    active_ = true;
    ended_ = RequestEnd::none;
    return true;
  }

  void stop() {
    if (active_) finish(RequestEnd::operatorStop);
  }

  bool active() const { return active_; }
  RequestEnd ended() const { return ended_; }

 private:
  void finish(RequestEnd reason) {
    active_ = false;
    ended_ = reason;
  }

  uint32_t healthySince_ = 0;
  uint32_t started_ = 0;
  bool active_ = false;
  bool healthyTracking_ = false;
  RequestEnd ended_ = RequestEnd::none;
};
}
