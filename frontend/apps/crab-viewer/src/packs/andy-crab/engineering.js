import bomText from '../../../../../../shared/specs/bom.csv?raw';
import wiringText from '../../../../../../shared/specs/wiring_matrix.csv?raw';
import pinText from '../../../../../../shared/specs/pin_map.csv?raw';
import assembly from '../../../../../../shared/specs/assembly_steps.json';
import { parts } from './parts';

function parseCSV(text) {
  // Read quoted commas, doubled quotes and newlines as part of the same field.
  const lines = [];
  let current = [];
  let offset = 0;
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\n$/, '');
  const matcher = /(?:"((?:[^"]|"")*)"|([^",\n]*))([,\n]|$)/y;
  while (offset <= input.length) {
    matcher.lastIndex = offset;
    const field = matcher.exec(input);
    if (!field) throw new Error('共享工程 CSV 格式无效');
    const [, quoted, plain, delimiter] = field;
    current.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    if (delimiter !== ',') {
      lines.push(current);
      current = [];
    }
    if (!delimiter) break;
    offset = matcher.lastIndex;
  }
  const [headers, ...rows] = lines;
  return rows.map((row) => {
    if (row.length !== headers.length) throw new Error('共享工程 CSV 中有列数不一致的记录');
    return Object.fromEntries(headers.map((name, index) => [name, row[index]]));
  });
}

const indexed = new Map(parts.map(({ id }) => [id, []]));
export const bomCatalog = new Map();
for (const row of parseCSV(bomText)) {
  const id = row.item_id;
  if (!id || bomCatalog.has(id) || !row['采购状态'] || !row['推荐型号或SKU']) {
    throw new Error('共享 BOM 缺少必填项或存在重复编号');
  }
  const links = row.glb_ids ? row.glb_ids.split(';') : [];
  const entry = {
    id,
    name: row['零件名称'],
    quantity: row['数量'] + row['单位'],
    model: row['推荐型号或SKU'],
    status: row['采购状态'],
    alternative: row['替代型号'],
    risk: row['风险备注'],
    source: row['来源'],
  };
  bomCatalog.set(id, entry);
  for (const partId of new Set(links)) {
    if (!indexed.has(partId)) throw new Error('共享 BOM 的零件 ID 无法映射到 GLB：' + partId);
    indexed.get(partId).push(entry);
  }
}
if ([...indexed.values()].some((rows) => rows.length === 0)) {
  throw new Error('共享 BOM 未覆盖全部 GLB 零件');
}

export const procurementByPart = indexed;
export const pinMap = parseCSV(pinText).map((row) => ({
  id: row.signal_id,
  function: row['功能'],
  controller: row['控制器'],
  pin: row['引脚或通道'],
  direction: row['方向'],
  destination: row['对端'],
  status: row['状态'],
}));

const powerNets = new Set(['SYS_5V', 'LOGIC_5V', 'AUX_5V', 'SERVO_4V8', 'MCU_3V3', 'GND']);
const wireIds = new Set();
export const wiring = parseCSV(wiringText).map((row) => {
  const id = row.wire_id;
  const parts = (row.glb_ids || '').split(';').filter(Boolean);
  const route = row.glb_route ? row.glb_route.split(';') : [];
  if (!id || wireIds.has(id) || !row.net_id || !row['起点'] || !row['终点']) {
    throw new Error('共享接线矩阵缺少必填项或存在重复编号');
  }
  if (parts.some((partId) => !indexed.has(partId))) {
    throw new Error('共享接线矩阵的零件 ID 无法映射到 GLB：' + id);
  }
  if (route.length && (route.length !== 2 || new Set(route).size !== 2 || route.some((partId) => !parts.includes(partId)))) {
    throw new Error('共享接线矩阵的示意线端点无效：' + id);
  }
  wireIds.add(id);
  return {
    id,
    net: row.net_id,
    from: row['起点'],
    to: row['终点'],
    voltage: row['电压或信号'],
    color: row['线色'],
    connector: row['接插件或线规'],
    note: row['备注'],
    power: powerNets.has(row.net_id),
    parts,
    route,
  };
});

const stepIds = new Set();
const covered = new Set();
for (const step of assembly.steps) {
  if (!step.id || stepIds.has(step.id) || !step.title || !step.instruction || !step.check || !step.parts.length ||
      new Set(step.parts).size !== step.parts.length) {
    throw new Error('共享装配步骤缺少必填项或存在重复编号');
  }
  stepIds.add(step.id);
  for (const id of step.parts) {
    if (!indexed.has(id)) throw new Error('共享装配步骤的零件 ID 无法映射到 GLB：' + id);
    covered.add(id);
  }
}
if (covered.size !== indexed.size) throw new Error('共享装配步骤未覆盖全部 GLB 零件');
export { assembly };
