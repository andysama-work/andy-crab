#include <Arduino.h>
#include "status_led.h"

namespace crab {
namespace {
constexpr auto channel = RMT_CHANNEL_0;
constexpr uint32_t stepMs = 120;
constexpr uint32_t txDeadlineMs = 20;
}

bool StatusLed::begin(uint8_t pin) {
  rmt_config_t config = RMT_DEFAULT_CONFIG_TX(static_cast<gpio_num_t>(pin), channel);
  config.clk_div = 2;  // 80 MHz APB / 2, 25 ns per tick.
  ready_ = rmt_config(&config) == ESP_OK && rmt_driver_install(channel, 0, 0) == ESP_OK;
  return ready_;
}

void StatusLed::test(uint32_t now) {
  testing_ = true;
  testStarted_ = now;
  sent_ = false;
}

void StatusLed::enableStatus(bool enabled) {
  statusEnabled_ = enabled;
  testing_ = false;
}

bool StatusLed::loadWhite(uint32_t now, unsigned percent) {
  if (!ready_ || loadInterlocked() || !whiteLevel(percent)) return false;
  testing_ = false;
  combined_ = false;
  loadPercent_ = percent;
  loadStarted_ = now;
  return true;
}

bool StatusLed::beginCombinedLoad(uint32_t now) {
  if (!loadWhite(now, 100)) return false;
  combined_ = true;
  return true;
}

bool StatusLed::combinedPending(uint32_t now) const {
  return ready_ && combined_ && loadPercent_ == 100 && now - loadStarted_ < whiteLoadMs;
}

bool StatusLed::combinedReady(uint32_t now) const {
  return combinedPending(now) && sent_ && displayed_ == Lamp::whiteLoad && !inFlight_;
}

void StatusLed::cancelLoad() {
  if (loadPercent_ != 0) {
    loadPercent_ = 0;
    combined_ = false;
    statusEnabled_ = false;
    loadPendingOff_ = true;
  }
}

bool StatusLed::submit(const Pixels& pixels) {
  std::size_t index = 0;
  for (const auto& pixel : pixels) {
    const uint32_t word = grb(pixel);
    for (int bit = 23; bit >= 0; --bit) {
      const bool one = (word & (1u << bit)) != 0;
      auto& item = items_[index++];
      item.level0 = 1;
      item.level1 = 0;
      item.duration0 = one ? 32 : 16;
      item.duration1 = one ? 18 : 34;
    }
  }
  auto& reset = items_[index];
  reset.level0 = reset.level1 = 0;
  reset.duration0 = reset.duration1 = 6400;  // 320 us latch interval.
  return rmt_write_items(channel, items_, index + 1, false) == ESP_OK;
}

void StatusLed::update(uint32_t now, Lamp status) {
  if (loadPercent_ != 0 && (now - loadStarted_ >= whiteLoadMs ||
      (status == Lamp::outputActive && !combined_))) cancelLoad();
  if (!ready_) return;
  if (testing_ && status == Lamp::outputActive) testing_ = false;
  const unsigned chaseFrame = testing_ ? (now - testStarted_) / stepMs : 0;
  if (chaseFrame >= chaseFrames) testing_ = false;
  const auto mode = loadPercent_ != 0 ? Lamp::whiteLoad : testing_ ? Lamp::chase : statusEnabled_ ? status : Lamp::off;
  const unsigned frame = loadPercent_ != 0 ? loadPercent_ : testing_ ? chaseFrame : 0;
  const bool unchanged = sent_ && mode == displayed_ && frame == displayedFrame_;
  if (unchanged && !loadPendingOff_ && !(combined_ && inFlight_)) return;
  // The nonblocking driver still owns the previous item's memory until TX completes.
  if (inFlight_) {
    if (now - lastSend_ < 2) return;
    if (rmt_wait_tx_done(channel, 0) != ESP_OK) {
      if (now - lastSend_ >= txDeadlineMs) ready_ = false;
      return;
    }
    inFlight_ = false;
  }
  if (unchanged) {
    if (mode == Lamp::off) loadPendingOff_ = false;
    return;
  }
  if (!submit(pixelsFor(mode, frame))) {
    ready_ = false;
    return;
  }
  lastSend_ = now;
  displayed_ = mode;
  displayedFrame_ = frame;
  sent_ = true;
  inFlight_ = true;
}
}
