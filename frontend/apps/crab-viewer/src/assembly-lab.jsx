import { useEffect,useRef,useState } from 'react';
import { connections,servoChannels } from './hardware-data';
import { physicalBranches,terminalName } from './harness-data';
import { Harness } from './harness';
import { createViewport } from './viewport';
import { parts } from './parts';

function batch(wire){
  const servo=servoChannels.find(ch=>wire.devices.has('servo-'+ch.id));
  if(servo)return '舵机 CH'+servo.channel;
  if(['W001','W002','W008','W049','W050'].includes(wire.id))return '主控与驱动';
  return wire.power?'供电与参考地':'测距与灯效';
}
const all=connections.flatMap(wire=>physicalBranches(wire).map((branch,index)=>({wire,branch,index,key:wire.id+'-'+index,batch:batch(wire),kind:wire.net==='GND'?'地线':wire.power?'电源线':'信号线'})));
const batches=['主控与驱动',...servoChannels.map(ch=>'舵机 CH'+ch.channel),'供电与参考地','测距与灯效'];
const steps=batches.flatMap(name=>all.filter(s=>s.batch===name));
const storage='andy-crab/assembly-record/r01';
function readRecord(){try{return JSON.parse(localStorage.getItem(storage))||{};}catch{return {};}}
function evidence(end){
  if(end.key==='mcu')return ['LILYGO 非触屏版官方针位图。背面朝上，USB-C 朝向近侧。','https://github.com/Xinyuan-LilyGO/T-Display-S3/blob/main/image/T-DISPLAY-S3.jpg'];
  if(end.key==='pca')return ['Adafruit 815 rev C 排针依据。按板上 S、V+、GND 和通道号辨认。','https://github.com/adafruit/Adafruit-16-Channel-PWM-Servo-Driver-PCB'];
  if(end.key.startsWith('servo-'))return ['JR 三针为台架设计线序。到货核对线色及插壳方向，舵机安装位待试装。'];
  return ['电气端点来自 R0.1 接线矩阵。转接孔位、端子外形和实际走线路径待样件核对。'];
}
export function AssemblyLab(){
  const [initial]=useState(readRecord);
  const [at,seek]=useState(()=>Math.max(0,steps.findIndex(s=>s.key===initial.cursor)));
  const [done,setDone]=useState(()=>new Set((Array.isArray(initial.done)?initial.done:[]).filter(k=>steps.some(s=>s.key===k))));
  const [tests,setTests]=useState(initial.tests??{}),[draft,note]=useState('');
  const [shell,setShell]=useState(false),[hidden,hide]=useState([]),[end,selectEnd]=useState(null);
  const [ready,status]=useState('loading'),[timing,measure]=useState(0),[storageError,setStorageError]=useState(false);
  const [attempt,retry]=useState(0),host=useRef(),vp=useRef();
  const current=steps[at],{wire,branch}=current, group=steps.filter(s=>s.batch===current.batch);
  const complete=group.every(s=>done.has(s.key)),record=tests[current.batch];
  useEffect(()=>{
    if(end===null)return;
    const escape=e=>{if(e.key==='Escape')selectEnd(null);};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[end]);
  const target=end===1?branch.to:branch.from, proof=evidence(target);
  function move(n){seek(n);selectEnd(null);note('');hide(h=>h.filter(type=>type!==steps[n].kind));}
  function mark(){
    const next=new Set(done);
    if(next.delete(current.key)){setTests(prev=>{const copy={...prev};delete copy[current.batch];return copy;});}
    else next.add(current.key);
    setDone(next);
  }
  useEffect(()=>{try{localStorage.setItem(storage,JSON.stringify({cursor:current.key,done:[...done],tests}));}catch{setStorageError(true);}},[current,done,tests]);
  useEffect(()=>{
    const start=performance.now();status('loading');
    try{
      vp.current=createViewport(host.current,()=>{},(state,msg)=>{status(state==='error'?msg:state);if(state==='ready')measure(performance.now()-start);},()=>{},()=>{},()=>{});
    }catch{status('当前设备无法启动 WebGL 2');}
    return ()=>{vp.current?.dispose();vp.current=null;};
  },[attempt]);
  useEffect(()=>{
    if(!vp.current)return;
    const lines=steps.filter(s=>(done.has(s.key)||s===current)&&!hidden.includes(s.kind));
    vp.current.update({explosion:46,visible:new Set(parts.map(p=>p.id)),showServos:true,
      guide:{lines,lidOpen:!shell,names:[branch.from.pin,branch.to.pin],active:current.key,frame:current.key+'-'+hidden.includes(current.kind),onEnd:selectEnd}});
  },[current,done,shell,hidden,ready]);
  const check=current.batch.startsWith('舵机')?'T03 / T04 · F2 和舵机断开时核对所选 PWM；电气检查通过后，记录单舵机中位和方向。':current.batch==='主控与驱动'?'T01 / T02 · 核对逻辑电源和共地，记录 I²C 扫描地址（预期 0x40）与初始化结果。':current.batch==='供电与参考地'?'T01 / T05 · 核对极性、共地、空载电压及联合负载压降。':'T06 / T07 · 记录双探头回波和灯带数据方向、实际像素响应。';
  return <section className="assembly-lab"><div className="intro"><div><p className="eyebrow">R0.1　/　整机装配</p><h1>逐根接线</h1><p className="intro-copy">断电配线。彩线是当前支路，灰线是已记录的连线。整机上的路径为装配示意。</p></div><b>{done.size} / {steps.length} 支路已接</b></div>
    <div className="assembly-grid"><section className="assembly-stage panel"><div className="panel-title"><h2>整机线束</h2><button onClick={()=>setShell(!shell)}>{shell?'掀开上壳':'盖上上壳'}</button><button onClick={()=>vp.current?.setView('iso')}>整机全景</button><button onClick={()=>vp.current?.frameGuide()}>对准当前线</button></div>
    <div className="stage" data-exploded="true"><div ref={host} className="canvas-mount"/>{ready!=='ready'&&<div className="stage-message">{ready==='loading'?'载入整机与器件…':<>{ready}<button onClick={()=>retry(attempt+1)}>重试</button></>}</div>}</div>
    <div className="loom-filter">{['信号线','电源线','地线'].map(type=><button key={type} aria-pressed={!hidden.includes(type)} onClick={()=>hide(h=>h.includes(type)?h.filter(t=>t!==type):[...h,type])}>{type}</button>)}<small>首模型就绪 {(timing/1000).toFixed(2)} s</small></div></section>
    <aside className="panel assembly-side"><label>装配组<select aria-label="装配组" value={current.batch} onChange={e=>move(steps.findIndex(s=>s.batch===e.target.value))}>{batches.map(n=><option key={n}>{n}</option>)}</select></label>
    <label>接线 / 支路<select aria-label="接线 / 支路" value={at} onChange={e=>move(+e.target.value)}>{group.map(s=><option key={s.key} value={steps.indexOf(s)}>{done.has(s.key)?'✓ ':''}{s.wire.id} · {s.branch.from.pin} → {terminalName(s.branch.to)} {s.branch.to.pin}{s.branch.via.map(e=>' '+terminalName(e)).join('')}</option>)}</select></label>
    <p>{wire.connector}　·　{wire.color}　·　{wire.voltage}</p><p>{wire.note}</p>
    <button className="outline-button" aria-pressed={done.has(current.key)} onClick={mark}>{done.has(current.key)?'撤销本支路已接线':'我已接好本支路'}</button>
    <section className="assembly-test"><h3>本组实物验收</h3><p>{check}</p>
    {record?<><b>实测通过 · {new Date(record.time).toLocaleDateString()}</b><p>{record.note}</p><button onClick={()=>setTests(t=>{const n={...t};delete n[current.batch];return n;})}>撤销实测记录</button></>:<>
    <label>实测值 / 波形或日志编号<input value={draft} onChange={e=>note(e.target.value)} placeholder="记录样机与测量结果"/></label>
    <button disabled={!complete||!draft.trim()} onClick={()=>{setTests(t=>({...t,[current.batch]:{time:Date.now(),note:draft.trim()}}));note('');}}>记录本组实测通过</button>
    <small>{complete?'接线记录齐全，按实测结果填写。':'本组仍有 '+group.filter(s=>!done.has(s.key)).length+' 条支路待接。'}</small></>}</section>
    {storageError&&<p role="alert">浏览器未能保存本机记录。</p>}</aside></div>
    <div className="assembly-dock"><button disabled={!at} onClick={()=>move(at-1)}>上一步</button><b>{wire.id}</b>{[branch.from,branch.to].map((e,i)=><button key={i} onClick={()=>{vp.current?.frameGuide(i);selectEnd(i);}}>{terminalName(e)} · {e.pin} ⤢</button>)}<button disabled={at===steps.length-1} onClick={()=>move(at+1)}>下一根</button></div>
    {end!==null&&<div className="socket-dialog" role="dialog" aria-modal="true" aria-label="接头放大"><div><header><h2>{terminalName(target)} · {target.pin}</h2><button autoFocus onClick={()=>selectEnd(null)}>返回整机</button></header>
      <p>{proof[0]} {proof[1]&&<a href={proof[1]} target="_blank" rel="noreferrer">官方资料 ↗</a>}</p>
      <Harness key={current.key+'-'+end} wire={wire} initialBranch={current.index} endpoint={end}/></div></div>}
  </section>;
}
