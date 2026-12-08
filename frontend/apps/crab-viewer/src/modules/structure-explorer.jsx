import { useEffect, useState } from 'react';
export default function Structure({ pack, api, part, select }) {
  const [query, search] = useState(''),
    [hidden, hide] = useState([]),
    [solo, isolate] = useState(false),
    [spread, explode] = useState(0);
  const layers = [...new Set(pack.parts.map((p) => p.layer))],
    item = pack.parts.find((p) => p.id === part);
  const shown = pack.parts.filter((p) => !hidden.includes(p.layer) && (!solo || !item || p === item));
  useEffect(() => {
    api.setVisible(shown.map((p) => p.id));
    api.highlightParts(item ? [item.id] : []);
    api.focusPart(item?.id ?? null);
  }, [api, part, hidden, solo]);
  useEffect(() => {
    api.setExplode(spread / 100);
  }, [api, spread]);
  return (
    <>
      <label>
        爆炸强度 <output>{spread}%</output>
        <input type="range" min="0" max="100" value={spread} onChange={(e) => explode(+e.target.value)} />
      </label>
      <label>
        查找零件
        <input
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder="名称、型号或编号"
        />
      </label>
      <div className="tw-filters">
        {layers.map((layer) => (
          <button
            key={layer}
            aria-pressed={!hidden.includes(layer)}
            onClick={() => {
              if (item?.layer === layer && !hidden.includes(layer)) select(null);
              hide(hidden.includes(layer) ? hidden.filter((l) => l !== layer) : [...hidden, layer]);
            }}
          >
            {layer}
          </button>
        ))}
      </div>
      {item ? (
        <article>
          <code>{item.id}</code>
          <h3>{item.name}</h3>
          <b>{item.model}</b>
          <p>{item.description}</p>
          {item.bom?.map((id) => {
            const b = pack.bom.find((row) => row.id === id);
            return (
              <p key={id}>
                <code>{id}</code> {b.name} · {b.quantity} · {b.model}
              </p>
            );
          })}
          <button aria-pressed={solo} onClick={() => isolate(!solo)}>
            {solo ? '恢复整机' : '隔离此件'}
          </button>{' '}
          <button
            onClick={() => {
              isolate(false);
              select(null);
            }}
          >
            取消选择
          </button>
        </article>
      ) : (
        <p>点击模型或目录中的零件，查看型号和采购条目。</p>
      )}
      {layers
        .filter((l) => !hidden.includes(l))
        .map((l) => {
          const rows = shown.filter(
            (p) =>
              p.layer === l && [p.id, p.name, p.model].join(' ').toLowerCase().includes(query.toLowerCase()),
          );
          return (
            rows.length > 0 && (
              <section key={l}>
                <h3>{l}</h3>
                {rows.map((p) => (
                  <button
                    className="tw-row"
                    key={p.id}
                    aria-pressed={p === item}
                    onClick={() => select(p.id)}
                  >
                    {p.name}
                    <code>{p.id}</code>
                  </button>
                ))}
              </section>
            )
          );
        })}
    </>
  );
}
