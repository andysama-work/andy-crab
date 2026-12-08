import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { actuators, motionSample } from './motion-rig';
import hello from './motion-data/hello.json';
import bow from './motion-data/bow.json';
import paw from './motion-data/paw.json';
import salute from './motion-data/salute.json';

const clips = { hello, bow, paw, salute };
const actions = [
  ['home', '站立'],
  ['hello', '挥钳'],
  ['bow', '鞠躬'],
  ['paw', '伸钳'],
  ['salute', '敬礼'],
  ['joint', '单关节'],
];
const descriptions = {
  home: '橙色圆柱标出驱动轴。点击模型里的标记，或在下方选一个关节，试着转动它。',
  hello: '一侧前臂抬起并摆动。观察肩部与前臂的联动，四条腿支撑机身。',
  bow: '观察机身下俯、回正时，前臂与腿部关节如何一起改变角度。',
  paw: '机身先调整重心，一侧前臂向前伸出并停留，然后收回。',
  salute: '观察前臂抬起、钳腕调整朝向，再回到站立姿态。',
  joint: '拖动角度看高亮驱动轴转动。上游关节保持原位，下游部件随转轴一起转动。',
};

export function MotionPanel({ selectedJoint, onJoint, onPose, status }) {
  const [action, setAction] = useState('home');
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(.5);
  const [showJoints, setShowJoints] = useState(true);
  const [angle, setAngle] = useState(null);
  const selected = actuators.find(({ name }) => name === selectedJoint) ?? actuators[0];
  const clip = clips[action];
  const selectedAngle = action === 'joint' && angle?.id === selected.name ? angle.value : selected.preview;

  useEffect(() => {
    if (!playing || !clip || status[0] !== 'ready') return;
    let frame;
    let last = performance.now();
    function tick(now) {
      const dt = Math.min((now - last) / 1000, .1);
      last = now;
      setTime((value) => Math.min(clip.duration, value + dt * speed));
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, clip, speed, status]);
  useEffect(() => {
    if (clip && time >= clip.duration) setPlaying(false);
  }, [time, clip]);
  useEffect(() => {
    onPose({ clip, time, showJoints, jointId: selected.name, angle: selectedAngle });
  }, [onPose, clip, time, showJoints, selected, selectedAngle]);

  function choose(key) {
    setTime(0);
    setPlaying(Boolean(clips[key]));
    setAction(key);
    setAngle(null);
  }
  const phase = clip && (time < clip.intro ? '进入动作' : time >= clip.duration - clip.outro ? '回到站立' : '动作段');
  const degrees = (radians) => Math.round(radians * 180 / Math.PI);

  return <aside className="panel detail-panel motion-panel" aria-label="动作演示">
    <div className="panel-title"><Play size={17}/><h2>动作演示</h2></div>
    <div className="detail-body motion-body">
      <div className="motion-actions" role="group" aria-label="预设动作">
        {actions.map(([key, label]) => <button type="button" key={key} aria-pressed={action === key}
          onClick={() => choose(key)}>{label}</button>)}
      </div>
      <p className="motion-explainer">{descriptions[action]}</p>
      {clip && <div className="motion-playback">
        <div className="motion-controls">
          <button type="button" className="outline-button" disabled={status[0] !== 'ready'} onClick={() => {
            if (time >= clip.duration) setTime(0);
            setPlaying(!playing);
          }}>{playing ? <Pause size={15}/> : <Play size={15}/>} {playing ? '暂停' : '播放'}</button>
          <button type="button" className="icon-button" aria-label="回到动作起点" onClick={() => { setTime(0); setPlaying(false); }}><RotateCcw size={16}/></button>
          <select aria-label="播放速度" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
            <option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option>
          </select>
        </div>
        <label className="motion-phase" htmlFor="motion-time"><span>{phase}</span><span>{time.toFixed(1)} / {clip.duration.toFixed(1)} 秒</span></label>
        <input id="motion-time" aria-label="动作进度" type="range" min="0" max={clip.duration} step=".01" value={time}
          style={{ '--progress': (time / clip.duration * 100) + '%' }}
          onChange={(event) => { setPlaying(false); setTime(Number(event.target.value)); }}/>
      </div>}
      <section className="motion-joints">
        <label className="motion-toggle"><input type="checkbox" checked={showJoints} onChange={(event) => setShowJoints(event.target.checked)}/>
          显示舵机驱动轴</label>
        <label htmlFor="motion-joint" className="motion-field">关节</label>
        <select id="motion-joint" value={selected.name} onChange={(event) => {
          onJoint(event.target.value);
          setAngle(null);
        }}>{actuators.map(({ name, label }) => <option key={name} value={name}>{label}</option>)}</select>
        {clip && <p className="motion-angle">当前指令角度 <strong>{degrees(motionSample(clip, time)(selected.index + 6) * selected.sign)}°</strong></p>}
        {action === 'joint' && <div className="motion-angle">
          <label htmlFor="joint-angle">目标角度 <strong>{degrees(selectedAngle)}°</strong></label>
          <input id="joint-angle" type="range" min={selected.limits[0]} max={selected.limits[1]} step=".01"
            value={selectedAngle} style={{ '--progress': ((selectedAngle - selected.limits[0]) / (selected.limits[1] - selected.limits[0]) * 100) + '%' }}
            onChange={(event) => setAngle({ id: selected.name, value: Number(event.target.value) })}/>
          <span>{degrees(selected.limits[0])}° 至 {degrees(selected.limits[1])}°</span>
        </div>}
        <p className="motion-source">Andy Crab 的信号链为 ESP32 → PCA9685 → SG90 → 舵盘与连杆。橙色标记是 Jumper 的驱动轴示意，SG90 的实体安装位置和传动方案待定。</p>
      </section>
    </div>
  </aside>;
}
