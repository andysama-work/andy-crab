#pragma once

namespace crab {
enum class ScreenStatus { selfCheck, ready, pcaFault, ledFault, stopOpen, servoPowerLow };

void beginStatusScreen();
void showStatus(ScreenStatus status);
}
