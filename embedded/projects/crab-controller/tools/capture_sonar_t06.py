"""Capture distinct T06 sonar samples over the existing bench serial protocol."""
import argparse
import json
from pathlib import Path
import re
import time
from datetime import datetime, timezone

SAMPLE_COUNT = 10
FRESH_MS = 250
TOLERANCE_MM = 30
REQUIRED_PASS = 9
PATTERN = re.compile(r"RANGE_V1 (\d+) ([01]) (\d+) (\d+) (\d+) ([01]) (\d+) (\d+)")


class Capture:
    def __init__(self, reference):
        self.reference = reference
        self.samples = [[], []]
        self.last_numbers = [None, None]

    def accept(self, message):
        response = PATTERN.fullmatch(message.strip())
        if not response:
            return
        fields = [int(field) for field in response.groups()]
        for side in range(2):
            number, valid, measured, age = fields[side * 4:side * 4 + 4]
            if number == 0 or len(self.samples[side]) == SAMPLE_COUNT:
                continue
            previous = self.last_numbers[side]
            self.last_numbers[side] = number
            # Ignore the first observed sample and suppressed repeated cached reads.
            if previous is None or number == previous:
                continue
            if number != ((previous + 1) & 0xffffffff):
                raise ValueError(f"{'LR'[side]} sample discontinuity {previous} → {number}; retry")
            if age > FRESH_MS:
                raise ValueError(f"{'LR'[side]} sample age {age} ms exceeds capture freshness")
            self.samples[side].append({
                "sequence": number,
                "age_ms": age,
                "distance_mm": measured if valid else None,
                "error_mm": measured - self.reference if valid else None,
                "within_tolerance": bool(valid and abs(measured - self.reference) <= TOLERANCE_MM),
            })

    def finished(self):
        return all(len(samples) == SAMPLE_COUNT for samples in self.samples)

    def result(self):
        return {
            label: {
                "samples": samples,
                "within_tolerance": sum(sample["within_tolerance"] for sample in samples),
                "distance_pass": len(samples) == SAMPLE_COUNT and
                                 sum(sample["within_tolerance"] for sample in samples) >= REQUIRED_PASS,
            }
            for label, samples in zip(("left", "right"), self.samples)
        }


def collect(port, capture):
    import serial

    conn = serial.Serial(port=None, baudrate=115200, timeout=0.06, write_timeout=0.5)
    conn.port = port
    conn.dtr = False
    conn.rts = False
    conn.open()
    with conn:
        # Native CDC uses DTR to signal the firmware that a host is listening.
        conn.dtr = True
        deadline = time.monotonic() + 10
        while not capture.finished() and time.monotonic() < deadline:
            conn.write(b"range both\n")
            response_deadline = time.monotonic() + 0.055
            while time.monotonic() < response_deadline:
                line = conn.readline(256).decode("ascii", errors="replace")
                if line.startswith("RANGE_V1 "):
                    capture.accept(line)
                    break
            time.sleep(0.025)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", required=True)
    parser.add_argument("--reference-mm", type=int, choices=(300, 600, 1000), required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    capture = Capture(args.reference_mm)
    error = None
    started = datetime.now(timezone.utc).isoformat()
    try:
        with args.output.open("x", encoding="utf-8") as handle:
            try:
                collect(args.port, capture)
                if not capture.finished():
                    error = "Timed out before obtaining ten distinct samples from each side"
            except (ImportError, OSError, ValueError) as exc:
                error = str(exc)
            result = capture.result()
            document = {
                "schema_version": 1, "started_at": started, "port": args.port,
                "reference_mm": args.reference_mm, "tolerance_mm": TOLERANCE_MM,
                "capture_error": error, "sides": result,
            }
            json.dump(document, handle, indent=2)
            handle.write("\n")
    except OSError as exc:
        parser.exit(1, f"{exc}\n")
    if error:
        parser.exit(1, f"{error}\nPartial evidence saved to {args.output}\n")
    passed = all(entry["distance_pass"] for entry in result.values())
    print(f"Distance criterion {'PASS' if passed else 'FAIL'}: {args.output}")
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
