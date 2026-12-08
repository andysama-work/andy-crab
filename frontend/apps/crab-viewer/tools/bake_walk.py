"""Bake a four-foot kinematic teaching cycle against the imported Jumper URDF."""
import json
from pathlib import Path
import numpy as np

folder = Path(__file__).resolve().parents[1] / "src/motion-data"
rig = json.loads((folder / "rig.json").read_text())
joints = {j["name"]: j for j in rig["joints"]}
period, stride, stance = .84, .105, .60
frames = np.zeros((85,28))
frames[:,2] = rig["previewHeight"]
for j in joints.values():
    if "axis" in j:
        frames[:,6+j["index"]] = j["preview"] * j["sign"]

def rotate(axis, radians):
    x,y,z = np.array(axis)/np.linalg.norm(axis)
    skew = np.array([[0,-z,y],[z,0,-x],[-y,x,0]])
    return np.eye(3) + np.sin(radians)*skew + (1-np.cos(radians))*(skew@skew)

for side,offset in (("LM",0),("RR",0),("LR",.5),("RM",.5)):
    chain = [joints[f"{side}_J{i}_joint"] for i in range(3)]
    tip = joints[f"{side}_foot_tip_joint"]["xyz"]
    rests = []
    for j in chain:
        roll,pitch,yaw = j["rpy"]
        rests.append(rotate([0,0,1],yaw)@rotate([0,1,0],pitch)@rotate([1,0,0],roll))
    def forward(q):
        basis, point = np.eye(3), np.zeros(3)
        for j,rest,angle in zip(chain,rests,q):
            point += basis@j["xyz"]
            basis = basis@rest@rotate(j["axis"],angle)
        return point+basis@tip
    home = np.array([j["preview"] for j in chain])
    lower, upper = np.array([j["limits"] for j in chain]).T
    q = home.copy()
    for idx,t in enumerate(np.linspace(0,1,len(frames))):
        phase = (t+offset)%1
        if phase < stance:
            dx, lift = stride*(stance/2-phase), 0
        else:
            u = (phase-stance)/(1-stance)
            dx = stride*(stance/2-phase+(3*u*u-2*u**3))
            lift = .025*np.sin(np.pi*u)**2
        target = forward(home)+[dx,0,lift]
        for _ in range(14):
            current = forward(q)
            err = target-current
            if np.linalg.norm(err)<.00003:
                break
            jac = np.column_stack([(forward(q+v*.0001)-current)/.0001 for v in np.eye(3)])
            q = np.clip(q+np.linalg.pinv(jac)@err,lower,upper)
        assert np.linalg.norm(forward(q)-target)<.0005, (side,idx)
        for j,angle in zip(chain,q):
            frames[idx,6+j["index"]] = angle*j["sign"]
assert np.max(np.abs(frames[0]-frames[-1])) < .002
(folder/"walk.json").write_text(json.dumps(dict(duration=period,stride=stride,stance=stance,frames=frames.round(5).tolist()),separators=(",",":")))
