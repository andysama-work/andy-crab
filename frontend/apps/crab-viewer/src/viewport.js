import {
  BoxGeometry, CylinderGeometry, BufferGeometry, Line, LineDashedMaterial, SphereGeometry, Mesh, MeshStandardMaterial, MeshBasicMaterial, Box3, Color, DirectionalLight, Group, HemisphereLight, MathUtils, NeutralToneMapping,
  PerspectiveCamera, PMREMGenerator, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createGltfLoader, getCappedDpr } from './three-helpers';
import { parts, partsById } from './parts';
import { createLoom } from './loom';
import { servoChannels } from './hardware-data';
import modelUrl from './assets/models/mechanical_crab.glb?url';
import hardwareUrl from './assets/models/hardware.glb?url';

const eye = new Vector3(2.0, 2.7, 6.4);
const front = new Vector3(0, .75, 6.5);
const top = new Vector3(0, 6.8, .001);
const cameraViews = { iso: eye, front, top };
const overviewTarget = new Vector3(0, -.13, .15);
const temp = new Vector3();
const hitPoint = new Vector2();
const highlight = new Color('#f79969');
const dim = new Color('#a49d97');

export function createViewport(container, onPick, onStatus, onJointPick, onMotionStatus, onObstacle) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(getCappedDpr());
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '机械螃蟹交互式三维模型');
  container.append(canvas);
  const routeLine = document.createElement('div');
  routeLine.className = 'model-route';
  routeLine.hidden = true;
  routeLine.setAttribute('aria-hidden', 'true');
  container.append(routeLine);
  const routeStart = new Vector3();
  const routeEnd = new Vector3();
  let viewportWidth = 0;
  let viewportHeight = 0;
  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, .05, 80);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 2.2;
  controls.maxDistance = 18;
  controls.target.copy(overviewTarget);
  const environment = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  const environmentMap = pmrem.fromScene(environment, .035);
  scene.environment = environmentMap.texture;
  scene.environmentIntensity = .58;
  environment.dispose();
  pmrem.dispose();
  scene.add(new HemisphereLight('#fff5ee', '#81746f', .82));
  for (const [color, strength, position] of [
    ['#fff7f0', 1.85, [-4, 7, 4]], ['#ffe7d7', .65, [4, 2, -4]], ['#e1ecff', .43, [2, 4, 4]],
  ]) {
    const light = new DirectionalLight(color, strength);
    light.position.fromArray(position);
    scene.add(light);
  }
  const asset = new Group();
  asset.scale.setScalar(5.6);
  scene.add(asset);
  const nodes = new Map();
  const servos = [];
  const loom=createLoom(scene,nodes,servos);
  const guideLabels=['起点','终点'].map((title,i)=>{
    const button=document.createElement('button');
    button.className='lesson-anchor guide-pin';button.hidden=true;
    button.style.pointerEvents='auto';button.setAttribute('aria-label','放大'+title+'针脚');
    button.onclick=()=>{frameGuide(i);state.guide?.onEnd(i);};container.append(button);return button;
  });
  const gaitReadout=document.createElement('output');
  gaitReadout.className='lesson-gait';gaitReadout.hidden=true;
  gaitReadout.setAttribute('aria-label','右中腿步态关节角');
  container.append(gaitReadout);
  let motionActuators = [];
  let rightJoints = [];
  let motionClip;
  let motionSampleFn;
  let lastAngles='';
  let guideFrame,lessonPhase=0,practiceFault=null;
  const servoMeshes = [];
  let selectedServo;
  let servoKit;
  const removed = [];
  const raycaster = new Raycaster();
  let state = { explosion: 0, selected: null, visible: new Set(partsById.keys()) };
  let disposed = false;
  let frame;
  let down;
  let view = 'iso';
  let root;
  let focusedNode;
  let overview;
  let motionMode = false;
  let motionRig;
  let motionLoad;
  let motionPose;
  const meshes = [];
  const materials = new Set();

  const obstacle = new Mesh(new BoxGeometry(.22, .83, .22), new MeshStandardMaterial({ color: '#8c6244', roughness: .85 }));
  const echo = new Mesh(new SphereGeometry(.034, 12, 8), new MeshBasicMaterial({ color: '#008a76' }));
  scene.add(obstacle, echo);
  const bench = new Mesh(new CylinderGeometry(2.76, 2.81, .095, 96), new MeshStandardMaterial({ color: '#c0b6a3', roughness: .89 }));
  bench.position.set(0, -.79, .30);
  const beam = new Line(new BufferGeometry().setFromPoints([new Vector3(),new Vector3()]),
    new LineDashedMaterial({color:'#488574',dashSize:.055,gapSize:.035}));
  beam.frustumCulled=false;
  scene.add(bench, beam);
  const anchor = new Vector3();
  const label = document.createElement('span');
  label.className = 'lesson-anchor';
  const handle = document.createElement('button');
  handle.className = 'lesson-anchor obstacle-handle';
  handle.textContent = '拖动桌腿 ↔';
  handle.setAttribute('aria-label', '拖动桌腿，或用方向键调整方位和距离');
  container.append(label, handle);
  let grip;
  function grab(e) {
    if (e.button !== 0) return;
    grip = { x: e.clientX, y: e.clientY, distance: state.lesson.distance, side: state.lesson.side };
    handle.setPointerCapture(e.pointerId);
  }
  function drag(e) {
    if (!grip) return;
    const dx = e.clientX - grip.x;
    onObstacle(Math.abs(dx) > 25 ? (dx < 0 ? 'left' : 'right') : grip.side,
      MathUtils.clamp(Math.round(grip.distance + (e.clientY - grip.y) * .35), 8, 65));
  }
  handle.onpointerdown = grab;
  handle.onpointermove = drag;
  handle.onlostpointercapture = () => { grip = null; };
  handle.onkeydown = e => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const { side, distance } = state.lesson;
    onObstacle(e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : side,
      MathUtils.clamp(distance + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0), 8, 65));
  };
  function pin(element, point) {
    anchor.copy(point).project(camera);
    element.style.left = MathUtils.clamp((1 + anchor.x) * viewportWidth / 2, 55, viewportWidth - 55) + 'px';
    element.style.top = MathUtils.clamp((1 - anchor.y) * viewportHeight / 2, 38, viewportHeight - 40) + 'px';
  }
  const probePoint = new Vector3();
  function drawLesson(time) {
    const lesson = state.lesson;
    const node = nodes.get(lesson?.subject);
    obstacle.visible = echo.visible = !!node && lesson.step === 0;
    bench.visible = beam.visible = obstacle.visible;
    handle.hidden = !obstacle.visible;
    label.hidden = !node;
    if (!node) {
      if (!motionMode && selectedServo?.object.visible) {
        label.hidden = false;
        label.textContent = 'SG90 · CH' + selectedServo.channel;
        selectedServo.object.getWorldPosition(probePoint);
        pin(label, probePoint);
      }
      return;
    }
    node.object.localToWorld(probePoint.copy(node.anchor));
    if (obstacle.visible) {
      obstacle.position.set(lesson.side === 'left' ? -1.30 : 1.30, -.33, 1.25 + lesson.distance * .013);
      pin(handle, obstacle.position);
      const positions=beam.geometry.attributes.position;
      positions.setXYZ(0,probePoint.x,probePoint.y,probePoint.z);
      positions.setXYZ(1,obstacle.position.x,obstacle.position.y,obstacle.position.z);
      positions.needsUpdate=true;
      const segmentLength=probePoint.distanceTo(obstacle.position);
      if (!beam.geometry.attributes.lineDistance) beam.computeLineDistances();
      const lineDistance=beam.geometry.attributes.lineDistance;
      lineDistance.setX(1,segmentLength);
      lineDistance.needsUpdate=true;
      const travel = 380 + lesson.distance * 10;
      const phase = (time % (travel * 2)) / travel;
      echo.position.lerpVectors(probePoint, obstacle.position, phase <= 1 ? phase : 2 - phase);
    }
    label.textContent = ['超声波探头', 'ESP32 主控板', '右中腿 · SG90', '右中腿 · SG90','右中腿 · CH5'][lesson.step];
    pin(label, probePoint);
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    viewportWidth = width;
    viewportHeight = height;
    renderer.setPixelRatio(getCappedDpr());
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  function setView(next) {
    view = next;
    const width = container.clientWidth || 1;
    const aspect = width / (container.clientHeight || 1);
    const factor = Math.max(1, 1.07 / aspect);
    if (focusedNode) {
      const distance = camera.position.distanceTo(controls.target);
      camera.position.copy(cameraViews[next]).setLength(distance).add(controls.target);
      controls.update();
      return;
    }
    controls.target.copy(overviewTarget);
    camera.position.copy(cameraViews[next]).multiplyScalar(factor);
    controls.update();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();
  setView(view);

  function freeModel(model) {
    const geometry = new Set();
    const originalMaterials = new Set();
    model.traverse((object) => {
      if (!object.isMesh) return;
      geometry.add(object.geometry);
      for (const material of [object.material].flat()) originalMaterials.add(material);
    });
    geometry.forEach((entry) => entry.dispose());
    originalMaterials.forEach((entry) => entry.dispose());
  }
  function focus(id) {
    const next = nodes.get(id);
    if (next === focusedNode) return;
    focusedNode = next;
    if (next) {
      overview ??= { position: camera.position.clone(), target: controls.target.clone() };
      next.object.updateWorldMatrix(true, true);
      const bounds = new Box3().setFromObject(next.object);
      const size = bounds.getSize(new Vector3()).length();
      const direction = camera.position.clone().sub(controls.target).normalize();
      bounds.getCenter(controls.target);
      camera.position.copy(direction).multiplyScalar(Math.max(.30, size * 2.35)).add(controls.target);
      controls.minDistance = .14;
    } else if (overview) {
      controls.minDistance = 2.2;
      camera.position.copy(overview.position);
      controls.target.copy(overview.target);
      overview = undefined;
    }
    controls.update();
  }
  function update(next) {
    state = next;
    for (const [id, node] of nodes) {
      node.object.visible = state.visible.has(id);
      const selected = state.highlighted ? state.highlighted.has(id) : id === state.selected;
      for (const item of node.surfaces) {
        item.material.color.copy(item.color);
        if (selected) item.material.color.lerp(highlight, .32);
        else if (state.selected || state.highlighted) item.material.color.lerp(dim, .24).multiplyScalar(.79);
        item.material.emissive.copy(item.emissive);
        if (selected) item.material.emissive.lerp(highlight, .13);
        item.material.emissiveIntensity = selected ? Math.max(item.intensity, .85) : item.intensity;
      }
    }
    selectedServo = servos.find(servo => state.selected === servo.group && state.channelKey === servo.id);
    focus(state.lesson?.step === 1 ? state.lesson.subject : state.isolated);
  }

  function placeRoute() {
    const [start, end] = state.route ?? [];
    const from = nodes.get(start);
    const to = nodes.get(end);
    if (!from?.object.visible || !to?.object.visible) {
      routeLine.hidden = true;
      return;
    }
    from.object.localToWorld(routeStart.copy(from.anchor)).project(camera);
    to.object.localToWorld(routeEnd.copy(to.anchor)).project(camera);
    routeLine.hidden = Math.abs(routeStart.z) > 1 || Math.abs(routeEnd.z) > 1;
    if (routeLine.hidden) return;
    const x = (routeStart.x + 1) * viewportWidth / 2;
    const y = (1 - routeStart.y) * viewportHeight / 2;
    const dx = (routeEnd.x - routeStart.x) * viewportWidth / 2;
    const dy = (routeStart.y - routeEnd.y) * viewportHeight / 2;
    routeLine.style.width = `${Math.hypot(dx, dy)}px`;
    routeLine.style.transform = `translate(${x}px, ${y}px) rotate(${Math.atan2(dy, dx)}rad)`;
  }

  async function loadStructure() {
    const loader=createGltfLoader();
    const [body,hardware]=await Promise.allSettled([loader.loadAsync(modelUrl),loader.loadAsync(hardwareUrl)]);
    if(disposed||body.status==='rejected'||hardware.status==='rejected'){
      for(const item of [body,hardware])if(item.status==='fulfilled')freeModel(item.value.scene);
      if(!disposed)throw (body.reason??hardware.reason);
      return;
    }
    const model=body.value.scene,kit=hardware.value.scene;
    root=model;
    servoKit=kit;
    const templates = new Map(kit.children.map(item => [item.userData.hardware_id, item]));
    const template = templates.get('servo');
    for (const { id, channel, group } of servoChannels) {
      const object = template.clone(true);
      object.scale.setScalar(1.28);
      object.rotation.y = group.startsWith('leg_l') || group === 'claw_left' ? -.35 : .35;
      object.visible = false;
      object.traverse((mesh) => {
        if (mesh.isMesh) { mesh.userData.pickId = group; mesh.userData.servoId = id; servoMeshes.push(mesh); }
      });
      servos.push({ object, channel, group, id });
      asset.add(object);
    }

    // Positions are illustrative offsets in metres relative to each assembly group.
    const layouts = {
      board_esp32s3: [['mcu', 0, 0, -.018, Math.PI / 2, Math.PI / 2]],
      board_pca9685: [['pca', 0, 0, 0], ['u1', -.021, 0, .026], ['u2', .019, 0, .026]],
      sensor_ultrasonic_l: [['sonar', 0, 0, 0, Math.PI / 2]],
      sensor_ultrasonic_r: [['sonar', 0, 0, 0, Math.PI / 2]],
      led_strip: [['led', 0, 0, 0]],
      capacitor: [['cap', 0, 0, 0]],
      battery: [['supply', -.025, 0, 0], ['supply', .025, 0, 0],
        ...[-.024, 0, .024].map(x => ['fuse', x, 0, .035, Math.PI / 2])],
    };
    const shell = model.getObjectByName('shell_top');
    model.updateMatrixWorld(true);
    for (const [id, entries] of Object.entries(layouts)) {
      const previous = model.getObjectByName(id);
      if (id === 'board_esp32s3') {
        for (const mesh of [...previous.children]) {
          if (['URDF color 1', 'Crab | cyan'].includes(mesh.material?.name)) shell.attach(mesh);
        }
      }
      const group = new Group();
      group.name = id;
      group.userData.part_id = id;
      group.position.copy(previous.position);
      if (id === 'battery') group.position.set(-.29, -.09, -.18);
      for (const [key, x, y, z, tilt = 0, roll = 0] of entries) {
        const component = templates.get(key).clone(true);
        component.position.set(x, y, z);
        component.rotation.set(tilt, roll, 0);
        group.add(component);
      }
      removed.push(previous);
      model.remove(previous);
      model.add(group);
    }
    const found = new Set();
    model.traverse((object) => {
      const id = object.userData.part_id ?? object.name;
      if (partsById.has(id)) found.add(id);
    });
    if (found.size !== parts.length) throw new Error('GLB 节点与零件清单不一致');
    for (const object of model.children) {
      const id = object.userData.part_id ?? object.name;
      if (!partsById.has(id)) continue;
      const surfaces = [];
      object.traverse((mesh) => {
        if (!mesh.isMesh) return;
        mesh.userData.pickId = id;
        meshes.push(mesh);
        const clone = (base) => {
          materials.add(base);
          const material = base.clone();
          surfaces.push({ material, color: material.color.clone(), emissive: material.emissive.clone(), intensity: material.emissiveIntensity });
          return material;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(clone) : clone(mesh.material);
      });
      nodes.set(id, { object, base: object.position.clone(), explodedPosition: new Vector3(...partsById.get(id).explodedPosition), surfaces });
    }
    if (nodes.size !== parts.length) throw new Error('GLB 缺少独立零件节点');
    asset.add(model);
    asset.updateWorldMatrix(true, true);
    for (const node of nodes.values()) {
      const center = new Box3().setFromObject(node.object).getCenter(new Vector3());
      node.anchor = node.object.worldToLocal(center);
    }
    update(state);
    onStatus('ready');
  }
  loadStructure().catch((error) => { if (!disposed) onStatus('error', error.message); });

  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    hitPoint.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    raycaster.setFromCamera(hitPoint, camera);
    if(state.guide){
      return raycaster.intersectObjects(loom.pins,false)[0]?.object.userData;
    }
    if (motionMode) {
      if (!motionRig || !motionPose?.showJoints) return;
      return raycaster.intersectObjects(motionRig.markers, false)[0]?.object.userData.joint;
    }
    const candidates = state.showServos && state.explosion > 0 ? meshes.concat(servoMeshes) : meshes;
    return raycaster.intersectObjects(candidates.filter((mesh) => state.visible.has(mesh.userData.pickId)), false)[0]?.object.userData;
  }
  function pointerDown(event) {
    if (event.isPrimary && event.button === 0) down = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }
  function pointerMove(event) {
    if (down?.id === event.pointerId && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) down.moved = true;
    if (!down && event.pointerType === 'mouse') canvas.style.cursor = pick(event) ? 'pointer' : 'grab';
  }
  function pointerUp(event) {
    if (down?.id !== event.pointerId) return;
    if (!down.moved && Math.hypot(event.clientX - down.x, event.clientY - down.y) < 6) {
      const id = pick(event);
      if(state.guide){if(id?.end!=null){frameGuide(id.end);state.guide.onEnd(id.end);}}
      else if (motionMode) onJointPick(id);
      else if (!state.lesson) onPick(id?.pickId ?? null, id?.servoId);
    }
    down = null;
  }
  function pointerCancel() { down = null; }
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerCancel);

  let prior = performance.now();
  function animate(time) {
    const elapsed=Math.min(.1,(time-prior)/1000);
    const rate = MathUtils.damp(0, 1, 10, elapsed);
    prior = time;
    const assembledZoom = camera.aspect < 1 ? .94 : 1.12;
    const zoom = motionMode ? assembledZoom : focusedNode ? 1 : MathUtils.lerp(assembledZoom, .79, state.explosion / 100);
    if (Math.abs(camera.zoom - zoom) > .001) {
      camera.zoom = MathUtils.lerp(camera.zoom, zoom, rate);
      camera.updateProjectionMatrix();
    }
    for (const { object, base, explodedPosition } of nodes.values()) {
      const spread=state.guide ? 0 : state.explosion / 100;
      temp.copy(base).lerp(explodedPosition,spread);
      if (object === focusedNode?.object) {
        const delta = temp.clone().sub(object.position).multiplyScalar(rate * asset.scale.x);
        controls.target.add(delta);
        camera.position.add(delta);
      }
      const lid=object===nodes.get('shell_top')?.object;
      if(state.guide?.lidOpen && lid){temp.y+=.22;temp.z-=.14;}
      if(state.guide && !lid)object.position.copy(temp);else object.position.lerp(temp,rate);
    }
    for (const { object, channel, group } of servos) {
      const target = nodes.get(group)?.object;
      object.visible = Boolean(target && state.showServos && state.explosion > 0 && target.visible);
      if (object.visible) {
        object.position.copy(target.position);
        if(state.guide){object.position.x*=.78;object.position.z*=.86;}
        object.position.y += state.guide ? .048 : channel < 8 ? .088 : .13;
        object.position.x += channel < 8 ? (channel % 2 ? .028 : -.028) : 0;
        object.position.z -= channel < 8 ? .020 : .025;
      }
    }
    if(nodes.size){
      loom.update(state.guide);
      if(state.guide && guideFrame!==state.guide.frame && loom.points.length){
        guideFrame=state.guide.frame;
        frameGuide();
      }
    }
    gaitReadout.hidden=!(motionMode && state.lesson && motionRig && motionClip);
    if(!gaitReadout.hidden){
      if(state.lesson.moving)lessonPhase=(lessonPhase+elapsed)%motionClip.duration;
      if(state.lesson.step===4 && practiceFault!==null){
        const rear=practiceFault===0;
        const joint=motionActuators.find(j=>j.name.startsWith(rear?'RR_J1':'RM_J1'));
        const offset=rear ? .32*Math.sin(time*.004) : 0;
        motionRig.update({jointId:joint.name,angle:joint.preview+offset,showJoints:true,limb:rear?'RR':'RM'});
        gaitReadout.textContent=rear?'CH5 测试脉冲 · 右后腿响应':'CH5 测试脉冲 · 舵机母线 0 V';
        lastAngles='';
      }else{
      motionRig.update({clip:motionClip,time:lessonPhase,showJoints:true,limb:'RM'});
      const sample=motionSampleFn(motionClip,lessonPhase);
      const angles=rightJoints.map(j=>j.label.split(' · ')[1]+' '+Math.round(sample(j.index+6)*j.sign*180/Math.PI)+'°').join('　');
      if(angles!==lastAngles){gaitReadout.textContent=angles;lastAngles=angles;}
      }
    }
    controls.update();
    drawLesson(time);
    guideLabels.forEach((el,i)=>{
      el.hidden=!state.guide||!loom.points[i];
      if(!el.hidden){
        el.textContent=state.guide.names[i];
        pin(el,loom.points[i]);
        el.style.transform=i?'translate(-50%,8px)':'translate(-50%,calc(-100% - 8px))';
      }
    });
    if(motionMode){
      label.hidden=true;
      if(state.lesson && motionRig){
        label.hidden=false;label.textContent='右中腿 · 髋 / 大腿 / 小腿';
        const rear=state.lesson.step===4 && practiceFault===0;
        if(rear)label.textContent='右后腿 · 错接信号响应';
        (rear?motionRig.rearLegAnchor:motionRig.legAnchor).getWorldPosition(probePoint);pin(label,probePoint);
      }
    }
    renderer.render(scene, camera);
    if (motionMode) routeLine.hidden = true;
    else placeRoute();
    frame = requestAnimationFrame(animate);
  }
  frame = requestAnimationFrame(animate);
  function frameGuide(which){
    if(!loom.points.length)return;
    const [a,b]=loom.points;
    const p=which==null?a.clone().lerp(b,.5):loom.points[which];
    const forward=camera.position.clone().sub(controls.target).normalize();
    const d=which==null?Math.max(.8,(a.distanceTo(b)+.30)*2.2/Math.min(1,camera.aspect)):.48;
    controls.minDistance=.12;controls.target.copy(p);camera.position.copy(p).addScaledVector(forward,d);controls.update();
  }
  return {
    update, frameGuide, getLessonPhase:()=>lessonPhase, getLessonDistance:()=>motionClip?(lessonPhase/motionClip.duration)*motionClip.stride:0, setPracticeFault:value=>{practiceFault=value;}, setLessonPhase:fraction=>{lessonPhase=fraction*(motionClip?.duration??.84);},
    setView,
    setMotionMode(enabled) {
      motionMode = enabled;
      asset.visible = !enabled;
      if (motionRig) motionRig.object.visible = enabled;
      if (!enabled || motionLoad) return;
      onMotionStatus('loading');
      motionLoad = Promise.all([import('./motion-rig'), import('./motion-data/walk.json')])
        .then(async ([{ actuators, motionSample, loadMotionRig }, { default: walkClip }]) => {
          motionActuators = actuators;
          rightJoints = actuators.filter(j => j.name.startsWith('RM_'));
          motionSampleFn = motionSample;
          motionClip = walkClip;
          const loaded = await loadMotionRig();
          if (disposed) { loaded.dispose(); return; }
          motionRig = loaded;
          scene.add(loaded.object);
          loaded.object.visible = motionMode;
          if (motionPose) loaded.update(motionPose);
          onMotionStatus('ready');
        }).catch((error) => {
          motionLoad = undefined;
          if (!disposed) onMotionStatus('error', error.message);
        });
    },
    setMotionPose(pose) {
      motionPose = pose;
      motionRig?.update(pose);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      controls.dispose();
      environmentMap.dispose();
      gaitReadout.remove();guideLabels.forEach(el=>el.remove());loom.dispose();
      removed.forEach(freeModel);
      if (root) freeModel(root);
      if (servoKit) freeModel(servoKit);
      motionRig?.dispose();
      materials.forEach((entry) => entry.dispose());
      renderer.dispose();
      freeModel(obstacle); freeModel(echo); freeModel(bench);
      beam.geometry.dispose(); beam.material.dispose();
      label.remove(); handle.remove();
      canvas.remove();
      routeLine.remove();
    },
  };
}
