function ids(items, label) {
  if (!Array.isArray(items)) throw Error(label + ' 应为列表');
  const keys = new Set();
  for (const item of items) {
    if (!item.id || keys.has(item.id)) throw Error(label + ' 编号缺失或重复');
    keys.add(item.id);
  }
  return keys;
}
export function validateManifest(p, id) {
  if (p.id !== id || !p.name || !p.model || !p.parts?.length) throw Error('内容包声明不完整');
  const parts = ids(p.parts, '零件'),
    bom = ids(p.bom, 'BOM'),
    traces = ids(p.traces, '信号路径');
  for (const key of ['wires', 'motions', 'assembly', 'diagnostics', 'lessons']) ids(p[key], key);
  for (const part of p.parts)
    for (const b of part.bom ?? []) if (!bom.has(b)) throw Error('未知采购条目 ' + b);
  for (const row of [...p.wires, ...p.assembly, ...p.diagnostics, ...p.tour, ...p.lessons, ...p.traces]) {
    for (const ref of [...(row.parts ?? []), ...(row.route ?? [])])
      if (!parts.has(ref)) throw Error('未知零件 ' + ref);
    if (row.trace && !traces.has(row.trace)) throw Error('未知信号路径 ' + row.trace);
  }
  if (p.motions.length && (!p.rig?.model || !p.joints?.length)) throw Error('动作缺少关节模型');
  if (p.joints?.length) {
    const children = new Set(p.joints.map((j) => j.child));
    if (children.size !== p.joints.length || children.has(p.rig.base)) throw Error('连杆层级冲突');
    const parents = new Map(p.joints.map((j) => [j.child, j.parent]));
    for (const child of children) {
      const seen = new Set();
      let here = child;
      while (here !== p.rig.base) {
        if (!parents.has(here) || seen.has(here)) throw Error('关节未连接到根节点 ' + child);
        seen.add(here);
        here = parents.get(here);
      }
    }
  }
}
