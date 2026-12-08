#include "motion.h"
#include <cassert>

using namespace crab;
int main() {
  Calibration calibration;
  calibration.fill({1300, 1500, 1650, false});
  calibration[1].reversed = true;
  MotionGate motion(calibration, {100, 180, 200});
  Inputs input{{100, 600, true}, {100, 700, true}, true, true, true};
  Targets target{};
  target[0] = target[1] = 1000;
  PulseFrame command{};
  assert(!motion.update(100, input, target, command) && command[0] == 0);
  assert(motion.arm(100, input));
  assert(!motion.arm(100, input));
  assert(motion.update(150, input, target, command));
  assert(command[0] == 1510 && command[1] == 1490);
  for (uint32_t t = 200; t <= 1300; t += 100) {
    input.left.measuredAt = input.right.measuredAt = t;
    assert(motion.update(t, input, target, command));
  }
  assert(command[0] == 1650 && command[1] == 1300 && command[2] == 1500);
  input.left.millimeters = 180;
  assert(motion.inputFault(1301, input) == InputFault::leftObstacle);
  assert(!motion.update(1301, input, target, command) && command[0] == 0);
  assert(motion.state() == MotionState::fault);
  input.left.millimeters = 600;
  assert(!motion.update(1302, input, target, command));
  assert(motion.arm(1302, input));
  assert(motion.inputFault(1401, input) == InputFault::leftEcho);
  assert(!motion.update(1401, input, target, command));

  input.left.measuredAt = input.right.measuredAt = 1500;
  assert(motion.arm(1500, input));
  input.stopReleased = false;
  assert(motion.inputFault(1501, input) == InputFault::stopOpen);
  assert(!motion.update(1501, input, target, command));
  input.stopReleased = true;
  assert(motion.arm(1502, input));
  target[0] = 1001;
  assert(!motion.update(1503, input, target, command));
  motion.stop();
  assert(motion.state() == MotionState::disabled);
  input.right.valid = false;
  assert(motion.inputFault(1504, input) == InputFault::rightEcho);
  assert(!motion.arm(1504, input));
  input.right.valid = true;
  input.powerGood = false;
  assert(motion.inputFault(1504, input) == InputFault::power);
  assert(!motion.arm(1504, input));
  input.powerGood = true;
  input.driverReady = false;
  assert(motion.inputFault(1504, input) == InputFault::driver);
  assert(!motion.arm(1504, input));
  input.driverReady = true;
  input.right.millimeters = 180;
  assert(motion.inputFault(1504, input) == InputFault::rightObstacle);
  input.right.millimeters = 181;
  assert(motion.inputFault(1600, input) == InputFault::none);
  calibration[0].upper = 0;
  MotionGate uncalibrated(calibration, {100, 180, 200});
  assert(!uncalibrated.arm(1500, input));
}
