#include "motion_sequence.h"
#include <cassert>

using namespace crab;

int main() {
  Calibration cal;
  cal.fill({1400, 1500, 1600, false});
  cal[9].reversed = true;
  MotionSequence sequence(cal, {150, 300, 500});
  Inputs input{{0, 700, true}, {0, 700, true}, true, true, true};
  auto fresh = [&](uint32_t now) { input.left.measuredAt = input.right.measuredAt = now; };
  PulseFrame output{};
  Action claw;
  Targets close{};
  assert(!claw.movesOnly(8));
  Targets leftOnly{};
  leftOnly[8] = 400;
  Action leftClaw;
  assert(leftClaw.append(leftOnly, 250, 50));
  assert(leftClaw.append({}, 250, 20));
  assert(leftClaw.movesOnly(8) && !leftClaw.movesOnly(9));
  leftOnly[0] = 1;
  assert(leftClaw.append(leftOnly, 250, 20));
  assert(!leftClaw.movesOnly(8));
  close[8] = close[9] = 1000;
  assert(claw.append(close, 240, 100));
  assert(!claw.movesOnly(8));
  assert(!claw.append(close, 0, 10));
  assert(!sequence.start(0, input, claw));  // A sequence must return to neutral.
  assert(claw.append({}, 240, 20));
  assert(sequence.start(0, input, claw));
  assert(!sequence.start(0, input, claw));
  fresh(100);
  assert(sequence.update(100, input, output) && output[8] == 1550 && output[9] == 1450);
  fresh(200);
  assert(sequence.update(200, input, output) && output[8] == 1600 && output[9] == 1400);
  fresh(299);
  assert(sequence.update(299, input, output) && output[8] == 1600);
  fresh(300);
  assert(sequence.update(300, input, output));
  fresh(400);
  assert(sequence.update(400, input, output) && output[8] == 1550);
  fresh(500);
  assert(sequence.update(500, input, output) && output[8] == 1500);
  fresh(520);
  assert(!sequence.update(520, input, output) && output[8] == 0);
  assert(sequence.state() == ActionState::complete);

  assert(sequence.start(520, input, claw));
  input.left.millimeters = 250;
  assert(!sequence.update(521, input, output) && output[8] == 0);
  assert(sequence.state() == ActionState::fault);
  input.left.millimeters = 700;
  assert(!sequence.update(522, input, output));
  fresh(600);
  assert(sequence.start(600, input, claw));
  sequence.stop();
  assert(!sequence.update(601, input, output));
  assert(sequence.state() == ActionState::idle);

  Action gait;
  Targets pose{};
  pose[0] = 600; pose[5] = -600;
  assert(gait.append(pose, 20, 0));
  assert(gait.append({}, 50, 20));
  assert(sequence.start(600, input, gait));
  assert(!sequence.update(621, input, output) && output[0] == 0);
  assert(sequence.state() == ActionState::fault);

  Action neutral;
  assert(neutral.append({}, 100, 20));
  fresh(1000);
  assert(sequence.start(1000, input, neutral, 10));
  for (uint32_t i = 0; i < 20; ++i) {
    const uint32_t now = 1000 + i * 20;
    fresh(now);
    assert(sequence.update(now, input, output) == (i != 19));
    assert(sequence.completedCycles() == (i + 1) / 2);
  }
  assert(sequence.state() == ActionState::complete && output[0] == 0);

  fresh(1400);
  assert(sequence.start(1400, input, neutral, 5));
  for (uint32_t i = 0; i < 10; ++i) {
    const uint32_t now = 1400 + i * 20;
    fresh(now);
    assert(sequence.update(now, input, output) == (i != 9));
  }
  assert(sequence.state() == ActionState::complete && sequence.completedCycles() == 5);

  fresh(1700);
  assert(sequence.start(1700, input, neutral, 0));
  assert(sequence.update(1700, input, output));
  assert(sequence.update(1720, input, output) && sequence.completedCycles() == 1);
  input.right.valid = false;
  assert(!sequence.update(1721, input, output) && output[0] == 0);
  assert(sequence.state() == ActionState::fault && sequence.completedCycles() == 1);
}
