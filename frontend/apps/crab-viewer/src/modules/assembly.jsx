import { useEffect, useState } from 'react';
export default function Assembly({ pack, api }) {
  const [i, go] = useState(0),
    step = pack.assembly[i];
  useEffect(() => {
    api.setExplode(0.68);
    api.highlightParts(step?.parts ?? []);
  }, [step, api]);
  if (!step) return <p>此内容包尚未发布装配步骤。</p>;
  return (
    <>
      <label>
        装配时间线
        <select value={i} onChange={(e) => go(+e.target.value)}>
          {pack.assembly.map((s, n) => (
            <option key={s.id} value={n}>
              {n + 1} · {s.title}
            </option>
          ))}
        </select>
      </label>
      <h3>{step.title}</h3>
      <p>{step.instruction}</p>
      <article>
        <b>验收点</b>
        <p>{step.check}</p>
      </article>
      <button disabled={!i} onClick={() => go(i - 1)}>
        上一步
      </button>{' '}
      <button disabled={i === pack.assembly.length - 1} onClick={() => go(i + 1)}>
        下一步
      </button>
    </>
  );
}
