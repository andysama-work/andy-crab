"""Build the Andy Crab assembly with Jumper exterior meshes and the existing part IDs.

Run in Blender with the v003 .blend loaded.
"""
from pathlib import Path
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

version = Path(__file__).resolve().parents[1]
donor_path = version.parent.parent / 'references/jumper-preview/jumper.glb'
parts = {obj['part_id']: obj for obj in bpy.context.scene.objects if 'part_id' in obj}
assert len(parts) == 20
bpy.ops.import_scene.gltf(filepath=str(donor_path))
donors = {obj.name: obj for obj in bpy.context.selected_objects if obj.type == 'MESH'}
assert len(donors) == 41

shell_fit = Matrix.Translation((0, -.009, -.161)) @ Matrix.Diagonal((1.52, 1.16, 1.32, 1))
claw_fit = Matrix.Translation((0, -.035, -.059)) @ Matrix.Diagonal((1.52, 1.01, .54, 1))
red = bpy.data.materials['Crab | red_shell']
ivory = bpy.data.materials['Crab | ivory']
dark = bpy.data.materials['Crab | belt']
glass = bpy.data.materials['Crab | glass']
cyan = bpy.data.materials['Crab | cyan']


def donor_mesh(name, fit, material=None):
    obj = donors.pop(name)
    obj.matrix_world = fit @ obj.matrix_world
    if material is None:
        color = obj.data.materials[0].node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value
        material = red if color[0] > color[1] * 2 and color[0] > .2 else ivory if min(color[:3]) > .25 else dark
    obj.data.materials.clear()
    obj.data.materials.append(material)
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.remove_doubles(mesh, verts=list(mesh.verts), dist=.000002)
    bmesh.ops.dissolve_degenerate(mesh, edges=list(mesh.edges), dist=.000003)
    bmesh.ops.recalc_face_normals(mesh, faces=list(mesh.faces))
    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.normals_split_custom_set([(0, 0, 0)] * len(obj.data.loops))
    # Preserve machined edges while smoothing the broad molded STL surfaces.
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(33))
    return obj


def combine(part_id, pieces, keep=None):
    old = parts[part_id]
    collection = old.users_collection[0]
    anchor = old.location.copy()
    if keep is None:
        bpy.data.objects.remove(old, do_unlink=True)
    else:
        pieces.insert(0, keep)
    main = pieces[0]
    bpy.ops.object.select_all(action='DESELECT')
    for obj in pieces:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = main
    if len(pieces) > 1:
        bpy.ops.object.join()
    bpy.context.view_layer.update()
    main.data.transform(Matrix.Translation(-anchor) @ main.matrix_world)
    main.matrix_world = Matrix.Translation(anchor)
    if main.name not in collection.objects:
        collection.objects.link(main)
    for other in list(main.users_collection):
        if other != collection:
            other.objects.unlink(main)
    main.name = part_id
    main.data.name = part_id
    main['part_id'] = part_id
    parts[part_id] = main


combine('shell_top', [donor_mesh('upper_shell_link', shell_fit, red)])
chassis = donor_mesh('base_link', shell_fit, dark)
chassis.name = 'chassis_base'
chassis['part_id'] = chassis.name
parts[chassis.name] = chassis
anchor = chassis.matrix_world.translation.copy()
chassis.data.transform(Matrix.Translation(-anchor) @ chassis.matrix_world)
chassis.matrix_world = Matrix.Translation(anchor)
shell_collection = parts['shell_top'].users_collection[0]
if chassis.name not in shell_collection.objects:
    shell_collection.objects.link(chassis)
for collection in list(chassis.users_collection):
    if collection != shell_collection:
        collection.objects.unlink(chassis)
for part_id, prefix in [('claw_left', 'RF_'), ('claw_right', 'LF_')]:
    names = [name for name in sorted(donors) if name.startswith(prefix)
             and '_palm_pad_' not in name and not name.endswith('_finger_tip_link')]
    combine(part_id, [donor_mesh(name, claw_fit, dark if '_grip_insert_' in name else None) for name in names])

visor = donor_mesh('display_module_link', shell_fit, glass)
bpy.context.view_layer.update()
inv = visor.matrix_world.inverted()
eyes = []
for x in (-.055, .055):
    hit, pos, normal, _ = visor.ray_cast(inv @ Vector((x, -.25, .048)), inv.to_3x3() @ Vector((0, 1, 0)))
    assert hit, f'No visor surface at x={x}'
    center = visor.matrix_world @ pos
    direction = (inv.to_3x3().transposed() @ normal).normalized()
    if direction.y > 0:
        direction.negate()
    bpy.ops.mesh.primitive_cube_add(size=1, location=center + direction * .0007)
    eye = bpy.context.object
    eye.rotation_euler = direction.to_track_quat('-Y', 'Z').to_euler()
    eye.scale = (.008, .002, .017)
    eye.data.materials.append(cyan)
    eyes.append(eye)

# Keep the project PCB and connector. Replace the previous lens and eyes.
board = parts['board_esp32s3']
mesh = bmesh.new()
mesh.from_mesh(board.data)
remove = [face for face in mesh.faces if board.data.materials[face.material_index].name in {'Crab | glass', 'Crab | cyan'}]
assert remove
bmesh.ops.delete(mesh, geom=remove, context='FACES')
mesh.to_mesh(board.data)
mesh.free()
board.location.y += .031
combine('board_esp32s3', [visor, *eyes], keep=board)
mount = parts['screen_mount']
mount.location.y += .023
mount.location.z += .013
mount.scale.x = 1.12
mount.scale.z = .94

for obj in donors.values():
    bpy.data.objects.remove(obj, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for obj in parts.values():
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(version / 'exports/mechanical_crab.glb'), export_format='GLB',
                         use_selection=True, export_extras=True, export_animations=False)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(version / 'exports/mechanical_crab.blend'), compress=True)

