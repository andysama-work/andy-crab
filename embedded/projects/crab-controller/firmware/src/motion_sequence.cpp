#include "motion_sequence.h"

namespace crab {
bool Action::append(const Targets& targets, uint16_t travelTimeoutMs, uint16_t holdMs) {
  if (count >= frames.size() || travelTimeoutMs == 0 || !MotionGate::validTargets(targets)) return false;
  frames[count].targets = targets;
  frames[count].travelTimeoutMs = travelTimeoutMs;
  frames[count].holdMs = holdMs;
  ++count;
  return true;
}

bool Action::movesOnly(std::size_t channel) const {
  if (channel >= servoCount || count == 0 || count > frames.size()) return false;
  bool moves = false;
  for (std::size_t frame = 0; frame < count; ++frame) {
    for (std::size_t i = 0; i < servoCount; ++i) {
      if (frames[frame].targets[i] == 0) continue;
      if (i != channel) return false;
      moves = true;
    }
  }
  return moves;
}

bool MotionSequence::start(uint32_t now, const Inputs& inputs, const Action& action, uint32_t cycleLimit) {
  if (state_ == ActionState::running) return false;
  if (action.count == 0 || action.count > action.frames.size() ||
      action.frames[action.count - 1].targets != Targets{} ||
      action.frames[action.count - 1].holdMs < 20) {
    state_ = ActionState::fault;
    return false;
  }
  for (std::size_t i = 0; i < action.count; ++i) {
    if (action.frames[i].travelTimeoutMs == 0 || !MotionGate::validTargets(action.frames[i].targets)) {
      state_ = ActionState::fault;
      return false;
    }
  }
  if (!gate_.arm(now, inputs)) {
    state_ = ActionState::fault;
    return false;
  }
  action_ = action;
  cycleLimit_ = cycleLimit;
  completedCycles_ = 0;
  index_ = 0;
  frameStarted_ = now;
  targetReached_ = false;
  state_ = ActionState::running;
  return true;
}

bool MotionSequence::update(uint32_t now, const Inputs& inputs, PulseFrame& output) {
  output.fill(0);
  if (state_ != ActionState::running) return false;
  const auto& frame = action_.frames[index_];
  if ((!targetReached_ && now - frameStarted_ > frame.travelTimeoutMs) ||
      !gate_.update(now, inputs, frame.targets, output)) {
    gate_.stop();
    state_ = ActionState::fault;
    return false;
  }

  if (!targetReached_) {
    targetReached_ = gate_.atTarget(frame.targets);
    if (targetReached_) targetReachedAt_ = now;
  }
  if (targetReached_ && now - targetReachedAt_ >= frame.holdMs) {
    if (++index_ == action_.count) {
      ++completedCycles_;
      if (cycleLimit_ != 0 && completedCycles_ >= cycleLimit_) {
        gate_.stop();
        state_ = ActionState::complete;
        output.fill(0);
        return false;
      }
      index_ = 0;
    }
    frameStarted_ = now;
    targetReached_ = false;
  }
  return true;
}

void MotionSequence::stop() {
  gate_.stop();
  state_ = ActionState::idle;
}
}
