import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, '..');
const repoRoot = resolve(appRoot, '../../..');
const outDir = resolve(appRoot, 'src/assets/models');
mkdirSync(outDir, { recursive: true });

await MeshoptEncoder.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const models = [
  ['mechanical_crab.glb', 'models/mechanical-crab/versions/v005-jumper-native/exports/mechanical_crab.glb'],
  ['hardware.glb', 'models/mechanical-crab/references/electronics/exports/hardware.glb'],
  ['jumper.glb', 'models/mechanical-crab/references/jumper-preview/jumper.glb'],
  ['park.glb', 'models/mechanical-crab/references/jumper-park/park.glb'],
];

for (const [outName, relPath] of models) {
  const srcPath = resolve(repoRoot, relPath);
  const dstPath = resolve(outDir, outName);
  const doc = await io.read(srcPath);
  if (doc.getRoot().listTextures().length === 0) {
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        for (const sem of prim.listSemantics()) {
          if (sem.startsWith('TEXCOORD_')) prim.setAttribute(sem, null);
        }
      }
    }
  }
  await doc.transform(
    prune({ propertyTypes: ['Accessor'] }),
    weld(),
    reorder({ encoder: MeshoptEncoder }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  await io.write(dstPath, doc);
  const before = statSync(srcPath).size;
  const after = statSync(dstPath).size;
  const pct = ((1 - after / before) * 100).toFixed(1);
  console.log(`${outName}: ${(before / 1024).toFixed(1)} KB -> ${(after / 1024).toFixed(1)} KB (-${pct}%)`);
}
