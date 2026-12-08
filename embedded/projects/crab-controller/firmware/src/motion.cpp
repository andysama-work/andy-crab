#include "motion.h"
#include <algorithm>

namespace crab {
namespace {
constexpr uint16_t pwmPeriodUs = 20000;
constexpr int32_t fullScale = 1000;
constexpr uint32_t maxSlewIntervalMs = 100;

bool valid(const ServoLimits& servo) {
  return servo.lower > 0 && servo.lower < servo.center && servo.center < servo.upper &&
         servo.upper < pwmPeriodUs;
}

uint16_t toPulse(int32_t target, const ServoLimits& servo) {
  if (servo.reversed) target = -target;
  const int32_t width = target < 0 ? servo.center - servo.lower : servo.upper - servo.center;
  return servo.center + target * width / fullScale;
}
}

MotionGate::MotionGate(const Calibration& calibration, MotionLimits limits)
    : calibration_(calibration), limits_(limits),
      configured_(limits.maxEchoAgeMs > 0 && limits.obstacleMm > 0 && limits.slewUsPerSecond > 0 &&
                  std::all_of(calibration_.begin(), calibration_.end(), valid)) {}

InputFault MotionGate::inputFault(uint32_t now, const Inputs& inputs) const {
  const auto fresh = [&](Echo echo) {
    return echo.valid && now - echo.measuredAt <= limits_.maxEchoAgeMs;
  };
  if (!inputs.stopReleased) return InputFault::stopOpen;
  if (!inputs.driverReady) return InputFault::driver;
  if (!inputs.powerGood) return InputFault::power;
  if (!fresh(inputs.left)) return InputFault::leftEcho;
  if (inputs.left.millimeters <= limits_.obstacleMm) return InputFault::leftObstacle;
  if (!fresh(inputs.right)) return InputFault::rightEcho;
  if (inputs.right.millimeters <= limits_.obstacleMm) return InputFault::rightObstacle;
  return InputFault::none;
}

bool MotionGate::arm(uint32_t now, const Inputs& inputs) {
  if (state_ == MotionState::armed) return false;
  if (!configured_ || !inputsPermit(now, inputs)) {
    state_ = MotionState::fault;
    return false;
  }
  for (std::size_t i = 0; i < servoCount; ++i) position_[i] = calibration_[i].center;
  prior_ = now;
  slewRemainder_ = 0;
  state_ = MotionState::armed;
  return true;
}

void MotionGate::stop() {
  state_ = MotionState::disabled;
}

bool MotionGate::validTargets(const Targets& targets) {
  return std::all_of(targets.begin(), targets.end(), [](int16_t value) {
    return value >= -fullScale && value <= fullScale;
  });
}

bool MotionGate::atTarget(const Targets& targets) const {
  if (state_ != MotionState::armed || !validTargets(targets)) return false;
  for (std::size_t i = 0; i < servoCount; ++i) {
    if (position_[i] != toPulse(targets[i], calibration_[i])) return false;
  }
  return true;
}

bool MotionGate::update(uint32_t now, const Inputs& inputs, const Targets& targets, PulseFrame& output) {
  output.fill(0);
  if (state_ != MotionState::armed) return false;
  if (!inputsPermit(now, inputs) || !validTargets(targets)) {
    state_ = MotionState::fault;
    return false;
  }
  const uint32_t interval = std::min(now - prior_, maxSlewIntervalMs);
  const uint32_t accrued = interval * limits_.slewUsPerSecond + slewRemainder_;
  const int32_t allowance = accrued / 1000;
  slewRemainder_ = accrued % 1000;
  prior_ = now;
  if (allowance > 0) {
    for (std::size_t i = 0; i < servoCount; ++i) {
      const int32_t change = int32_t(toPulse(targets[i], calibration_[i])) - position_[i];
      position_[i] += std::max(-allowance, std::min(change, allowance));
    }
  }
  output = position_;
  return true;
}
}
