"""Record the T02/T03 serial checks with F2 and all servos disconnected."""

import argparse
from datetime import datetime, timezone
from pathlib import Path
import re
import time


STATUS = re.compile(r"PCA=(ready|fault) (OE_N|ARM_REQ_N)=([01]) active=([01])")
SCAN_END = re.compile(r"SCAN complete: (\d+) address\(es\)")
ACK = re.compile(r"ACK 0x([0-9A-Fa-f]{2})")
FRAME_OK = "OK CH0-9 and CH10-15 register readback; all channels restored off; OE_N high"


def command(conn, log, name, expected):
    print(f"> {name}", file=log, flush=True)
    conn.write((name + "\n").encode("ascii"))
    deadline = time.monotonic() + 4
    lines = []
    buffer = b""
    while time.monotonic() < deadline:
        buffer += conn.read_until(size=512)
        if not buffer.endswith(b"\n") and len(buffer) < 512:
            continue
        line = buffer.decode("ascii", errors="replace").rstrip("\r\n")
        buffer = b""
        print(f"< {line}", file=log, flush=True)
        if line.startswith("ERR "):
            raise ValueError(f"{name}: {line}")
        if expected(line):
            return line, lines
        lines.append(line)
    if buffer:
        print(f"< [partial] {buffer.decode('ascii', errors='replace')}", file=log, flush=True)
    raise ValueError(f"Timed out waiting for {name}")


def require_idle(conn, log, require_ready=False):
    line, _ = command(conn, log, "status", STATUS.fullmatch)
    state, signal, level, active = STATUS.fullmatch(line).groups()
    if signal != "OE_N" or level != "1" or active != "0" or (require_ready and state != "ready"):
        raise ValueError(f"Expected idle crab-bench firmware with OE_N high: {line}")


def scan(conn, log, allowed_addresses):
    line, responses = command(conn, log, "scan", SCAN_END.fullmatch)
    addresses = [match[1].upper() for response in responses if (match := ACK.fullmatch(response))]
    if len(addresses) != int(SCAN_END.fullmatch(line)[1]) or sorted(addresses) not in allowed_addresses:
        raise ValueError(f"Unexpected I2C address list: {addresses}")


def capture(conn, log):
    require_idle(conn, log)
    scan(conn, log, (["40"], ["40", "70"]))
    command(conn, log, "init", lambda line: line == "OK PCA ready, outputs disabled")
    require_idle(conn, log, require_ready=True)
    scan(conn, log, (["40"],))
    command(conn, log, "frame-check", lambda line: line == FRAME_OK)
    require_idle(conn, log, require_ready=True)


def collect(port, log):
    import serial

    conn = serial.Serial(port=None, baudrate=115200, timeout=0.1, write_timeout=0.5)
    conn.port = port
    conn.dtr = False
    conn.rts = False
    conn.open()
    with conn:
        conn.dtr = True
        capture(conn, log)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--confirm-f2-and-servos-disconnected", action="store_true")
    args = parser.parse_args()
    if not args.confirm_f2_and_servos_disconnected:
        parser.error("Disconnect F2 and all servo plugs and confirm before running")
    try:
        with args.output.open("x", encoding="utf-8") as log:
            print(f"{datetime.now(timezone.utc).isoformat()} | {args.port} | 115200 baud", file=log)
            print("Operator confirmed F2 and servo plugs disconnected", file=log, flush=True)
            try:
                collect(args.port, log)
            except (ImportError, OSError, ValueError) as error:
                print(f"SERIAL CHECK FAILED: {error}", file=log)
                parser.exit(1, f"{error}\nEvidence saved to {args.output}\n")
            print("SERIAL CHECK PASSED; physical OE and PWM measurements still required", file=log)
    except OSError as error:
        parser.exit(1, f"{error}\n")
    print(f"Serial checks passed: {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
