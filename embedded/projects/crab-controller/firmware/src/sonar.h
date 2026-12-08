#pragma once
#include "motion.h"
#include "sonar_capture.h"

namespace crab {
class Sonar {
 public:
  Sonar(uint8_t trigL, uint8_t echoL, uint8_t trigR, uint8_t echoR)
      : channels_{{trigL, echoL}, {trigR, echoR}} {}
  void begin();
  void update();
  Echo latest(bool left) const { return samples_[left ? 0 : 1]; }
  uint32_t sampleNumber(bool left) const { return sampleNumbers_[left ? 0 : 1]; }

 private:
  struct Channel {
    uint8_t trigger, echo;
    EchoCapture capture{};
    Channel(uint8_t trig, uint8_t input) : trigger(trig), echo(input) {}
  };
  static void onEdge(void* context);

  Channel channels_[2];
  Echo samples_[2]{};
  uint32_t sampleNumbers_[2]{};
  uint8_t active_ = 1;
  uint32_t lastTrigger_ = 0;
  bool started_ = false;
};
}
