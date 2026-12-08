"""Build the Viewer hardware illustrations and interactive GLB from Blender."""
from pathlib import Path
import math

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
groups = {}
pieces = []


def color(name, rgb, roughness=.42, metallic=0):
    mat = bpy.data.materials.new(name)
    channels = [int(rgb[i:i+2], 16) / 255 for i in (0, 2, 4)]
    linear = tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in channels)
    mat.diffuse_color = (*linear, 1)
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*linear, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metallic
    return mat


blue = color('Blue translucent-look ABS', '2465A0')
navy = color('Navy PCB', '134C71')
green = color('Emerald soldermask', '1C694E')
purple = color('Violet soldermask', '654993')
black = color('Black polymer', '252723')
glass = color('Dark LCD glass', '172536', .24)
metal = color('Brushed tin', 'AFBEC3', .32, .44)
gold = color('Gold electrical contacts', 'CCA456', .31, .45)
white = color('Ivory nylon', 'EDE7D1')
red = color('Power red', 'BB362D')
amber = color('PWM orange', 'E28C32')
brown = color('Return brown', '633D2D')
cyan = color('LCD cyan', '82E0EB')


def use(obj, material):
    obj.data.materials.append(material)
    pieces.append(obj)
    return obj


def box(name, at, size, material, radius=.22):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    obj = bpy.context.object
    obj.name = name
    obj.data.transform(Matrix.Diagonal((*size, 1)))
    if radius:
        bevel = obj.modifiers.new('Molded edge radius', 'BEVEL')
        bevel.width = min(radius, min(size) * .40)
        bevel.segments = 2 if min(size) < 2 else 3
        bpy.ops.object.modifier_apply(modifier=bevel.name)
    return use(obj, material)


def cylinder(name, at, radius, depth, material, sides=40):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth, location=at)
    obj = bpy.context.object
    obj.name = name
    for polygon in obj.data.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4
    return use(obj, material)


def ring(name, at, inner, outer, depth, material):
    verts = []
    sides = 36
    for radius, height in ((inner,-depth/2),(outer,-depth/2),(outer,depth/2),(inner,depth/2)):
        verts.extend((at[0]+radius*math.cos(i*math.tau/sides),
                      at[1]+radius*math.sin(i*math.tau/sides), at[2]+height) for i in range(sides))
    faces = [(a*sides+i,a*sides+(i+1)%sides,((a+1)%4)*sides+(i+1)%sides,((a+1)%4)*sides+i)
             for a in range(4) for i in range(sides)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return use(obj, material)


def legend(text, at, size, material, underside=False):
    curve = bpy.data.curves.new(text, 'FONT')
    curve.body = text
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.size = size
    obj = bpy.data.objects.new(text, curve)
    scene.collection.objects.link(obj)
    obj.location = at
    if underside:
        obj.rotation_euler.x = math.pi
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    use(obj, material)


def lead(name, points, material):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = .4
    curve.resolution_u = 16
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for point, at in zip(spline.bezier_points, points):
        point.co = at
        point.handle_left_type = point.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    use(obj, material)


def finish(name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in pieces:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.data.transform(Matrix.Scale(.001, 4) @ obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    obj.name = name
    obj['hardware_id'] = name
    assert obj.data.validate(verbose=False) is False
    groups[name] = obj
    pieces.clear()


# SG90 body, two mounting ears, splined output shaft and JR harness.
box('SG90 case', (0,0,0), (22.7,12.2,19), blue, .85)
box('SG90 lid', (0,0,8), (22.8,12.3,3.2), navy, .6)
for side in (-1,1):
    box('Mounting ear', (side*13.2,0,5), (4,11.3,2), blue, .55)
    ring('Screw opening detail', (side*14.1,0,6.02), 1.0, 1.65, .22, black)
cylinder('Gearbox cap', (-5.2,0,10.8), 5.0, 3.5, blue)
cylinder('Splined output', (-5.2,0,13.1), 2.5, 3.5, white, 24)
cylinder('Horn center', (-5.2,0,15.3), 3.6, 1.05, white)
box('Nylon horn', (-.4,0,15.4), (12.1,3.1,1.1), white, .55)
for x in (1.6,4.1):
    ring('Horn hole', (x,0,15.98), .33, .7, .12, black)
cylinder('Center screw', (-5.2,0,16.00), 1.1, .35, metal)
box('Model badge', (4,0,9.68), (10,6.6,.13), black)
legend('SG90', (4,0,9.77), 2.55, white)
for i, material in enumerate((brown, red, amber)):
    lane = (i-1) * 1.08
    lead('JR lead', [(10,lane,-3),(17,lane,-4),(22,lane,-1),(24,lane,0)], material)
box('JR plug', (27,0,0), (7.0,4,3.7), black, .24)
for offset in (-1.08,0,1.08):
    box('JR contact', (30.55,offset,0), (.15,.63,.64), gold, .08)
finish('servo')

# T-Display-S3 front and rear in one model.
box('PCB', (0,0,0), (25.4,51,1.4), black, .52)
box('LCD frame', (0,4,1.45), (22.2,39.8,1.9), black, .75)
box('LCD active area', (0,4,2.5), (19.4,37.1,.35), glass, .55)
legend('T-DISPLAY', (0,9,2.71), 2.35, cyan)
legend('S3', (0,3,2.71), 3.2, cyan)
box('USB-C shell', (0,-24.0,1.42), (8.4,6.4,3.2), metal, .5)
box('USB-C receptacle mouth', (0,-27.22,1.42), (6.55,.24,1.5), black, .12)
for x in (-10,10):
    box('Boot or reset switch', (x,-20,1.55), (3,3.8,1.4), metal)
    box('Switch plunger', (x,-20,2.35), (1.8,1.8,.4), black)
for side in (-1,1):
    for i in range(14):
        y = -16.3+i*2.54
        ring('Castellated plated connection', (side*11.6,y,-.79), .36, .82, .16, gold)
for x in (-10.3,10.3):
    for y in (-23.3,23.3):
        ring('Mounting annulus', (x,y,.78), .85, 1.46, .16, metal)
box('ESP32-S3 module shield', (0,4,-1.48), (16.2,18.1,1.64), metal, .46)
legend('ESP32-S3', (0,3,-2.34), 2.3, black, True)
for i in range(7):
    box('Rear module termination', ((i-3)*1.85,-6,-1.05), (.85,1.23,.54), gold, .12)
box('RF keepout', (0,17,-.9), (15.1,5.9,.35), black, .22)
for i in range(7):
    box('Antenna trace', ((i-3)*1.75,16.8+(-1)**i*.7,-1.11), (1.45,1.1,.14), gold, .06)
box('Battery header', (0,-16,-1.57), (6.6,4.2,1.9), white)
finish('mcu')

box('PCA9685 PCB', (0,0,0), (63,25.4,1.5), navy, .8)
box('PCA9685 IC', (0,3,1.58), (8.8,5.8,1.6), black, .34)
legend('PCA9685', (0,3,2.41), 1.44, white)
for x in (-4.4,4.4):
    for i in range(9):
        box('IC leg', (x,(i-4)*.53+3,1.02), (1.5,.26,.38), metal, .09)
for group in range(4):
    x = (group-1.5)*14.0
    box('4×3 header shroud', (x,-8.4,1.55), (11.1,7,1.6), black, .23)
    for column in range(4):
        for row in range(3):
            box('Servo header pin', (x+(column-1.5)*2.54,-8.4+(row-1)*2.0,3.28), (.62,.62,3.6), gold, .09)
for side in (-1,1):
    for i in range(6):
        box('I2C daisy-chain header pin', (side*28.7,(i-2.5)*2.54,3.0), (.65,.65,4.2), gold, .12)
    for y in (-10,10):
        ring('Board mounting-hole ring', (side*29.3,y,.81), .9, 1.42, .15, metal)
box('V+ terminal block', (-12,7,3.3), (10.5,8.7,6.4), green, .54)
for x in (-14.5,-9.5):
    cylinder('Terminal screw', (x,7,6.55), 1.45, .62, metal)
    box('Terminal screw slot', (x,7,6.89), (1.8,.27,.08), black, .02)
cylinder('Electrolytic', (15,7,4.6), 2.55, 7.3, black)
cylinder('Electrolytic top', (15,7,8.28), 2.18, .16, metal)
for x in (9.6,11.7,21,23.2):
    box('Discrete IC and resistor', (x,3,.98), (1.55,2.3,.55), black, .15)
legend('PWM', (0,-3.55,.80), 1.35, white)
finish('pca')

box('Sonar board', (0,0,0), (45,20,1.55), navy, .45)
for x in (-13,13):
    cylinder('Ultrasound transducer can', (x,0,5.0), 7.7, 8.5, metal)
    cylinder('Transducer mesh recess', (x,0,9.37), 6.4, .34, black)
    ring('Transducer face rim', (x,0,9.65), 6.25, 7.5, .55, metal)
    for i in range(-4,5):
        width = 2*math.sqrt(37-i*i)
        box('Transducer grille', (x,i,9.57), (width,.12,.14), metal, .04)
for i in range(4):
    box('4-pin header', ((i-1.5)*2.54,-8.1,2.4), (.65,.65,3.6), gold, .08)
legend('TRIG  ECHO', (0,-5,.84), 1.16, white)
finish('sonar')

box('Flexible LED PCB', (0,0,0), (49,10,.9), white, .33)
for x in (-16,0,16):
    box('RGB LED package', (x,0,1.45), (5.2,5.2,2), white, .54)
    cylinder('RGB emitting window', (x,0,2.48), 1.66, .14, amber)
    for y in (-3.7,3.7):
        box('Solder pad', (x,y,.51), (2.1,1.2,.14), gold, .12)
for side in (-1,1):
    for y in (-2.5,0,2.5):
        box('Copper strip pads', (side*22.7,y,.51), (2.85,1.37,.17), gold, .13)
finish('led')


def buffer(name, chip, length, pin_count, material):
    box('Adapter PCB', (0,0,0), (length,17,1.4), material, .44)
    box('Buffer package', (0,0,1.58), (length*.58,6.8,1.78), black, .3)
    legend(chip, (0,0,2.52), 1.9 if pin_count>3 else 1.4, white)
    pitch = (length*.52)/(pin_count-1)
    for i in range(pin_count):
        x = (i-(pin_count-1)/2)*pitch
        for side in (-1,1):
            box('IC leg', (x,side*3.9,1.13), (.29,1.95,.4), metal, .09)
            ring('Adapter solder point', (x,side*6.9,.75), .18, .48, .14, gold)
    finish(name)


buffer('u1', '8T245', 33, 12, purple)
buffer('u2', '2G17', 23, 3, green)

for x in (-6,6):
    cylinder('Electrolytic sleeve', (x,0,7.8), 4.7, 15.6, black)
    cylinder('Vented aluminum top', (x,0,15.67), 4.15, .21, metal)
    box('Vent marking', (x,0,15.8), (3.8,.23,.10), black, .04)
    for y in (-1.5,1.5):
        cylinder('Radial lead', (x,y,-1.5), .39, 3, metal, 16)
finish('cap')

box('Bench DC supply enclosure', (0,0,0), (44,30,14), black, 1.9)
box('Panel display', (0,-9,7.18), (27,7.4,.71), glass, .6)
legend('DC  OUT', (0,-9,7.57), 2.7, cyan)
for x,m in ((-11,red),(11,black)):
    cylinder('Binding post', (x,4,8), 3.4, 3.4, m)
    ring('Terminal center', (x,4,9.77), 1.0, 1.9, .22, metal)
finish('supply')

cylinder('Ceramic fuse body', (0,0,0), 3.15, 31.75, white)
for z in (-13.0,13.0):
    cylinder('Fuse metal cap', (0,0,z), 3.25, 5.65, metal)
finish('fuse')

bpy.ops.object.select_all(action='DESELECT')
for obj in groups.values():
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ROOT/'exports/hardware.glb'), export_format='GLB',
                         use_selection=True, export_extras=True, export_animations=False)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version = 0
# Keep a readable asset library in Blender while GLB roots remain centered for preview.
for index, obj in enumerate(groups.values()):
    obj.location = ((index%4)*.095, (index//4)*.090, 0)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'exports/hardware.blend'), compress=True)

scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.light = 'STUDIO'
scene.display.shading.show_cavity = True
scene.display.shading.cavity_type = 'BOTH'
scene.display.shading.show_shadows = False
scene.render.film_transparent = True
scene.render.resolution_x = 440
scene.render.resolution_y = 320
scene.render.resolution_percentage = 100
camera = bpy.data.objects.new('Documentation camera', bpy.data.cameras.new('Documentation camera'))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = 'ORTHO'
camera.data.clip_start = .001
for key in [*groups, 'mcu_back']:
    obj = groups['mcu' if key == 'mcu_back' else key]
    for other in groups.values():
        other.hide_render = obj != other
    bpy.context.view_layer.update()
    points = [obj.matrix_world@Vector(corner) for corner in obj.bound_box]
    center = (points[0]+points[6])*.5
    span = (points[6]-points[0]).length
    direction = Vector((.62,-.90,-1.45 if key == 'mcu_back' else 1.60))
    if key == 'servo':
        direction = Vector((.65,-1.65,1.55))
    camera.location = center + direction.normalized()*.31
    camera.rotation_euler = (center-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = span*1.12
    scene.render.filepath = str(ROOT/f'previews/{key}.png')
    bpy.ops.render.render(write_still=True)
