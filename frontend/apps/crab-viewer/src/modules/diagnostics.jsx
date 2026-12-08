import { useEffect, useState } from 'react';
export default function Diagnostics({ pack, api }) {
  const [i, go] = useState(0),
    d = pack.diagnostics[i];
  useEffect(() => {
    api.setExplode(0.65);
    api.highlightParts(d?.parts ?? []);
  }, [api, d]);
  if (!d) return <p>此内容包尚未提供实机诊断记录。</p>;
  return (
    <>
      <label>
        故障现象
        <select value={i} onChange={(e) => go(+e.target.value)}>
          {pack.diagnostics.map((d, i) => (
            <option key={d.id} value={i}>
              {d.title}
            </option>
          ))}
        </select>
      </label>
      <h3>检查位置</h3>
      <p>{d.check}</p>
      <h3>恢复与复测</h3>
      <p>{d.resolution}</p>
    </>
  );
}
