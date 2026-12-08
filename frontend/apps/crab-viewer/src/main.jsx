import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';

import { Box, ChevronDown, CircleHelp, Crosshair, Focus, Hand, Layers3, Mouse, RotateCcw, Search, X, Cable, ScanLine, Link2 } from 'lucide-react';
import { categories, layers, layerDetails, parts, partsById, sources } from './parts';
import { assembly, procurementByPart, wiring } from './engineering';
import { lessonParts, stopDistance } from './lesson-meta';
import { connections, servoChannels } from './hardware-data';
import { readViewerLink, writeViewerLink } from './viewer-link';
import { useTouchHint } from './ui-hooks';
import './styles.css';

const WalkScene = lazy(() => import('./walk-scene').then((m) => ({ default: m.WalkScene })));
const HardwareView = lazy(() => import('./hardware-view').then((m) => ({ default: m.HardwareView })));
const MotionPanel = lazy(() => import('./motion-panel').then((m) => ({ default: m.MotionPanel })));
const AssemblyLab = lazy(() => import('./assembly-lab').then((m) => ({ default: m.AssemblyLab })));
const LessonNav = lazy(() => import('./lesson').then((m) => ({ default: m.LessonNav })));
const LessonInstrument = lazy(() => import('./lesson').then((m) => ({ default: m.LessonInstrument })));
const LessonPanel = lazy(() => import('./lesson').then((m) => ({ default: m.LessonPanel })));
const ChannelPractice = lazy(() => import('./channel-practice').then((m) => ({ default: m.ChannelPractice })));
const Harness = lazy(() => import('./harness').then((m) => ({ default: m.Harness })));

function PageFallback({ label = '正在加载模块…' }) {
  return <div className="page-fallback" role="status">{label}</div>;
}

const allCategories = Object.keys(categories);
const assembled = 0;
const halfExploded = 55;
const presets = [[assembled, '装配'], [halfExploded, '半分解'], [100, '完全分解']];
const viewOptions = [['iso', '等轴'], ['front', '正面'], ['top', '顶部']];
const internalLayers = new Set(['control', 'aux']);

function Dot({ category }) {
  return <span className="dot" style={{ '--part-color': categories[category][1] }} aria-hidden="true" />;
}

function PartsList({ filters, toggle, showAll, isolated, setIsolated, selected, select, visible, activeLayer, selectLayer }) {
  const [closed, setClosed] = useState(new Set());
  const [query, setQuery] = useState('');
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matching = parts.filter((part) => filters.has(part.category) && terms.every((term) =>
    `${part.name} ${part.id} ${part.model}`.toLocaleLowerCase().includes(term)));
  function toggleLayer(key) {
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  return <aside className="panel parts-panel" aria-label="零件列表">
    <div className="panel-title"><Layers3 size={17} /><h2>零件目录</h2><span className="count">{visible.size} / {parts.length}</span></div>
    <div className="filter-box">
      <label className="parts-search"><Search size={15} aria-hidden="true"/><input type="search" aria-label="搜索零件" placeholder="搜索零件或型号" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
      <div className="filter-title"><span>分类筛选</span><button type="button" onClick={() => { setQuery(''); showAll(); }}>显示全部</button></div>
      <div className="chips">{allCategories.map((key) =>
        <button key={key} type="button" aria-pressed={filters.has(key)} onClick={() => toggle(key)} className="chip">
          <Dot category={key}/>{categories[key][0]}
        </button>)}</div>
    </div>
    <div className="layer-list">
      {layers.map(([key, label], index) => {
        const group = matching.filter((part) => part.layer === key);
        if (!group.length) return null;
        const expanded = terms.length > 0 || !closed.has(key);
        return <section className="layer" key={key}>
          <div className="layer-title">
            <button type="button" className="layer-select" aria-pressed={activeLayer === key} onClick={() => selectLayer(key)}>
              <span className="layer-num">{String(index + 1).padStart(2, '0')}</span>
              <strong>{label}</strong><span className="layer-count">{group.length}</span>
            </button>
            {!terms.length && <button type="button" className="layer-toggle" aria-expanded={expanded} aria-label={(expanded ? '折叠' : '展开') + label}
              onClick={() => toggleLayer(key)}><ChevronDown size={14} className={expanded ? '' : 'closed'}/></button>}
          </div>
          {expanded && <ul>{group.map((part) =>
            <li key={part.id} className={selected === part.id ? 'active' : ''}>
              <button className="part-button" type="button" aria-pressed={selected === part.id} onClick={() => select(part.id)}>
                <Dot category={part.category}/><span>{part.name}</span>
              </button>
              <button className="isolate-button" type="button" aria-pressed={isolated === part.id} title={isolated === part.id ? '退出隔离' : '隔离查看'}
                aria-label={(isolated === part.id ? '退出隔离：' : '隔离查看：') + part.name}
                onClick={() => setIsolated(isolated === part.id ? null : part.id)}><Focus size={15}/></button>
            </li>)}</ul>}
        </section>;
      })}
      {!filters.size && <p className="list-empty">启用一个分类以查看零件。</p>}
      {filters.size > 0 && matching.length === 0 && <p className="list-empty" role="status">没有匹配的零件。</p>}
    </div>
  </aside>;
}

function Procurement({ partId }) {
  const entries = procurementByPart.get(partId);
  if (!entries) return null;
  return <section className="procurement">
    <h4>工程 BOM <span>R0.1</span></h4>
    <ul>{entries.map(({ id, name, quantity, model, status, alternative, risk, source }) =>
      <li key={id}>
        <div className="procurement-label"><strong>{name}</strong><span>{status}</span></div>
        <p>{model}</p>
        <p className="procurement-meta">{id} · 整机用量 {quantity}</p>
        {risk && <p>{risk}</p>}
        {alternative && alternative !== '无' && <p>替代条件：{alternative}</p>}
        {source.startsWith('https://') && <a href={source} target="_blank" rel="noreferrer">选型资料</a>}
      </li>)}</ul>
  </section>;
}

function ConnectionRows({ rows, activeWire, setActiveWire }) {
  return <ul className="connections">{rows.map((wire) => <li key={wire.id}>
    <button type="button" className="connection-id" aria-pressed={activeWire?.id === wire.id}
      onClick={() => setActiveWire(activeWire?.id === wire.id ? null : wire)}>
      <strong>{wire.net}</strong><span>{wire.id}</span>
    </button>
    <dl>
      <dt>起点</dt><dd>{wire.from}</dd>
      <dt>终点</dt><dd>{wire.to}</dd>
      <dt>电压</dt><dd>{wire.voltage}</dd>
      <dt>线材</dt><dd>{wire.color} · {wire.connector}</dd>
    </dl>
    {wire.note && <p>{wire.note}</p>}
  </li>)}</ul>;
}

function AssemblyGuide({ stepIndex, setStepIndex }) {
  const step = assembly.steps[stepIndex];
  return <div className="detail-body assembly-guide">
    <h3>装配步骤</h3>
    <p className="part-model">{assembly.revision} · {assembly.status}</p>
    <label className="assembly-step-select">选择步骤
      <select value={stepIndex} onChange={(event) => setStepIndex(Number(event.target.value))}>
        {assembly.steps.map((entry, index) =>
          <option key={entry.id} value={index}>{index + 1}. {entry.title}</option>)}
      </select>
    </label>
    <section aria-live="polite">
      <h4>{step.title}</h4><p>{step.instruction}</p>
      <h4>本步验收</h4><p>{step.check}</p>
      <h4>模型已高亮</h4>
      <ul>{step.parts.map((id) => <li key={id}>{partsById.get(id).name}</li>)}</ul>
    </section>
    <div className="assembly-navigation">
      <button type="button" className="outline-button" disabled={stepIndex === 0} onClick={() => setStepIndex(stepIndex - 1)}>上一步</button>
      <button type="button" className="outline-button" disabled={stepIndex === assembly.steps.length - 1} onClick={() => setStepIndex(stepIndex + 1)}>下一步</button>
    </div>
  </div>;
}

function Details({ channelKey, chooseChannel, selected, clear, isolated, isolate, mode, setMode, stepIndex, setStepIndex, activeWire, setActiveWire, openHardware }) {
  const [scope, setScope] = useState('selection');
  const [query, setQuery] = useState('');
  const ids = selected?.category ? [selected.id] : parts.filter((part) => part.layer === selected?.id).map((part) => part.id);
  const selectedWires = wiring.filter((wire) => wire.parts.some((id) => ids.includes(id)));
  const needle = query.trim().toLowerCase();
  const rows = (selected && scope === 'selection' ? selectedWires : wiring).filter((wire) =>
    (mode !== 'power' || wire.power) &&
    [wire.id, wire.net, wire.from, wire.to].some((field) => field.toLowerCase().includes(needle)));

  return <aside className="panel detail-panel" aria-label="零件详情">
    <div className="panel-title"><ScanLine size={17}/><h2>零件详情</h2>{selected && <button type="button" aria-label="清除选中" className="icon-button" onClick={clear}><X size={16}/></button>}</div>
    <div className="detail-modes" role="group" aria-label="工程资料视图">
      {[['detail', '零件'], ['wiring', '接线'], ['power', '供电'], ['assembly', '装配步骤']].map(([id, label]) =>
        <button type="button" key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}
    </div>
    {mode === 'assembly' ? <AssemblyGuide {...{stepIndex, setStepIndex}}/> : mode !== 'detail' ? <div className="detail-body">
      <h3>{mode === 'power' ? '供电与共地' : '接线矩阵'}</h3>
      <p className="part-model">R0.1 · 台架待验</p>
      {selected && <label className="connection-scope">
        <input type="checkbox" checked={scope === 'selection'} onChange={(event) => {
          setActiveWire(null);
          setScope(event.target.checked ? 'selection' : 'all');
        }}/>
        仅显示 {selected.name} 相关条目
      </label>}
      <input type="search" className="connection-search" aria-label="搜索接线记录" placeholder="查网名、编号或端点" value={query} onChange={(event) => {
        setActiveWire(null);
        setQuery(event.target.value);
      }}/>
      <p className="connection-count" aria-live="polite">{rows.length} 条记录</p>
      {activeWire && <p className="connection-highlight" aria-live="polite">
        {activeWire.parts.length
          ? '已高亮：' + activeWire.parts.map((id) => partsById.get(id).name).join('、') +
            (activeWire.route.length ? '。模型连线为端点示意。' : '。实际端点见记录。')
          : '该记录的端点无对应 3D 零件。'}
      </p>}
      {activeWire && <Suspense fallback={<p className="part-note">正在加载立体接线台…</p>}><Harness wire={connections.find(w => w.id === activeWire.id)}/></Suspense>}
      {activeWire && <button className="outline-button" onClick={() => openHardware(null, activeWire.id)}><Cable size={16}/>查看 {activeWire.id} 的立体接线</button>}
      {rows.length ? <ConnectionRows {...{rows, activeWire, setActiveWire}}/> : <p className="part-note">当前范围没有匹配的接线记录。</p>}
    </div> : selected ? <div className="detail-body" key={selected.id}>
      <div className="category-tag">{selected.category ? <><Dot category={selected.category}/>{categories[selected.category][0]}</> : '层级说明'}</div>
      <h3>{selected.name}</h3>
      <p className="part-model">{selected.model}</p>
      <p className="description">{selected.description}</p>
      {servoChannels.some(ch => ch.group === selected.id) && <section className="leg-inspection"><h4>台架舵机</h4>
        <div>{servoChannels.filter(ch => ch.group === selected.id).map(ch => <button key={ch.id} aria-pressed={channelKey === ch.id} onClick={() => chooseChannel(ch)}>SG90 · CH{ch.channel}</button>)}</div>
        <p>通道来自接线矩阵。舵机与 Jumper 各转轴的对应关系待试装确认。</p>
        {servoChannels.some(ch => ch.group === selected.id && ch.id === channelKey) && <button className="outline-button" onClick={() => openHardware('servo-' + channelKey)}>追踪所选舵机的三根线</button>}
      </section>}
      <Procurement partId={selected.id}/>
      <div className="wiring"><h4><Cable size={16}/>工程接线</h4>
        {selected.category && selectedWires.length > 0 && <button type="button" className="outline-button" onClick={() => openHardware(selected.id)}>
          <Box size={15}/>查看硬件与引脚图
        </button>}
        {selectedWires.length ? <button type="button" className="outline-button" onClick={() => {
          setQuery('');
          setScope('selection');
          setMode('wiring');
        }}>查看 {selectedWires.length} 条接线</button> : <p className="part-note">接线矩阵无该项的电气端点。</p>}
      </div>
      {selected.refs.length > 0 && <div className="references"><h4>硬件资料</h4>{selected.refs.map((ref) =>
        <a key={ref} href={sources[ref][1]} target="_blank" rel="noreferrer">{sources[ref][0]}</a>)}</div>}
      {selected.category && <button type="button" className="outline-button" onClick={() => isolate(isolated ? null : selected.id)}>
        <Focus size={15}/>{isolated ? '退出隔离' : '隔离此零件'}
      </button>}
    </div> : <div className="empty-details">
      <div className="empty-icon"><Crosshair size={31} strokeWidth={1.3}/></div>
      <h3>选择一个零件</h3><p>点击 3D 模型或左侧目录项，查看硬件型号、用途与接线逻辑。</p>
    </div>}
    <div className="detail-footer"><CircleHelp size={15}/><span>R0.1 设计基线，台架实测待完成。</span></div>
  </aside>;
}

function ShareView() {
  const [message, setMessage] = useState('');
  const [fallback, setFallback] = useState('');
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 2200);
    return () => clearTimeout(timer);
  }, [message]);
  async function copy() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setMessage('已复制链接');
    } catch {
      setFallback(url);
    }
  }
  return <div className="share-view"><button type="button" onClick={copy} aria-label="复制当前视图链接"><Link2 size={16}/><span aria-live="polite">{message || '复制链接'}</span></button>
    {fallback && <label>当前视图链接<input aria-label="当前视图链接" readOnly value={fallback} autoFocus onFocus={e => e.target.select()}/><button onClick={() => setFallback('')}>关闭</button></label>}</div>;
}

function linkedExplosion(params, part) {
  const value = params.get('explode');
  return value !== null && /^\d{1,3}$/.test(value) ? Math.min(100, Number(value)) : part ? 100 : assembled;
}
function App() {
  const [entry, setEntry] = useState(readViewerLink);
  const initialPart = partsById.has(entry.params.get('part')) ? entry.params.get('part') : null;
  const initialServo = servoChannels.find(ch => ch.group === initialPart && String(ch.channel) === entry.params.get('ch'));
  const [explosion, setExplosion] = useState(() => linkedExplosion(entry.params, initialPart));
  const [filters, setFilters] = useState(new Set(allCategories));
  const [selected, setSelected] = useState(initialPart);
  const [activeLayer, setActiveLayer] = useState(null);
  const [isolated, setIsolated] = useState(entry.params.has('solo') ? initialPart : null);
  const [status, setStatus] = useState(['loading', '']);
  const [view, setView] = useState('iso');
  const [revision, reload] = useState(0);
  const [detailMode, setDetailMode] = useState('detail');
  const [stepIndex, setStepIndex] = useState(0);
  const [activeWire, setActiveWire] = useState(null);
  const [mode, applyMode] = useState(entry.mode);
  const [hardwareStart, setHardwareStart] = useState(entry.params.get('device'));
  const [channelKey,setChannelKey] = useState(initialServo?.id ?? null);
  function setMode(next) {
    if (mode === next) return;
    writeViewerLink(next, {}, true);
    setEntry(readViewerLink());
    applyMode(next);
  }
  useEffect(() => {
    function restore() {
      const link = readViewerLink();
      setEntry(link);
      applyMode(link.mode);
      if (link.mode === 'hardware') setHardwareStart(link.params.get('device'));
      if (link.mode === 'structure') {
        const part = partsById.has(link.params.get('part')) ? link.params.get('part') : null;
        const servo = servoChannels.find(ch => ch.group === part && String(ch.channel) === link.params.get('ch'));
        setSelected(part); setChannelKey(servo?.id ?? null);
        setIsolated(link.params.has('solo') ? part : null);
        setExplosion(linkedExplosion(link.params, part)); setShowServos(true); setFilters(new Set(allCategories));
        setActiveLayer(null); setActiveWire(null); setDetailMode('detail');
      }
    }
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, []);
  useEffect(() => {
    if (mode !== 'structure') return;
    const servo = servoChannels.find(ch => ch.id === channelKey && ch.group === selected);
    writeViewerLink(mode, { part:selected, ch:servo?.channel, solo:isolated === selected && selected ? 1 : null, explode:explosion });
  }, [mode, selected, channelKey, isolated, explosion]);
  const [showServos, setShowServos] = useState(true);
  const [joint, setJoint] = useState();
  const [motionStatus, setMotionStatus] = useState(['loading', '']);
  const motionMode = mode === 'motion';
  const hardwareMode = mode === 'hardware';
  const learning = mode === 'learn';
  const walking = mode === 'walk';
  const guiding = mode === 'guide';
  const touchHint = useTouchHint();
  const [lesson, go] = useState(0);
  useEffect(()=>{if(learning && lesson===4){viewport.current?.setLessonPhase(0);viewport.current?.setPracticeFault(null);}},[learning,lesson]);
  const [side, setSide] = useState('left');
  const [distance, setDistance] = useState(36);
  const [powered, setPowered] = useState(true);
  const [running, setRunning] = useState(false);
  const [answer, setAnswer] = useState(null);
  const probe = 'sensor_ultrasonic_' + (side === 'left' ? 'l' : 'r');
  const subject = lesson === 0 ? probe : lessonParts[lesson];
  function restartLesson() {
    go(0); setSide('left'); setDistance(36); setPowered(true); setRunning(false); setAnswer(null);
    viewport.current?.setView('iso');
  }
  const mount = useRef(null);
  const viewport = useRef(null);
  const viewportStateRef = useRef(null);
  const motionFlagRef = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const walkSession = useRef({playing:true,speed:1,view:'follow',distance:0,footCode:'RM'});
  const enterTrack = () => {
            walkSession.current.footCode='RM';walkSession.current.playing=false;
            walkSession.current.distance=viewport.current?.getLessonDistance()??0;
            setMode('walk');
          };
  const latestMotion = useRef(null);
  const setPose = useCallback((pose) => {
    latestMotion.current = pose;
    viewport.current?.setMotionPose(pose);
  }, []);
  const highlighted = detailMode === 'assembly' ? new Set(assembly.steps[stepIndex].parts) :
    activeWire?.parts.length ? new Set(activeWire.parts) : null;
  const visible = new Set(parts.filter((part) => highlighted?.has(part.id) ||
    (filters.has(part.category) && (!isolated || isolated === part.id))).map((part) => part.id));
  const nextViewportState = learning ? {
    selected: lesson ? subject : null, visible: new Set(parts.filter(p => lesson || p.id !== 'battery').map(p => p.id)),
    explosion: [0, 72, 70, 70, 70][lesson], showServos: lesson >= 2,
    lesson: { step: lesson, side, distance, subject, powered, moving: lesson === 2 ? running && distance > stopDistance : lesson === 3 && powered },
    route: lesson === 1 ? [probe, subject] : lesson >= 2 ? ['board_pca9685', subject] : null,
  } : { selected, channelKey, visible, explosion, isolated: motionMode ? null : isolated, highlighted,
    route: activeWire?.route, showServos: !motionMode && showServos };
  viewportStateRef.current = nextViewportState;
  motionFlagRef.current = motionMode || (learning && lesson >= 2);

  useEffect(() => {
    if (hardwareMode || walking || guiding) return;
    let cancelled = false;
    setStatus(['loading', '']);
    import('./viewport').then(({ createViewport }) => {
      if (cancelled || !mount.current) return;
      try {
        const vp = createViewport(mount.current, (id, servoId) => {
          setChannelKey(servoId ?? null);
          setActiveWire(null);
          setActiveLayer(null);
          setSelected(id);
          if (id) setDetailMode('detail');
        }, (state, message) => setStatus([state, message]), (id) => {
          if (id) setJoint(id);
        }, (state, message) => setMotionStatus([state, message]), (nextSide, cm) => { setSide(nextSide); setDistance(cm); });
        viewport.current = vp;
        if (viewportStateRef.current) vp.update(viewportStateRef.current);
        vp.setMotionMode(motionFlagRef.current);
        if (motionFlagRef.current && latestMotion.current) vp.setMotionPose(latestMotion.current);
        if (viewRef.current) vp.setView(viewRef.current);
      } catch {
        setStatus(['error', '无法启动 3D 渲染。请确认浏览器支持 WebGL 2。']);
      }
    }).catch(() => {
      if (!cancelled) setStatus(['error', '无法启动 3D 渲染。请确认浏览器支持 WebGL 2。']);
    });
    return () => { cancelled = true; viewport.current?.dispose(); viewport.current = null; };
  }, [hardwareMode, walking, guiding, revision]);

  useEffect(() => {
    viewport.current?.update(viewportStateRef.current);
  });
  useEffect(() => {
    viewport.current?.setMotionMode(motionMode || (learning && lesson >= 2));
    if (motionMode && latestMotion.current) viewport.current?.setMotionPose(latestMotion.current);
  }, [hardwareMode, walking, guiding, learning, lesson, motionMode, revision]);
  useEffect(() => {
    if ((selected || activeLayer) && matchMedia('(max-width: 620px)').matches) {
      document.querySelector('.detail-panel')?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected, activeLayer]);
  useEffect(() => {
    function escape(event) {
      if (event.key === 'Escape') { setSelected(null); setIsolated(null); setActiveLayer(null); setActiveWire(null); }
    }
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, []);

  function toggle(category) {
    const next = new Set(filters);
    if (next.has(category)) {
      next.delete(category);
      if (partsById.get(selected)?.category === category) {
        setSelected(null);
        setActiveWire(null);
      }
      if (partsById.get(isolated)?.category === category) setIsolated(null);
    } else next.add(category);
    setFilters(next);
  }
  function select(id) {
    setChannelKey(null);
    setActiveWire(null);
    setDetailMode('detail');
    if (isolated && isolated !== id) setIsolated(null);
    setActiveLayer(null);
    setSelected(id);
    if (internalLayers.has(partsById.get(id).layer)) revealInterior();
  }
  function isolate(id) {
    setActiveWire(null);
    setIsolated(id);
    if (id) { setDetailMode('detail'); setActiveLayer(null); setSelected(id); }
  }
  function selectLayer(key) {
    setActiveWire(null);
    setDetailMode('detail');
    setSelected(null);
    setIsolated(null);
    setActiveLayer(key);
    if (internalLayers.has(key)) revealInterior();
  }
  function revealInterior() {
    setExplosion((value) => value || halfExploded);
  }
  function setCamera(next) {
    setView(next);
    viewport.current?.setView(next);
  }
  function reset() {
    setMode('structure');
    setJoint(undefined);
    setShowServos(true);
    latestMotion.current = null;
    setActiveWire(null);
    setDetailMode('detail');
    setStepIndex(0);
    setSelected(null);
    setActiveLayer(null);
    setIsolated(null);
    setFilters(new Set(allCategories));
    setExplosion(assembled);
    setView('iso');
    viewport.current?.update({ selected: null, isolated: null, explosion: assembled, visible: new Set(partsById.keys()) });
    viewport.current?.setView('iso');
  }
  function switchDetailMode(mode) {
    setActiveWire(null);
    if (mode === 'assembly') {
      setSelected(null);
      setActiveLayer(null);
      setIsolated(null);
      revealInterior();
    }
    setDetailMode(mode);
  }
  function selectWire(wire) {
    if (wire?.parts.length) {
      setIsolated(null);
      revealInterior();
    }
    setActiveWire(wire);
  }
  function openHardware(id, wireId) {
    if (wireId) {
      writeViewerLink('hardware', {circuit:'all',wire:wireId}, true);
      setEntry(readViewerLink()); setHardwareStart(null); applyMode('hardware'); return;
    }
    setHardwareStart(id);
    setMode('hardware');
  }
  function locateHardware(id, servo, key = null) {
    setChannelKey(key);
    setMode('structure');
    setFilters(new Set(allCategories));
    setIsolated(null);
    setActiveLayer(null);
    setActiveWire(null);
    setDetailMode('detail');
    setSelected(id);
    setShowServos(servo);
    setExplosion(100);
    setView('iso');
  }
  const detail = selected ? partsById.get(selected) : activeLayer ? {
    ...layerDetails[activeLayer], id: activeLayer, name: layers.find(([key]) => key === activeLayer)[1],
  } : null;

  return <div className="app">
    <header className="masthead">
      <div className="brand"><div className="brand-icon" aria-hidden="true"><i/></div><strong>ANDY CRAB</strong></div>
      <div className="header-actions">
        <div className="display-modes" role="group" aria-label="展示模式">
          <button type="button" aria-pressed={walking} onClick={() => setMode('walk')}>场景行走</button>
          <button type="button" aria-pressed={learning} onClick={() => setMode('learn')}>互动入门</button>
          <button type="button" aria-pressed={mode === 'structure'} onClick={() => setMode('structure')}>结构拆解</button>
          <button type="button" aria-pressed={guiding} onClick={() => setMode('guide')}>逐根接线</button>
          <button type="button" aria-pressed={hardwareMode} onClick={() => openHardware(selected)}>硬件与接线</button>
          <button type="button" aria-pressed={motionMode} onClick={() => {
            setView('iso');
            viewport.current?.setView('iso');
            setMode('motion');
          }}>舵机与动作</button>
        </div>
        {(hardwareMode || mode === 'structure') && <ShareView/>}
        {!walking && !guiding && <button className="reset-button" type="button" onClick={learning ? restartLesson : reset}><RotateCcw size={15}/>重置视图</button>}
      </div>
    </header>
    <a className="reset-button" href="#robot/andy-crab/structure-explorer">← 返回数字孪生说明书</a>
    <main>{guiding ? <Suspense fallback={<PageFallback label="正在加载逐根接线工作台…"/>}><AssemblyLab/></Suspense> : walking ? <Suspense fallback={<PageFallback label="正在加载公园赛道…"/>}><WalkScene saved={walkSession} onInspect={id => locateHardware(id,true)}/></Suspense> : <>
      <div className="intro"><div><p className="eyebrow">{learning ? '互动入门　/　传感与控制' : hardwareMode ? 'R0.1 台架 · 待实测' : motionMode ? '运动与关节' : '结构与装配'}</p>
        <h1>{learning ? '给机械螃蟹做一次避障测试' : hardwareMode ? '硬件与接线图' : motionMode ? '机械螃蟹怎么动' : '机械螃蟹拆解手册'}</h1>
        <p className="intro-copy">{learning ? '移动一个障碍物，追踪从回声到腿部动作的全过程。' : hardwareMode ? '选择器件查看外观，选择接线查看两端引脚、电平和供电支路。' :
          motionMode ? '先回放一个动作，再选单关节检查驱动轴与下游连杆。' : '拖动爆炸强度查看内部结构，点选零件核对型号与接线。'}</p></div>
        {learning ? null : hardwareMode ? <div className="summary"><span><strong>{wiring.length}</strong> 条接线记录</span></div> :
          motionMode ? <div className="summary"><span><strong>22</strong> 个 Jumper 驱动轴</span></div> : <div className="summary"><span><strong>{parts.length}</strong> 个零件</span><span><strong>{layers.length}</strong> 个层级</span></div>}
      </div>
      {learning && <Suspense fallback={<PageFallback label="正在加载实验步骤…"/>}><LessonNav step={lesson} go={go}/></Suspense>}
      {hardwareMode ? <Suspense fallback={<PageFallback label="正在加载硬件与接线图…"/>}><HardwareView key={entry.params.toString()} entry={entry.params} start={hardwareStart} locate={locateHardware}/></Suspense> : <div className="workspace" data-motion={motionMode} data-learning={learning}>
        {!learning && !motionMode && <PartsList {...{ filters, toggle, selected, select, isolated, visible, activeLayer, selectLayer }} setIsolated={isolate} showAll={() => { setFilters(new Set(allCategories)); setIsolated(null); }}/>}
        <section className="panel viewer-panel" aria-label={motionMode ? 'Jumper 关节模型' : '爆炸视图'}>
          <div className="panel-title"><Box size={17}/><h2>{learning ? ['探头与障碍物', '主控判断', '右中腿驱动', '独立供电测试', '右中腿单步观察'][lesson] : motionMode ? 'Jumper 关节模型' : explosion ? '爆炸视图' : '装配视图'}</h2><div className="views" aria-label="预设视角">
            {viewOptions.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setCamera(id)}>{label}</button>)}
          </div></div>
          <div className="stage" data-exploded={!motionMode && explosion > 0}>
            <div className="canvas-mount" ref={mount}/>
            {!learning && !motionMode && isolated && <button type="button" className="isolation-pill" onClick={() => isolate(null)}><Focus size={15}/>{partsById.get(isolated).name}<X size={14}/></button>}
            {((motionMode || (learning && lesson>=2)) ? motionStatus : status)[0] === 'loading' && <div className="stage-message" role="status">{motionMode ? '正在加载 Jumper 关节模型…' : '正在加载 GLB 模型…'}</div>}
            {!learning && !motionMode && status[0] === 'ready' && visible.size === 0 && <div className="stage-message" role="status">没有可见零件。请在目录中启用分类。</div>}
            {((motionMode || (learning && lesson>=2)) ? motionStatus : status)[0] === 'error' && <div className="stage-message" role="alert"><strong>模型加载失败</strong><p>{((motionMode || (learning && lesson>=2)) ? motionStatus : status)[1]}</p><button className="outline-button" type="button" onClick={() => { setStatus(['loading', '']); reload(revision + 1); }}>重新加载</button></div>}
            {!learning && !motionMode && explosion > 0 && showServos && <p className="servo-layout-note">蓝色 SG90 为台架分组示意，安装位待定</p>}
            <p className="orbit-hint">{touchHint ? <Hand size={14}/> : <Mouse size={14}/>}{touchHint ? '单指旋转 · 双指缩放' : '拖拽旋转 · 滚轮缩放'}</p>
          </div>
          {learning && lesson<4 && <Suspense fallback={null}><LessonInstrument step={lesson} {...{side,distance,powered,running}}/></Suspense>}
          {!learning && !motionMode && <div className="slider-box">
            <div className="slider-title"><label htmlFor="explosion"><Layers3 size={16}/>爆炸强度</label><output htmlFor="explosion">{explosion}%</output></div>
            <input id="explosion" type="range" min="0" max="100" value={explosion} style={{ '--progress': explosion + '%' }} onChange={(event) => setExplosion(Number(event.target.value))}/>
            <div className="presets" aria-label="爆炸强度预设">{presets.map(([value, label]) =>
              <button key={value} type="button" aria-pressed={explosion === value} onClick={() => setExplosion(value)}>{label}</button>)}</div>
            <button className="hw-show-servos" type="button" aria-pressed={showServos && explosion > 0} onClick={() => {
              if (!showServos || !explosion) { setExplosion(100); setIsolated(null); setFilters(new Set(allCategories)); setShowServos(true); }
              else setShowServos(false);
            }}><Box size={14}/>{showServos && explosion > 0 ? '隐藏 SG90 舵机示意' : '显示 SG90 舵机示意'}</button>
          </div>}
        </section>
        {learning && lesson===4 ? <Suspense fallback={<PageFallback label="正在加载 CH5 接线实操…"/>}><ChannelPractice simulateFault={value=>viewport.current?.setPracticeFault(value)} walk={enterTrack} ready={motionStatus[0]==='ready'} advance={fraction=>viewport.current?.setLessonPhase(fraction)}/></Suspense> : learning ? <Suspense fallback={<PageFallback label="正在加载互动课程…"/>}><LessonPanel step={lesson} {...{ go, side, setSide, distance, setDistance, powered, setPowered, running, setRunning, answer, setAnswer }}
          walk={enterTrack} inspect={() => openHardware(lesson === 3 ? 'battery' : subject)}/></Suspense> : motionMode ? <Suspense fallback={<PageFallback label="正在加载动作控制面板…"/>}><MotionPanel selectedJoint={joint} onJoint={setJoint} onPose={setPose} status={motionStatus}/></Suspense> :
        <Details channelKey={channelKey} chooseChannel={ch => { setChannelKey(ch.id); setShowServos(true); setExplosion(100); setIsolated(ch.group); }} selected={detail} clear={() => { setSelected(null); setActiveLayer(null); setActiveWire(null); }} isolated={isolated} isolate={isolate}
          mode={detailMode} setMode={switchDetailMode} stepIndex={stepIndex} setStepIndex={setStepIndex}
          activeWire={activeWire} setActiveWire={selectWire} openHardware={openHardware}/>}
      </div>}
    </>}</main>
  </div>;
}

export default App;
