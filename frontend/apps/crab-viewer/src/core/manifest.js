import { validateManifest } from './validate-manifest';
const manifests = import.meta.glob('../packs/*/manifest.{js,json}');
const assets = import.meta.glob(
  [
    '../packs/**/*.{glb,json}',
    '../assets/models/*.glb',
    '../motion-data/*.json',
    '!../packs/*/manifest.json',
  ],
  { query: '?url', import: 'default', eager: true },
);
const definitions = import.meta.glob(
  ['../packs/**/*.json', '../motion-data/*.json', '!../packs/*/manifest.json'],
  { import: 'default' },
);
const files = new Map(
  Object.entries(manifests).map(([path, load]) => [
    path.split('/').at(-2),
    { load, json: path.endsWith('.json') },
  ]),
);
export const packIds = [...files.keys()].sort();
function assetKey(id, path) {
  const url = new URL(path, 'https://pack.local/src/packs/' + id + '/');
  return '..' + url.pathname.slice('/src'.length);
}
async function resolveDataPack(id, source) {
  const asset = (path) => {
    const url = assets[assetKey(id, path)];
    if (!url) throw Error('内容包资源缺失 ' + path);
    return url;
  };
  const p = {
    ...source,
    model: asset(source.model),
    motions: source.motions.map((m) => ({ ...m, asset: asset(m.asset) })),
  };
  if (source.hardware) p.hardware = { ...source.hardware, asset: asset(source.hardware.asset) };
  if (source.rig) {
    const load = definitions[assetKey(id, source.rig.source)];
    if (!load) throw Error('缺少关节定义 ' + source.rig.source);
    const { base, previewHeight, joints } = await load();
    p.rig = { base, previewHeight, model: asset(source.rig.model) };
    p.joints = joints;
  }
  return p;
}
export async function loadPack(id) {
  const entry = files.get(id);
  if (!entry) throw Error('未知机器人 ' + id);
  const source = (await entry.load()).default;
  const pack = entry.json ? await resolveDataPack(id, source) : source;
  validateManifest(pack, id);
  return pack;
}
