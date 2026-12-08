"""Create or check one physical sample's T04 calibration record."""
import argparse
import csv
import json
import math
import re
from pathlib import Path

PIN_MAP = Path(__file__).resolve().parents[4] / "shared/specs/pin_map.csv"
PHASES = ("unloaded", "linked")


def load_channel_map(source=PIN_MAP):
    channels = {}
    with source.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.reader(handle)
        next(reader)
        for signal, part, controller, pin, *_ in reader:
            if not re.fullmatch(r"PWM_\d+", signal):
                continue
            channel = int(signal[4:])
            if (
                controller != "PCA" or pin != f"CH{channel}" or channel in channels
                or not re.fullmatch(r"[a-z0-9_]+", part)
            ):
                raise ValueError(f"Invalid PWM row: {signal} {part} {pin}")
            channels[channel] = part
    if set(channels) != set(range(10)) or len(set(channels.values())) != 10:
        raise ValueError("Expected ten unique servo IDs on CH0–9")
    return dict(sorted(channels.items()))


def template(channels):
    return {
        "schema_version": 1,
        "sample_id": "",
        "operator": "",
        "servos": {
            part: {
                "channel": channel,
                "lot": "",
                "reversed": None,
                **{
                    phase: dict(min_us=None, center_us=None, max_us=None, peak_ma=None, evidence="")
                    for phase in PHASES
                },
            }
            for channel, part in channels.items()
        },
    }


def is_text(value):
    return isinstance(value, str) and bool(value.strip())


def validate(record, channels):
    errors = []
    if not isinstance(record, dict):
        return ["Record must be a JSON object"]
    if type(record.get("schema_version")) is not int or record["schema_version"] != 1:
        errors.append("Expected schema version 1")
    for field in ("sample_id", "operator"):
        if not is_text(record.get(field)):
            errors.append(f"Missing {field}")
    servos = record.get("servos")
    if not isinstance(servos, dict) or set(servos) != set(channels.values()):
        return errors + ["Servo IDs must match pin_map.csv"]
    for channel, part in channels.items():
        entry = servos[part]
        if not isinstance(entry, dict):
            errors.append(f"{part}: expected a record")
            continue
        if type(entry.get("channel")) is not int or entry["channel"] != channel:
            errors.append(f"{part}: expected CH{channel}")
        if not is_text(entry.get("lot")) or type(entry.get("reversed")) is not bool:
            errors.append(f"{part}: record lot and reversed (true/false)")
        limits = {}
        for phase in PHASES:
            value = entry.get(phase)
            if not isinstance(value, dict):
                errors.append(f"{part} {phase}: expected a measurement record")
                continue
            bounds = tuple(value.get(field) for field in ("min_us", "center_us", "max_us"))
            if all(type(pulse) is int for pulse in bounds) and 0 < bounds[0] < bounds[1] < bounds[2] < 20_000:
                limits[phase] = bounds
            else:
                errors.append(f"{part} {phase}: expected 0 < min < center < max < 20000 us")
            peak = value.get("peak_ma")
            if type(peak) not in (int, float) or not math.isfinite(peak) or peak <= 0:
                errors.append(f"{part} {phase}: record measured peak in mA")
            if not is_text(value.get("evidence")):
                errors.append(f"{part} {phase}: record evidence reference")
        if len(limits) == 2:
            unloaded, linked = (limits[phase] for phase in PHASES)
            if linked[0] < unloaded[0] or linked[2] > unloaded[2]:
                errors.append(f"{part}: linked limits exceed the measured unloaded range")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("init", "check"))
    parser.add_argument("record", type=Path)
    args = parser.parse_args()
    try:
        channels = load_channel_map()
        if args.action == "init":
            with args.record.open("x", encoding="utf-8") as handle:
                json.dump(template(channels), handle, indent=2)
                handle.write("\n")
            print(f"Created empty record: {args.record}")
            return 0
        record = json.loads(args.record.read_text(encoding="utf-8-sig"))
        errors = validate(record, channels)
        if errors:
            parser.exit(1, "\n".join(errors) + "\n")
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    print("Ten-channel record is complete and structurally valid; physical review is separate.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
