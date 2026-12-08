"""Build the red photo-reference variant using the existing engineering part contract."""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

VERSION = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(VERSION.parent / 'v001-initial' / 'source'))
import rebuild_mechanical_crab as base


def linear_rgb(hex_code):
    channels = [int(hex_code[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((c + .055) / 1.055) ** 2.4 if c > .04045 else c / 12.92 for c in channels)


class ReferenceCrab(base.Crab):
    def __init__(self):
        base.PALETTE.update({
            'red_shell': (linear_rgb('CE2D1D'), 0, .40),
            'red_arm': (linear_rgb('B72A1C'), 0, .43),
            'ivory': (linear_rgb('DBD8D0'), .12, .35),
            'belt': (linear_rgb('1F2023'), .18, .35),
            'glass': (linear_rgb('081014'), .28, .19),
            'cyan': (linear_rgb('73FCFC'), 0, .26),
        })
        super().__init__()
        self.scene.name = 'Andy Crab | Red reference'
        for name in ('red_shell', 'red_arm', 'glass'):
            shader = next(node for node in self.materials[name].node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
            shader.inputs['Coat Weight'].default_value = .11 if name != 'glass' else .28
            if name != 'glass':
                shader.inputs['Specular IOR Level'].default_value = .28
            shader.inputs['Coat Roughness'].default_value = .25

    def loft(self, name, sections, material, exponent=3.2, axis='z', hollow=False, capped_roof=None):
        # The straight front and rounded shoulders come from the photographed shell, not an ellipse.
        sides = 80
        vertices = []
        for width, depth, height in sections:
            for i in range(sides):
                angle = math.tau * i / sides
                c, s = math.cos(angle), math.sin(angle)
                x = width * math.copysign(abs(c) ** (2 / exponent), c)
                y = depth * math.copysign(abs(s) ** (2 / exponent), s)
                vertices.append((x, y, height) if axis == 'z' else (x, height, y + .314))
        faces = [(j*sides+i, j*sides+(i+1)%sides, ((j+1)%len(sections))*sides+(i+1)%sides,
                  ((j+1)%len(sections))*sides+i)
                 for j in range(len(sections) if hollow else len(sections)-1)
                 if j != capped_roof for i in range(sides)]
        if capped_roof is not None:
            faces.extend(tuple(range(index*sides, (index+1)*sides)) for index in (capped_roof, capped_roof+1))
        if not hollow:
            faces += [tuple(range(sides)), tuple(range(len(vertices)-sides, len(vertices)))]
        obj = self.mesh(name, vertices, faces, material)
        for polygon in obj.data.polygons:
            polygon.use_smooth = len(polygon.vertices) == 4
        return obj

    def sweep(self, name, stations, material):
        # Each station defines a center, its silhouette half-width, and its half-thickness.
        count = 20
        points = [Vector(center) for center, _, _ in stations]
        vertices = []
        for i, (_, width, height) in enumerate(stations):
            longitudinal = (points[min(i+1, len(points)-1)] - points[max(i-1, 0)]).normalized()
            lateral = Vector((-longitudinal.y, longitudinal.x, 0)).normalized()
            vertical = longitudinal.cross(lateral)
            for j in range(count):
                a = math.tau * j / count
                vertices.append(points[i] + math.cos(a)*width*lateral + math.sin(a)*height*vertical)
        faces = [(i*count+j, i*count+(j+1)%count, (i+1)*count+(j+1)%count, (i+1)*count+j)
                 for i in range(len(points)-1) for j in range(count)]
        faces += [tuple(range(count)), tuple(range(len(vertices)-count, len(vertices)))]
        obj = self.mesh(name, vertices, faces, material)
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        self.activate(obj)
        modifier = obj.modifiers.new('Molded shell radii', 'SUBSURF')
        modifier.levels = 1
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        return obj

    def shell(self):
        shell = self.loft('Radiused red carapace', [
            (1.29,1.06,.035),(1.39,1.15,.082),(1.455,1.207,.177),(1.481,1.224,.286),
            (1.47,1.22,.433),(1.43,1.19,.57),(1.34,1.117,.682),(1.21,1.015,.741),
            (1.03,.87,.767),(.73,.62,.779),(.36,.30,.786),
            (.36,.30,.725),(.73,.62,.719),(1.02,.86,.700),(1.18,.99,.674),
            (1.28,1.05,.62),(1.345,1.12,.54),(1.403,1.158,.407),(1.408,1.159,.27),
            (1.39,1.144,.196),(1.33,1.09,.10),(1.26,1.025,.035),
        ], 'red_shell', 3.65, hollow=True, capped_roof=10)
        cutter = self.loft('Visor opening cutter', [(.735,.251,-1.46),(.735,.251,-.91)], 'belt', 4.1, axis='y')
        self.cut(shell, cutter)
        with base.editable_mesh() as mesh:
            mesh.from_mesh(shell.data)
            base.bmesh.ops.remove_doubles(mesh, verts=list(mesh.verts), dist=.0002)
            mesh.to_mesh(shell.data)
        belt = self.loft('Charcoal lower body seam', [
            (1.245,1.025,-.247),(1.335,1.11,-.215),(1.386,1.16,-.159),
            (1.405,1.177,-.083),(1.403,1.178,.014),(1.36,1.14,.082),(1.309,1.086,.103),
            (1.245,1.022,.083),(1.261,1.047,.024),(1.273,1.058,-.098),(1.236,1.018,-.181),
            (1.194,.977,-.229),
        ], 'belt', 3.45, hollow=True)
        belt.data.transform(base.Matrix.Translation((0,0,.026)) @ base.Matrix.Diagonal((1,1,.72,1)))
        self.join('shell_top', [shell, belt], (0,0,.26))

    def face(self):
        bracket = self.loft('Inset dark visor surround', [
            (.682,.208,-1.206),(.714,.231,-1.190),(.727,.242,-1.166),(.728,.242,-1.108),
            (.712,.228,-1.049),(.649,.182,-1.024),(.626,.164,-1.047),(.633,.176,-1.165),(.647,.187,-1.199),
        ], 'glass', 4.35, axis='y', hollow=True)
        self.join('screen_mount', [bracket], (0,-1.14,.314))
        tray = self.box('Recessed sensor support', (0,-.83,-.208), (.97,.39,.24), 'belt', .068)
        self.join('sonar_housing', [tray], (0,-.83,-.208))

    def display(self):
        lens = self.loft('Satin black visor glass', [
            (.615,.164,-1.235),(.664,.189,-1.222),(.694,.209,-1.195),(.698,.211,-1.157),(.657,.182,-1.122),
        ], 'glass', 4.1, axis='y')
        board = self.box('T-Display-S3 controller PCB', (0,-1.088,.316), (.63,.052,.255), 'navy', .012)
        usb = self.box('USB-C connector', (.312,-1.073,.288), (.065,.069,.086), 'steel', .009)
        eyes = [self.box('Vertical cyan eye', (x,-1.236,.318), (.092,.015,.187), 'cyan', .009)
                for x in (-.421,.421)]
        self.join('board_esp32s3', [lens,board,usb,*eyes], (0,-1.12,.315))

    def claw(self, side, sign):
        def xyz(x, y, z):
            return (x*sign, y, z)

        shoulder = xyz(.91,-.73,-.107)
        palm = xyz(1.66,-1.39,-.15)
        arm = self.sweep('Red shoulder shell', [
            (shoulder,.10,.09),(xyz(1.11,-.86,-.107),.149,.107),
            (xyz(1.31,-1.01,-.109),.19,.117),(xyz(1.44,-1.14,-.137),.15,.108),
        ], 'red_arm')
        connector = self.sweep('Ivory wrist bridge', [
            (xyz(1.37,-1.073,-.125),.113,.089),(xyz(1.49,-1.213,-.142),.12,.091),
            (xyz(1.62,-1.32,-.15),.12,.087),(palm,.087,.083),
        ], 'ivory')
        carrier = self.sweep('Wide red claw casing', [
            (xyz(1.52,-1.30,-.126),.093,.082),(xyz(1.64,-1.43,-.14),.288,.151),
            (xyz(1.70,-1.61,-.168),.367,.168),(xyz(1.69,-1.79,-.218),.324,.140),
            (xyz(1.60,-1.87,-.26),.168,.086),
        ], 'red_shell')
        parts = [arm,connector,carrier]
        for direction in (-1,1):
            def jaw(x, y, z):
                span = .15 + min(.115, max(0, (-y-1.63)*.36)) - max(0, (-y-2.19)*.47)
                return xyz(x + direction*span, y, z)
            width = 1.38 if direction == 1 else .91
            parts.append(self.sweep('Molded red jaw', [
                (jaw(1.71,-1.62,-.187),.13*width,.109),(jaw(1.70,-1.83,-.25),.16*width,.105),
                (jaw(1.63,-2.04,-.329),.145*width,.091),(jaw(1.50,-2.23,-.395),.117*width,.073),
                (jaw(1.36,-2.36,-.452),.066*width,.044),(jaw(1.28,-2.425,-.473),.023,.019),
            ], 'red_shell'))
            parts.append(self.sweep('Ivory pinch tip', [
                (jaw(1.53-direction*.081,-2.09,-.320),.060,.064),
                (jaw(1.45-direction*.081,-2.24,-.367),.077,.065),
                (jaw(1.32-direction*.075,-2.37,-.414),.058,.047),
                (jaw(1.24-direction*.075,-2.445,-.449),.020,.018),
            ], 'ivory'))
            parts.append(self.sweep('Dark inner grip', [
                (jaw(1.65-direction*.084,-1.77,-.248),.045,.047),
                (jaw(1.58-direction*.083,-1.91,-.294),.069,.059),
                (jaw(1.48-direction*.061,-2.05,-.351),.069,.055),
                (jaw(1.39-direction*.053,-2.15,-.394),.036,.044),
            ], 'belt'))
        self.join(f'claw_{side}',parts,shoulder)

    def leg(self, side, sign, index):
        hy, ky, ty, reach, lift = [( .82,1.25,1.55,2.50,.385),(.50,.81,1.05,2.67,.30),
                                   (.095,.19,.27,2.71,.25),(-.36,-.48,-.62,2.49,.17)][index-1]
        hip = Vector((sign*1.10,hy,-.127))
        knee = Vector((sign*(reach-.45),ky,lift))
        foot = Vector((sign*reach,ty,-.708))
        bottom = Vector((sign*(reach-.039),ty+.023,-.773))
        raised = hip.lerp(knee,.67) + Vector((0,0,.035))
        red = self.sweep('Red curved upper joint', [(hip,.11,.09),(hip.lerp(raised,.40),.162,.107),
                         (hip.lerp(raised,.76),.164,.111),(raised,.134,.097)], 'red_arm')
        bridge = self.sweep('Ivory joint bridge', [(raised.lerp(hip,.12),.12,.078),(raised,.145,.091),
                            (raised.lerp(knee,.5),.146,.094),(raised.lerp(knee,.86),.135,.102),
                            (knee + Vector((sign*.07,0,-.05)),.090,.075)], 'ivory')
        shin = self.sweep('Long tapered red shin', [
            (knee+Vector((-sign*.105,0,.01)),.091,.090),(knee,.153,.125),
            (knee+Vector((sign*.16,.05,-.095)),.159,.141),
            (knee.lerp(foot,.38)+Vector((sign*.12,.015,0)),.136,.117),
            (knee.lerp(foot,.64)+Vector((sign*.10,0,0)),.116,.100),
            (foot,.078,.067),(bottom,.053,.047),(bottom+Vector((-sign*.021,.004,-.014)),.020,.020),
        ], 'red_shell')
        self.join(f'leg_{side}{index}',[red,bridge,shin],hip)

    def strip(self):
        parts = [self.loft('Internal LED carrier', [
            (1.218,.999,-.175),(1.241,1.022,-.164),(1.241,1.022,-.106),
            (1.182,.964,-.106),(1.182,.964,-.175),
        ], 'belt', 2, hollow=True)]
        for i in range(30):
            a = (i + .5) * math.tau / 30
            x,y = 1.211*math.cos(a),.994*math.sin(a)
            tangent = math.atan2(.994*math.cos(a), -1.211*math.sin(a))
            parts.append(self.box('Internal LED pixel',(x,y,-.099),(.051,.024,.028),'pink',.005,tangent))
        self.join('led_strip',parts,(0,0,-.14))


def build():
    crab = ReferenceCrab()
    for label, build_layer in [
        ('01 Shell and mounts', lambda: (crab.shell(), crab.face())),
        ('02 Pincers', lambda: [crab.claw(side, sign) for side, sign in (('left',-1),('right',1))]),
        ('03 Walking legs', lambda: [crab.leg(side, sign, i) for side, sign in (('l',-1),('r',1)) for i in range(1,5)]),
        ('04 Controllers', lambda: (crab.display(), crab.driver())),
        ('05 Sensors and power', lambda: (crab.sensor('l',-.295), crab.sensor('r',.295), crab.strip(), crab.power())),
    ]:
        crab.layer(label)
        build_layer()
    for obj in crab.parts:
        if obj.name.startswith('sensor_ultrasonic_'):
            obj.location.y += .035
            obj.location.z -= .025
    crab.presentation()
    scene = crab.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 20
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'Khronos PBR Neutral'
    scene.view_settings.exposure = -.65
    scene.camera.location = (.255,-.77,.445)
    scene.camera.rotation_euler = (Vector((0,-.04,-.008))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
    scene.camera.data.ortho_scale = .68
    for ob in scene.objects:
        if ob.type == 'LIGHT':
            ob.data.color = (1,.962,.92) if ob.name.startswith('Key') else (.93,.96,1)
            ob.data.energy *= .54
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                area.spaces.active.region_3d.view_rotation = scene.camera.rotation_euler.to_quaternion()

    bpy.ops.object.select_all(action='DESELECT')
    for obj in crab.parts:
        with base.editable_mesh() as bm:
            bm.from_mesh(obj.data)
            assert all(edge.is_manifold and edge.is_contiguous for edge in bm.edges), obj.name
            assert all(face.calc_area()>1e-14 for face in bm.faces), obj.name
        obj.select_set(True)
    assert len(crab.parts) == 20
    output = VERSION / 'exports'
    output.mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(output/'mechanical_crab.glb'), export_format='GLB',
                             use_selection=True, use_active_scene=True, export_extras=True)
    bpy.ops.object.select_all(action='DESELECT')
    for other_scene in list(bpy.data.scenes):
        if other_scene != scene:
            bpy.data.scenes.remove(other_scene)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output/'mechanical_crab.blend'), compress=True)
    print('TRIANGLES', sum(len(obj.data.polygons) for obj in crab.parts))


if __name__ == '__main__':
    build()
