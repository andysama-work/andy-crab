const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { strToU8, zipSync } = require('fflate');

// Millimeters. Mounting pitch is from Adafruit's PCA9685 Rev C Eagle board.
const thickness = 4;
const screwHoleDiameter = 2.4;
const recessDepth = 2;
const recessDiameter = 5.2;
const pcbMounts = [-27.94, 27.94].flatMap(x => [-9.525, 9.525].map(y => [x, y]));
const benchMounts = [[-37, 0], [37, 0]];

async function main() {
  const { getManifoldModule } = await import(pathToFileURL(require.resolve('manifold-3d/lib/wasm.js')).href);
  const export3mf = await import(pathToFileURL(require.resolve('@jscadui/3mf-export')).href);
  const { CrossSection, Manifold } = await getManifoldModule();

  function cylinderCut(x, y, diameter, bottom, top) {
    return Manifold.cylinder(top - bottom, diameter / 2, diameter / 2, 32).translate([x, y, bottom]);
  }

  const base = CrossSection.square([80, 36], true).offset(3, 'Round', 2, 32).extrude(thickness);
  const boardHoles = pcbMounts.flatMap(([x, y]) => [
    cylinderCut(x, y, screwHoleDiameter, -1, thickness + 1),
    cylinderCut(x, y, recessDiameter, -1, recessDepth),
  ]);
  const benchHoles = benchMounts.map(([x, y]) => cylinderCut(x, y, 3.4, -1, thickness + 1));
  const plate = Manifold.difference([base, ...boardHoles, ...benchHoles]);
  const mesh = plate.getMesh();
  if (plate.isEmpty() || mesh.numProp !== 3) throw new Error('Invalid bench plate mesh');

  const modelPath = '3D/3dmodel.model';
  const relationships = new export3mf.FileForRelThumbnail();
  relationships.add3dModel(modelPath);
  const model = export3mf.to3dmodel({
    meshes: [{ id: '1', vertices: mesh.vertProperties, indices: mesh.triVerts }],
    items: [{ objectID: '1' }],
    precision: 7,
    header: { unit: 'millimeter' },
  });
  const archive = zipSync({
    [modelPath]: strToU8(model),
    [export3mf.fileForContentTypes.name]: strToU8(export3mf.fileForContentTypes.content),
    [relationships.name]: strToU8(relationships.content),
  });
  writeFileSync(join(__dirname, 'r01-pca815-bench-plate.3mf'), archive);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
