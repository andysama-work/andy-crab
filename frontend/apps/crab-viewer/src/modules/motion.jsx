import { useEffect, useState } from 'react';
export default function Motion({ pack, api }) {
  const [id, play] = useState(null);
  useEffect(() => {
    api.playMotion(id);
    return () => api.playMotion(null);
  }, [api, id]);
  return (
    <>
      <p>
        {pack.joints.filter((j) => j.axis).length} 个可动关节 ·{' '}
        {pack.motionNote ?? '查看内容包记录的关节动作。'}
      </p>
      {pack.motions.map((m) => (
        <button
          className="tw-row"
          key={m.id}
          aria-pressed={id === m.id}
          onClick={() => play(id === m.id ? null : m.id)}
        >
          {m.name}
          <code>{id === m.id ? '停止' : '播放'}</code>
        </button>
      ))}
    </>
  );
}
