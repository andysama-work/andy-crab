"""Generate the build-only wiring header from shared/specs/pin_map.csv."""
import csv
import re
import sys
from pathlib import Path

Import("env")  # PlatformIO's SCons environment
project = Path(env.subst("$PROJECT_DIR")).resolve()
source = project.parents[3] / "shared/specs/pin_map.csv"
sys.path.insert(0, str(project.parent / 'tools'))
from servo_calibration import load_channel_map

with source.open(encoding="utf-8-sig", newline="") as handle:
    reader = csv.reader(handle)
    next(reader)
    rows = list(reader)

lcd_bus = ("BL", "RST", "CS", "DC", "WR", "RD", *(f"D{bit}" for bit in range(8)))
required = {"I2C_SDA", "I2C_SCL", "TRIG_L", "ECHO_L", "TRIG_R", "ECHO_R",
            "LED_TX", "SERVO_OE_N", "LCD_POWER", *(f"LCD_{name}" for name in lcd_bus)}
gpio = {}
pwm = load_channel_map(source)
for signal, part, controller, pin, *_ in rows:
    if controller == "MCU":
        if not re.fullmatch(r"GPIO\d+", pin) or signal in gpio:
            raise ValueError(f"Invalid/duplicate GPIO: {signal} {pin}")
        gpio[signal] = int(pin[4:])
if set(gpio) != required or len(set(gpio.values())) != len(gpio):
    raise ValueError("Missing/duplicate GPIO roles or pins")
build = Path(env.subst("$BUILD_DIR"))
build.mkdir(parents=True, exist_ok=True)
header = build / "crab_pins.h"
lines = ["#pragma once", "#include <stdint.h>", "namespace pins {"]
lines.extend(f"constexpr uint8_t {signal} = {value};" for signal, value in sorted(gpio.items()))
lines.extend(["struct Servo { const char* id; uint8_t channel; };", "constexpr Servo SERVOS[] = {"])
lines.extend(f'    {{"{part}", {channel}}},' for channel, part in sorted(pwm.items()))
lines.extend(["};", "}", ""])
content = "\n".join(lines)
if not header.exists() or header.read_text(encoding="utf-8") != content:
    header.write_text(content, encoding="utf-8")
env.Append(CPPPATH=[str(build)])
if env.subst("$PIOENV") in ("crab-bench", "crab-motion-integration"):
    # LILYGO Setup206 with the default bitmap font, and pin numbers from the shared table.
    env.Append(CPPDEFINES=[
        "USER_SETUP_LOADED", "USE_HSPI_PORT", "ST7789_DRIVER", "INIT_SEQUENCE_3",
        "CGRAM_OFFSET", "TFT_INVERSION_ON", "TFT_PARALLEL_8_BIT", "LOAD_GLCD",
        ("TFT_WIDTH", 170), ("TFT_HEIGHT", 320), ("TFT_RGB_ORDER", "TFT_RGB"),
        ("TFT_BACKLIGHT_ON", "HIGH"),
        *((f"TFT_{name}", gpio[f"LCD_{name}"]) for name in lcd_bus),
    ])
