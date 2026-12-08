import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const source = new URL('../../v001-initial/exports/rebuild/mechanical_crab.glb', import.meta.url);
const target = new URL('../exports/mechanical_crab.glb', import.meta.url);
const input = readFileSync(source);
assert.equal(input.toString('ascii', 0, 4), 'glTF');
assert.equal(input.readUInt32LE(4), 2);
assert.equal(input.toString('ascii', 16, 20), 'JSON');
const jsonEnd = 20 + input.readUInt32LE(12);
const model = JSON.parse(input.subarray(20, jsonEnd));
const geometry = input.subarray(jsonEnd);
assert.equal(model.nodes.length, 20);
assert.equal(geometry.toString('ascii', 4, 7), 'BIN');
const swatches = {
  petg: ['cbc4ba', 0, .43], orange: ['c94b32', .18, .34], gold: ['c98e32', .42, .33],
  steel: ['a69f94', .78, .31], titanium: ['514940', .52, .39], rubber: ['302b27', 0, .59],
  navy: ['30496b', .12, .49], teal: ['38796b', .11, .45], glass: ['182d3a', .22, .24],
  cyan: ['72d9dc', 0, .34], pink: ['e7658b', 0, .36], purple: ['745282', .22, .40],
  ink: ['e4d7c1', 0, .58],
};
const linear = (s) => s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
for (const material of model.materials) {
  const key = material.name.split(' | ')[1].split('.')[0];
  const [hex, metallicFactor, roughnessFactor] = swatches[key];
  const rgb = hex.match(/../g).map((value) => linear(parseInt(value, 16) / 255));
  Object.assign(material.pbrMetallicRoughness, { baseColorFactor: [...rgb, 1], metallicFactor, roughnessFactor });
  if (material.emissiveFactor) {
    material.emissiveFactor = rgb;
    material.extensions.KHR_materials_emissive_strength.emissiveStrength = key === 'pink' ? 1.55 : 1.25;
  }
}
const bytes = Buffer.from(JSON.stringify(model));
const size = Math.ceil(bytes.length / 4) * 4;
const header = Buffer.from(input.subarray(0, 20));
header.writeUInt32LE(20 + size + geometry.length, 8);
header.writeUInt32LE(size, 12);
writeFileSync(target, Buffer.concat([header, bytes, Buffer.alloc(size - bytes.length, 0x20), geometry]));
const result = readFileSync(target);
assert.deepEqual(result.subarray(20 + result.readUInt32LE(12)), geometry);
console.log(`20 nodes, ${model.materials.length} tuned materials, unchanged binary geometry`);
