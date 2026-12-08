#pragma once
#include "motion.h"

namespace crab {
constexpr std::size_t maxActionFrames = 16;
constexpr uint32_t motionPeriodMs = 20;
struct ActionFrame {
  Targets targets{};
  uint16_t travelTimeoutMs = 0;
  uint16_t holdMs = 0;
};
struct Action {
  std::array<ActionFrame, maxActionFrames> frames{};
  std::size_t count = 0;

  // Append a full pose. Every action must finish at the calibrated neutral pose.
  bool append(const Targets& targets, uint16_t travelTimeoutMs, uint16_t holdMs);
  bool movesOnly(std::size_t channel) const;
};

enum class ActionState { idle, running, complete, fault };

class MotionSequence {
 public:
  MotionSequence(const Calibration& calibration, MotionLimits limits) : gate_(calibration, limits) {}
  // A zero limit repeats until the caller's test deadline or an abort.
  bool start(uint32_t now, const Inputs& inputs, const Action& action, uint32_t cycleLimit = 1);
  bool update(uint32_t now, const Inputs& inputs, PulseFrame& output);
  InputFault inputFault(uint32_t now, const Inputs& inputs) const { return gate_.inputFault(now, inputs); }
  void stop();
  ActionState state() const { return state_; }
  std::size_t frameIndex() const { return index_; }
  uint32_t completedCycles() const { return completedCycles_; }

 private:
  MotionGate gate_;
  Action action_{};
  ActionState state_ = ActionState::idle;
  std::size_t index_ = 0;
  uint32_t cycleLimit_ = 1;
  uint32_t completedCycles_ = 0;
  uint32_t frameStarted_ = 0;
  uint32_t targetReachedAt_ = 0;
  bool targetReached_ = false;
};
}
