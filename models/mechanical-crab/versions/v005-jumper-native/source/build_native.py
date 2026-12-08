"""Repackage the complete Jumper exterior for the Andy Crab parts contract.

Run with the Andy Crab v003 Blender scene loaded. All exterior STL-derived
meshes receive the same transform. Original assembly pose and colors are kept.
"""
from pathlib import Path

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
fit = Matrix.Translation((0, 0, -.155)) @ Matrix.Scale(1.38, 4)
cyan = bpy.data.materials['Crab | cyan']


def collection_of(part_id):
    return parts[part_id].users_collection[0]


def package(part_id, pieces, collection):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in pieces:
        obj.select_set(True)
    main = pieces[0]
    bpy.context.view_layer.objects.active = main
    if len(pieces) > 1:
        bpy.ops.object.join()
    bpy.context.view_layer.update()
    world = main.matrix_world.copy()
    bounds = [world @ Vector(corner) for corner in main.bound_box]
    anchor = (bounds[0] + bounds[6]) / 2
    main.data.transform(Matrix.Translation(-anchor) @ world)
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


for obj in donors.values():
    obj.matrix_world = fit @ obj.matrix_world

groups = {
    'shell_top': ['upper_shell_link'],
    'chassis_base': ['base_link'],
    'claw_left': [name for name in donors if name.startswith('RF_')],
    'claw_right': [name for name in donors if name.startswith('LF_')],
    'leg_l1': [name for name in donors if name.startswith('RM_')],
    'leg_l2': [name for name in donors if name.startswith('RR_')],
    'leg_r1': [name for name in donors if name.startswith('LM_')],
    'leg_r2': [name for name in donors if name.startswith('LR_')],
}
for part_id, names in groups.items():
    old = parts.get(part_id)
    collection = collection_of(part_id if old else 'shell_top')
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    package(part_id, [donors.pop(name) for name in names], collection)
for part_id in ('leg_l3', 'leg_l4', 'leg_r3', 'leg_r4'):
    bpy.data.objects.remove(parts.pop(part_id), do_unlink=True)

visor = donors.pop('display_module_link')
bpy.context.view_layer.update()
inv = visor.matrix_world.inverted()
eyes = []
for x in (-.047, .047):
    hit, position, normal, _ = visor.ray_cast(inv @ Vector((x, -.30, .060)), inv.to_3x3() @ Vector((0, 1, 0)))
    assert hit
    direction = (inv.to_3x3().transposed() @ normal).normalized()
    if direction.y > 0:
        direction.negate()
    bpy.ops.mesh.primitive_cube_add(size=1, location=visor.matrix_world @ position + direction * .001)
    eye = bpy.context.object
    eye.rotation_euler = direction.to_track_quat('-Y', 'Z').to_euler()
    eye.scale = (.009, .0018, .016)
    eye.data.materials.append(cyan)
    eyes.append(eye)

board = parts['board_esp32s3']
mesh = bmesh.new()
mesh.from_mesh(board.data)
old_face = [f for f in mesh.faces if board.data.materials[f.material_index].name in {'Crab | glass', 'Crab | cyan'}]
bmesh.ops.delete(mesh, geom=old_face, context='FACES')
mesh.to_mesh(board.data)
mesh.free()
board.location = (0, -.090, .057)
board.scale = (.74, .74, .74)
package('board_esp32s3', [board, visor, *eyes], collection_of('board_esp32s3'))

# Pack project hardware inside the donor envelope for the display assembly.
# These placements do not specify mounts, clearances, or printed dimensions.
layout = {
    'screen_mount': ((0, -.098, .058), .83),
    'board_pca9685': ((0, .029, .025), .79),
    'battery': ((0, .026, -.001), .75),
    'capacitor': ((.064, .056, .013), .70),
    'led_strip': ((0, .013, .043), .83),
    'sonar_housing': ((0, -.079, .006), .71),
    'sensor_ultrasonic_l': ((-.023, -.105, .007), .63),
    'sensor_ultrasonic_r': ((.023, -.105, .007), .63),
}
for part_id, (location, scale) in layout.items():
    parts[part_id].location = location
    parts[part_id].data.transform(Matrix.Scale(scale, 4))
for obj in donors.values():
    bpy.data.objects.remove(obj, do_unlink=True)

assert len(parts) == 17
bpy.ops.object.select_all(action='DESELECT')
for obj in parts.values():
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(version / 'exports/mechanical_crab.glb'),
                         export_format='GLB', use_selection=True,
                         export_extras=True, export_animations=False)
scene = bpy.context.scene
scene.camera.data.ortho_scale = .82
scene.camera.rotation_euler = (Vector((0, -.035, .005)) - scene.camera.location).to_track_quat('-Z', 'Y').to_euler()
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(version / 'exports/mechanical_crab.blend'), compress=True)
