#pragma once
#include <driver/rmt.h>
#include "led_pattern.h"

namespace crab {
class StatusLed {
 public:
  bool begin(uint8_t pin);
  void update(uint32_t now, Lamp status);
  void test(uint32_t now);
  void enableStatus(bool enabled);
  bool loadWhite(uint32_t now, unsigned percent);
  bool beginCombinedLoad(uint32_t now);
  bool combinedReady(uint32_t now) const;
  bool combinedPending(uint32_t now) const;
  void cancelLoad();
  bool loadInterlocked() const { return loadPercent_ != 0 || loadPendingOff_; }
  bool operational() const { return ready_; }

 private:
  bool submit(const Pixels& pixels);
  rmt_item32_t items_[pixelCount * 24 + 1]{};
  Lamp displayed_ = Lamp::off;
  unsigned displayedFrame_ = 0;
  bool sent_ = false;
  bool inFlight_ = false;
  bool ready_ = false;
  bool statusEnabled_ = true;
  bool testing_ = false;
  uint32_t testStarted_ = 0;
  uint32_t lastSend_ = 0;
  unsigned loadPercent_ = 0;
  uint32_t loadStarted_ = 0;
  bool loadPendingOff_ = false;
  bool combined_ = false;
};
}
