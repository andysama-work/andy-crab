import {
  CylinderGeometry,
  Euler,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { createGltfLoader } from '../three-helpers';
const toScene = ([x, y, z]) => new Vector3(y, z, x);
const urdfRotation = (rpy) => {
  const { x, y, z, w } = new Quaternion().setFromEuler(new Euler(...rpy, 'ZYX'));
  return new Quaternion(y, z, x, w);
};
export function motionSample(clip, time) {
  const frame = MathUtils.clamp(time / clip.duration, 0, 1) * (clip.frames.length - 1);
  const before = clip.frames[Math.floor(frame)];
  const after = clip.frames[Math.ceil(frame)];
  return (index) => MathUtils.lerp(before[index], after[index], frame % 1);
}

export async function loadRig(donorUrl, rig) {
  const { scene: model } = await createGltfLoader().loadAsync(donorUrl);
  const wrapper = new Group();
  const base = new Group();
  const links = new Map([[rig.base, base]]);
  const pivots = new Map();
  const axisRotation = new Quaternion();
  const markers = [];
  const markerGeometry = new CylinderGeometry(0.008, 0.008, 0.016, 20);
  const markerMaterial = new MeshBasicMaterial({
    color: '#fbc06b',
    transparent: true,
    opacity: 0.55,
    depthTest: false,
    depthWrite: false,
  });
  const selectedMaterial = new MeshBasicMaterial({
    color: '#ff672b',
    transparent: true,
    opacity: 0.96,
    depthTest: false,
    depthWrite: false,
  });
  const markersByName = new Map();

  for (const joint of rig.joints) {
    const link = new Group();
    link.position.copy(toScene(joint.xyz));
    link.quaternion.copy(urdfRotation(joint.rpy));
    links.set(joint.child, link);
    if (joint.axis) {
      const axis = toScene(joint.axis).normalize();
      pivots.set(joint.name, { link, axis, rest: link.quaternion.clone() });
      link.quaternion.multiply(axisRotation.setFromAxisAngle(axis, joint.preview));
      const marker = new Mesh(markerGeometry, markerMaterial);
      marker.userData.joint = joint.name;
      marker.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis);
      marker.renderOrder = 20;
      link.add(marker);
      markers.push(marker);
      markersByName.set(joint.name, marker);
    }
  }
  for (const joint of rig.joints) links.get(joint.parent).add(links.get(joint.child));

  base.position.y = rig.previewHeight;
  wrapper.add(base);
  const visuals = new Map(model.children.map((entry) => [entry.userData.part_id, entry]));
  if (visuals.size !== links.size || [...links.keys()].some((name) => !visuals.has(name))) {
    throw new Error('模型网格与关节清单不匹配');
  }
  for (const [id, link] of links) link.attach(visuals.get(id));

  let selectedMarker;

  const actuated = rig.joints.filter((j) => j.axis);
  function update({ clip, time, jointId, angle, showJoints, limb }) {
    const sample = clip && motionSample(clip, time);
    if (clip) {
      base.position.set(sample(1), sample(2), sample(0));
      base.quaternion.copy(urdfRotation([sample(3), sample(4), sample(5)]));
    } else {
      base.position.set(0, rig.previewHeight, 0);
      base.quaternion.identity();
    }
    for (const joint of actuated) {
      const { link, axis, rest } = pivots.get(joint.name);
      const command = clip ? sample(joint.index + 6) * joint.sign : joint.preview;
      const radians = joint.name === jointId && !clip ? angle : command;
      link.quaternion.copy(rest).multiply(axisRotation.setFromAxisAngle(axis, radians));
    }
    if (selectedMarker) selectedMarker.material = markerMaterial;
    selectedMarker = markersByName.get(jointId);
    if (selectedMarker) selectedMarker.material = selectedMaterial;
    for (const marker of markers)
      marker.visible = showJoints && (!limb || marker.userData.joint.startsWith(limb + '_'));
  }

  function dispose() {
    const geometries = new Set();
    const materials = new Set([markerMaterial, selectedMaterial]);
    wrapper.traverse((item) => {
      if (!item.isMesh) return;
      geometries.add(item.geometry);
      for (const material of [item.material].flat()) materials.add(material);
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
  }

  return { object: wrapper, markers, update, dispose, links };
}
