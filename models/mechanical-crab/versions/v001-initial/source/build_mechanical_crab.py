"""Build the mechanical crab asset described by 机械螃蟹建模清单.xlsx.

Run with Blender 5.2+:
    blender --background --python build_mechanical_crab.py -- --out-dir <folder>
"""
import bpy
import math
import os
import sys
from mathutils import Vector


def cli_args():
    raw = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out_dir = os.path.dirname(os.path.abspath(__file__))
    if "--out-dir" in raw:
        idx = raw.index("--out-dir")
        if idx + 1 >= len(raw):
            raise ValueError("--out-dir needs a value")
        out_dir = os.path.abspath(raw[idx + 1])
    return {"out_dir": out_dir}


def material(name, base_color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*base_color, 1.0)
    mat.use_nodes = True
    pbr = mat.node_tree.nodes.get("Principled BSDF")
    pbr.inputs["Base Color"].default_value = (*base_color, 1.0)
    pbr.inputs["Metallic"].default_value = metallic
    pbr.inputs["Roughness"].default_value = roughness
    if emission is not None:
        pbr.inputs["Emission Color"].default_value = (*emission, 1.0)
        pbr.inputs["Emission Strength"].default_value = emission_strength
    return mat


def place(obj, name, collection, mat, location=(0, 0, 0), rotation=(0, 0, 0), scale=(1, 1, 1)):
    obj.name = name
    obj.data.name = f"{name}_mesh"
    obj.location = location
    obj.rotation_euler = rotation
    obj.scale = scale
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def cube(name, coll, mat, loc, scale, rot=(0, 0, 0), bevel=0.0, segments=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
    obj = bpy.context.object
    place(obj, name, coll, mat, loc, rot, scale)
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.affect = "EDGES"
        mod.limit_method = "ANGLE"
    return obj


def cylinder(name, coll, mat, loc, radius, depth, rot=(0, 0, 0), verts=24, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=(0, 0, 0))
    obj = bpy.context.object
    place(obj, name, coll, mat, loc, rot)
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
    return obj


def torus(name, coll, mat, loc, major_radius, minor_radius, rot=(0, 0, 0), major_segments=48, minor_segments=10):
    bpy.ops.mesh.primitive_torus_add(major_segments=major_segments, minor_segments=minor_segments,
                                     location=(0, 0, 0), major_radius=major_radius, minor_radius=minor_radius)
    obj = bpy.context.object
    place(obj, name, coll, mat, loc, rot)
    return obj


def sphere(name, coll, mat, loc, radius, scale=(1, 1, 1), segments=24, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=(0, 0, 0))
    obj = bpy.context.object
    place(obj, name, coll, mat, loc, scale=scale)
    return obj


def mesh_from_verts(name, coll, mat, verts, faces):
    mesh = bpy.data.meshes.new(f"{name}_mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    coll.objects.link(obj)
    if mat:
        mesh.materials.append(mat)
    return obj


def prism(name, coll, mat, points, z0, z1, bevel=0.0):
    n = len(points)
    verts = [(x, y, z0) for x, y in points] + [(x, y, z1) for x, y in points]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    obj = mesh_from_verts(name, coll, mat, verts, faces)
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
    return obj


def join_parts(name, coll, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    place(obj, name, coll, None)
    return obj


def finish_mesh(obj, collection, mat=None):
    if mat is not None:
        for slot in obj.material_slots:
            slot.material = mat
        if not obj.material_slots:
            obj.data.materials.append(mat)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def apply_modifiers(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def smart_uv(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if obj.mode != "EDIT":
        bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(island_margin=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")


def build_shell(coll, mats):
    outline = [(1.66, 0.0), (1.48, 0.78), (0.98, 1.22), (0.0, 1.36), (-0.98, 1.22),
               (-1.48, 0.78), (-1.66, 0.0), (-1.48, -0.78), (-0.98, -1.22), (0.0, -1.34),
               (0.98, -1.22), (1.48, -0.78)]
    shell = prism("shell_top", coll, mats["shell"], outline, -0.26, 0.28, bevel=0.055)
    apply_modifiers(shell)
    trim = torus("shell_top_trim", coll, mats["dark"], (0, 0, 0.285), 1.28, 0.045,
                 major_segments=64, minor_segments=8)
    trim.scale = (1.0, 0.82, 1.0)
    ridge = torus("shell_top_ridge", coll, mats["shell_light"], (0, 0, 0.32), 0.72, 0.025,
                  major_segments=48, minor_segments=8)
    ridge.scale = (1.0, 0.78, 1.0)
    for i in range(6):
        a = math.radians(20 + i * 28)
        x, y = math.cos(a) * 1.42, math.sin(a) * 1.12
        cylinder(f"shell_vent_{i}", coll, mats["dark"], (x, y, 0.36), 0.055, 0.115, verts=12)
        cylinder(f"shell_bolt_{i}", coll, mats["metal"], (-x, y, 0.39), 0.045, 0.17, verts=12)
    for x in (-0.22, 0.22):
        cylinder(f"shell_cable_hole_{x}", coll, mats["dark"], (x, -1.02, 0.36), 0.07, 0.14, verts=16)
    shell_parts = [o for o in coll.objects if o.name.startswith("shell_")]
    obj = join_parts("shell_top", coll, shell_parts)
    for poly in obj.data.polygons:
        px, py, pz = poly.center
        if pz > 0.30:
            poly.material_index = 1 if abs(px) < 0.5 and abs(py) < 0.5 else (2 if abs(px) < 1.5 and abs(py) < 1.25 else 3)
        else:
            poly.material_index = 0
    return obj


def build_screen_mount(coll, mats):
    parts = [
        cube("screen_mount_base", coll, mats["shell"], (0, -1.14, 0.08), (0.9, 0.16, 0.08), bevel=0.025),
        cube("screen_mount_back", coll, mats["shell"], (0, -1.23, 0.35), (0.9, 0.08, 0.5), bevel=0.02),
        cube("screen_mount_lip_l", coll, mats["shell_light"], (-0.43, -1.18, 0.36), (0.06, 0.12, 0.5)),
        cube("screen_mount_lip_r", coll, mats["shell_light"], (0.43, -1.18, 0.36), (0.06, 0.12, 0.5)),
    ]
    return join_parts("screen_mount", coll, parts)


def build_sonar_housing(coll, mats):
    body = cube("sonar_housing_body", coll, mats["shell"], (0, -1.43, 0.34), (1.05, 0.30, 0.56), bevel=0.07)
    apply_modifiers(body)
    for x in (-0.26, 0.26):
        ring = torus(f"sonar_housing_ring_{x}", coll, mats["dark"], (x, -1.59, 0.35), 0.19, 0.045,
                     rot=(math.pi / 2, 0, 0), major_segments=28, minor_segments=8)
        ring.scale = (1.0, 1.0, 1.0)
    parts = [o for o in coll.objects if o.name.startswith("sonar_housing")]
    return join_parts("sonar_housing", coll, parts)


def build_claw(coll, mats, side):
    sx = 1 if side == "right" else -1
    name = f"claw_{side}"
    base_parts = []
    base_parts.append(cylinder(f"{name}_arm_1", coll, mats["claw"], (sx * 1.68, 0.55, 0.0),
                               0.16, 0.82, rot=(math.pi / 2, 0, sx * 0.18), verts=20))
    base_parts.append(sphere(f"{name}_joint", coll, mats["dark"], (sx * 2.03, 0.76, 0.0), 0.30,
                             scale=(1, 1.25, 0.9)))
    base_parts.append(cylinder(f"{name}_wrist", coll, mats["metal"], (sx * 2.32, 0.91, 0.0),
                               0.14, 0.54, rot=(math.pi / 2, 0, sx * 0.05), verts=18))
    base_parts.append(cube(f"{name}_palm", coll, mats["claw"], (sx * 2.66, 1.03, 0.0),
                           (0.74, 0.60, 0.39), rot=(0, 0, sx * 0.08), bevel=0.075))
    claw_body = join_parts(name, coll, base_parts)
    for finger in (-1, 1):
        pts = [(sx * 2.84, 1.10 + finger * 0.17), (sx * 3.28, 1.16 + finger * 0.36),
               (sx * 3.62, 1.08 + finger * 0.35), (sx * 3.78, 0.94 + finger * 0.16)]
        finger_obj = prism(f"{name}_finger_{finger}", coll, mats["claw"], pts, -0.11, 0.11, bevel=0.025)
        apply_modifiers(finger_obj)
        pivot = cylinder(f"{name}_pivot_{finger}", coll, mats["metal"], (sx * 2.90, 1.03 + finger * 0.18, 0),
                         0.14, 0.42, rot=(math.pi / 2, 0, 0), verts=16)
        for obj in (finger_obj, pivot):
            finish_mesh(obj, coll, mats["claw"] if obj == finger_obj else mats["metal"])
    return claw_body


def build_leg(coll, mats, side, index):
    sx = 1 if side == "r" else -1
    name = f"leg_{side}{index}"
    y = 0.68 - (index - 1) * 0.45
    hip_x = sx * 1.42
    outward = 1.20 + (index - 1) * 0.16
    parts = []
    parts.append(sphere(f"{name}_hip", coll, mats["gold"], (hip_x, y, -0.10), 0.17, scale=(1, 1, 0.8)))
    parts.append(cylinder(f"{name}_servo", coll, mats["gold"], (hip_x + sx * 0.12, y, -0.10),
                          0.18, 0.58, rot=(0, math.pi / 2, 0), verts=18))
    knee_x = hip_x + sx * outward * 0.58
    knee_y = y + sx * (0.10 if index < 3 else -0.08)
    upper = cylinder(f"{name}_upper", coll, mats["shell"], ((hip_x + knee_x) / 2, (y + knee_y) / 2, -0.11),
                     0.09, math.dist((hip_x, y), (knee_x, knee_y)), verts=12)
    upper.rotation_euler = (math.pi / 2, 0, math.atan2(knee_y - y, knee_x - hip_x))
    parts.append(upper)
    parts.append(sphere(f"{name}_knee", coll, mats["dark"], (knee_x, knee_y, -0.12), 0.16, scale=(1, 1, 0.9)))
    foot_x = knee_x + sx * outward * 0.78
    foot_y = knee_y + (0.06 if index <= 2 else -0.05)
    lower = cylinder(f"{name}_lower", coll, mats["shell_light"], ((knee_x + foot_x) / 2, (knee_y + foot_y) / 2, -0.16),
                     0.065, math.dist((knee_x, knee_y), (foot_x, foot_y)) + 0.10, verts=12)
    lower.rotation_euler = (math.pi / 2, 0, math.atan2(foot_y - knee_y, foot_x - knee_x))
    parts.append(lower)
    parts.append(cylinder(f"{name}_foot", coll, mats["gold"], (foot_x, foot_y, -0.47), 0.055, 0.44, verts=12))
    return join_parts(name, coll, parts)


def build_board(coll, mats, name, loc, size, display=False, headers=False):
    parts = [cube(f"{name}_pcb", coll, mats["pcb"], loc, (size[0], size[1], 0.07), bevel=0.015)]
    if display:
        parts.append(cube(f"{name}_display", coll, mats["screen"], (loc[0], loc[1] + 0.12, loc[2] + 0.10),
                          (0.62, 0.30, 0.10), bevel=0.01))
        parts.append(cube(f"{name}_screen_glow", coll, mats["screen_glow"],
                          (loc[0], loc[1] + 0.12, loc[2] + 0.165), (0.54, 0.23, 0.16)))
    if headers:
        for iy in (-1, 1):
            parts.append(cube(f"{name}_header_{iy}", coll, mats["metal"],
                              (loc[0], loc[1] + iy * (size[1] / 2 - 0.07), loc[2] + 0.075),
                              (size[0] * 0.78, 0.075, 0.07)))
    for px in (-1, 1):
        for py in (-1, 1):
            parts.append(cylinder(f"{name}_standoff_{px}_{py}", coll, mats["metal"],
                                  (loc[0] + px * (size[0] / 2 - 0.07), loc[1] + py * (size[1] / 2 - 0.07), loc[2] + 0.09),
                                  0.045, 0.16, verts=12))
    return join_parts(name, coll, parts)


def build_sensor(coll, mats, side):
    name = f"sensor_ultrasonic_{side}"
    sx = -1 if side == "l" else 1
    loc = (sx * 0.35, -1.56, 0.35)
    parts = [cube(f"{name}_pcb", coll, mats["sensor"], loc, (0.65, 0.22, 0.06), bevel=0.012)]
    for dx in (-0.16, 0.16):
        parts.append(cylinder(f"{name}_transducer_{dx}", coll, mats["metal"],
                              (loc[0] + dx, loc[1] - 0.02, loc[2] + 0.13), 0.13, 0.20,
                              rot=(math.pi / 2, 0, 0), verts=20))
        parts.append(cylinder(f"{name}_transducer_inner_{dx}", coll, mats["dark"],
                              (loc[0] + dx, loc[1] - 0.13, loc[2] + 0.13), 0.085, 0.01,
                              rot=(math.pi / 2, 0, 0), verts=20))
    return join_parts(name, coll, parts)


def build_led_strip(coll, mats):
    ring = torus("led_strip", coll, mats["led"], (0, 0, 0.24), 1.18, 0.045,
                 major_segments=72, minor_segments=8)
    ring.scale = (1.0, 0.80, 1.0)
    leds = []
    for i in range(24):
        a = i * 2 * math.pi / 24
        x, y = math.cos(a) * 1.18, math.sin(a) * 0.944
        leds.append(sphere(f"led_chip_{i}", coll, mats["led_hot"], (x, y, 0.285), 0.035,
                           scale=(1, 1, 0.5), segments=10, rings=6))
    return join_parts("led_strip", coll, [ring] + leds)


def build_capacitor(coll, mats):
    parts = [cylinder("capacitor_can", coll, mats["capacitor"], (0.52, 0.10, 0.03), 0.17, 0.42, verts=24)]
    parts.append(cylinder("capacitor_top", coll, mats["metal"], (0.52, 0.10, 0.25), 0.15, 0.015, verts=24))
    parts.append(cube("capacitor_label", coll, mats["shell_light"], (0.52, -0.07, 0.06), (0.20, 0.015, 0.16)))
    for x in (0.45, 0.59):
        parts.append(cylinder(f"capacitor_pin_{x}", coll, mats["metal"], (x, 0.10, -0.24), 0.022, 0.30, verts=8))
    return join_parts("capacitor", coll, parts)


def build_battery(coll, mats):
    parts = [cube("battery_case", coll, mats["battery"], (0, 0.18, -0.35), (1.20, 0.62, 0.34), bevel=0.06)]
    parts.append(cube("battery_ports", coll, mats["dark"], (0, -0.14, -0.35), (0.45, 0.075, 0.16), bevel=0.01))
    parts.append(cube("battery_usb", coll, mats["metal"], (-0.21, -0.19, -0.35), (0.12, 0.075, 0.06)))
    parts.append(cube("battery_led", coll, mats["led_hot"], (0.22, -0.19, -0.35), (0.08, 0.075, 0.04)))
    return join_parts("battery", coll, parts)


def setup_world(mats):
    world = bpy.data.worlds.new("WORLD_Studio")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.16, 0.18, 0.22, 1)
    bg.inputs["Strength"].default_value = 0.55
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.25
    scene.view_settings.gamma = 1.0
    scene.render.engine = "BLENDER_EEVEE"

    def light(name, loc, energy, color, size=4.0):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.color = color
        data.shape = "DISK"
        data.size = size
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = loc
        direction = Vector((0, 0, 0)) - obj.location
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return obj

    light("LGT_Key", (4, -5, 7), 900, (1.0, 0.94, 0.86), 5)
    light("LGT_Fill", (-5, -2, 4), 550, (0.70, 0.82, 1.0), 6)
    light("LGT_Rim", (0, 6, 5), 900, (1.0, 0.62, 0.42), 4)


def build():
    args = cli_args()
    out_dir = args["out_dir"]
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.collections, bpy.data.lights, bpy.data.cameras):
        for item in list(block):
            if item.users == 0:
                block.remove(item)

    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    asset_root = bpy.data.collections.new("COL_MechanicalCrab")
    scene.collection.children.link(asset_root)
    coll_names = ["COL_OuterShell", "COL_Claws", "COL_Legs", "COL_ControlBoards", "COL_SensorsPower", "COL_Export"]
    colls = {}
    for name in coll_names:
        c = bpy.data.collections.new(name)
        scene.collection.children.link(c)
        colls[name] = c

    mats = {
        "shell": material("MAT_Shell_Gray_PETG", (0.70, 0.73, 0.75), roughness=0.62),
        "shell_light": material("MAT_Shell_LightEdge", (0.84, 0.86, 0.88), roughness=0.55),
        "dark": material("MAT_Dark_Plastic", (0.055, 0.065, 0.075), roughness=0.42),
        "metal": material("MAT_Metal_Silver", (0.62, 0.66, 0.70), metallic=0.82, roughness=0.28),
        "claw": material("MAT_Claw_OrangeRed", (0.95, 0.30, 0.13), roughness=0.38),
        "gold": material("MAT_Leg_Gold", (1.0, 0.66, 0.10), metallic=0.25, roughness=0.34),
        "pcb": material("MAT_PCB_Navy", (0.035, 0.10, 0.24), roughness=0.48),
        "screen": material("MAT_Screen_Bezel", (0.02, 0.025, 0.03), roughness=0.3),
        "screen_glow": material("MAT_Screen_Glow", (0.08, 0.72, 0.92), emission=(0.08, 0.65, 0.95), emission_strength=2.5),
        "sensor": material("MAT_Sensor_Teal_Green", (0.08, 0.60, 0.38), roughness=0.45),
        "led": material("MAT_LED_Ring_Base", (0.22, 0.05, 0.20), roughness=0.35),
        "led_hot": material("MAT_LED_Pink", (1.0, 0.25, 0.72), emission=(1.0, 0.20, 0.68), emission_strength=3.5),
        "capacitor": material("MAT_Capacitor_Purple", (0.18, 0.10, 0.46), metallic=0.25, roughness=0.35),
        "battery": material("MAT_Battery_Gray", (0.14, 0.15, 0.17), roughness=0.58),
    }

    export_names = []
    export_names.append(build_shell(colls["COL_OuterShell"], mats).name)
    export_names.append(build_screen_mount(colls["COL_OuterShell"], mats).name)
    export_names.append(build_sonar_housing(colls["COL_OuterShell"], mats).name)
    export_names.append(build_claw(colls["COL_Claws"], mats, "left").name)
    export_names.append(build_claw(colls["COL_Claws"], mats, "right").name)
    for side in ("r", "l"):
        for i in range(1, 5):
            export_names.append(build_leg(colls["COL_Legs"], mats, side, i).name)
    export_names.append(build_board(colls["COL_ControlBoards"], mats, "board_esp32s3",
                                    (0, -0.42, 0.02), (0.86, 0.58), display=True).name)
    export_names.append(build_board(colls["COL_ControlBoards"], mats, "board_pca9685",
                                    (0, 0.42, 0.02), (0.94, 0.48), headers=True).name)
    export_names.append(build_sensor(colls["COL_SensorsPower"], mats, "l").name)
    export_names.append(build_sensor(colls["COL_SensorsPower"], mats, "r").name)
    export_names.append(build_led_strip(colls["COL_SensorsPower"], mats).name)
    export_names.append(build_capacitor(colls["COL_SensorsPower"], mats).name)
    export_names.append(build_battery(colls["COL_SensorsPower"], mats).name)

    for name in export_names:
        obj = bpy.data.objects[name]
        apply_modifiers(obj)
        for c in list(obj.users_collection):
            if c.name != "COL_Export":
                c.objects.unlink(obj)
        colls["COL_Export"].objects.link(obj)
        mesh = obj.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        smart_uv(obj)
        obj["part_id"] = name

        if name == "screen_mount":
            palette = [mats["shell"], mats["shell_light"]]
        elif name.startswith("claw"):
            palette = [mats["claw"], mats["dark"], mats["metal"]]
        elif name.startswith("leg"):
            palette = [mats["gold"], mats["dark"], mats["shell"], mats["shell_light"]]
        elif name == "board_esp32s3":
            palette = [mats["pcb"], mats["screen"], mats["screen_glow"], mats["metal"]]
        elif name == "board_pca9685":
            palette = [mats["pcb"], mats["metal"]]
        elif name.startswith("sensor_ultrasonic"):
            palette = [mats["sensor"], mats["metal"], mats["dark"]]
        elif name == "led_strip":
            palette = [mats["led"], mats["led_hot"]]
        elif name == "capacitor":
            palette = [mats["capacitor"], mats["metal"], mats["shell_light"]]
        elif name == "battery":
            palette = [mats["battery"], mats["dark"], mats["metal"], mats["led_hot"]]
        else:
            palette = [mats["shell"], mats["dark"], mats["metal"], mats["shell_light"]]
        mesh.materials.clear()
        for mat in palette:
            mesh.materials.append(mat)
        if name in {"board_esp32s3", "board_pca9685", "battery"}:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.mesh.remove_doubles(threshold=0.0005)
            bpy.ops.object.mode_set(mode="OBJECT")
        for poly in mesh.polygons:
            if name.startswith("leg"):
                px, py, pz = poly.center
                if pz < -0.22:
                    poly.material_index = 0
                elif pz < -0.13:
                    poly.material_index = 1
                elif abs(px) > 1.95 or abs(py) > 0.8:
                    poly.material_index = 2
                else:
                    poly.material_index = 3
            elif name.startswith("claw"):
                px, py, pz = poly.center
                if abs(px) > 3.0 or abs(py) > 1.2:
                    poly.material_index = 0
                elif abs(px) > 2.25:
                    poly.material_index = 1 if pz > 0.12 else 0
                else:
                    poly.material_index = 2 if abs(px) > 2.0 else 0
            elif name == "board_esp32s3":
                px, py, pz = poly.center
                poly.material_index = 2 if pz > 0.08 and abs(px) < 0.3 and abs(py + 0.30) < 0.18 else (1 if pz > 0.05 else (0 if pz < 0.035 else 3))
            elif name == "board_pca9685":
                poly.material_index = 1 if poly.center.z > 0.05 else 0
            elif name.startswith("sensor_ultrasonic"):
                poly.material_index = 1 if poly.center.y < -1.54 else 0
            elif name == "led_strip":
                poly.material_index = 1 if poly.center.z > 0.255 else 0
            elif name == "capacitor":
                poly.material_index = 1 if poly.center.z > 0.20 else 0
            elif name == "battery":
                poly.material_index = 1 if poly.center.y < -0.10 else 0
            elif name == "screen_mount":
                poly.material_index = 1 if poly.center.z > 0.4 else 0
            else:
                poly.material_index = 1 if poly.center.z < 0.27 else (2 if abs(poly.center.x) < 0.5 and abs(poly.center.y) < 0.5 else (3 if poly.center.z > 0.295 else 0))

    colls["COL_Export"].hide_render = False
    setup_world(mats)

    blend_path = os.path.join(out_dir, "mechanical_crab.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)

    print("BUILD_OK")
    print(f"OUT_DIR={out_dir}")
    print(f"BLEND={blend_path}")
    print("OBJECTS=" + ",".join(export_names))
    total_tris = 0
    for name in export_names:
        obj = bpy.data.objects[name]
        tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        total_tris += tris
        print(f"TRI {name} {tris}")
    print(f"TOTAL_TRIS={total_tris}")


if __name__ == "__main__":
    build()