#include "sonar_capture.h"
#include <cassert>
#include <cstdint>

using crab::EchoCapture;
using crab::EchoState;

int main() {
  EchoCapture echo;
  echo.edge(250, true);
  assert(echo.state == EchoState::idle);
  echo.start(1000, false);
  echo.edge(1200, true);
  echo.edge(7000, false);
  assert(echo.state == EchoState::valid && echo.widthUs == 5800 && echo.finished == 7000);
  assert(crab::millimeters(echo.widthUs) == 995);

  echo.start(10000, false);
  echo.expire(34999);
  assert(echo.waiting());
  echo.edge(35000, true);
  assert(echo.state == EchoState::invalid && echo.finished == 35000);
  echo.edge(35600, false);
  assert(echo.finished == 35000);

  echo.start(50000, false);
  echo.edge(50100, true);
  echo.edge(50199, false);
  assert(echo.state == EchoState::invalid);
  echo.start(60000, true);
  assert(echo.state == EchoState::invalid);

  echo.start(UINT32_MAX - 300, false);
  echo.edge(UINT32_MAX - 100, true);
  echo.edge(99, false);
  assert(echo.state == EchoState::valid && echo.widthUs == 200);
}
