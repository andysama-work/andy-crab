#include <Arduino.h>
#include <TFT_eSPI.h>
#include "crab_pins.h"
#include "status_screen.h"

#if !defined(TFT_PARALLEL_8_BIT) || !defined(ST7789_DRIVER)
#error "Status screen requires the 8-bit ST7789 configuration for T-Display-S3."
#endif

namespace crab {
namespace {
TFT_eSPI screen;
ScreenStatus lastStatus = ScreenStatus::selfCheck;

void drawStatus(ScreenStatus status) {
  const char* title = "SELF CHECK";
  const char* detail = "Checking PCA9685 and LED driver";
  uint16_t color = TFT_YELLOW;
  switch (status) {
    case ScreenStatus::selfCheck: break;
    case ScreenStatus::ready:
      title = "PCA READY";
      detail = "Waiting for manual authorization";
      color = TFT_GREEN;
      break;
    case ScreenStatus::pcaFault:
      title = "PCA FAULT";
      detail = "Check I2C and OE; then run init";
      color = TFT_RED;
      break;
    case ScreenStatus::ledFault:
      title = "LED FAULT";
      detail = "Check the status LED driver";
      color = TFT_RED;
      break;
    case ScreenStatus::stopOpen:
      title = "STOP OPEN";
      detail = "Check the stop switch and feedback";
      break;
    case ScreenStatus::servoPowerLow:
      title = "SERVO POWER LOW";
      detail = "Check the downstream 4.8 V rail";
      break;
  }
  screen.fillRect(0, 47, screen.width(), 96, TFT_BLACK);
  screen.setTextColor(color, TFT_BLACK);
  screen.setTextSize(3);
  screen.drawString(title, 12, 54);
  screen.setTextColor(TFT_WHITE, TFT_BLACK);
  screen.setTextSize(1);
  screen.drawString(detail, 12, 97);
}
}

void beginStatusScreen() {
  pinMode(pins::LCD_POWER, OUTPUT);
  digitalWrite(pins::LCD_POWER, HIGH);
  screen.init();
  screen.setRotation(1);
  screen.fillScreen(TFT_BLACK);
  screen.setTextSize(2);
  screen.setTextColor(TFT_WHITE, TFT_BLACK);
  screen.drawString("ANDY CRAB / R0.1", 12, 13);
  screen.setTextSize(1);
  screen.drawString("Last idle check. USB/LED show active status.", 12, 147);
  drawStatus(lastStatus);
}

void showStatus(ScreenStatus status) {
  if (status == lastStatus) return;
  drawStatus(status);
  lastStatus = status;
}
}
