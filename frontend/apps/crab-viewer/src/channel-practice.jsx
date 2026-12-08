import { useState } from 'react';
import { connections, servoChannels } from './hardware-data';
import { Harness } from './harness';
import { terminalName } from './harness-data';

const channel = servoChannels.find(item => item.channel === 5);
const leads = connections.filter(wire => wire.devices.has('servo-' + channel.id));
const source = wire => terminalName(wire.fromPin) + ' · ' + wire.fromPin.pin;
const adjacent = connections.find(wire => wire.net === 'PWM_6');
const faults = [
  {symptom:'给 CH5 发测试指令，右后腿响应，右中腿静止。两只舵机均有电。', cause:'CH5 与 CH6 的信号线互换', fix:'将两根信号线归位', detail:'互换两路信号会改变响应指令的舵机。'},
  {symptom:'主控仍在测距，CH5 有脉冲，所有舵机静止。配电母线读数为 0 V。', cause:'舵机独立电源断开', fix:'恢复模拟舵机供电', detail:'逻辑支路仍有电，断开的舵机支路无法给电机供电。'},
];

export function ChannelPractice({advance, walk, ready, simulateFault}) {
  const [count,setCount]=useState(0),[feedback,say]=useState(''),[preview,show]=useState(null);
  const [phase,setPhase]=useState(0),[fault,setFault]=useState(null),[identified,identify]=useState(false);
  const [repaired,repair]=useState([]);
  const current=leads[count], scenario=fault===null?null:faults[fault];
  function choose(wire){
    if(wire!==current){
      say(wire===adjacent?'这个 S 针属于右后腿通道。找驱动板上标有 CH5 的那一列。':
        '再看针名。PWM 要找驱动板的 S，V+ 和 GND 分别找独立配电的正端和负端。');
      return;
    }
    setCount(count+1);show(count);say(wire.id+' 接好。');
  }
  function reset(){
    simulateFault(null);setCount(0);show(null);setPhase(0);setFault(null);identify(false);repair([]);say('');advance(0);
  }
  return <aside className="lesson-card lab-card practice" aria-label="CH5 虚拟接线实操"><div className="lesson-body">
    <h2>让右中腿动一下</h2><p>在模拟台架上，为右中腿通道 B 的 SG90 接好三根线。</p>
    <div className="practice-leads" aria-label="已接导线">{leads.map((wire,i)=><button key={wire.id} disabled={i>=count} aria-pressed={preview===i} onClick={()=>show(i)}>{i<count?'✓ ':''}{wire.paths[0][0].pin}</button>)}</div>
    {current && <fieldset className="practice-options"><legend>{count+1} / {leads.length}　{current.color}线接舵机 {current.paths[0][0].pin}，另一头插哪里？</legend>
      {[adjacent,leads[2],leads[0],leads[1]].map(w=><button key={w.id} onClick={()=>choose(w)}>{source(w)}</button>)}</fieldset>}
    {preview!==null && <Harness wire={leads[preview]} key={preview}/>}
    {!current && <><h3>测试 CH5</h3><p>ESP32 经 I²C 设置 PCA9685，CH5 的 S 针输出位置脉冲。左侧 Jumper 模型演示右中腿三关节配合；单只 SG90 只驱动一个轴。</p>
      <button className="experiment-action" disabled={!ready||!!scenario} onClick={()=>{const n=(phase+1)%8;setPhase(n);advance(n/8);say('步态已前进 ⅛ 周期。');}}>单步观察右中腿</button>
      <output>步态相位 {phase} / 8</output>
      {!scenario && <fieldset className="practice-options"><legend>模拟故障排查</legend>{faults.map((f,i)=><button key={f.cause} onClick={()=>{setFault(i);simulateFault(i);identify(false);say('');}}>{repaired.includes(i)?'✓ ':''}故障 {i+1}</button>)}</fieldset>}
      {scenario && <fieldset className="practice-options"><legend>故障 {fault+1} · 观察结果</legend><p>模拟器正在循环发送 CH5 测试指令。</p><p>{scenario.symptom}</p>
        {identified?<button onClick={()=>{repair([...new Set([...repaired,fault])]);setFault(null);simulateFault(null);say('故障已恢复，可以再次单步观察。');}}>{scenario.fix}</button>:
        faults.map((f,i)=><button key={f.cause} onClick={()=>{identify(i===fault);say(i===fault?scenario.detail:'这个原因与观察结果不符。比较哪条腿有响应，以及母线是否有电。');}}>{f.cause}</button>)}</fieldset>}
      {!scenario && <button className="lesson-link" onClick={walk}>去赛道看当前相位 →</button>}</>}
    <p className="lesson-feedback" role="status">{feedback||'选择一个端点。接对后可旋转三维接头核对线序。'}</p>
    <button onClick={reset}>重新练习</button>
  </div></aside>;
}
