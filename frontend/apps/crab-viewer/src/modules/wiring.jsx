import { Suspense, lazy, useEffect, useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowRight, Cable, Plug } from 'lucide-react';
import './wiring.css';

const Harness = lazy(() => import('../harness').then((m) => ({ default: m.Harness })));

const sensorGroups = [
  { id: 'sonarL', label: '左超声测距', ids: new Set(['W003', 'W053', 'W054', 'W004']) },
  { id: 'sonarR', label: '右超声测距', ids: new Set(['W005', 'W055', 'W056', 'W006']) },
  { id: 'led', label: 'RGB 灯带', ids: new Set(['W007', 'W057']) },
  { id: 'aux', label: '供电与去耦', ids: new Set(['W048', 'W049', 'W051', 'W052', 'W058', 'W059', 'W060', 'W061', 'W062']) },
];

function DeviceThumb({ device, previews }) {
  if (!device?.model || !previews?.[device.model]) {
    return (
      <div className="hw-device-symbol" aria-hidden="true">
        <Plug size={20} />
      </div>
    );
  }
  return <img className="hw-device-art" src={previews[device.model]} alt="" draggable="false" />;
}

function EndpointCard({ end, bench, onFocusPart }) {
  if (end.via) {
    return (
      <div className="hw-endpoint hw-inline">
        <Cable size={15} />
        <strong>{end.via}</strong>
      </div>
    );
  }
  const device = bench.devices[end.key];
  const clickable = Boolean(device?.part);
  const content = (
    <>
      <DeviceThumb device={device} previews={bench.previews} />
      <span>
        <strong>{device?.title ?? end.key}</strong>
        <small>{end.pin}</small>
      </span>
    </>
  );
  return clickable ? (
    <button type="button" className="hw-endpoint" onClick={() => onFocusPart(device.part)}>
      {content}
    </button>
  ) : (
    <div className="hw-endpoint">{content}</div>
  );
}

function WireTraceDiagram({ wire, bench, onFocusPart }) {
  if (!wire?.fromPin || !wire?.paths?.length) return null;
  const bidirectional = wire.net === 'I2C_SDA';
  return (
    <div>
      <p className="tw-wiring-section-label">端点连接示意图</p>
      <div
        className="hw-trace"
        data-branches={wire.paths.length > 1}
        data-straight={wire.paths.length === 1 && wire.paths[0].length === 1}
        style={{ '--wire-color': bench.wireColor(wire) }}
      >
        <div className="hw-trace-source">
          <EndpointCard end={wire.fromPin} bench={bench} onFocusPart={onFocusPart} />
        </div>
        <div className="hw-trace-paths">
          {wire.paths.map((path, i) => (
            <div className="hw-trace-path" key={i}>
              {path.map((end, index) => (
                <div className="hw-trace-leg" key={end.pin ?? end.via}>
                  <div
                    className="hw-trace-line"
                    data-direction={bidirectional ? 'both' : wire.power ? 'none' : 'forward'}
                  >
                    {bidirectional ? (
                      <ArrowLeftRight size={13} />
                    ) : (
                      !wire.power && (
                        <>
                          <ArrowRight className="hw-arrow-wide" size={14} />
                          <ArrowDown className="hw-arrow-narrow" size={14} />
                        </>
                      )
                    )}
                    {index === 0 && <span>{wire.voltage}</span>}
                  </div>
                  <EndpointCard end={end} bench={bench} onFocusPart={onFocusPart} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SimpleWiring({ pack, api }) {
  const entries = [...pack.traces, ...pack.wires];
  const [key, choose] = useState(entries[0]?.id ?? '');
  const wire = entries.find((w) => w.id === key);
  useEffect(() => {
    api.setExplode(0.65);
    api.highlightParts(wire?.route?.length ? wire.route : (wire?.parts ?? []));
    api.traceSignal(wire?.route ?? []);
  }, [api, wire]);
  if (!wire) return <p>此内容包尚未提供电气接线矩阵。</p>;
  return (
    <div className="tw-wiring">
      <label className="tw-wiring-field">
        信号路径与线号
        <select value={key} onChange={(e) => choose(e.target.value)}>
          {entries.map((w) => (
            <option key={w.id} value={w.id}>
              {w.id} · {w.name ?? w.from + ' → ' + w.to}
            </option>
          ))}
        </select>
      </label>
      <h3>{wire.name ?? wire.net}</h3>
      {wire.from && (
        <p className="tw-wiring-route-text">
          {wire.from} → {wire.to}
        </p>
      )}
      <p className="tw-wiring-note">{wire.note}</p>
      {wire.voltage && <b>{wire.voltage}</b>}
      <ol className="tw-wiring-parts">
        {(wire.route ?? []).map((id) => (
          <li key={id}>{pack.parts.find((p) => p.id === id)?.name ?? id}</li>
        ))}
      </ol>
      {!wire.route?.length && <p className="tw-wiring-note">该支路的三维路径尚未标定。</p>}
    </div>
  );
}

function RichWiring({ pack, api }) {
  const bench = pack.wiringBench;
  const [circuit, setCircuit] = useState('control');
  const [servo, setServo] = useState(bench.servoChannels[0].id);
  const [sensorGroup, setSensorGroup] = useState('sonarL');
  const [query, setQuery] = useState('');
  const [key, setKey] = useState(pack.wires[0]?.id ?? 'W001');

  const isTraceMode = circuit === 'traces';
  const scope = !isTraceMode ? bench.circuits[circuit] : null;
  const selectedServo = bench.servoChannels.find((ch) => ch.id === servo) ?? bench.servoChannels[0];
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const scopedWires = isTraceMode
    ? []
    : pack.wires.filter((w) => {
        if (!scope.includes(w)) return false;
        if (terms.length) {
          const text = [w.id, w.net, w.from, w.to, w.color, w.connector, w.note].join(' ').toLowerCase();
          return terms.every((t) => text.includes(t));
        }
        if (circuit === 'servos') return w.devices?.has('servo-' + selectedServo.id);
        if (circuit === 'sensors' && sensorGroup !== 'all') {
          return sensorGroups.find((g) => g.id === sensorGroup)?.ids.has(w.id);
        }
        return true;
      });

  const activeTrace = isTraceMode ? (pack.traces.find((t) => t.id === key) ?? pack.traces[0]) : null;
  const activeWire = !isTraceMode ? (scopedWires.find((w) => w.id === key) ?? scopedWires[0]) : null;
  const current = activeTrace ?? activeWire;
  const companion = activeWire && bench.signalPairs.find(([, ids]) => ids.includes(activeWire.id));

  useEffect(() => {
    api.setExplode(0.65);
    const parts = current?.route?.length ? current.route : (current?.parts ?? []);
    api.highlightParts(parts);
    api.traceSignal(current?.route ?? []);
  }, [api, current]);

  function switchCircuit(next) {
    setCircuit(next);
    setQuery('');
    if (next === 'traces') {
      setKey(pack.traces[0]?.id ?? '');
      return;
    }
    if (next === 'servos') {
      setKey(selectedServo.wire);
      return;
    }
    if (next === 'sensors') {
      const group = sensorGroups.find((g) => g.id === sensorGroup);
      const first = pack.wires.find((w) => group?.ids.has(w.id));
      setKey(first?.id ?? bench.circuits[next].first);
      return;
    }
    setKey(bench.circuits[next].first);
  }

  function jumpToWire(id) {
    const target = pack.wires.find((w) => w.id === id);
    if (!target) return;
    if (!bench.circuits[circuit]?.includes(target)) setCircuit('all');
    const hitServo = bench.servoChannels.find((ch) => target.devices?.has('servo-' + ch.id));
    if (hitServo) setServo(hitServo.id);
    if (circuit === 'sensors') {
      setSensorGroup(sensorGroups.find((g) => g.ids.has(id))?.id ?? 'all');
    }
    setQuery('');
    setKey(id);
  }

  const wireById = new Map(pack.wires.map((w) => [w.id, w]));

  return (
    <div className="tw-wiring">
      <div className="tw-wiring-circuits" role="group" aria-label="按电路筛选">
        {Object.entries(bench.circuits).map(([id, item]) => (
          <button key={id} type="button" aria-pressed={circuit === id} onClick={() => switchCircuit(id)}>
            {item.label}
          </button>
        ))}
        {pack.traces.length > 0 && (
          <button type="button" aria-pressed={isTraceMode} onClick={() => switchCircuit('traces')}>
            信号整链
          </button>
        )}
      </div>

      {circuit === 'servos' && !terms.length && (
        <>
          <label className="tw-wiring-field">
            舵机通道（共 10 路）
            <select
              value={selectedServo.id}
              onChange={(e) => {
                const next = bench.servoChannels.find((ch) => ch.id === e.target.value);
                setServo(e.target.value);
                if (next) setKey(next.wire);
              }}
            >
              {bench.servoChannels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  CH{ch.channel} · {ch.name}
                </option>
              ))}
            </select>
          </label>
          <div className="tw-wiring-servo-wires" role="group" aria-label="舵机三根线">
            {pack.wires
              .filter((w) => w.devices?.has('servo-' + selectedServo.id))
              .map((w) => (
                <button key={w.id} type="button" aria-pressed={activeWire?.id === w.id} onClick={() => setKey(w.id)}>
                  {w.power ? (w.net === 'GND' ? 'GND 回流' : '4.8 V 电源') : `CH${selectedServo.channel} PWM`}
                </button>
              ))}
          </div>
        </>
      )}

      {circuit === 'sensors' && !terms.length && (
        <div className="tw-wiring-subfilters" role="group" aria-label="传感与灯效功能分组">
          {sensorGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={sensorGroup === g.id}
              onClick={() => {
                setSensorGroup(g.id);
                const first = pack.wires.find((w) => g.ids.has(w.id));
                if (first) setKey(first.id);
              }}
            >
              {g.label} ({g.ids.size})
            </button>
          ))}
          <button type="button" aria-pressed={sensorGroup === 'all'} onClick={() => setSensorGroup('all')}>
            全部
          </button>
        </div>
      )}

      {circuit === 'all' && (
        <label className="tw-wiring-field">
          快速筛选导线
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜 W001、GPIO18、CH5、杜邦/2.54"
          />
        </label>
      )}

      {!isTraceMode ? (
        <label className="tw-wiring-field">
          当前分组导线（{scopedWires.length} 条）
          <select value={activeWire?.id ?? ''} onChange={(e) => setKey(e.target.value)}>
            {scopedWires.map((w) => (
              <option key={w.id} value={w.id}>
                {w.id} · {w.from} → {w.to}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="tw-wiring-field">
          整机信号路径
          <select value={activeTrace?.id ?? ''} onChange={(e) => setKey(e.target.value)}>
            {pack.traces.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} · {t.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {activeWire && (
        <>
          <div className="tw-wiring-spec">
            <div className="tw-wiring-spec-head">
              <code>{activeWire.id}</code>
              <strong>{activeWire.net === 'GND' ? 'GND' : activeWire.net.replaceAll('_', ' ')}</strong>
              <span>{activeWire.voltage}</span>
            </div>
            <p className="tw-wiring-route-text">
              {activeWire.from} → {activeWire.to}
            </p>
            <dl className="tw-wiring-kv">
              <div>
                <dt>线色</dt>
                <dd>
                  <span
                    className="tw-wiring-swatch"
                    style={{ background: bench.jacket[activeWire.color] ?? '#888' }}
                    aria-hidden="true"
                  />
                  {activeWire.color}
                </dd>
              </div>
              <div>
                <dt>接插件 / 线规</dt>
                <dd>{activeWire.connector}</dd>
              </div>
            </dl>
            {activeWire.note && <p className="tw-wiring-note">{activeWire.note}</p>}
          </div>

          {companion && (
            <div>
              <p className="tw-wiring-section-label">{companion[0]} · 两段信号切换</p>
              <div className="tw-wiring-chain">
                {companion[1].map((id) => {
                  const row = wireById.get(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={activeWire.id === id}
                      onClick={() => jumpToWire(id)}
                    >
                      {id} · {row.from} → {row.to}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <Suspense fallback={<p className="tw-wiring-note">正在加载杜邦线 3D 接头示意图…</p>}>
            <Harness wire={activeWire} />
          </Suspense>

          <WireTraceDiagram
            wire={activeWire}
            bench={bench}
            onFocusPart={(partId) => {
              api.highlightParts([partId]);
              api.focusPart(partId);
            }}
          />

          <div className="tw-wiring-links">
            <a href={'#hardware?wire=' + encodeURIComponent(activeWire.id)}>打开器件与接头大图工作台 →</a>
            <a href="#guide">进入逐根接线模式 →</a>
          </div>
        </>
      )}

      {activeTrace && (
        <div className="tw-wiring-spec">
          <div className="tw-wiring-spec-head">
            <code>{activeTrace.id}</code>
            <strong>{activeTrace.name}</strong>
          </div>
          <p className="tw-wiring-note">{activeTrace.note}</p>
          <ol className="tw-wiring-parts">
            {activeTrace.route.map((id) => (
              <li key={id}>{pack.parts.find((p) => p.id === id)?.name ?? id}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

export default function Wiring({ pack, api }) {
  if (pack.wiringBench && pack.wires.length) {
    return <RichWiring pack={pack} api={api} />;
  }
  return <SimpleWiring pack={pack} api={api} />;
}
