import { useEffect, useState } from 'react';
export default function Tour({ pack, api, autoPlay }) {
  const [i, go] = useState(0),
    [playing, play] = useState(Boolean(autoPlay)),
    step = pack.tour[i];
  useEffect(() => {
    if (step) {
      api.setExplode(step.explode ?? 0);
      api.highlightParts(step.parts);
      api.traceSignal(pack.traces.find((t) => t.id === step.trace)?.route ?? []);
    }
  }, [i, api, pack]);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (i + 1 === pack.tour.length) play(false);
      else go(i + 1);
    }, 4500);
    return () => clearTimeout(timer);
  }, [playing, i, pack]);
  if (!step) return <p>此内容包尚未提供导览。</p>;
  return (
    <>
      <button
        className="tw-action"
        onClick={() => {
          if (!playing && i === pack.tour.length - 1) go(0);
          play(!playing);
        }}
      >
        {playing ? '暂停导览' : '播放自动导览'}
      </button>
      <p>
        <code>
          {i + 1} / {pack.tour.length}
        </code>
      </p>
      <h3>{step.title}</h3>
      <p>{step.text}</p>
      {pack.tour.map((s, n) => (
        <button
          className="tw-row"
          key={s.title}
          aria-pressed={i === n}
          onClick={() => {
            go(n);
            play(false);
          }}
        >
          {s.title}
        </button>
      ))}
    </>
  );
}
