import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowRight, Box, Cable, ChevronDown, CircuitBoard, Crosshair, ExternalLink, Plug, Search, X } from 'lucide-react';
import { pinMap } from './engineering';
import { circuits, connections, devices, servoChannels, signalPairs, wireColor } from './hardware-data';
import { writeViewerLink } from './viewer-link';
import { useMediaQuery } from './ui-hooks';

const Harness = lazy(() => import('./harness').then((m) => ({ default: m.Harness })));
const HardwareModel = lazy(() => import('./hardware-model').then((m) => ({ default: m.HardwareModel })));

const renders = Object.fromEntries(Object.entries(import.meta.glob(
  '../../../../models/mechanical-crab/references/electronics/previews/*.png',
  { eager: true, import: 'default', query: '?url' },
)).map(([path, url]) => [path.split('/').at(-1).replace('.png', ''), url]));
const wireById = new Map(connections.map((row) => [row.id, row]));
const wireTitle = (wire) => wire.net === 'GND' ? 'GND' : wire.net.replaceAll('_', ' ');
const voltageClass = (wire) => wire.net === 'GND' ? 'ground' : wire.power ? 'power' : 'signal';

const sensorGroups = [
  { id: 'sonarL', label: '左超声测距', ids: new Set(['W003', 'W053', 'W054', 'W004']) },
  { id: 'sonarR', label: '右超声测距', ids: new Set(['W005', 'W055', 'W056', 'W006']) },
  { id: 'led', label: 'RGB 灯带', ids: new Set(['W007', 'W057']) },
  { id: 'aux', label: '供电与去耦', ids: new Set(['W048', 'W049', 'W051', 'W052', 'W058', 'W059', 'W060', 'W061', 'W062']) },
];
const allCircuitOrder = ['control', 'servos', 'sensors', 'power'];

function DeviceArt({ device, back = false, className = '' }) {
  if (!device.model) return <div className={'hw-device-symbol ' + className} aria-hidden="true"><Plug size={26}/></div>;
  return <img className={'hw-device-art ' + className} src={renders[back ? 'mcu_back' : device.model]} alt="" draggable="false"/>;
}

function Endpoint({ end, choose }) {
  if (end.via) return <div className="hw-endpoint hw-inline"><Cable size={16}/><strong>{end.via}</strong></div>;
  const device = devices[end.key];
  return <button type="button" className="hw-endpoint" onClick={() => choose(end.key)}>
    <DeviceArt device={device}/>
    <span><strong>{device.title}</strong><small>{end.pin}</small></span>
  </button>;
}

function Trace({ wire, choose }) {
  if (!wire) return <div className="hw-trace-empty"><Cable size={30}/><p>选择一条接线记录查看端点。</p></div>;
  const bidirectional = wire.net === 'I2C_SDA';
  return <div className="hw-trace" data-branches={wire.paths.length > 1} data-straight={wire.paths.length === 1 && wire.paths[0].length === 1}
    style={{ '--wire-color': wireColor(wire) }}>
    <div className="hw-trace-source"><Endpoint end={wire.fromPin} choose={choose}/></div>
    <div className="hw-trace-paths">
      {wire.paths.map((path, i) => <div className="hw-trace-path" key={i}>
        {path.map((end, index) => <div className="hw-trace-leg" key={end.pin ?? end.via}>
          <div className="hw-trace-line" data-direction={bidirectional ? 'both' : wire.power ? 'none' : 'forward'}>
            {bidirectional ? <ArrowLeftRight size={13}/> : !wire.power && <><ArrowRight className="hw-arrow-wide" size={14}/><ArrowDown className="hw-arrow-narrow" size={14}/></>}
            {index === 0 && <span>{wire.voltage}</span>}
          </div>
          <Endpoint end={end} choose={choose}/>
        </div>)}
      </div>)}
    </div>
  </div>;
}

function Chain({ ids, onPick, selected }) {
  return <div className="hw-chain">
    {ids.map((id) => {
      const wire = wireById.get(id);
      return <button key={id} type="button" aria-pressed={selected === id} onClick={() => onPick(id)}>
        <strong>{wire.fromPin.pin}</strong><ArrowRight size={13}/><strong>{wire.paths[0].at(-1).pin}</strong>
        <span>{wire.voltage}</span>
      </button>;
    })}
  </div>;
}

function TerminalList({ ends, selected, selectWire }) {
  return <div className="hw-terminal-list" aria-label="已接引脚">
    {[...ends].map(([pin, ids]) => <div className="hw-terminal" key={pin}><strong>{pin}</strong>
      <div>{ids.map((id) => <button key={id} type="button" aria-pressed={selected === id} onClick={() => selectWire(id)}>{id}</button>)}</div>
    </div>)}
  </div>;
}

function DeviceDetails({ deviceKey, onClose, locate, selectWire, selected, visibleRows, isMobile }) {
  const [back, setBack] = useState(false);
  const [rotation, setRotation] = useState(false);
  const device = devices[deviceKey];
  const pins = deviceKey === 'mcu' || deviceKey === 'pca' ?
    pinMap.filter((pin) => pin.controller === (deviceKey === 'mcu' ? 'MCU' : 'PCA')) : [];
  const ends = new Map();
  for (const wire of visibleRows) {
    for (const node of [wire.fromPin, ...wire.paths.flat()]) {
      if (node.key !== deviceKey) continue;
      const rows = ends.get(node.pin) ?? [];
      if (!rows.includes(wire.id)) rows.push(wire.id);
      ends.set(node.pin, rows);
    }
  }

  return <section className="panel hw-inspector" aria-label="硬件详情">
    <div className="panel-title"><CircuitBoard size={17}/><h2>{device.title}</h2>
      <button className="icon-button hw-close" type="button" onClick={onClose} aria-label="关闭硬件详情"><X size={16}/></button>
    </div>
    <div className="hw-inspector-body">
      <p className="hw-device-sub">{device.sub}</p>
      <div className="hw-art-large">
        {rotation ? <Suspense fallback={<p role="status">正在加载 3D 模型…</p>}><HardwareModel key={device.model} model={device.model}/></Suspense> : <DeviceArt device={device} back={back}/>}
      </div>
      <div className="hw-inspector-actions">
        {deviceKey === 'mcu' && !rotation && <button type="button" className="outline-button" onClick={() => setBack(!back)}>{back ? '查看屏幕面' : '查看 ESP32 芯片面'}</button>}
        {device.model && <button className="outline-button" type="button" aria-pressed={rotation} onClick={() => setRotation(!rotation)}><Box size={14}/>{rotation ? '返回示意图' : '旋转 3D 模型'}</button>}
        {device.part && <button type="button" className="outline-button" onClick={() => locate(device.part, device.model === 'servo', deviceKey.startsWith('servo-') ? deviceKey.slice(6) : null)}><Crosshair size={14}/>{device.model === 'servo' ? '定位对应钳腿' : '在整机中定位'}</button>}
      </div>
      <p className="hw-small">外观模型为识别示意。下列引脚按电气连接展示。</p>
      {ends.size > 0 && (isMobile && ends.size > 4
        ? <details className="hw-pin-table"><summary>已连接引脚与导线（{ends.size} 脚）</summary><TerminalList ends={ends} selected={selected} selectWire={selectWire}/></details>
        : <TerminalList ends={ends} selected={selected} selectWire={selectWire}/>)}
      {pins.length > 0 && <details className="hw-pin-table"><summary>{deviceKey === 'mcu' ? 'GPIO 与屏幕保留引脚' : 'PWM 使用与预留通道'}</summary>
        <table><thead><tr><th>引脚</th><th>功能与状态</th></tr></thead><tbody>
          {pins.map((pin) => <tr key={pin.id}><th scope="row">{pin.pin}</th><td>{pin.function}<small>{pin.status}</small></td></tr>)}
        </tbody></table>
        <a href={deviceKey === 'mcu' ? 'https://wiki.lilygo.cc/products/t-display-series/t-display-s3/' :
          'https://learn.adafruit.com/16-channel-pwm-servo-driver/pinouts'}
          target="_blank" rel="noreferrer">制造商引脚资料 <ExternalLink size={12}/></a>
      </details>}
      {device.bom && <div className="hw-bom"><span>{device.bom.status}</span><p>{device.bom.model}</p>
        {device.bom.source.startsWith('https://') && <a href={device.bom.source} target="_blank" rel="noreferrer">器件资料 <ExternalLink size={12}/></a>}
      </div>}
      {deviceKey === 'pca' && <p className="hw-small hw-caution">台架方案中，PCA9685 的 VCC 接 3.3 V，V+ 端子和 V+ 排针留空。</p>}
    </div>
  </section>;
}

function getSearchText(wire) {
  return [wire.id, wire.net, wire.from, wire.to, wire.voltage, wire.color,
    ...[...wire.devices].flatMap((key) => [devices[key].title, devices[key].sub])].join(' ').toLowerCase();
}

function WireRowButton({ wire, active, onPick }) {
  return <li>
    <button type="button" aria-pressed={active?.id === wire.id} onClick={() => onPick(wire.id)}>
      <span className="hw-wire-dot" style={{ background: wireColor(wire) }}/>
      <span className="hw-wire-id">{wire.id}</span><span>{wire.from} <b>→</b> {wire.to}</span><span className="hw-list-voltage">{wire.voltage}</span>
    </button>
  </li>;
}

export function HardwareView({ entry, start, locate }) {
  const isMobile = useMediaQuery('(max-width: 760px)');
  const fromPart = Object.hasOwn(devices, start) ? start : Object.keys(devices).find((id) => devices[id].part === start);
  const startCircuit = Object.hasOwn(circuits, entry.get('circuit')) ? entry.get('circuit') : devices[fromPart]?.model === 'servo' ? 'servos' :
    ['sonarL', 'sonarR', 'led'].includes(fromPart) ? 'sensors' :
      ['sys', 'servoCap'].includes(fromPart) ? 'power' : 'control';
  const [circuit, setCircuit] = useState(startCircuit);
  const [device, setDevice] = useState(fromPart || 'mcu');
  const initialWire = wireById.get(entry.get('wire'));
  const wireServo = initialWire ? servoChannels.find((ch) => initialWire.devices.has('servo-' + ch.id)) : null;
  const [servo, setServo] = useState(servoChannels.find(ch => String(ch.channel) === entry.get('ch'))?.id ?? wireServo?.id ?? servoChannels.find(ch => 'servo-' + ch.id === fromPart)?.id ?? servoChannels[0].id);
  const [selection, setSelection] = useState(() => {
    if (initialWire && circuits[startCircuit].includes(initialWire)) return initialWire.id;
    const ch = servoChannels.find(item => 'servo-' + item.id === fromPart);
    return ch?.wire ?? connections.find(w => circuits[startCircuit].includes(w) && w.devices.has(fromPart))?.id ?? circuits[startCircuit].first;
  });
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(() => {
    if (Object.hasOwn(devices, entry.get('filter'))) return entry.get('filter');
    if (!entry.has('wire') && fromPart?.startsWith('servo-')) return fromPart;
    if (startCircuit === 'servos' && !entry.has('wire')) return 'servo-' + (servoChannels.find(ch => String(ch.channel) === entry.get('ch'))?.id ?? servoChannels[0].id);
    return null;
  });
  const [sensorGroup, setSensorGroup] = useState(() => {
    const wireId = entry.get('wire');
    if (wireId) return sensorGroups.find((g) => g.ids.has(wireId))?.id ?? 'all';
    if (['sonarL', 'sonarR', 'led'].includes(fromPart)) return fromPart;
    return isMobile ? 'sonarL' : 'all';
  });
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const traceTitle = useRef(null);
  const scope = circuits[circuit];
  const selectedServo = servoChannels.find(({ id }) => id === servo);
  const circuitRows = connections.filter(scope.includes);
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const activeSensorGroup = circuit === 'sensors' && !terms.length && !filter && sensorGroup !== 'all'
    ? sensorGroups.find((g) => g.id === sensorGroup)
    : null;
  const filtered = circuitRows.filter((wire) =>
    (!filter || wire.devices.has(filter)) &&
    (!activeSensorGroup || activeSensorGroup.ids.has(wire.id)) &&
    terms.every((term) => getSearchText(wire).includes(term)));
  const active = filtered.find(({ id }) => id === selection) ?? filtered[0];
  const companion = active && signalPairs.find(([, ids]) => ids.includes(active.id));
  const deviceRows = device ? connections.filter((wire) => wire.devices.has(device)) : [];
  const showDeviceStrip = !isMobile || devicesOpen;
  const showWireList = !isMobile || listOpen || terms.length > 0;

  useEffect(() => {
    writeViewerLink('hardware', { circuit, device, filter, wire: active?.id, ch: circuit === 'servos' ? selectedServo.channel : null });
  }, [circuit, device, filter, active?.id, selectedServo]);

  function chooseCircuit(key) {
    setCircuit(key);
    setSearch('');
    setListOpen(false);
    if (key === 'servos') {
      setFilter('servo-' + servo);
      setSelection(selectedServo.wire);
      setDevice('servo-' + servo);
      return;
    }
    if (key === 'sensors') {
      const nextGroup = isMobile ? 'sonarL' : 'all';
      setSensorGroup(nextGroup);
      setFilter(null);
      setSelection(nextGroup === 'sonarL' ? 'W003' : circuits[key].first);
      setDevice(nextGroup === 'sonarL' ? 'sonarL' : circuits[key].parts[0]);
      return;
    }
    setSelection(circuits[key].first);
    setFilter(null);
    setDevice(circuits[key].parts[0]);
  }

  function pickSensorGroup(groupId) {
    setSensorGroup(groupId);
    setFilter(null);
    setSearch('');
    const group = sensorGroups.find((g) => g.id === groupId);
    if (group) {
      const firstWire = connections.find((w) => group.ids.has(w.id));
      if (firstWire) setSelection(firstWire.id);
      if (['sonarL', 'sonarR', 'led'].includes(groupId)) setDevice(groupId);
    }
  }

  function showWire(id, focus = false) {
    const row = wireById.get(id);
    if (!scope.includes(row)) setCircuit('all');
    if (circuit === 'sensors') setSensorGroup(sensorGroups.find((g) => g.ids.has(id))?.id ?? 'all');
    setSelection(id);
    setSearch('');
    setFilter(null);
    const hit = servoChannels.find((channel) => row.devices.has('servo-' + channel.id));
    if (hit) setServo(hit.id);
    if (focus && isMobile) traceTitle.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function selectServo(id) {
    const value = servoChannels.find((channel) => channel.id === id);
    setServo(id);
    setDevice('servo-' + id);
    setFilter('servo-' + id);
    setSearch('');
    setSelection(value.wire);
  }

  function inspect(key) {
    if (key === 'servos') {
      setCircuit('servos');
      selectServo(servo);
      return;
    }
    setDevice(key);
  }

  function pickWireFromList(id) {
    setSelection(id);
    if (isMobile) traceTitle.current?.scrollIntoView({ block: 'start' });
  }

  return <section className="hw-workbench" aria-label="硬件与接线工作台">
    <div className="hw-circuits" role="group" aria-label="电路范围">
      {Object.entries(circuits).map(([key, item]) =>
        <button key={key} type="button" aria-pressed={circuit === key} onClick={() => chooseCircuit(key)}>{item.label}</button>)}
    </div>
    {isMobile && <button type="button" className="hw-disclosure-toggle" aria-expanded={showDeviceStrip} onClick={() => setDevicesOpen(!devicesOpen)}>
      <span>本电路器件（{scope.parts.length}）· 当前：{devices[device]?.title ?? '未选'}</span>
      <ChevronDown size={15} className={showDeviceStrip ? 'open' : ''}/>
    </button>}
    {showDeviceStrip && <div className="hw-device-strip" role="group" aria-label="硬件器件">
      {scope.parts.map((key) => <button key={key} type="button" aria-pressed={device === key || key === 'servos' && device?.startsWith('servo-')} onClick={() => inspect(key)}>
        <DeviceArt device={devices[key]}/><span><strong>{devices[key].title}</strong><small>{devices[key].sub}</small></span>
      </button>)}
    </div>}
    <div className="hw-grid">
      <section className="panel hw-main" aria-label="接线图">
        <div className="panel-title" ref={traceTitle}><Cable size={17}/><h2>接线图</h2>
          <span className="count">{filtered.length} / {connections.length} 条</span></div>
        <div className="hw-main-body">
          <p className="hw-description">{scope.description}</p>
          {circuit === 'servos' && <div className="hw-servo-row">
            <label htmlFor="hw-servo">舵机通道</label>
            <select id="hw-servo" value={servo} onChange={(event) => selectServo(event.target.value)}>
              {servoChannels.map((item) => <option key={item.id} value={item.id}>CH{item.channel} · {item.name}</option>)}
            </select>
            <div className="hw-servo-wires" role="group" aria-label="舵机三根线">
              {connections.filter((wire) => wire.devices.has('servo-' + selectedServo.id)).map((wire) =>
                <button key={wire.id} type="button" data-kind={voltageClass(wire)} aria-pressed={active?.id === wire.id} onClick={() => {
                  setSelection(wire.id); setFilter('servo-' + selectedServo.id); setSearch('');
                }}><strong>{wire.power ? wire.net === 'GND' ? 'GND 回流' : '4.8 V 电源' : 'PWM 信号'}</strong>
                  <span>{wire.power ? wire.net === 'GND' ? '配电 –' : '配电 +' : 'PCA CH' + selectedServo.channel + ' S'}</span>
                  <span className="hw-servo-line" aria-hidden="true"/><span>{wire.paths[0][0].pin}</span>
                </button>)}
            </div>
          </div>}
          {circuit === 'servos' && <details className="leg-inspection"><summary>CH{selectedServo.channel} 不动，怎么查？</summary>
            <p>先切断舵机支路，按上方三根线逐项核对 JR 插头、配电母线和共地。</p>
            <ol><li>T01 · 断电核对极性、导通和回流路径。</li><li>T03 · 保持 F2 和舵机断开，在 PCA 的 CH{selectedServo.channel} 信号脚观察选通脉冲。</li><li>T04 · 前两项通过后，再按单舵机流程检查中位、方向和机械卡滞。</li></ol>
            <small>R0.1 台架待实测；请将波形和校准值记入验收记录。</small></details>}
          {circuit === 'sensors' && <div className="hw-subfilters" role="group" aria-label="传感与灯效功能分组">
            {sensorGroups.map((group) =>
              <button key={group.id} type="button" aria-pressed={sensorGroup === group.id} onClick={() => pickSensorGroup(group.id)}>
                {group.label} ({group.ids.size})
              </button>)}
            <button type="button" aria-pressed={sensorGroup === 'all'} onClick={() => pickSensorGroup('all')}>
              全部 ({circuitRows.length})
            </button>
          </div>}
          {circuit === 'power' && <div className="hw-power-branches" role="group" aria-label="电源支路">
            {[
              ['主控 5 V', 'PS_SYS → F1 → USB-C', 'W040'],
              ['外围 5 V', 'PS_SYS → F3 → 超声 / 灯带', 'W048'],
              ['舵机 4.8 V', 'PS_SRV → F2 → 开关 → 配电', 'W044'],
              ['星形共地', '两路负极 → 同一 GND', 'W051'],
            ].map(([name, detail, id]) => <button key={id} type="button" aria-pressed={active?.id === id} onClick={() => showWire(id)}>
              <strong>{name}</strong><small>{detail}</small>
            </button>)}
          </div>}
          {companion && <div className="hw-signal-flow"><strong>{companion[0]} · 两段信号</strong>
            <Chain ids={companion[1]} onPick={showWire} selected={active.id}/></div>}
          {active && <div className="hw-active-header"><span>{active.id}</span><strong>{wireTitle(active)}</strong><span>{active.voltage}</span></div>}
          {active && <Suspense fallback={<p className="part-note">正在加载立体接线台…</p>}><Harness wire={active}/></Suspense>}
          <Trace wire={active} choose={inspect}/>
          {active && <div className="hw-wire-meta">
            <dl><div><dt>线色</dt><dd>{active.color}</dd></div><div><dt>接插件 / 线规</dt><dd>{active.connector}</dd></div></dl>
            <p>{active.note}</p>
          </div>}
        </div>
        <div className="hw-wire-list">
          <div className="hw-list-head"><label className="parts-search"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)}
            type="search" placeholder="搜索 W001、GPIO18、CH0 或器件" aria-label="搜索接线"/></label>
            {filter && <button className="outline-button" type="button" onClick={() => setFilter(null)}>显示全组 ({circuitRows.length}) <X size={13}/></button>}
          </div>
          {isMobile && !terms.length && <button type="button" className="hw-disclosure-toggle hw-list-toggle" aria-expanded={showWireList} onClick={() => setListOpen(!listOpen)}>
            <span>{showWireList ? '收起线表' : `展开当前分组线表（${filtered.length} 条）`}</span>
            <ChevronDown size={15} className={showWireList ? 'open' : ''}/>
          </button>}
          {showWireList && (circuit === 'all' && !terms.length && !filter
            ? <div className="hw-grouped-list">
                {allCircuitOrder.map((key) => {
                  const groupWires = filtered.filter(circuits[key].includes);
                  if (!groupWires.length) return null;
                  return <details key={key} open={!isMobile && key === 'control'}>
                    <summary>{circuits[key].label}<span>{groupWires.length} 条</span></summary>
                    <ul>{groupWires.map((wire) => <WireRowButton key={wire.id} wire={wire} active={active} onPick={pickWireFromList}/>)}</ul>
                  </details>;
                })}
              </div>
            : <ul>{filtered.map((wire) => <WireRowButton key={wire.id} wire={wire} active={active} onPick={pickWireFromList}/>)}</ul>)}
          {showWireList && filtered.length === 0 && <p className="hw-list-empty">当前范围内没有匹配接线。</p>}
        </div>
      </section>
      {device && <DeviceDetails key={device} deviceKey={device} visibleRows={deviceRows} selected={active?.id} selectWire={(id) => showWire(id, true)}
        onClose={() => setDevice(null)} locate={locate} isMobile={isMobile}/>}
    </div>
  </section>;
}
