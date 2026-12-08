import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadPack, packIds } from './manifest';
import { modules } from './registry';
import { workbenches } from './workbenches';
import { href, route } from './router';
import { useTouchHint } from '../ui-hooks';
import './platform.css';
const screens = Object.fromEntries(Object.entries(modules).map(([id, m]) => [id, lazy(m.load)]));

class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <p role="alert">
        {this.state.error.message} <button onClick={() => location.reload()}>重新载入</button>
      </p>
    ) : (
      this.props.children
    );
  }
}
function Platform({ pack, page }) {
  const touchHint = useTouchHint();
  const host = useRef(),
    latest = useRef();
  const [api, connect] = useState(null),
    [error, fail] = useState('');
  const Screen = screens[page.mod];
  const select = (id) => {
    location.hash = href(pack.id, 'structure-explorer', id);
  };
  latest.current = select;
  useEffect(() => {
    let dead = false,
      scene;
    import('./scene')
      .then(({ createScene }) => {
        if (dead) return;
        scene = createScene(host.current, pack, {
          pick: (id) => latest.current(id),
          status: (s, msg) => (s === 'ready' ? connect(scene.api) : fail(msg)),
        });
      })
      .catch((e) => {
        if (!dead) fail(e.message);
      });
    return () => {
      dead = true;
      scene?.dispose();
    };
  }, [pack]);
  useLayoutEffect(() => {
    if (!api) return;
    api.playMotion(null);
    api.traceSignal([]);
    api.setVisible(pack.parts.map((p) => p.id));
    api.focusPart(null);
    api.highlightParts([]);
    api.setExplode(0);
    api.setCamera('iso');
  }, [api, page.mod, pack]);
  const part = pack.parts.some((p) => p.id === page.part) ? page.part : null;
  return (
    <main className="tw">
      <header>
        <strong>机器人数字孪生说明书</strong>
        <label>
          机器人{' '}
          <select value={pack.id} onChange={(e) => (location.hash = href(e.target.value, page.mod))}>
            {packIds.map((id) => (
              <option key={id}>{id}</option>
            ))}
          </select>
        </label>
      </header>
      <div className="tw-title">
        <div>
          <code>CONTENT PACK　/　{pack.revision}</code>
          <h1>{pack.name}</h1>
          <p>{pack.description}</p>
        </div>
        <a href={href(pack.id, 'tour') + '?play=1'}>播放整机导览 →</a>
      </div>
      <nav aria-label="说明书模块">
        {Object.entries(modules).map(([id, m]) => (
          <a key={id} aria-current={id === page.mod ? 'page' : undefined} href={href(pack.id, id)}>
            {m.name}
          </a>
        ))}
      </nav>
      <div className="tw-grid">
        <section className="tw-stage">
          <div className="tw-tools">
            <b>{modules[page.mod].name}</b>
            <div>
              {[
                ['iso', '等轴'],
                ['front', '正面'],
                ['top', '顶部'],
              ].map(([k, n]) => (
                <button key={k} onClick={() => api?.setCamera(k)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="tw-canvas" ref={host} />
          <p className="tw-orbit-hint">{touchHint ? '单指旋转 · 双指缩放' : '拖拽旋转 · 滚轮缩放'}</p>
          {!api && !error && <p role="status">正在载入模型…</p>}
          {error && (
            <p role="alert">
              {error} <button onClick={() => location.reload()}>重试</button>
            </p>
          )}
        </section>
        <aside aria-label={modules[page.mod].name + '控制'}>
          {api && (
            <Suspense fallback={<p>正在加载模块…</p>}>
              <Screen
                key={page.mod + '-' + page.autoPlay}
                autoPlay={page.autoPlay}
                pack={pack}
                api={api}
                part={part}
                select={select}
              />
            </Suspense>
          )}
        </aside>
      </div>
      {(pack.resources?.length > 0 || pack.lessons.length > 0) && (
        <footer>
          <b>专项工作台</b>
          {[...(pack.resources ?? []), ...pack.lessons].map((r) => (
            <a key={r.href} href={r.href}>
              {r.name}
            </a>
          ))}
        </footer>
      )}
    </main>
  );
}
function Root() {
  const [page, set] = useState(route),
    [loaded, store] = useState(null),
    [error, fail] = useState('');
  useEffect(() => {
    const sync = () => set(route());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => {
    const Archive = workbenches.get(page.legacy);
    if (Archive) return;
    let dead = false;
    fail('');
    loadPack(page.id)
      .then((p) => {
        if (!dead) {
          store(p);
          document.title = p.name + ' · 机器人数字孪生说明书';
        }
      })
      .catch((e) => {
        if (!dead) fail(e.message);
      });
    return () => {
      dead = true;
    };
  }, [page.id, page.legacy]);
  const Archive = workbenches.get(page.legacy);
  if (Archive)
    return (
      <Suspense fallback={<p>载入专项工作台…</p>}>
        <Archive />
      </Suspense>
    );
  if (error) return <p role="alert">{error}</p>;
  return loaded?.id === page.id ? (
    <Platform key={page.id} pack={loaded} page={page} />
  ) : (
    <p role="status">载入机器人内容包…</p>
  );
}
export default function PlatformRoot() {
  return (
    <Boundary>
      <Root />
    </Boundary>
  );
}
