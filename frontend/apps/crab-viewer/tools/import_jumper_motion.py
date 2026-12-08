"""Export Jumper's local URDF and gesture references for the Viewer."""
import argparse
import json
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument("jumper", type=Path)
parser.add_argument("design", type=Path)
args = parser.parse_args()
out = Path(__file__).resolve().parents[1] / "src/motion-data"
out.mkdir(exist_ok=True)
design = args.design / "robots/jumper"
robot = ET.parse(design / "urdf/jumper.urdf").getroot()
legacy = ET.parse(args.jumper / "assets/jumper/urdf/jumper/urdf/jumper.urdf").getroot()
legacy_joints = {node.attrib["name"]: node for node in legacy.findall("joint")}
pose = json.loads((design / "preview-pose.json").read_text(encoding="utf-8"))

# The command columns follow common/dance/motion.py LEG_JOINTS.
prefixes = ("LF", "LM", "LR", "RR", "RM", "RF")
names = [f"{side}_J{i}_joint" for side in prefixes for i in range(5 if side.endswith("F") else 3)]
columns = [f"L{leg}_j{i}" for leg, side in enumerate(prefixes) for i in range(5 if side.endswith("F") else 3)]


def vector(node, key, default="0 0 0"):
    return list(map(float, node.get(key, default).split()))


joints = []
for node in robot.findall("joint"):
    name = node.attrib["name"]
    rest = node.find("origin")
    joint = {
        "name": name, "child": node.find("child").get("link"),
        "parent": node.find("parent").get("link"), "xyz": vector(rest, "xyz"), "rpy": vector(rest, "rpy"),
    }
    if name in names:
        axis = vector(node.find("axis"), "xyz")
        old_axis = vector(legacy_joints[name].find("axis"), "xyz")
        alignment = np.dot(axis, old_axis) / (np.linalg.norm(axis) * np.linalg.norm(old_axis))
        if abs(abs(alignment) - 1.0) > .0001:
            raise ValueError(f"Review actuator axis mapping for {name}")
        limit = node.find("limit")
        joint.update(index=names.index(name), axis=axis, sign=1 if alignment > 0 else -1,
                     preview=pose["joints"][name], limits=[float(limit.get(key)) for key in ("lower", "upper")])
    joints.append(joint)


def save(name, value):
    (out / name).write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


assert len(joints) == 40 and sum("index" in j for j in joints) == 22
save("rig.json", {"base": "base_link", "previewHeight": pose["base_height_m"], "joints": joints})

for key in ("hello", "bow", "paw", "salute"):
    path = args.jumper / f"tasks/jumper/gesture_{key}/media/{key}.npz"
    with np.load(path, allow_pickle=False) as clip:
        tracks = np.column_stack([clip[key] for key in (
            "body_x", "body_y", "body_z", "body_roll", "body_pitch", "body_yaw", *columns)])
        dt = float(clip["dt"])
        duration = (len(tracks) - 1) * dt
        assert np.isfinite(tracks).all() and duration > 0
        timestamps = np.linspace(0, duration, round(duration * 50) + 1)
        frames = np.column_stack([np.interp(timestamps, np.arange(len(tracks)) * dt, channel)
                                  for channel in tracks.T]).round(4)
        save(f"{key}.json", {"duration": round(duration, 5), "intro": float(clip["lead_in_s"]),
                             "outro": float(clip["lead_out_s"]) + float(clip["hold_s"]),
                             "source": str(clip["source"]), "source_hash": str(clip["source_sha256"]),
                             "frames": frames.tolist()})
