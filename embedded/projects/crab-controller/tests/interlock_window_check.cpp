#include "interlock_window.h"
#include <cassert>

using namespace crab;
int main() {
  InterlockWindow window;
  Feedback feedback{true, true, true};
  assert(!window.start(0, feedback, true));
  assert(!window.start(99, feedback, true));
  assert(!window.start(100, feedback, false));
  assert(window.start(100, feedback, true));
  assert(!window.start(101, feedback, true));
  feedback.stopOk = false;
  window.update(102, feedback);
  assert(!window.active() && window.ended() == RequestEnd::stopFeedback);
  feedback.stopOk = true;
  window.update(103, feedback);
  assert(!window.active() && !window.start(202, feedback, true));
  assert(window.start(203, feedback, true));
  feedback.powerOk = false;
  window.update(204, feedback);
  assert(!window.active() && window.ended() == RequestEnd::powerFeedback);
  feedback.powerOk = true;
  window.update(205, feedback);
  assert(window.start(305, feedback, true));
  feedback.connected = false;
  window.update(306, feedback);
  assert(!window.active() && window.ended() == RequestEnd::disconnected);

  feedback.connected = true;
  window.update(UINT32_MAX - 200, feedback);
  assert(window.start(UINT32_MAX - 100, feedback, true));
  window.update(498, feedback);
  assert(window.active());
  window.update(499, feedback);
  assert(!window.active() && window.ended() == RequestEnd::timeout);
  assert(window.start(500, feedback, true));
  window.stop();
  assert(!window.active() && window.ended() == RequestEnd::operatorStop);
}
