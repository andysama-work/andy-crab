"""Create or verify a sample's T01–T13 evidence record."""
import argparse
from datetime import date
import hashlib
import json
import math
from pathlib import Path
import re

CHECKLIST = Path(__file__).resolve().parents[4] / "shared/specs/assembly_checklist.md"
T01_LIMITS = CHECKLIST.with_name("t01_power_limits.json")
T01_CHECKS = ("single_usb_vbus_source", "ground_continuity", "polarity_correct", "f2_open", "servo_plugs_removed")
T01_RAILS = ("usb_vbus", "aux_5v", "servo_supply_unloaded")
HEADER_FIELDS = ("sample_id", "operator", "hardware_revision", "firmware_id", "instruments")


def baseline():
    source = CHECKLIST.read_bytes()
    ids = re.findall(r"^\| (T\d\d) \|", source.decode("utf-8-sig"), re.MULTILINE)
    if ids != [f"T{i:02}" for i in range(1, 14)]:
        raise ValueError("Checklist must contain unique sequential cases T01–T13")
    return ids, hashlib.sha256(source + b"\0" + T01_LIMITS.read_bytes()).hexdigest()


def write_new(path, record):
    with path.open("x", encoding="utf-8") as handle:
        json.dump(record, handle, indent=2)
        handle.write("\n")


def t01_template():
    return {
        "sample_id": "", "operator": "", "meter": "",
        "checks": dict.fromkeys(T01_CHECKS),
        "volts": dict.fromkeys((*T01_RAILS, "mcu_3v3_observed")),
    }


def inspect_t01(record):
    if not isinstance(record, dict):
        raise ValueError("T01 measurements must be an object")
    spec = json.loads(T01_LIMITS.read_text(encoding="utf-8-sig"))
    limits = spec["rails"]
    if spec["unit"] != "V" or set(limits) != set(T01_RAILS):
        raise ValueError("T01 voltage specification does not match the measurement points")
    checks = record.get("checks")
    volts = record.get("volts")
    if not isinstance(checks, dict) or set(checks) != set(T01_CHECKS):
        raise ValueError("T01 checks must match the generated template")
    if not isinstance(volts, dict) or set(volts) != {*T01_RAILS, "mcu_3v3_observed"}:
        raise ValueError("T01 voltage points must match the generated template")
    incomplete = [field for field in ("sample_id", "operator", "meter") if not filled(record.get(field))]
    incomplete.extend(name for name, result in checks.items() if type(result) is not bool)
    incomplete.extend(name for name, value in volts.items()
                      if type(value) is not int and (type(value) is not float or not math.isfinite(value)))
    failed = [name for name, result in checks.items() if result is False]
    for name, bounds in limits.items():
        if name not in incomplete and not bounds["minimum"] <= volts[name] <= bounds["maximum"]:
            failed.append(f'{name}: {volts[name]} V outside {bounds["minimum"]}–{bounds["maximum"]} V')
    return incomplete, failed


def filled(value):
    return isinstance(value, str) and bool(value.strip())


def template(ids, checklist_hash):
    return {
        "schema_version": 1,
        "checklist_sha256": checklist_hash,
        **dict.fromkeys(HEADER_FIELDS, ""),
        "tests": {case: [] for case in ids},
    }


def evidence_file(root, value):
    if not filled(value):
        raise ValueError("empty evidence path")
    relative = Path(value)
    if relative.is_absolute() or relative.drive:
        raise ValueError("evidence must be relative to the record directory")
    path = (root / relative).resolve()
    if not path.is_relative_to(root) or not path.is_file() or path.stat().st_size == 0:
        raise ValueError(f"missing, empty or out-of-directory evidence: {value}")
    return path


def inspect(record, ids, checklist_hash, root):
    if not isinstance(record, dict):
        return ["Record must be a JSON object"], [], [], {}
    problems = []
    pending = []
    failed = []
    evidence = {}
    if type(record.get("schema_version")) is not int or record["schema_version"] != 1:
        problems.append("Expected schema_version 1")
    if record.get("checklist_sha256") != checklist_hash:
        problems.append("Checklist differs from the version recorded at init; review and rebase this record")
    for field in HEADER_FIELDS:
        if not filled(record.get(field)):
            problems.append(f"Missing {field}")
    tests = record.get("tests")
    if not isinstance(tests, dict) or set(tests) != set(ids):
        return problems + ["Test IDs must exactly match the checklist"], [], [], {}
    for case in ids:
        attempts = tests[case]
        if not isinstance(attempts, list):
            problems.append(f"{case}: expected an attempts list")
            continue
        if not attempts:
            pending.append(case)
            continue
        previous_date = date.min
        needs_retest = False
        for index, attempt in enumerate(attempts, 1):
            key = f"{case} attempt {index}"
            if not isinstance(attempt, dict):
                problems.append(f"{key}: expected an object")
                continue
            condition = attempt.get("status")
            if condition not in ("pass", "fail"):
                problems.append(f"{key}: expected pass or fail")
            for field in ("conditions", "actual", "reviewer"):
                if not filled(attempt.get(field)):
                    problems.append(f"{key}: missing {field}")
            when = attempt.get("date")
            try:
                attempt_date = date.fromisoformat(when)
                if attempt_date.isoformat() != when or attempt_date < previous_date:
                    raise ValueError
                previous_date = attempt_date
            except (TypeError, ValueError):
                problems.append(f"{key}: use YYYY-MM-DD dates in chronological order")
            files = attempt.get("evidence")
            if not isinstance(files, list) or not files:
                problems.append(f"{key}: supply at least one evidence file")
            else:
                for name in files:
                    try:
                        path = evidence_file(root, name)
                        relative = path.relative_to(root).as_posix()
                        evidence.setdefault(relative, path)
                    except (OSError, ValueError) as error:
                        problems.append(f"{key}: {error}")
            if condition == "fail" and not filled(attempt.get("remediation")):
                problems.append(f"{key}: record containment and remediation")
            if condition == "pass" and needs_retest and not filled(attempt.get("fix_verified")):
                problems.append(f"{key}: describe the verified fix after the prior failure")
            needs_retest = condition == "fail"
        if isinstance(attempts[-1], dict) and attempts[-1].get("status") == "fail":
            failed.append(case)
    return problems, pending, failed, evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("init", "check", "init-t01", "check-t01"))
    parser.add_argument("record", type=Path)
    args = parser.parse_args()
    try:
        if args.action == "init-t01":
            write_new(args.record, t01_template())
            print(f"Created blank T01 measurements: {args.record}")
            return
        if args.action == "check-t01":
            incomplete, failed = inspect_t01(json.loads(args.record.read_text(encoding="utf-8-sig")))
            if incomplete or failed:
                for label, items in (("Missing or invalid", incomplete), ("Failed", failed)):
                    for item in items:
                        print(f"{label}: {item}")
                parser.exit(1, "T01 criteria not met.\n")
            print("T01 recorded values meet the criteria; reviewer approval is required for the evidence record.")
            return
        ids, checklist_hash = baseline()
        if args.action == "init":
            write_new(args.record, template(ids, checklist_hash))
            print(f"Created blank evidence record: {args.record}")
            return
        record = json.loads(args.record.read_text(encoding="utf-8-sig"))
        problems, pending, failed, evidence = inspect(record, ids, checklist_hash, args.record.resolve().parent)
        if args.record.resolve() in evidence.values():
            problems.append("The acceptance record cannot serve as its own evidence")
        if problems or pending or failed:
            for message in problems:
                print(message)
            if pending:
                print("Pending: " + ", ".join(pending))
            if failed:
                print("Latest attempt failed: " + ", ".join(failed))
            parser.exit(1, "Acceptance evidence incomplete.\n")
        for relative, path in sorted(evidence.items()):
            with path.open("rb") as handle:
                print(f"{hashlib.file_digest(handle, 'sha256').hexdigest()}  {relative}")
        print("T01–T13 evidence record is structurally complete; verify the measured results against the checklist.")
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
