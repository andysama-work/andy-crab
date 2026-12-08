import { useEffect,useRef,useState } from 'react';
import { BoxGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Sprite, SpriteMaterial, SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGltfLoader, getCappedDpr } from './three-helpers';
import { useTouchHint } from './ui-hooks';
import { devices, servoChannels } from './hardware-data';
import { contactType,jacket,physicalBranches,terminalName } from './harness-data';
import kitUrl from './assets/models/hardware.glb?url';
let kitPromise;
function kit(){
  return kitPromise ??= createGltfLoader().loadAsync(kitUrl).then(g=>new Map(g.scene.children.map(o=>[o.userData.hardware_id,o]))).catch(e=>{kitPromise=undefined;throw e;});
}
const vec=(x,y,z)=>new Vector3(x,y,z);
const styleNames={jumper:'2.54 mm 排针与母头',jr:'JR 三针转接',usb:'USB-C 供电插头',terminal:'配电端子',pad:'焊盘与引脚',keyed:'三针防反插'};
function buildBench(templates,wire,branch,open){
  const root=new Group(), garbage=new Set(), materials=new Map();
  function mat(color){
    if(!materials.has(color)){const m=new MeshStandardMaterial({color,roughness:.46,metalness:color==='#b8b9b3'?.65:.12});materials.set(color,m);garbage.add(m);}
    return materials.get(color);
  }
  function mesh(geometry,color,x,y,z) {
    garbage.add(geometry);const o=new Mesh(geometry,mat(color));o.position.set(x,y,z);root.add(o);return o;
  }
  function box(x,y,z,w,h,d,color){return mesh(new BoxGeometry(w,h,d),color,x,y,z);}
  function femaleHousing(x,y,z,w,h,d){
    const wall=w*.18, plastic='#292e30';
    for(const sign of [-1,1]){
      box(x+sign*(w-wall)/2,y,z,wall,h,d,plastic);
      box(x,y,z+sign*(d-wall)/2,w-2*wall,h,wall,plastic);
    }
    box(x,y+.055,z,w*.53,.035,d*.56,'#b6a77d');
  }
  function cylinder(x,y,z,r,h,color){return mesh(new CylinderGeometry(r,r,h,18),color,x,y,z);}
  function tube(points,color,r=.058){
    mesh(new TubeGeometry(new CatmullRomCurve3(points),30,r,10,false),color,0,0,0);
  }
  function label(text,x,y,z){
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    ctx.font='bold 27px "Microsoft YaHei", sans-serif';c.width=Math.ceil(ctx.measureText(text).width)+24;c.height=46;
    ctx.fillStyle='#fffaf1';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#283c32';ctx.font='bold 27px "Microsoft YaHei", sans-serif';ctx.fillText(text,12,32);
    const tex=new CanvasTexture(c);tex.colorSpace=SRGBColorSpace;
    const material=new SpriteMaterial({map:tex,depthTest:false});garbage.add(tex);garbage.add(material);
    const sprite=new Sprite(material);sprite.scale.set(c.width*.0067,.31,1);sprite.position.set(x,y,z);sprite.renderOrder=3;root.add(sprite);
  }
  const ends=[branch.from,...branch.via,branch.to], spread=ends.length===2?4.6:3.7;
  const anchors=[];
  const centers=ends.map((_,i)=>(i-(ends.length-1)/2)*spread);
  const bodies = new Map();
  function component(end,i){
    const x=centers[i], type=contactType(end,wire);
    const source=templates.get(devices[end.key]?.model);
    if(source){
      const obj=source.clone(true);
      obj.scale.setScalar(({servo:46,mcu:44,pca:40,sonar:46,supply:46,cap:59,fuse:48,led:44,u1:56,u2:60})[devices[end.key].model]??42);
      if(end.key==='mcu')obj.rotation.z=Math.PI;
      if(devices[end.key].model==='fuse')obj.rotation.z=Math.PI/2;
      obj.position.set(x,.24,-.69);
      root.add(obj);obj.updateMatrixWorld(true);bodies.set(i,obj);
    }else if(end.via){
      const capacitor=/nF|µF/.test(end.via);
      box(x,.27,.34,capacitor?.48:.79,.27,.34,capacitor?'#bd9568':'#cfb984');
      if(!capacitor)for(const [n,col] of ['#805431','#252829','#c65825','#b49f60'].entries())box(x-.27+n*.16,.27,.34,.055,.278,.35,col);
      for(const sign of [-1,1])box(x+sign*.48,.27,.34,.34,.055,.06,'#b8b9b3');
    }else box(x,.15,-.55,1.65,.3,.72,type==='terminal'?'#577967':'#656a65');
    label(terminalName(end),x,1.12,-1.48);
  }
  function adapterPad(end,body,num){
    const count=end.key==='u1'?12:3;
    const span=end.key==='u1'?33:23;
    const index=num<=count?num-1:2*count-num;
    return body.localToWorld(vec((index-(count-1)/2)*span*.52/(count-1)*.001,.0009,(num<=count?1:-1)*.0069));
  }
  function joint(end,i,dir){
    const x=centers[i],type=contactType(end,wire);
    if(end.via) return vec(x+dir*.64,.27,.34);
    const body=bodies.get(i);
    let seat;
    if (['u1','u2'].includes(end.key) && body){
      const nums=end.pin.match(/（(\d+)(?:[、–](\d+))? 脚）/);
      if(nums){
        const n=Number(nums[1]), other=Number(nums[2]??n);
        const anchor=adapterPad(end,body,n);
        const first=adapterPad(end,body,1);
        cylinder(first.x,first.y+.015,first.z+.09,.036,.018,'#fff4d6');
        const last=adapterPad(end,body,other);
        if(n!==other)tube([anchor,anchor.clone().lerp(last,.5).add(vec(0,.06,0)),last],'#b8b9b3',.031);
        cylinder(anchor.x,anchor.y+.022,anchor.z,.067,.046,'#b8b9b3');
        return anchor.clone().add(vec(0,.035,0));
      }
    }
    if (['sys','srv'].includes(end.key) && body){
      const positive=end.pin==='+';
      const post=body.localToWorld(vec(positive?-.011:.011,.0098,-.004));
      cylinder(post.x,post.y+.035,post.z,.104,.06,'#b8b9b3');return post.add(vec(0,.065,0));
    }
    if(end.key==='mcu' && type==='usb'){
      const usb=body.localToWorld(vec(0,.00142,.02722));
      const gap=open?.45:0;
      box(usb.x,usb.y,usb.z+.10+gap,.26,.085,.28,'#b8b9b3');
      box(usb.x,usb.y,usb.z+.36+gap,.37,.19,.35,'#313338');
      return usb.add(vec(0,0,.53+gap));
    }
    if (end.key==='mcu' && type==='jumper'){
      // LILYGO non-touch pin map, component side viewed with USB-C at bottom.
      const rows=[['3V3','GPIO1','GPIO2','GPIO3','GPIO10','GPIO11','GPIO12','GPIO13'],['GND','GND','GPIO43','GPIO44','GPIO18','GPIO17']];
      const side=rows.findIndex(row=>row.includes(end.pin));
      if(side>=0){
        const index=rows[side].indexOf(end.pin);
        seat=body.localToWorld(vec(side===0?.0116:-.0116,-.0009,-.01418+index*.00254));
      }
    } else if(end.key==='pca' && type==='jumper'){
      // JP4, Adafruit 815 rev C: pads 1..6 from the PWM edge toward the terminal block.
      const index=['V+','VCC','SDA','SCL','/OE','GND'].indexOf(end.pin);
      if(index>=0)seat=body.localToWorld(vec(.0287,.00075,-(index-2.5)*.00254));
    } else if(['sonarL','sonarR'].includes(end.key)){
      const index=['VCC','TRIG','ECHO','GND'].indexOf(end.pin);
      if(index>=0)seat=body.localToWorld(vec((index-1.5)*.00254,.0008,.0081));
    }
    if(seat){
      // Show the populated header and a single female housing on its pin.
      box(seat.x,seat.y+.10,seat.z,.044,.22,.044,'#c8aa54');
      const y=seat.y+.23+(open?.45:0);
      femaleHousing(seat.x,y,seat.z,.125,.31,.13);
      box(seat.x,y+.157,seat.z,.055,.008,.052,'#545953');
      return vec(seat.x,y+.16,seat.z);
    }
    const z=.44;
    if (devices[end.key]?.model==='fuse') return vec(x+dir*.74,.24,-.69);
    if (end.pin?.includes('输入 → 输出')) return vec(x+dir*.48,.29,-.40);
    const multi=type==='jr'||type==='keyed';
    const pos=type==='jr' ? ({PWM:1,'V+':0,GND:-1}[end.pin]??0):0;
    const px=x+pos*.21, lift=open?.49:0;
    if(type==='pad'){
      box(x,.11,z,.94,.15,.54,'#36675b');cylinder(x,.22,z,.14,.06,'#c4a64c');
      cylinder(x,.26,z,.075,.06,'#b8b9b3');return vec(x,.28,z);
    }
    if(type==='terminal'){
      box(x,.25,z,.62,.48,.63,'#438467');cylinder(x,.51,z,.15,.055,'#b8b9b3');
      box(x,.541,z,.18,.008,.024,'#535959');box(x,.25,z+.325,.30,.19,.025,'#292d29');
      box(x,.25,z+.46+lift,.115,.115,.35,'#b8b9b3');return vec(x,.25,z+.57+lift);
    }
    if(type==='usb'){
      box(x,.24,z,.61,.31,.48,'#a4aaa7');box(x,.24,z+.25,.46,.16,.03,'#303535');
      box(x,.24,z+.39+lift,.39,.13,.40,'#b8b9b3');box(x,.24,z+.67+lift,.53,.29,.42,'#343437');
      return vec(x,.24,z+.87+lift);
    }
    box(x,.16,z,multi?.71:.32,.20,.34,'#303638');
    for(const n of multi?[-1,0,1]:[0])box(x+n*.21,.43,z,.068,.45,.068,'#c6a34e');
    box(x,.59+lift,z,multi?.71:.30,.58,.32,type==='keyed'?'#e2dcd2':'#282b2c');
    for(const n of multi?[-1,0,1]:[0])box(x+n*.21,.89+lift,z,.10,.018,.12,'#575957');
    if(multi)box(px,.90+lift,z,.11,.022,.13,jacket[wire.color]);
    return vec(px,.90+lift,z);
  }
  const servo = servoChannels.find(ch => branch.to.key === 'servo-' + ch.id);
  if (servo) {
    // Dimensions match the named Blender source parts in build_hardware.py.
    const place=(name,scale,x,z,turn=0)=>{
      const obj=templates.get(name).clone(true);obj.scale.setScalar(scale);
      obj.position.set(x,.32,z);obj.rotation.y=turn;root.add(obj);return obj;
    };
    const board=place('pca',42,-2.25,-.88);
    const motor=place('servo',52,2.45,-.18,Math.PI);
    root.updateMatrixWorld(true);
    const column=servo.channel%4,bank=Math.floor(servo.channel/4);
    const pin=board.localToWorld(vec(((bank-1.5)*14+(column-1.5)*2.54)*.001,.00508,.0064));
    // A female signal jumper covers just the selected S pin.
    const lift=open?.43:0;
    femaleHousing(pin.x,pin.y+.11+lift,pin.z,.098,.31,.10);
    const leadStart=pin.clone().add(vec(0,.27+lift,0));
    label('PCA9685 · CH'+servo.channel+' S',-2.25,1.19,-1.6);
    label(servo.name+' · SG90',2.35,1.26,-1.18);
    box(-1.63,.20,1.04,1.28,.40,.57,'#4d7964');
    const leadTypes=[
      {signal:'PWM',color:'#db762b',lane:1,start:leadStart},
      {signal:'V+',color:'#c74338',lane:0,start:vec(-1.93,.22,1.46+lift)},
      {signal:'GND',color:'#674432',lane:-1,start:vec(-1.32,.22,1.46+lift)},
    ];
    for(const [i,x] of [-1.93,-1.32].entries()){
      cylinder(x,.425,1.04,.135,.048,'#b8b9b3');box(x,.455,1.04,.16,.008,.022,'#454b49');
      box(x,.22,1.33,.24,.15,.03,'#252c29');
      box(x,.22,1.42+lift,.094,.094,.25,'#b8b9b3');
      label(i?'−':'+',x,.57,1.24);
    }
    const plug=motor.localToWorld(vec(.03055,0,0));
    const left=plug.x-(open?.50:.12);
    box(left-.115,plug.y,plug.z,.28,.23,.30,'#2b2d2e');
    for(const [i,lead] of leadTypes.entries()){
      const z=plug.z+lead.lane*.056;
      box(left+.09,plug.y,z,.22,.031,.034,'#c1a563');
      const end=vec(left-.25,plug.y,z), a=lead.start;
      const path=[a,a.clone().add(i?vec(0,.04,.29):vec(0,.36,.17)),
        vec(-.5,.57+i*.02,.59+i*.37),vec(.40,.46,.51+i*.23),end.clone().add(vec(-.30,0,i*.10)),end];
      tube(path,lead.color,lead.signal === branch.to.pin ? .053 : .037);
    }
    label('4.8 V 独立配电',-1.65,.03,1.90);
    label('JR · '+branch.to.pin,1.15,.03,1.43);
    return {root,anchors:[leadTypes.find(l=>l.signal===branch.to.pin)?.start??leadStart,plug],width:8.1,dispose:()=>garbage.forEach(x=>x.dispose())};
  }
  if (['W060','W061','W062'].includes(wire.id)){
    component(branch.from,0);
    const board=bodies.get(0);
    // Recenter the one adapter and mount both W061 capacitors across the same rails.
    root.children.forEach(o=>{o.position.x-=centers[0];});
    board.updateMatrixWorld(true);
    const u1=branch.from.key==='u1', plus=wire.id==='W061'?23:u1?1:5, ground=u1?12:2;
    const pos=adapterPad(branch.from,board,plus),gnd=adapterPad(branch.from,board,ground);
    const values=wire.id==='W061'?['100 nF','1 µF']:['100 nF'];
    if(wire.id==='W061'){
      const second=adapterPad(branch.from,board,24);
      tube([pos,pos.clone().lerp(second,.5).add(vec(0,.035,0)),second],'#aaa9a3',.024);
    }
    values.forEach((v,i)=>{
      const z=.50+i*.55, chosen=branch.via[0].via.startsWith(v);
      box(0,.26,z,.34,.15,.20,chosen?'#d5a268':'#a5947e');
      for(const [sign,contact] of [[-1,pos],[1,gnd]]){
        box(sign*.20,.26,z,.095,.16,.20,'#b8b9b3');
        tube([contact,contact.clone().add(vec(sign*.05,.09,.08)),vec(sign*.41,.23,z),vec(sign*.21,.26,z)],'#a6a59f',.030);
      }
      label(v,.53,.27,z);
    });
    label(branch.from.pin,-1.32,.18,1.50);label(branch.to.pin,1.35,.18,1.50);
    return {root,anchors:[pos,gnd],width:5.5,dispose:()=>garbage.forEach(x=>x.dispose())};
  }
  ends.forEach(component);
  for(let i=0;i<ends.length-1;i++){
    const a=joint(ends[i],i,1),b=joint(ends[i+1],i+1,-1);
    if(i===0)anchors.push(a);
    if(i===ends.length-2)anchors.push(b);
    const bend=(b.x-a.x)*.20;
    const path=[a,a.clone().add(vec(0,.16,.33)),a.clone().add(vec(bend,.12,.83)),b.clone().add(vec(-bend,.15,.80)),b.clone().add(vec(0,.18,.33)),b];
    tube(path,jacket[wire.color]??'#777',/18 AWG/.test(wire.connector)?.088:wire.color==='—'?.027:.058);
    if(wire.color==='红白')tube(path.map(p=>p.clone().add(vec(0,.048,0))),'#fff1df',.016);
  }
  for(const [i,end] of ends.entries()){
    if(!end.via)label(end.pin,centers[i],-.12,1.72);
  }
  return {root,anchors,width:spread*(ends.length-1)+3.2,dispose:()=>garbage.forEach(x=>x.dispose())};
}

export function Harness({wire,initialBranch=0,endpoint=null}){
  const touchHint=useTouchHint();
  const [face,setFace]=useState('线侧');
  const [index,choose]=useState(initialBranch),[open,separate]=useState(false),[error,setError]=useState('');
  const host=useRef(null), api=useRef(null), current=useRef(null);
  const branches=physicalBranches(wire), which=Math.min(index,branches.length-1);
  current.current={wire,branch:branches[which],open,face,endpoint};
  useEffect(()=>{
    const el=host.current;let renderer;
    try{renderer=new WebGLRenderer({alpha:true,antialias:true});}catch{setError('当前浏览器无法开启 3D，请查看下方端点图。');return;}
    renderer.setPixelRatio(getCappedDpr());el.append(renderer.domElement);
    const scene=new Scene(),camera=new PerspectiveCamera(33,1,.05,100),controls=new OrbitControls(camera,renderer.domElement);
    controls.enablePan=false;controls.maxPolarAngle=Math.PI*.47;scene.background=new Color('#eee9de');
    scene.add(new HemisphereLight('#fff7ed','#c9c0af',2.0));const key=new DirectionalLight('#fff5e3',2);key.position.set(-4,8,5);scene.add(key);
    let bench,templates,dead=false,needsFit=true;
    function render(){renderer.render(scene,camera);}
    function resize(){
      const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setPixelRatio(getCappedDpr());renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();
      if(bench&&needsFit){const d=Math.max(7.6,bench.width/(2*Math.tan(Math.PI*33/360)*camera.aspect));camera.position.set(0,d*.83,d*.65);controls.target.set(0,.28,.15);if(current.current.endpoint!==null){
        const target=bench.anchors[current.current.endpoint];
        controls.target.copy(target);
        const selectedEnd=current.current.endpoint===0?current.current.branch.from:current.current.branch.to;
        const style=contactType(selectedEnd,current.current.wire);
        el.dataset.focusPin=selectedEnd.pin;
        el.dataset.connectorFace=current.current.face;
        let direction;
        if(style==='jr')direction=current.current.face==='线侧'?vec(.95,.36,.15):vec(-1,.12,.08);
        else if(style==='usb'||style==='terminal')direction=current.current.face==='线侧'?vec(.24,.48,1):vec(.42,.24,-1);
        else direction=current.current.face==='线侧'?vec(.2,1,.4):vec(.42,-.35,.7);
        camera.position.copy(target).addScaledVector(direction.normalize(),2.2/Math.min(camera.aspect,1));
      }
      controls.update();needsFit=false;}render();
    }
    function update(){
      if(!templates)return;
      const lastWidth=bench?.width;
      if(bench){scene.remove(bench.root);bench.dispose();}
      const {wire,branch,open}=current.current;bench=buildBench(templates,wire,branch,open);scene.add(bench.root);
      el.dataset.wire=current.current.wire.id;
      needsFit=endpoint!==null||lastWidth!==bench.width;resize();
    }
    const obs=new ResizeObserver(()=>{needsFit=true;resize();});obs.observe(el);
    controls.addEventListener('change',render);api.current=update;
    kit().then(t=>{if(!dead){templates=t;update();}}).catch(()=>{if(!dead)setError('硬件模型加载失败，请重新打开接线页。');});
    return()=>{dead=true;api.current=null;obs.disconnect();controls.dispose();bench?.dispose();renderer.dispose();renderer.domElement.remove();};
  },[]);
  useEffect(()=>{api.current?.();},[wire,which,open,face]);
  return <section className="harness" aria-label="立体接线台">
    <div className="harness-head"><b>立体接线台</b>{endpoint!==null&&<div>{['线侧','接触面'].map(f=><button key={f} aria-pressed={face===f} onClick={()=>{setFace(f);separate(f==='接触面');}}>{f}</button>)}</div>}<button disabled={[branches[which].from,branches[which].to].every(e=>contactType(e,wire)==='pad')} aria-pressed={open} onClick={()=>separate(!open)}>{open?'合上接头':'分开接头'}</button></div>
    {branches.length>1&&<label className="harness-branch">选择支路<select aria-label="物理接线支路" value={which} onChange={e=>choose(+e.target.value)}>{branches.map((b,i)=><option key={i} value={i}>{i+1} · {b.from.pin} → {terminalName(b.to)} {b.to.pin} {b.via.map(v=>v.via).join(' ')}</option>)}</select></label>}
    <div className="harness-pins"><span>{terminalName(branches[which].from)} <b>{branches[which].from.pin}</b></span><i style={{background:jacket[wire.color]}}/><span>{terminalName(branches[which].to)} <b>{branches[which].to.pin}</b></span></div>
    <div className="harness-canvas" ref={host} aria-label={'三维导线 '+wire.id}>{error&&<p role="alert">{error}</p>}</div>
    {endpoint!==null&&<p className="contact-caption"><strong>当前针脚 · {endpoint===0?branches[which].from.pin:branches[which].to.pin}</strong>　{face}视角</p>}
    <p>{styleNames[contactType(branches[which].from,wire)]} → {styleNames[contactType(branches[which].to,wire)]}　·　{touchHint ? '单指旋转 · 双指缩放' : '拖拽旋转 · 滚轮缩放'}</p>
    <small>{branches[which].to.key?.startsWith('servo-') ? '橙线接所选通道 S，红线和棕线分接独立配电正负端。拔开可查看 JR 转接触点。' : '主控背面朝上、USB-C 朝前。接线按引脚丝印；转接板焊点和配电端子在器件前方单独放大。'}</small>
  </section>;
}
