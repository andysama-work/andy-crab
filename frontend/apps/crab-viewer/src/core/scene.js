import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGltfLoader, getCappedDpr } from '../three-helpers';

function release(root) {
  const materials = new Set(),
    geometry = new Set(),
    textures = new Set();
  root?.traverse((o) => {
    if (o.geometry) geometry.add(o.geometry);
    for (const m of [].concat(o.material ?? [])) {
      materials.add(m);
      for (const v of Object.values(m)) if (v?.isTexture) textures.add(v);
    }
  });
  for (const set of [textures, materials, geometry]) for (const v of set) v.dispose();
}
const directions = { iso: [1.1, 0.84, 1.8], front: [0, 0.14, 1], top: [0, 1, 0.001] };
export function createScene(host, pack, { pick, status }) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(getCappedDpr());
  host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', pack.name + ' 三维模型');
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.001, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  scene.add(new T.HemisphereLight(0xfff5e6, 0xafaaa2, 2.25));
  const sun = new T.DirectionalLight(0xfff6ea, 2.4);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const originalMaterials = new Set(),
    attachments = [];
  const nodes = new Map(),
    loader = createGltfLoader(),
    resources = [],
    clipCache = new Map();
  let model,
    rig,
    rigPending,
    currentClip,
    clock = 0,
    request = 0,
    dead = false,
    frame = 0,
    scale = 0.4;
  let dirty = true;
  const invalidate = () => {
    dirty = true;
  };
  controls.addEventListener('change', invalidate);
  let trace = [],
    curve,
    line,
    dot,
    selection = [],
    visible = null,
    amount = 0,
    cameraView = 'iso',
    focus = null;
  const glow = new T.Color(0xcc522c);
  const bounds = new T.Box3(),
    center = new T.Vector3(),
    pointer = new T.Vector2(),
    ray = new T.Raycaster();
  const resize = new ResizeObserver(() => {
    renderer.setPixelRatio(getCappedDpr());
    renderer.setSize(host.clientWidth, host.clientHeight);
    camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
    camera.updateProjectionMatrix();
    fit();
  });
  resize.observe(host);
  function fit() {
    if (!model) return;
    invalidate();
    bounds.makeEmpty();
    if (currentClip) bounds.setFromObject(rig.object);
    else
      for (const [id, n] of nodes)
        if (n.object.visible && (!focus || id === focus)) bounds.expandByObject(n.object);
    if (bounds.isEmpty()) return;
    bounds.getCenter(center);
    const back = new T.Vector3(...directions[cameraView]).normalize();
    const right = new T.Vector3().crossVectors(camera.up, back).normalize(),
      up = new T.Vector3().crossVectors(back, right);
    const tangent = Math.tan((camera.fov * Math.PI) / 360);
    let distance = scale * 0.12;
    for (const x of [bounds.min.x, bounds.max.x])
      for (const y of [bounds.min.y, bounds.max.y])
        for (const z of [bounds.min.z, bounds.max.z]) {
          const corner = new T.Vector3(x, y, z).sub(center);
          const projection = Math.max(Math.abs(corner.dot(right)) / camera.aspect, Math.abs(corner.dot(up)));
          distance = Math.max(distance, corner.dot(back) + (1.12 * projection) / tangent);
        }
    controls.target.copy(center);
    camera.position.copy(back).multiplyScalar(distance).add(center);
    camera.far = Math.max(10, distance * 20);
    camera.updateProjectionMatrix();
    controls.update();
  }
  function clearTrace() {
    if (line) {
      scene.remove(line, dot);
      release(line);
      release(dot);
      line = dot = curve = null;
    }
  }
  function drawTrace() {
    invalidate();
    clearTrace();
    const points = trace
      .filter((id) => nodes.get(id)?.object.visible)
      .map((id) => new T.Box3().setFromObject(nodes.get(id).object).getCenter(new T.Vector3()));
    if (points.length < 2) return;
    curve = new T.CurvePath();
    for (let i = 1; i < points.length; i++) curve.add(new T.LineCurve3(points[i - 1], points[i]));
    line = new T.Line(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color: 0xb73920, depthTest: false }),
    );
    dot = new T.Mesh(
      new T.SphereGeometry(scale * 0.023, 12, 10),
      new T.MeshBasicMaterial({ color: 0xff8d1d, depthTest: false }),
    );
    line.renderOrder = 10;
    dot.renderOrder = 11;
    scene.add(line, dot);
  }
  function paint() {
    for (const [id, n] of nodes) {
      n.object.visible = !visible || visible.includes(id);
      n.object.position.copy(n.base).lerp(n.end, amount);
      const selected = selection.includes(id),
        muted = selection.length > 0 && !selected;
      for (const m of n.materials) {
        const original = m.userData.surface;
        if (m.emissive) m.emissive.copy(original.glow).lerp(glow, selected ? 0.45 : 0);
        m.opacity = muted ? original.opacity * 0.28 : original.opacity;
        m.transparent = muted || original.transparent;
        m.depthWrite = !muted && original.depthWrite;
      }
    }
    for (const item of attachments) item.object.visible = amount >= item.minExplode;
    model?.updateMatrixWorld(true);
    drawTrace();
  }
  async function startMotion(id) {
    const token = ++request;
    currentClip = null;
    if (rig) rig.object.visible = false;
    if (model) model.visible = true;
    if (!id) {
      fit();
      return;
    }
    const motion = pack.motions.find((m) => m.id === id);
    try {
      if (!rigPending)
        rigPending = import('./rig')
          .then((m) => m.loadRig(pack.rig.model, { ...pack.rig, joints: pack.joints }))
          .then((r) => {
            if (dead) {
              r.dispose();
              return null;
            }
            rig = r;
            scene.add(r.object);
            r.object.visible = false;
            return r;
          })
          .catch((e) => {
            rigPending = null;
            throw e;
          });
      if (!clipCache.has(id))
        clipCache.set(
          id,
          fetch(motion.asset)
            .then((r) => {
              if (!r.ok) throw Error('动作加载失败');
              return r.json();
            })
            .catch((e) => {
              clipCache.delete(id);
              throw e;
            }),
        );
      const [, clip] = await Promise.all([rigPending, clipCache.get(id)]);
      if (dead || token !== request) return;
      currentClip = clip;
      clock = 0;
      model.visible = false;
      rig.object.visible = true;
      rig.update({ clip, time: 0 });
      fit();
    } catch (e) {
      if (!dead && token === request) status('error', e.message);
    }
  }
  /** @type {import('./contracts').SceneAPI} */
  const api = {
    focusPart(id) {
      focus = id;
      fit();
    },
    highlightParts(ids) {
      selection = ids;
      paint();
    },
    setExplode(n) {
      amount = Math.min(1, Math.max(0, n));
      paint();
      fit();
    },
    setCamera(v) {
      cameraView = v;
      fit();
    },
    traceSignal(ids) {
      trace = ids;
      drawTrace();
    },
    playMotion: startMotion,
    setVisible(ids) {
      visible = ids;
      paint();
      fit();
    },
  };
  let down;
  const begin = (e) => {
    down = [e.clientX, e.clientY];
  };
  function end(e) {
    if (!down || Math.hypot(down[0] - e.clientX, down[1] - e.clientY) > 5 || currentClip) return;
    const rect = host.getBoundingClientRect();
    pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2,
    );
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(
      [...nodes.values()].filter((n) => n.object.visible).map((n) => n.object),
      true,
    )[0];
    if (hit) pick(hit.object.userData.partId);
  }
  renderer.domElement.addEventListener('pointerdown', begin);
  renderer.domElement.addEventListener('pointerup', end);
  async function read(url) {
    const { scene: root } = await loader.loadAsync(url);
    if (dead) {
      release(root);
      throw Error('cancelled');
    }
    resources.push(root);
    return root;
  }
  async function load() {
    const [body, kit] = await Promise.all([read(pack.model), pack.hardware && read(pack.hardware.asset)]);
    if (dead) return;
    model = body;
    if (kit) {
      for (const t of pack.hardware.transfer ?? []) {
        const src = body.getObjectByName(t.from),
          dest = body.getObjectByName(t.to);
        for (const obj of [...src.children]) if (t.materials.includes(obj.material?.name)) dest.attach(obj);
      }
      for (const [id, layout] of Object.entries(pack.hardware.groups)) {
        const old = body.getObjectByName(id),
          replacement = new T.Group();
        replacement.name = id;
        replacement.position.copy(old.position);
        old.parent.add(replacement);
        old.removeFromParent();
        resources.push(old);
        for (const [key, x, y, z, rx = 0, ry = 0] of layout) {
          const object = kit.getObjectByName(key).clone(true);
          object.position.set(x, y, z);
          object.rotation.set(rx, ry, 0);
          replacement.add(object);
        }
      }
    }
    for (const spec of pack.hardware?.attachments ?? []) {
      let group = body.getObjectByName(spec.parent);
      if (!group.userData.attachmentGroup) {
        const visual = group;
        group = new T.Group();
        group.name = visual.name;
        visual.name += '__surface';
        group.position.copy(visual.position);
        visual.position.set(0, 0, 0);
        visual.parent.add(group);
        group.add(visual);
        group.userData.attachmentGroup = true;
      }
      const attachment = kit.getObjectByName(spec.template).clone(true);
      attachment.name = spec.name;
      attachment.position.fromArray(spec.offset);
      attachment.rotateY(spec.yaw ?? 0);
      group.add(attachment);
      attachments.push({ object: attachment, minExplode: spec.minExplode ?? 0 });
    }
    scene.add(body);
    for (const part of pack.parts) {
      const object = body.getObjectByName(part.node ?? part.id);
      if (!object) throw Error('模型缺少节点 ' + part.id);
      const materials = new Set();
      object.traverse((o) => {
        if (!o.isMesh) return;
        o.userData.partId = part.id;
        const copy = (m) => {
          originalMaterials.add(m);
          const c = m.clone();
          c.userData.surface = {
            glow: m.emissive?.clone(),
            opacity: m.opacity,
            transparent: m.transparent,
            depthWrite: m.depthWrite,
          };
          materials.add(c);
          return c;
        };
        o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
      });
      const base = object.position.clone(),
        end = part.explodedPosition
          ? new T.Vector3(...part.explodedPosition)
          : base.clone().add(new T.Vector3(...(part.offset ?? [0, 0, 0])));
      nodes.set(part.id, { object, materials, base, end });
    }
    scale = new T.Box3().setFromObject(body).getSize(new T.Vector3()).length();
    paint();
    fit();
    status('ready');
  }
  load().catch((e) => {
    if (!dead) status('error', e.message);
  });
  let last = 0;
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (currentClip) {
      clock = (clock + Math.min(0.1, (now - last) / 1000)) % currentClip.duration;
      rig.update({ clip: currentClip, time: clock });
    }
    last = now;
    if (curve) dot.position.copy(curve.getPoint((now % 2200) / 2200));
    if (dirty || curve || currentClip) {
      renderer.render(scene, camera);
      dirty = false;
    }
  }
  frame = requestAnimationFrame(tick);
  return {
    api,
    dispose() {
      dead = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      controls.dispose();
      clearTrace();
      rig?.dispose();
      resources.forEach(release);
      originalMaterials.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
