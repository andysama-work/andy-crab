#include <cstdint>
#include <cstdio>
#include "sample_motion_calibration.h"

namespace {
constexpr uint32_t cyclesToCheck = 10;

bool check(const char* name) {
  crab::Action action;
  if (!sample::loadAction(name, action)) return false;
  crab::MotionSequence sequence(sample::calibration, sample::limits);
  const crab::Echo clear{0, UINT16_MAX, true};
  crab::Inputs inputs{clear, clear, true, true, true};
  if (!sequence.start(0, inputs, action, cyclesToCheck)) {
    std::printf("FAIL %s: cannot start under healthy simulated inputs\n", name);
    return false;
  }

  uint32_t cycleBound = 0;
  for (std::size_t index = 0; index < action.count; ++index) {
    const auto& frame = action.frames[index];
    cycleBound += frame.travelTimeoutMs + frame.holdMs + 2 * crab::motionPeriodMs;
  }
  crab::PulseFrame output{};
  uint32_t firstCycleMs = 0;
  for (uint32_t now = crab::motionPeriodMs; now <= cycleBound * cyclesToCheck; now += crab::motionPeriodMs) {
    inputs.left.measuredAt = inputs.right.measuredAt = now;
    const auto frame = sequence.frameIndex();
    const auto cycle = sequence.completedCycles() + 1;
    sequence.update(now, inputs, output);
    if (!firstCycleMs && sequence.completedCycles() == 1) firstCycleMs = now;
    if (sequence.state() == crab::ActionState::complete) {
      std::printf("PASS %s: first cycle %lu ms; %lu cycles in %lu ms\n", name,
                  static_cast<unsigned long>(firstCycleMs), static_cast<unsigned long>(cyclesToCheck),
                  static_cast<unsigned long>(now));
      return true;
    }
    if (sequence.state() == crab::ActionState::fault) {
      std::printf("FAIL %s: cycle %lu frame %lu timed out at %lu ms (travel_ms=%u)\n", name,
                  static_cast<unsigned long>(cycle), static_cast<unsigned long>(frame + 1),
                  static_cast<unsigned long>(now), unsigned(action.frames[frame].travelTimeoutMs));
      return false;
    }
  }
  std::printf("FAIL %s: simulated sequence exceeded its total time bound\n", name);
  return false;
}
}

int main() {
  bool passed = true;
  for (const char* name : sample::actionNames) {
    if (name) passed = check(name) && passed;
  }
  return passed ? 0 : 1;
}
