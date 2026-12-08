"""Build the assembled web asset with Blender 5.3.

Run: blender --background --factory-startup --python rebuild_mechanical_crab.py
"""

import math
from contextlib import contextmanager
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parent
UNIT = 0.1
FRONT = (0, -1, 0)
PALETTE = {
    "petg": ((.68, .73, .76), 0, .43),
    "titanium": ((.12, .16, .20), .7, .34),
    "rubber": ((.023, .029, .035), 0, .57),
    "steel": ((.59, .65, .70), .82, .28),
    "orange": ((.87, .115, .035), .28, .34),
    "gold": ((.82, .44, .067), .47, .35),
    "navy": ((.026, .062, .165), .1, .43),
    "teal": ((.023, .34, .23), .12, .46),
    "glass": ((.012, .035, .061), .25, .23),
    "cyan": ((.05, .71, .91), 0, .32),
    "pink": ((.94, .085, .38), 0, .35),
    "purple": ((.18, .058, .34), .27, .38),
    "ink": ((.77, .84, .87), 0, .56),
}


@contextmanager
def editable_mesh():
    bm = bmesh.new()
    try:
        yield bm
    finally:
        bm.free()


class Crab:
    def __init__(self):
        bpy.ops.scene.new(type="EMPTY")
        self.scene = bpy.context.scene
        self.scene.name = "Mechanical Crab | Rebuilt"
        self.scene.unit_settings.system = "METRIC"
        self.materials = {}
        self.parts = []
        self.collection = self.scene.collection
        for key, (color, metal, roughness) in PALETTE.items():
            material = bpy.data.materials.new(f"Crab | {key}")
            material.diffuse_color = (*color, 1)
            material.use_nodes = True
            node = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
            node.inputs["Base Color"].default_value = (*color, 1)
            node.inputs["Metallic"].default_value = metal
            node.inputs["Roughness"].default_value = roughness
            if key in {"pink", "cyan"}:
                node.inputs["Emission Color"].default_value = (*color, 1)
                node.inputs["Emission Strength"].default_value = 1.7
            self.materials[key] = material

    def layer(self, name):
        self.collection = bpy.data.collections.new(name)
        self.scene.collection.children.link(self.collection)

    def activate(self, obj):
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj

    def surface(self, obj, name, mat, bevel=0, segments=2):
        obj.name = name
        obj.data.materials.append(self.materials[mat])
        for collection in list(obj.users_collection):
            collection.objects.unlink(obj)
        self.collection.objects.link(obj)
        if bevel:
            self.activate(obj)
            mod = obj.modifiers.new("Machined edge", "BEVEL")
            mod.width = bevel
            mod.segments = segments
            mod.limit_method = "ANGLE"
            mod.harden_normals = True
            bpy.ops.object.modifier_apply(modifier=mod.name)
        return obj

    def box(self, name, center, size, mat, bevel=0, angle=0):
        bpy.ops.mesh.primitive_cube_add(size=1, location=center)
        obj = bpy.context.object
        obj.data.transform(Matrix.Diagonal((*size, 1)))
        obj.rotation_euler.z = angle
        return self.surface(obj, name, mat, min(bevel, min(size) * .4))

    def axis(self, name, center, radius, depth, mat, normal=(0, 0, 1), sides=24, bevel=0):
        bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth, location=center)
        obj = bpy.context.object
        obj.rotation_euler = Vector(normal).to_track_quat("Z", "Y").to_euler()
        for poly in obj.data.polygons:
            poly.use_smooth = len(poly.vertices) == 4
        return self.surface(obj, name, mat, min(bevel, depth * .4, radius * .4))

    def beam(self, name, start, end, width, thickness, mat, bevel):
        start, end = Vector(start), Vector(end)
        direction = end - start
        obj = self.box(name, (start + end) / 2, (width, thickness, direction.length), mat, bevel)
        obj.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
        return obj

    def mesh(self, name, verts, faces, mat, bevel=0):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        with editable_mesh() as bm:
            bm.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            bm.to_mesh(mesh)
        obj = bpy.data.objects.new(name, mesh)
        return self.surface(obj, name, mat, bevel)

    def profile(self, name, rings, mat, sides=64, closed=True):
        verts = [
            (rx * math.cos(a), ry * math.sin(a), z)
            for rx, ry, z in rings
            for a in (2 * math.pi * i / sides for i in range(sides))
        ]
        faces = [
            (r * sides + i, r * sides + (i + 1) % sides,
             ((r + 1) % len(rings)) * sides + (i + 1) % sides, ((r + 1) % len(rings)) * sides + i)
            for r in range(len(rings) if closed else len(rings) - 1)
            for i in range(sides)
        ]
        if not closed:
            faces.extend((tuple(reversed(range(sides))), tuple(range(len(verts) - sides, len(verts)))))
        obj = self.mesh(name, verts, faces, mat)
        for poly in obj.data.polygons:
            poly.use_smooth = len(poly.vertices) == 4
        return obj

    def outline(self, name, xy, bottom, top, mat, bevel):
        n = len(xy)
        verts = [(x, y, level) for level in (bottom, top) for x, y in xy]
        faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
        faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
        return self.mesh(name, verts, faces, mat, bevel)

    def cut(self, obj, cutter):
        self.activate(obj)
        modifier = obj.modifiers.new("Through opening", "BOOLEAN")
        modifier.operation = "DIFFERENCE"
        modifier.object = cutter
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cutter, do_unlink=True)

    def join(self, name, objects, pivot):
        self.activate(objects[0])
        for obj in objects[1:]:
            obj.select_set(True)
        if len(objects) > 1:
            bpy.ops.object.join()
        obj = bpy.context.object
        bpy.context.view_layer.update()
        transform = Matrix.Translation(-Vector(pivot)) @ obj.matrix_world
        obj.data.transform(Matrix.Scale(UNIT, 4) @ transform)
        obj.matrix_world = Matrix.Translation(Vector(pivot) * UNIT)
        with editable_mesh() as bm:
            bm.from_mesh(obj.data)
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            bmesh.ops.triangulate(bm, faces=list(bm.faces))
            bm.to_mesh(obj.data)
        obj.name = name
        assert obj.name == name, obj.name
        obj.data.name = name
        obj["part_id"] = name
        self.parts.append(obj)
        return obj

    def shell(self):
        shell = self.profile("Hollow PETG carapace", [
            (1.59, 1.22, .035), (1.65, 1.25, .09), (1.65, 1.25, .23),
            (1.59, 1.19, .42), (1.41, 1.04, .59), (1.13, .83, .70),
            (.76, .56, .755), (.35, .26, .771), (.08, .06, .774),
            (.08, .06, .701), (.35, .26, .698), (.76, .56, .682),
            (1.10, .80, .629), (1.36, .99, .52), (1.52, 1.12, .37),
            (1.57, 1.18, .21), (1.57, 1.18, .035),
        ], "petg")
        crown = self.profile("Flush crown badge", [(.12, .10, .699), (.12, .10, .764),
                                                   (.105, .086, .784)], "titanium", 32, False)
        self.cut(shell, self.box("Display opening cutter", (0, -1.11, .438), (.77, .55, .29), "petg", .038))
        for x in (-1.12, 1.12):
            self.cut(shell, self.axis("Cable pass-through cutter", (x, .42, .56), .063, .45, "petg", sides=20))
        with editable_mesh() as bm:
            bm.from_mesh(shell.data)
            for edge in bm.edges:
                if edge.is_manifold and edge.calc_face_angle() > .55:
                    edge.smooth = False
            bm.to_mesh(shell.data)
        lip = self.profile("Chassis seating flange", [
            (1.57, 1.18, -.129), (1.61, 1.20, -.10), (1.61, 1.20, .055),
            (1.57, 1.18, .068), (1.48, 1.08, .068), (1.48, 1.08, -.129),
        ], "titanium")
        tray = self.profile("Electronics tray", [(1.46, 1.07, -.13), (1.49, 1.10, -.105),
                                                  (1.49, 1.10, -.067)], "titanium", 64, False)
        self.join("shell_top", [shell, crown, lip, tray], (0, 0, .17))

    def face(self):
        parts = [
            self.box("Display bracket base", (0, -1.04, .245), (.84, .35, .095), "petg", .025),
            self.box("Display bracket back", (0, -1.00, .412), (.84, .11, .30), "petg", .026),
        ]
        for x in (-.357, .357):
            parts.append(self.box("Screen retaining tab", (x, -1.11, .395), (.105, .15, .27), "petg", .014))
            parts.append(self.beam("Bracket strut", (x, -1.02, .21), (x, -.80, -.064), .075, .075, "titanium", .012))
            parts.append(self.axis("Bracket standoff", (x, -.915, .27), .042, .078, "petg", sides=24, bevel=.008))
            parts.append(self.axis("Bracket fastener", (x, -.915, .317), .024, .022, "steel", sides=12, bevel=.004))
        self.join("screen_mount", parts, (0, -1.02, .29))

        housing = self.box("PETG dual sonar bezel", (0, -1.27, .015), (1.40, .32, .45), "petg", .095)
        parts = [housing]
        for x in (-.345, .345):
            self.cut(housing, self.axis("Sonar bore cutter", (x, -1.27, .015), .215, .55, "petg", FRONT, 40))
            rim = self.profile("Recessed sonar liner", [
                (.218, .218, -.061), (.216, .216, .061), (.193, .193, .061), (.186, .186, -.061)
            ], "titanium", 40)
            rim.location = (x, -1.382, .015)
            rim.rotation_euler.x = math.pi / 2
            parts.append(rim)
        self.join("sonar_housing", parts, (0, -1.24, .015))

    def claw(self, side, sign):
        hip = (sign * 1.08, -.78, -.005)
        wrist = (sign * 1.67, -1.27, .019)
        palm = (sign * 1.83, -1.51, .026)
        parts = [
            self.axis("Shoulder turntable", hip, .174, .215, "titanium", bevel=.012),
            self.beam("Shoulder actuator cradle", hip, wrist, .205, .17, "orange", .033),
            self.box("SG90 claw servo housing", wrist, (.29, .27, .215), "titanium", .034, sign * .28),
            self.beam("Wrist yoke", wrist, palm, .265, .175, "steel", .027),
            self.box("Orange jaw carrier", palm, (.47, .29, .23), "orange", .054, sign * .14),
        ]
        horn = (wrist[0], wrist[1] - .075, .145)
        parts.append(self.axis("Claw servo horn", horn, .052, .051, "titanium", sides=16, bevel=.005))
        for jaw in (-1, 1):
            # Each jaw pivots about its own pin and curves inward towards the grip.
            coords = [(.104, .075), (.204, .115), (.275, .23), (.285, .38),
                      (.224, .58), (.102, .76), (.041, .78), (.058, .68),
                      (.143, .49), (.155, .34), (.105, .235), (.068, .159)]
            xy = [(palm[0] + sign * (jaw * u + .20 * v), palm[1] - v) for u, v in coords]
            parts.append(self.outline("Forged pincer jaw", xy, -.061, .097, "orange", .025))
            x = palm[0] + sign * (jaw * .129 + .023)
            y = palm[1] - .117
            parts.append(self.axis("Jaw hinge pin", (x, y, .051), .069, .19, "titanium", bevel=.009))
            parts.append(self.axis("Jaw pivot fastener", (x, y, .149), .036, .028, "steel", sides=8, bevel=.004))
            start = (horn[0], horn[1], .169)
            end = (x, y, .174)
            parts.append(self.beam("Servo linkage", start, end, .048, .039, "steel", .007))
            for v in (.31, .415, .52):
                u = .142 if v < .5 else .123
                parts.append(self.box("Jaw grip insert", (palm[0] + sign * (jaw * u + .20 * v),
                                                             palm[1] - v, .015),
                                      (.044, .059, .086), "rubber", .007, sign * jaw * .2))
        self.join(f"claw_{side}", parts, hip)

    def leg(self, side, sign, index):
        hip_y, hip_x, spread, reach = [
            (.86, 1.13, .68, 1.08), (.55, 1.42, .35, 1.41),
            (.13, 1.55, .04, 1.49), (-.31, 1.49, -.34, 1.24),
        ][index - 1]
        hip = Vector((sign * hip_x, hip_y, -.085))
        knee = hip + Vector((sign * reach * .52, spread * .53, .17))
        ankle = hip + Vector((sign * reach * .95, spread, -.43))
        toe = ankle + Vector((sign * .09, 0, -.165))
        heading = math.atan2(spread, sign * reach)
        pin = (-math.sin(heading), math.cos(heading), 0)
        servo = hip + (knee - hip) * .23
        parts = [
            self.box("Chassis servo saddle", hip, (.30, .195, .22), "titanium", .027, heading),
            self.box("Gold SG90 enclosure", servo, (.30, .215, .23), "gold", .025, heading),
            self.axis("Servo horn", servo + Vector((0, 0, .124)), .081, .039, "steel", bevel=.006),
            self.beam("Upper actuator arm", servo, knee, .14, .135, "titanium", .025),
            self.beam("Gold upper armor", servo.lerp(knee, .45) + Vector((0, 0, .062)),
                      knee + Vector((0, 0, .055)), .145, .076, "gold", .017),
            self.axis("Knee hinge", knee, .119, .237, "gold", pin, bevel=.012),
            self.beam("Tapered shin base", knee, ankle, .131, .103, "titanium", .022),
            self.beam("Gold shin spine", knee.lerp(ankle, .14) + Vector((0, 0, .043)),
                      knee.lerp(ankle, .72) + Vector((0, 0, .034)), .136, .073, "gold", .014),
            self.axis("Ankle hinge", ankle, .071, .142, "steel", pin, sides=16, bevel=.006),
            self.beam("Narrow traction foot", ankle, toe, .085, .072, "rubber", .016),
        ]
        for direction in (-1, 1):
            offset = Vector(pin) * direction * .128
            parts.append(self.axis("Knee end cap", knee + offset, .072, .035, "steel", pin, 20, .007))
            parts.append(self.axis("Hex knee fastener", knee + offset * 1.17, .034, .02, "titanium", pin, 6))
        self.join(f"leg_{side}{index}", parts, hip)

    def display(self):
        # The PCB mounts vertically in the bracket so its OLED faces the shell aperture.
        parts = [self.box("LILYGO navy PCB", (0, -1.047, .427), (.63, .034, .255), "navy", .012)]
        parts += [
            self.box("Display metal backing", (0, -1.080, .435), (.617, .045, .231), "steel", .016),
            self.box("OLED cover glass", (0, -1.107, .435), (.591, .024, .204), "glass", .016),
            self.box("Controller package", (.149, -1.019, .43), (.12, .032, .11), "rubber", .006),
            self.box("USB-C connector shell", (.315, -1.024, .409), (.065, .055, .088), "steel", .009),
        ]
        for x in (-.102, .102):
            parts.append(self.box("Expression eye pixel", (x, -1.120, .446), (.064, .008, .067), "cyan", .011))
        parts.append(self.box("Expression mouth pixel", (0, -1.120, .390), (.077, .008, .012), "cyan", .003))
        for x in (-.281, .281):
            for z in (.327, .527):
                parts.append(self.axis("PCB standoff screw", (x, -1.091, z), .014, .055, "steel", FRONT, 12, .003))
        self.join("board_esp32s3", parts, (0, -1.047, .427))

    def driver(self):
        cy = .38
        parts = [
            self.box("PCA9685 navy PCB", (0, cy, -.047), (1.22, .55, .036), "navy", .020),
            self.box("PWM controller IC", (0, cy, .001), (.21, .165, .062), "rubber", .010),
            self.box("Power terminal housing", (-.48, .32, .028), (.15, .19, .117), "teal", .014),
            self.box("PWM header frame", (0, .572, .004), (.98, .117, .065), "titanium", .007),
        ]
        for i in range(16):
            for y in (.535, .571, .607):
                parts.append(self.box("PWM header pin", ((i - 7.5) * .057, y, .060), (.014, .014, .057), "gold"))
        for x in (-.55, .55):
            for y in (.16, .60):
                parts.append(self.axis("Board standoff", (x, y, -.038), .027, .10, "steel", sides=12, bevel=.004))
        for i in range(7):
            for side in (-1, 1):
                parts.append(self.box("IC pin", ((i - 3) * .024, cy + side * .085, -.006), (.01, .041, .013), "steel"))
        for y in (.275, .365):
            parts.append(self.axis("Terminal screw", (-.48, y, .091), .025, .016, "steel", sides=12))
        self.join("board_pca9685", parts, (0, cy, -.047))

    def sensor(self, side, x):
        parts = [self.box("HC-SR04P teal PCB", (x, -1.223, .015), (.345, .033, .198), "teal", .013)]
        for dx in (-.087, .087):
            parts.append(self.axis("Brushed transducer can", (x + dx, -1.327, .015), .080, .189,
                                   "steel", FRONT, 32, .011))
            parts.append(self.axis("Acoustic membrane", (x + dx, -1.424, .015), .059, .016, "titanium", FRONT, 24, .005))
            for i in range(5):
                parts.append(self.box("Membrane grille", (x + dx, -1.434, .015 + (i - 2) * .017),
                                      (.086 if i in (0, 4) else .105, .008, .007), "rubber"))
        for dx in (-.045, -.015, .015, .045):
            parts.append(self.box("Signal header pin", (x + dx, -1.213, -.086), (.012, .021, .050), "gold"))
        self.join(f"sensor_ultrasonic_{side}", parts, (x, -1.223, .015))

    def strip(self):
        parts = [self.profile("Flexible elliptical WS2812 PCB", [
            (1.61, 1.21, -.091), (1.63, 1.23, -.087), (1.63, 1.23, -.035),
            (1.61, 1.21, -.03), (1.598, 1.188, -.03), (1.598, 1.188, -.091),
        ], "titanium", 96)]
        for i in range(32):
            angle = i * math.tau / 32
            x, y = math.cos(angle), math.sin(angle)
            if y < -.82 and abs(x) < .45:
                continue
            parts.append(self.box("WS2812 package", (1.629 * x, 1.228 * y, -.058),
                                  (.086, .045, .049), "rubber", .008, angle + math.pi / 2))
            parts.append(self.box("Pink RGB emitter", (1.652 * x, 1.251 * y, -.058),
                                  (.058, .017, .031), "pink", 0, angle + math.pi / 2))
        self.join("led_strip", parts, (0, 0, -.057))

    def power(self):
        x, y = .81, .38
        can = self.axis("Purple electrolytic sleeve", (x, y, .083), .11, .255, "purple", sides=48, bevel=.012)
        cap = self.axis("Aluminum vent cap", (x, y, .211), .094, .018, "steel", sides=48, bevel=.006)
        for angle in (-math.pi / 4, math.pi / 4):
            self.cut(cap, self.box("Pressure vent cutter", (x, y, .222), (.142, .008, .018), "steel", angle=angle))
        parts = [can, cap]
        for dx in (-.036, .036):
            parts.append(self.axis("Radial lead", (x + dx, y, -.054), .011, .071, "steel", sides=12))
        parts.append(self.box("Polarity stripe", (x, y - .108, .085), (.038, .009, .209), "ink", .003))
        self.join("capacitor", parts, (x, y, -.052))

        battery = self.box("Rounded power bank shell", (0, .0, -.237), (1.14, .73, .23), "purple", .064)
        self.cut(battery, self.box("USB port pocket cutter", (-.27, -.363, -.234),
                                   (.233, .20, .099), "purple", .012))
        parts = [
            battery,
            self.box("Recessed USB receptacle", (-.27, -.317, -.234), (.215, .057, .083), "steel", .012),
            self.box("USB port insulator", (-.27, -.348, -.234), (.169, .009, .055), "rubber", .005),
            self.box("USB contact tongue", (-.27, -.357, -.236), (.142, .019, .016), "ink", .003),
            self.box("Battery mounting saddle", (0, .0, -.134), (1.06, .63, .038), "titanium", .009),
        ]
        for i in range(4):
            parts.append(self.box("Battery charge indicator", (.10 + i * .062, -.365, -.233),
                                  (.028, .016, .021), "pink" if i < 3 else "rubber", .006))
        self.join("battery", parts, (0, 0, -.237))

    def presentation(self):
        world = bpy.data.worlds.new("Crab studio")
        world.use_nodes = True
        node = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
        node.inputs[0].default_value = (.22, .28, .38, 1)
        node.inputs[1].default_value = .43
        self.scene.world = world
        self.layer("Studio")
        center = Vector((0, -.018, -.002))
        cam_data = bpy.data.cameras.new("Assembly camera")
        camera = bpy.data.objects.new("Assembly camera", cam_data)
        self.collection.objects.link(camera)
        camera.location = (.47, -.76, .48)
        camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = .77
        self.scene.camera = camera
        for name, loc, color, energy, size in [
            ("Key", (.10, -.45, .62), (1, .91, .83), 33, .42),
            ("Fill", (-.40, -.21, .26), (.65, .79, 1), 18, .38),
            ("Rim", (.14, .39, .47), (.78, .87, 1), 38, .30),
        ]:
            data = bpy.data.lights.new(name, "AREA")
            data.energy, data.size, data.color = energy, size, color
            light = bpy.data.objects.new(name, data)
            self.collection.objects.link(light)
            light.location = loc
            light.rotation_euler = (center - light.location).to_track_quat("-Z", "Y").to_euler()
        self.scene.view_settings.exposure = -.85
        self.scene.render.resolution_x = 1400
        self.scene.render.resolution_y = 1050
        for screen in bpy.data.screens:
            for area in screen.areas:
                if area.type == "VIEW_3D":
                    view = area.spaces.active
                    view.shading.color_type = "MATERIAL"
                    view.overlay.show_floor = False
                    view.overlay.show_axis_x = False
                    view.overlay.show_axis_y = False
                    view.overlay.show_extras = False
                    view.region_3d.view_distance = .82
                    view.region_3d.view_location = center
                    view.region_3d.view_rotation = camera.rotation_euler.to_quaternion()


def build(output=ROOT / "rebuild"):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    crab = Crab()
    crab.layer("01 Shell and mounts")
    crab.shell()
    crab.face()
    crab.layer("02 Pincers")
    for side, sign in (("left", -1), ("right", 1)):
        crab.claw(side, sign)
    crab.layer("03 Walking legs")
    for side, sign in (("l", -1), ("r", 1)):
        for index in range(1, 5):
            crab.leg(side, sign, index)
    crab.layer("04 Controllers")
    crab.display()
    crab.driver()
    crab.layer("05 Sensors and power")
    crab.sensor("l", -.345)
    crab.sensor("r", .345)
    crab.strip()
    crab.power()
    crab.presentation()

    bpy.ops.object.select_all(action="DESELECT")
    counts = {}
    for obj in crab.parts:
        counts[obj.name] = len(obj.data.polygons)
        with editable_mesh() as bm:
            bm.from_mesh(obj.data)
            assert all(edge.is_manifold and edge.is_contiguous for edge in bm.edges), obj.name
            assert all(face.calc_area() > 1e-13 for face in bm.faces), (obj.name, [(f.calc_area(), tuple(f.calc_center_median())) for f in bm.faces if f.calc_area() <= 1e-13][:12])
        obj.select_set(True)
    assert len(counts) == 20 and 1000 <= min(counts.values()) <= max(counts.values()) <= 5000 and sum(counts.values()) <= 50000, counts
    bpy.ops.export_scene.gltf(filepath=str(output / "mechanical_crab.glb"), export_format="GLB",
                             use_selection=True, use_active_scene=True, export_extras=True)
    bpy.ops.object.select_all(action="DESELECT")
    if bpy.app.background and __name__ == "__main__":
        for scene in list(bpy.data.scenes):
            if scene != crab.scene:
                bpy.data.scenes.remove(scene)
        bpy.ops.wm.save_as_mainfile(filepath=str(output / "mechanical_crab.blend"), compress=True)
    else:
        bpy.data.libraries.write(str(output / "mechanical_crab.blend"), {crab.scene}, compress=True)
    print("REBUILT", sum(counts.values()), counts)
    return crab


if __name__ == "__main__":
    build()

