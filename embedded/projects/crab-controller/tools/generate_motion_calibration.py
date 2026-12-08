"""Load a complete T04 record into the motion dry-run build."""
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

Import("env")
project = Path(env.subst("$PROJECT_DIR")).resolve()
sys.path.insert(0, str(project.parent / "tools"))
from servo_calibration import load_channel_map, validate

record_path = os.environ.get("CRAB_CALIBRATION_RECORD")
if not record_path:
    raise ValueError("Set CRAB_CALIBRATION_RECORD to an absolute sample calibration JSON path")
source = Path(record_path)
if not source.is_absolute():
    raise ValueError("CRAB_CALIBRATION_RECORD must be an absolute path")
raw = source.read_bytes()
record = json.loads(raw.decode("utf-8-sig"))
channels = load_channel_map()
errors = validate(record, channels)
if errors:
    raise ValueError("Sample calibration failed:\n" + "\n".join(errors))

lines = [
    "#pragma once",
    '#include "motion.h"',
    '#include "motion_sequence.h"',
    "#include <cstring>",
    "namespace sample {",
    f'constexpr char recordSha256[] = "{hashlib.sha256(raw).hexdigest()}";',
    "constexpr crab::Calibration calibration{{",
]
for part in channels.values():
    entry = record["servos"][part]
    fit = entry["linked"]
    direction = str(entry["reversed"]).lower()
    lines.append(f'    {{{fit["min_us"]}, {fit["center_us"]}, {fit["max_us"]}, {direction}}},')
lines.append("}};")


def require_int(value, lower, upper, field):
    if type(value) is not int or not lower <= value <= upper:
        raise ValueError(f"{field}: expected integer in {lower}–{upper}")
    return value


action_source = os.environ.get("CRAB_ACTION_PROFILE")
if env.subst("$PIOENV") == "crab-motion-integration" and not action_source:
    raise ValueError("CRAB_ACTION_PROFILE is required for crab-motion-integration")
actions = {}
limits = (0, 0, 0)
profile_hash = ""
if action_source:
    profile_path = Path(action_source)
    if not profile_path.is_absolute():
        raise ValueError("CRAB_ACTION_PROFILE must be an absolute path")
    profile_raw = profile_path.read_bytes()
    profile = json.loads(profile_raw.decode("utf-8-sig"))
    if not isinstance(profile, dict) or profile.get("schema_version") != 1 or profile.get("sample_id") != record["sample_id"]:
        raise ValueError("Action profile must be schema version 1 and match the calibration sample_id")
    profile_hash = hashlib.sha256(profile_raw).hexdigest()
    limits = (
        require_int(profile.get("echo_age_ms"), 1, 65535, "echo_age_ms"),
        require_int(profile.get("obstacle_mm"), 1, 65535, "obstacle_mm"),
        require_int(profile.get("slew_us_per_s"), 1, 65535, "slew_us_per_s"),
    )
    actions = profile.get("actions")
    if not isinstance(actions, dict) or not actions or len(actions) > 16:
        raise ValueError("Expected 1–16 named actions")

lines += [
    f'constexpr char profileSha256[] = "{profile_hash}";',
    f'constexpr crab::MotionLimits limits{{{", ".join(map(str, limits))}}};',
    'inline bool loadAction(const char* name, crab::Action& action) {',
]
if not actions:
    lines += ["    (void)name;", "    (void)action;"]
for name, frames in actions.items():
    if not re.fullmatch(r"[a-z][a-z0-9_-]{0,23}", name):
        raise ValueError(f"Invalid action name: {name}")
    if not isinstance(frames, list) or not 1 <= len(frames) <= 16:
        raise ValueError(f"{name}: expected 1–16 frames")
    lines.append(f'    if (std::strcmp(name, "{name}") == 0) {{')
    lines.append("        action = crab::Action{};")
    for index, frame in enumerate(frames):
        if not isinstance(frame, dict):
            raise ValueError(f"{name} frame {index + 1}: expected an object")
        targets = frame.get("targets")
        if not isinstance(targets, dict) or set(targets) != set(channels.values()):
            raise ValueError(f"{name} frame {index + 1}: enumerate all ten GLB servo IDs")
        values = [require_int(targets[part], -1000, 1000, part) for part in channels.values()]
        travel = require_int(frame.get("travel_ms"), 1, 65535, "travel_ms")
        hold = require_int(frame.get("hold_ms"), 0, 65535, "hold_ms")
        if index == len(frames) - 1 and (any(values) or hold < 20):
            raise ValueError(f"{name}: final pose must be neutral with at least 20 ms hold")
        lines.append(f'        if (!action.append(crab::Targets{{{{{", ".join(map(str, values))}}}}}, {travel}, {hold})) return false;')
    lines += ["        return true;", "    }"]
names = ", ".join(f'"{name}"' for name in actions)
names = f"{names}, nullptr" if names else "nullptr"
lines += ["    return false;", "}", f"constexpr const char* actionNames[] = {{{names}}};", "}", ""]
header = Path(env.subst("$BUILD_DIR")) / "sample_motion_calibration.h"
content = "\n".join(lines)
if not header.exists() or header.read_text(encoding="utf-8") != content:
    header.write_text(content, encoding="utf-8")


def check_actions(target, source, env):
    if not actions:
        print("Set CRAB_ACTION_PROFILE to the sample action JSON before checking")
        return 1
    firmware = project / "src"
    runner = project.parent / "tools/check_action_timing.cpp"
    binary = header.parent / ("check-action-timing.exe" if os.name == "nt" else "check-action-timing")
    try:
        subprocess.run([
            os.environ.get("CRAB_HOST_CXX", "g++"), "-std=c++11", "-O2",
            "-I", str(firmware), "-I", str(header.parent), str(runner),
            str(firmware / "motion.cpp"), str(firmware / "motion_sequence.cpp"), "-o", str(binary),
        ], check=True)
    except OSError as error:
        print(f"Cannot launch host C++ compiler: {error}")
        return 1
    except subprocess.CalledProcessError as error:
        return error.returncode
    return subprocess.run([str(binary)]).returncode


env.AddCustomTarget("check-actions", None, check_actions, title="Verify calibrated action timing")
