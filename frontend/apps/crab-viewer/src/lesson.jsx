import { ArrowLeft, ArrowRight, Cable, Cpu, Footprints, Radar, Zap } from 'lucide-react';
import { lessonParts, stopDistance } from './lesson-meta';
import sonar from '../../../../models/mechanical-crab/references/electronics/previews/sonar.png?url';
import mcu from '../../../../models/mechanical-crab/references/electronics/previews/mcu_back.png?url';
import servo from '../../../../models/mechanical-crab/references/electronics/previews/servo.png?url';
import supply from '../../../../models/mechanical-crab/references/electronics/previews/supply.png?url';

export const lessons = [
  { role:'探测', title:'让桌腿靠近探头', part:lessonParts[0], model:'HC-SR04P', name:'超声波探头', image:sonar, icon:Radar,
    copy:'拖动画面里的桌腿，或调整下方距离。留意回声脉冲变宽还是变窄。', next:'让主控读懂回声' },
  { role:'判断', title:'找到停车的分界线', part:lessonParts[1], model:'T-Display-S3', name:'主控板', image:mcu, icon:Cpu,
    copy:'这一课把停车距离设为 20 cm。分别试试 21 cm 和 20 cm，比较主控发出的指令。', next:'把指令交给舵机' },
  { role:'执行', title:'让一条腿响应指令', part:lessonParts[2], model:'SG90', name:'位置舵机', image:servo, icon:Footprints,
    copy:'开启驱动演示，再把桌腿移近或移远。观察同一条腿如何响应停车和前进指令。', next:'挑战：切断一条支路' },
  { role:'验证', title:'切断舵机电源会怎样？', part:lessonParts[3], model:'PS_SRV', name:'舵机供电支路', image:supply, icon:Zap,
    copy:'单独给腿一个测试动作，同时让探头持续测距。先预测断电后的结果，再拨动开关。', next:'去赛道看完整步态' },
  {role:'实操', name:'CH5 三线接法', part:lessonParts[4], icon:Cable},
];
export { stopDistance };
export function LessonNav({step,go}) {
  return <nav className="lab-nav" aria-label="实验步骤">{lessons.map(({role,name,icon:Icon},i)=>
    <button key={role} aria-current={step===i?'step':undefined} onClick={()=>go(i)}><Icon size={19}/><span><b>{role}</b><small>{name}</small></span></button>)}</nav>;
}
export function LessonInstrument({step,side,distance,powered,running}) {
  const echoMs=distance*2/34.3, end=30+echoMs/4*240;
  return <div className="lab-instrument" aria-label="模拟仪表">
    <div><small>{step===0?'模拟回声脉宽':step===1?'主控输出':step===2?'右中腿':'舵机支路'}</small>
      <strong>{step===0?echoMs.toFixed(2)+' ms':step===1?(distance<=stopDistance?'停车':'前进'):step===2?(running && distance>stopDistance?'摆动':'静止'):powered?'已供电':'已断电'}</strong></div>
    {step===0?<svg viewBox="0 0 285 50" role="img" aria-label={'回声高电平持续 '+echoMs.toFixed(2)+' 毫秒'}>
      <path d="M0 38 H285 M30 4 V46 M90 4 V46 M150 4 V46 M210 4 V46 M270 4 V46" stroke="#587467" fill="none"/>
      <path d={`M0 38 H30 V10 H${end} V38 H285`} stroke="#a7ead3" strokeWidth="2.5" fill="none"/>
    </svg>:<div className="lab-bus"><span>探头 · {side==='left'?'左':'右'}</span><b>{distance} cm</b></div>}
  </div>;
}
export function LessonPanel({ step, go, side, setSide, distance, setDistance, powered, setPowered, running, setRunning, answer, setAnswer, inspect, walk }) {
  const current=lessons[step],near=distance<=stopDistance;
  return <aside className="lesson-card lab-card" aria-label="互动课程">
    <div className="lesson-body">
      <div className="lab-specimen"><img src={current.image} alt={current.name+'的器件外观'}/><div><small>本步器件</small><b>{current.name}</b><code>{current.model}</code></div></div>
      <h2>{current.title}</h2><p className="lesson-copy">{current.copy}</p>
      {step===0 && <fieldset className="side-choice"><legend>探测方位</legend>{[['left','左前方'],['right','右前方']].map(([key,text])=><button key={key} aria-pressed={side===key} onClick={()=>setSide(key)}>{text}</button>)}</fieldset>}
      {step!==3 && <><div className="range-reading"><label htmlFor="lesson-distance">桌腿距离</label><output>{distance} <small>cm</small></output></div>
        <input id="lesson-distance" type="range" min="8" max="65" value={distance} style={{'--progress':(distance-8)/57*100+'%'}} onChange={e=>setDistance(+e.target.value)}/>
        {step===1 && <div className="lab-presets">{[21,20].map(n=><button key={n} onClick={()=>setDistance(n)}>试试 {n} cm</button>)}</div>}</>}
      {step===2 && <button className="experiment-action" aria-pressed={running} onClick={()=>setRunning(!running)}>{running?'暂停驱动演示':'开启驱动演示'}</button>}
      {step===3 && <><fieldset className="side-choice"><legend>选一个预测</legend>{['测距继续，腿停下','测距和腿都停止'].map((text,i)=><button key={text} disabled={!powered} aria-pressed={answer===i} onClick={()=>setAnswer(i)}>{text}</button>)}</fieldset>
        <button className="experiment-action" disabled={answer===null} onClick={()=>setPowered(!powered)}>{powered?'切断舵机电源':'恢复舵机电源'}</button>
        {!powered && <label className="lab-recheck">断电后再移动桌腿 · {distance} cm<input aria-label="断电后桌腿距离" type="range" min="8" max="65" value={distance} style={{'--progress':(distance-8)/57*100+'%'}} onChange={e=>setDistance(+e.target.value)}/></label>}</>}
      <p className="lesson-feedback" role="status">{[
        '探头发出声波并等待回声。桌腿越近，往返时间越短。',
        near?'已到停车范围。主控停止发送前进指令。':'尚在停车范围外。主控允许继续前进。',
        !running?'驱动演示已暂停。':near?'主控要求停车，腿保持静止。':'主控发出目标角度，PCA9685 输出脉冲，SG90 带动腿摆动。',
        powered?'测试动作已通电，两条支路均在工作。':(answer===0?'预测正确。':'再看探头读数。')+'舵机停下，移动桌腿仍会改变测距读数。'
      ][step]}</p>
      {step===2 && <button className="lesson-link" onClick={()=>go(4)}>练习 CH5 三线接法 →</button>}
      <button className="lesson-link" onClick={inspect}><Cable size={15}/> 查看本步接线</button>
    </div>
    <div className="lesson-footer">{step>0 && <button aria-label="上一步" onClick={()=>go(step-1)}><ArrowLeft size={18}/></button>}
      <button className="lesson-next" onClick={step===3?walk:()=>go(step+1)}>{current.next}<ArrowRight size={16}/></button></div>
  </aside>;
}
