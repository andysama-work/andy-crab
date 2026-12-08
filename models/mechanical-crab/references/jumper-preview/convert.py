"""Usage: blender -b --factory-startup --python-exit-code 1 -P convert.py -- <robots/jumper>"""
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector


def origin(element):
    xyz = tuple(map(float, element.get('xyz', '0 0 0').split()))
    rpy = tuple(map(float, element.get('rpy', '0 0 0').split()))
    return Matrix.Translation(xyz) @ Euler(rpy, 'XYZ').to_matrix().to_4x4()


source = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
output = Path(__file__).resolve().parent
urdf = source / 'urdf/jumper.urdf'
robot = ET.parse(urdf).getroot()
pose = json.loads((source / 'preview-pose.json').read_text(encoding='utf-8'))
joints = {node.find('child').get('link'): node for node in robot.findall('joint')}
root_pose = Matrix.Translation((0, 0, pose['base_height_m']))
front = Matrix.Rotation(-math.pi / 2, 4, 'Z')


def transform(link):
    if link not in joints:
        return root_pose
    joint = joints[link]
    matrix = origin(joint.find('origin'))
    if joint.get('type') != 'fixed':
        axis = Vector(tuple(map(float, joint.find('axis').get('xyz').split())))
        matrix @= Matrix.Rotation(pose['joints'][joint.get('name')], 4, axis)
    return transform(joint.find('parent').get('link')) @ matrix


bpy.ops.wm.read_factory_settings(use_empty=True)
objects = []
materials = {}
for link in robot.findall('link'):
    name = link.get('name')
    visual, = link.findall('visual')
    mesh = visual.find('geometry/mesh')
    path = (urdf.parent / mesh.get('filename')).resolve()
    bpy.ops.wm.stl_import(filepath=str(path), use_mesh_validate=True)
    obj = bpy.context.active_object
    assert obj.type == 'MESH' and len(obj.data.polygons)
    obj.name = name
    obj['part_id'] = name
    scale = tuple(map(float, mesh.get('scale', '1 1 1').split()))
    obj.matrix_world = front @ transform(name) @ origin(visual.find('origin')) @ Matrix.Diagonal((*scale, 1))
    rgba = tuple(map(float, visual.find('material/color').get('rgba').split()))
    if rgba not in materials:
        mat = bpy.data.materials.new('URDF color ' + str(len(materials) + 1))
        mat.diffuse_color = rgba
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = rgba
        shader.inputs['Roughness'].default_value = .44
        materials[rgba] = mat
    obj.data.materials.clear()
    obj.data.materials.append(materials[rgba])
    objects.append(obj)

assert len(objects) == 41
bpy.ops.object.select_all(action='DESELECT')
for obj in objects:
    obj.select_set(True)
bpy.context.view_layer.update()
# Keep the conversion lightweight enough for an uncompressed Three.js load.
print('SOURCE_TRIANGLES', sum(len(obj.data.polygons) for obj in objects))
for obj in objects:
    if len(obj.data.polygons) <= 1200:
        continue
    modifier = obj.modifiers.new('Web mesh reduction', 'DECIMATE')
    modifier.ratio = max(.28, 1200 / len(obj.data.polygons))
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)
bpy.ops.export_scene.gltf(filepath=str(output / 'jumper.glb'), export_format='GLB',
                         use_selection=True, export_extras=True, export_animations=False)
print('TRIANGLES', sum(len(obj.data.polygons) for obj in objects))
scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.light = 'STUDIO'
scene.display.shading.show_cavity = True
scene.render.resolution_x = 1100
scene.render.resolution_y = 800
scene.render.resolution_percentage = 100
camera = bpy.data.objects.new('Preview camera', bpy.data.cameras.new('Preview camera'))
scene.collection.objects.link(camera)
camera.location = (.37, -.71, .50)
center = Vector((0, -.03, .105))
camera.rotation_euler = (center - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = .71
scene.camera = camera
scene.render.filepath = str(output / 'jumper-preview.png')
bpy.ops.render.render(write_still=True)
