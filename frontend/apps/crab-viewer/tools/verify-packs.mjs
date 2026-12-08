import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const local = (url) => resolve(decodeURIComponent(url.split('?')[0]).replace(/^\//, ''));
async function model(url) {
  const bytes = await readFile(local(url));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  return {
    ids: new Set(json.nodes.map((n) => n.name)),
    compressed: json.extensionsUsed?.includes('EXT_meshopt_compression'),
  };
}
try {
  const { loadPack, packIds } = await server.ssrLoadModule('/src/core/manifest.js');
  for (const id of packIds) {
    const pack = await loadPack(id),
      body = await model(pack.model);
    for (const p of pack.parts) assert(body.ids.has(p.node ?? p.id), id + ' missing ' + p.id);
    if (pack.hardware) {
      const kit = await model(pack.hardware.asset);
      for (const a of pack.hardware.attachments ?? []) {
        assert(body.ids.has(a.parent));
        assert(kit.ids.has(a.template));
      }
      for (const [id, entries] of Object.entries(pack.hardware.groups)) {
        assert(body.ids.has(id));
        for (const [key] of entries) assert(kit.ids.has(key));
      }
    }
    if (pack.motions.length) {
      const rig = await model(pack.rig.model);
      for (const j of pack.joints) assert(rig.ids.has(j.parent) && rig.ids.has(j.child), j.name);
      const width = 6 + Math.max(...pack.joints.filter((j) => j.axis).map((j) => j.index)) + 1;
      for (const m of pack.motions) {
        const clip = JSON.parse(await readFile(local(m.asset), 'utf8'));
        assert(clip.duration > 0 && clip.frames.length >= 2, m.id);
        assert(
          clip.frames.every((f) => f.length === width && f.every(Number.isFinite)),
          m.id + ' frame width',
        );
      }
    }
    console.log(
      id,
      pack.parts.length + ' parts',
      pack.wires.length + ' wires',
      pack.motions.length + ' motions',
      body.compressed ? 'Meshopt' : 'GLB',
    );
  }
  for (const file of await readdir('src/modules')) {
    const text = await readFile('src/modules/' + file, 'utf8');
    assert(!/from ['"][^'"]*(?:three|packs\/|core\/scene)/.test(text), 'SceneAPI boundary: ' + file);
  }
} finally {
  await server.close();
}
