import { useEffect, useRef, useState } from 'react';
import { AmbientLight, Box3, Color, DirectionalLight, Fog, Group, HemisphereLight, Matrix4, PCFSoftShadowMap, PerspectiveCamera, PMREMGenerator, NeutralToneMapping, Scene, Vector2, Raycaster, Mesh, RingGeometry, MeshBasicMaterial, DoubleSide, Vector3, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGltfLoader, getCappedDpr, isCompactViewport } from './three-helpers';
import { actuators, motionSample, loadMotionRig } from './motion-rig';
import walk from './motion-data/walk.json';
import parkUrl from './assets/models/park.glb?url';
import path from '../../../../models/mechanical-crab/references/jumper-park/lap.json';
import { Pause, Play, RotateCcw } from 'lucide-react';

const points = path.map(p => new Vector3(...p));
const lengths = [0];
points.forEach((p,i) => lengths.push(lengths[i]+p.distanceTo(points[(i+1)%points.length])));
const length = lengths.at(-1);
function pointAt(distance, target) {
  const d = (distance % length + length) % length;
  let lo=0, hi=points.length;
  while(hi-lo>1) {
    const mid=(hi+lo)>>1;
    if(lengths[mid]<=d) lo=mid;
    else hi=mid;
  }
  return target.lerpVectors(points[lo],points[(lo+1)%points.length],(d-lengths[lo])/(lengths[lo+1]-lengths[lo]));
}
function freePark(park) {
  const mats=new Set(), geos=new Set();
  park.traverse(o=>{ if(o.isMesh) { geos.add(o.geometry); [o.material].flat().forEach(m=>mats.add(m)); } });
  geos.forEach(g=>g.dispose()); mats.forEach(m=>m.dispose());
}

const feet = [
  {code:'RM', group:'leg_r1', name:'右中腿', offset:.5},
  {code:'RR', group:'leg_r2', name:'右后腿', offset:0},
  {code:'LM', group:'leg_l1', name:'左中腿', offset:0},
  {code:'LR', group:'leg_l2', name:'左后腿', offset:.5},
];
const supporting = (d, foot) => (d / walk.stride + foot.offset) % 1 < walk.stance;
export function WalkScene({onInspect, saved}) {
  const host=useRef(null);
  const settings=useRef(saved.current);
  const [playing,setPlaying]=useState(settings.current.playing), [view,setView]=useState(settings.current.view), [speed,setSpeed]=useState(settings.current.speed);
  const [distance,setDistance]=useState(settings.current.distance), [status,setStatus]=useState('载入赛道与关节模型…'), [revision,retry]=useState(0);
  const [footCode,setFootCode]=useState(settings.current.footCode);
  const foot=feet.find(item=>item.code===footCode);
  const pose=motionSample(walk,(distance/walk.stride%1)*walk.duration);
  function selectFoot(code) {
    settings.current.footCode=code;
    setFootCode(code);
  }
  useEffect(()=>{
    const el=host.current, state=settings.current;
    let renderer;
    try { renderer=new WebGLRenderer({antialias:true}); }
    catch { setStatus('无法开启 WebGL 2'); return; }
    renderer.setPixelRatio(getCappedDpr());
    renderer.toneMapping=NeutralToneMapping;
    renderer.shadowMap.enabled=true; renderer.shadowMap.type=PCFSoftShadowMap;
    el.append(renderer.domElement);
    renderer.domElement.setAttribute('aria-label','Jumper 公园赛道四足行走演示');
    const scene=new Scene(), camera=new PerspectiveCamera(41,1,.016,75);
    const studio=new RoomEnvironment(), generator=new PMREMGenerator(renderer);
    const reflections=generator.fromScene(studio,.04);
    scene.environment=reflections.texture;scene.environmentIntensity=.6;
    studio.dispose();generator.dispose();
    scene.background=new Color('#d4dfdc');scene.fog=new Fog('#d4dfdc',5.5,18);
    const controls=new OrbitControls(camera,renderer.domElement);
    controls.enableDamping=true; controls.enablePan=false; controls.maxPolarAngle=Math.PI*.478;
    scene.add(new HemisphereLight('#fff4da','#9aaba0',1.75),new AmbientLight('#e5ece7',.28));
    const sun=new DirectionalLight('#fff0d4',2.45);
    const shadowSize=isCompactViewport()?1024:2048;
    sun.position.set(-3,6,3);sun.castShadow=true;sun.shadow.mapSize.set(shadowSize,shadowSize);
    Object.assign(sun.shadow.camera,{left:-5.8,right:5.8,top:5.8,bottom:-5.8,near:.1,far:17});
    sun.shadow.normalBias=.001;sun.shadow.bias=-.00012;scene.add(sun);
    const actor=new Group();scene.add(actor);
    let rig,park,frame,dead=false,last,previousView,lastReport=0,groundOffset=0;
    const center=new Vector3(), ahead=new Vector3(), heading=new Vector3(), side=new Vector3(), up=new Vector3(), basis=new Matrix4();
    const tracked=new Vector3(), prev=new Vector3(), change=new Vector3(), vertical=new Vector3(0,1,0);
    const resize=()=>{const w=el.clientWidth,h=el.clientHeight;if(w&&h){renderer.setPixelRatio(getCappedDpr());renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}};
    const observer=new ResizeObserver(resize);observer.observe(el);resize();
    const footLinks=new Map(), limbMeshes=[];
    const ringGeo=new RingGeometry(.014,.020,32);
    const ringMat=new MeshBasicMaterial({color:'#176c56',side:DoubleSide,depthTest:false});
    const liftMat=new MeshBasicMaterial({color:'#d0672f',side:DoubleSide,depthTest:false});
    const rings=feet.map(()=>{const mark=new Mesh(ringGeo,ringMat);mark.rotation.x=-Math.PI/2;mark.visible=false;mark.renderOrder=5;scene.add(mark);return mark;});
    const ray=new Raycaster(), pointer=new Vector2();
    let down;
    function begin(e){down=[e.clientX,e.clientY];}
    function pick(e){
      if(state.playing || !down || Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
      const rect=renderer.domElement.getBoundingClientRect();
      pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
      ray.setFromCamera(pointer,camera);
      const hit=ray.intersectObjects(limbMeshes,false)[0];
      if(hit)selectFoot(hit.object.userData.footCode);
    }
    renderer.domElement.addEventListener('pointerdown',begin);
    renderer.domElement.addEventListener('pointerup',pick);
    function draw(now) {
      const dt=last===undefined ? 0 : Math.min(.12,(now-last)/1000);last=now;
      if(state.playing) state.distance=(state.distance+dt*state.speed*walk.stride/walk.duration)%length;
      const d=state.distance;
      pointAt(d,center);pointAt(d+.018,ahead);pointAt(d-.018,heading);heading.subVectors(ahead,heading).normalize();
      side.crossVectors(vertical,heading).normalize();up.crossVectors(heading,side);
      actor.quaternion.setFromRotationMatrix(basis.makeBasis(side,up,heading));
      actor.position.copy(center).addScaledVector(up,groundOffset);
      rig.update({clip:walk,time:(d/walk.stride%1)*walk.duration,showJoints:false});
      actor.updateMatrixWorld(true);
      feet.forEach((item,i)=>{
        const link=footLinks.get(item.code), mark=rings[i];
        mark.visible=!!link && !state.playing;
        if(mark.visible){
          link.getWorldPosition(mark.position);
          mark.material=supporting(d,item)?ringMat:liftMat;
          mark.scale.setScalar(item.code===state.footCode?1.6:1);
        }
      });
      tracked.copy(center);tracked.y+=.095;
      if(previousView!==state.view) {
        if(state.view==='follow') {
          scene.fog.near=5.5;scene.fog.far=18;
          controls.minDistance=.48;controls.maxDistance=2.8;
          controls.target.copy(tracked);camera.position.copy(tracked).addScaledVector(side,.72).addScaledVector(heading,.65);camera.position.y+=.42;
        } else {
          scene.fog.near=26;scene.fog.far=55;
          controls.minDistance=3;controls.maxDistance=40;controls.target.set(0,0,0);camera.position.set(4.5,8,9).multiplyScalar(Math.max(1,1.36/camera.aspect));
        }
        previousView=state.view;
      } else if(state.view==='follow') {
        change.subVectors(tracked,prev);controls.target.add(change);camera.position.add(change);
      }
      prev.copy(tracked);controls.update();renderer.render(scene,camera);
      if(now-lastReport>140){setDistance(d);lastReport=now;}
      frame=requestAnimationFrame(draw);
    }
    async function load(){
      try{
        const asset=await createGltfLoader().loadAsync(parkUrl);
        if(dead){freePark(asset.scene);return;}
        park=asset.scene;park.traverse(o=>{if(o.isMesh){o.receiveShadow=true;o.castShadow=!/surface|edge_|lap_center|crest_marks/.test(o.name);}});scene.add(park);
        const loaded=await loadMotionRig();
        if(dead){loaded.dispose();return;}
        rig=loaded;rig.object.scale.setScalar(1);rig.object.position.set(0,0,0);actor.add(rig.object);
        rig.update({clip:walk,time:0,showJoints:false});
        actor.updateMatrixWorld(true);const bounds=new Box3();
        rig.object.traverse(o=>{if(o.userData.part_id?.endsWith('foot_tip_link'))bounds.expandByObject(o,true);if(o.isMesh)o.castShadow=true;});
        rig.object.traverse(o=>{
          const name=o.userData.part_id;
          const foot=feet.find(item=>name?.startsWith(item.code+'_'));
          if(!foot)return;
          if(name.endsWith('foot_tip_link'))footLinks.set(foot.code,o);
          o.traverse(mesh=>{if(mesh.isMesh){mesh.userData.footCode=foot.code;limbMeshes.push(mesh);}});
        });
        groundOffset=bounds.isEmpty()?0:-bounds.min.y;
        setStatus('');frame=requestAnimationFrame(draw);
      }catch(e){if(!dead)setStatus('场景载入失败 · '+e.message);}
    }
    load();return()=>{dead=true;renderer.domElement.removeEventListener('pointerdown',begin);renderer.domElement.removeEventListener('pointerup',pick);ringGeo.dispose();ringMat.dispose();liftMat.dispose();cancelAnimationFrame(frame);observer.disconnect();controls.dispose();rig?.dispose();if(park)freePark(park);sun.shadow.dispose();reflections.dispose();renderer.dispose();renderer.domElement.remove();};
  },[revision]);
  const toggle=()=>{settings.current.playing=!playing;setPlaying(!playing);};
  const seek=v=>{settings.current.distance=v;setDistance(v);};
  return <section className="walking">
    <div className="intro"><div><p className="eyebrow">运动实验室　/　JUMPER</p><h1>公园赛道 · 四足行走</h1><p className="intro-copy">跟随螃蟹看四条腿怎样交替支撑，切到全景观察它在赛道上的位置。</p></div></div>
    <div className="walk-stage"><div className="walk-canvas" ref={host}/>
      <div className="walk-views">{[['follow','跟随'],['map','全景']].map(([id,title])=><button key={id} aria-pressed={view===id} onClick={()=>{settings.current.view=id;setView(id);}}>{title}</button>)}</div>
      {status&&<p className="walk-status" role="status">{status}{!status.includes('…')&&<button onClick={()=>{setStatus('载入赛道与关节模型…');retry(revision+1);}}>重试</button>}</p>}
      <div className="walk-meter">赛道里程　<b>{distance.toFixed(2)} m</b></div>
    </div>
    <div className="walk-controls"><button onClick={toggle} aria-label={playing?'暂停行走':'开始行走'}>{playing?<Pause size={16}/>:<Play size={16}/>} {playing?'暂停':'行走'}</button>
      <button aria-label="回到赛道起点" onClick={()=>seek(0)}><RotateCcw size={17}/></button>
      <input type="range" aria-label="赛道位置" min="0" max={length-.001} step=".001" value={distance} style={{'--progress':distance/length*100+'%'}} onChange={e=>{settings.current.playing=false;setPlaying(false);seek(+e.target.value);}}/>
      <select aria-label="行走播放速度" value={speed} onChange={e=>{const value=+e.target.value;settings.current.speed=value;setSpeed(value);}}><option value=".5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select>
    </div>{!playing && !status && <section className="foot-study">
      <div><h2>暂停观察步态</h2><p>点模型里的腿或选择下方腿组。绿色脚标表示计划支撑，橙色表示摆动。</p></div>
      <div className="foot-options">{feet.map(item=><button key={item.code} aria-pressed={footCode===item.code} onClick={()=>selectFoot(item.code)}>{item.name} · {supporting(distance,item)?'支撑':'摆动'}</button>)}</div>
      <p><strong>{foot.name}</strong>　{actuators.filter(j=>j.name.startsWith(foot.code+'_')).map(j=>j.label.split(' · ')[1]+' '+Math.round(pose(j.index+6)*j.sign*180/Math.PI)+'°').join('　')}</p>
      <button onClick={()=>seek((settings.current.distance+walk.stride/8)%length)}>推进 ⅛ 步态周期</button>
      <button onClick={()=>onInspect(foot.group)}>拆开{foot.name}，查看舵机 →</button>
    </section>}<p className="walk-caption">Jumper Design 原版公园赛道　·　四足逆运动学演示　·　左中腿与右后腿同相，另一对腿错开半个周期。</p>
  </section>;
}
