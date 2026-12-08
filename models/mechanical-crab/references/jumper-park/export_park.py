"""Run with Blender -b --factory-startup -P this_file -- /path/to/jumper-design."""
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
import json
import bpy

out = Path(__file__).resolve().parent
source = Path(sys.argv[-1]) / "library/map-sources/authored/park-pump-track"
scene = ET.parse(source / "scene.xml")
bpy.ops.wm.read_factory_settings(use_empty=True)
materials = {}
for spec in scene.findall("asset/material"):
    mat = bpy.data.materials.new(spec.get("name"))
    mat.use_nodes = True
    color = [float(n) for n in spec.get("rgba").split()]
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in color[:3]] + [1]
    shader.inputs["Roughness"].default_value = float(spec.get("roughness"))
    materials[mat.name] = mat

for geom in scene.findall("worldbody/geom"):
    kind = geom.get("type")
    if kind == "hfield":
        continue  # Invisible physics terrain; the authored visible surfaces are below.
    size = [float(v) for v in geom.get("size", "").split()]
    if kind == "mesh":
        bpy.ops.wm.obj_import(filepath=str(source / "assets" / (geom.get("mesh") + ".obj")), forward_axis='Y', up_axis='Z')
    elif kind == "box":
        bpy.ops.mesh.primitive_cube_add(size=2)
    elif kind == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=size[0], depth=size[1]*2)
    elif kind in ("sphere","ellipsoid"):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12)
    else:
        raise ValueError(kind)
    ob = bpy.context.object
    ob.name = geom.get("name")
    ob.location = tuple(float(v) for v in geom.get("pos").split())
    if kind in ("box","sphere","ellipsoid"):
        ob.scale = size if len(size)==3 else [size[0]]*3
    if kind in ("sphere","ellipsoid"):
        for poly in ob.data.polygons:
            poly.use_smooth = True
    ob.data.materials.clear()
    ob.data.materials.append(materials[geom.get("material")])
bpy.ops.export_scene.gltf(filepath=str(out/"park.glb"), export_format='GLB', export_yup=True, export_animations=False)
vertices = [[float(n) for n in line.split()[1:]] for line in (source/"assets/lap_center.obj").read_text().splitlines() if line.startswith("v ")]
path = []
for a,b in zip(vertices[::2],vertices[1::2]):
    x,y,z = [(v+w)/2 for v,w in zip(a,b)]
    path.append([round(x,5),round(z,5),round(-y,5)])
(out/"lap.json").write_text(json.dumps(path,separators=(",",":")))
