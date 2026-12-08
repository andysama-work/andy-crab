#pragma once
#include <array>
#include <cstdint>

namespace crab {
constexpr std::size_t servoCount = 10;
using Targets = std::array<int16_t, servoCount>;
using PulseFrame = std::array<uint16_t, servoCount>;

struct ServoLimits {
  uint16_t lower, center, upper;
  bool reversed;
};
using Calibration = std::array<ServoLimits, servoCount>;

struct Echo {
  uint32_t measuredAt;
  uint16_t millimeters;
  bool valid;
};
struct Inputs {
  Echo left, right;
  bool stopReleased, driverReady, powerGood;
};
struct MotionLimits {
  uint32_t maxEchoAgeMs;
  uint16_t obstacleMm;
  uint16_t slewUsPerSecond;
};

enum class MotionState { disabled, armed, fault };
enum class InputFault { none, stopOpen, driver, power, leftEcho, leftObstacle, rightEcho, rightObstacle };

class MotionGate {
 public:
  explicit MotionGate(const Calibration& calibration, MotionLimits limits);
  bool arm(uint32_t now, const Inputs& inputs);
  void stop();
  static bool validTargets(const Targets& targets);
  bool atTarget(const Targets& targets) const;
  InputFault inputFault(uint32_t now, const Inputs& inputs) const;
  bool inputsPermit(uint32_t now, const Inputs& inputs) const {
    return inputFault(now, inputs) == InputFault::none;
  }
  bool update(uint32_t now, const Inputs& inputs, const Targets& targets, PulseFrame& output);
  MotionState state() const { return state_; }

 private:
  Calibration calibration_;
  MotionLimits limits_;
  bool configured_;
  MotionState state_ = MotionState::disabled;
  PulseFrame position_{};
  uint32_t prior_ = 0;
  uint16_t slewRemainder_ = 0;
};
}
