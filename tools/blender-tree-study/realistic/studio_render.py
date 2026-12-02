"""A LOOK AT EVERY FORM (2 December 2026): studio pictures of the trees studio_dump.mjs wrote, every form of a species
in a row with a person for scale.

    blender -b --factory-startup -P tools/blender-tree-study/realistic/studio_render.py -- <dump> <pictures> <key>[,<key>...]
        [--forms 0,1,2] [--samples 24] [--close] [--wood] [--under]

The SHAPES, not the look: the leaves take the atlas's colour over its mean times a mid green, cut at the atlas's 0.5,
under one sun and a sky. Cycles on the GPU where OptiX is there. Judge the look in the player.
--wood draws the wood alone (a limb that ends bare, or as a blade, hides in the leaves otherwise), and --under adds a
picture from under the first form's crown, looking up, as a golfer under the tree sees it."""
import json, math, sys
from pathlib import Path
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, KEYS = Path(argv[0]), Path(argv[1]), argv[2].split(',')
opt = lambda name, default: argv[argv.index(name) + 1] if name in argv else default
FORMS = [int(v) for v in opt('--forms', '0,1,2').split(',')]
SAMPLES = int(opt('--samples', '24'))
OUT.mkdir(parents=True, exist_ok=True)
species = json.loads((SRC / 'species.json').read_text(encoding='utf-8'))
TINT = {'gran': (.040, .105, .052), 'tall': (.075, .145, .060), 'martall': (.080, .150, .058), 'björk': (.075, .200, .040),
        'ek': (.062, .150, .040), 'al': (.050, .140, .055)}

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'OPTIX'
    sc.cycles.device = 'GPU'
except Exception as error:
    print('CPU render:', error)
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 5
sc.cycles.transparent_max_bounces = 24
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 90
sc.view_settings.view_transform = 'AgX'

world = bpy.data.worlds.new('Studio'); sc.world = world; world.use_nodes = True
wn, wl = world.node_tree.nodes, world.node_tree.links; wn.clear()
sky = wn.new('ShaderNodeBackground'); sky.inputs['Color'].default_value = (.46, .60, .78, 1); sky.inputs['Strength'].default_value = .9
wl.new(sky.outputs['Background'], wn.new('ShaderNodeOutputWorld').inputs['Surface'])
sun_data = bpy.data.lights.new('Sun', type='SUN'); sun_data.energy = 4.2; sun_data.color = (1, .96, .88); sun_data.angle = math.radians(2)
sun = bpy.data.objects.new('Sun', sun_data); sun.rotation_euler = (math.radians(52), math.radians(12), math.radians(-40)); sc.collection.objects.link(sun)
ground_mesh = bpy.data.meshes.new('ground'); ground_mesh.from_pydata([(-300, -300, 0), (300, -300, 0), (300, 300, 0), (-300, 300, 0)], [], [(0, 1, 2, 3)])
ground = bpy.data.objects.new('ground', ground_mesh); sc.collection.objects.link(ground)
gm = bpy.data.materials.new('Ground'); gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.30, .40, .22, 1)
gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .95
ground_mesh.materials.append(gm)


def leaf_material(key, rec):
    m = bpy.data.materials.new('Leaf-' + key); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    out = n.new('ShaderNodeOutputMaterial'); bsdf = n.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = .6; bsdf.inputs['Subsurface Weight'].default_value = .25
    img = n.new('ShaderNodeTexImage'); img.image = bpy.data.images.load(rec['atlas']); img.interpolation = 'Cubic'
    div = n.new('ShaderNodeVectorMath'); div.operation = 'DIVIDE'; div.inputs[1].default_value = tuple(max(.05, v) for v in rec['mean'])
    mul = n.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = TINT[key]
    l.new(img.outputs['Color'], div.inputs[0]); l.new(div.outputs['Vector'], mul.inputs[0]); l.new(mul.outputs['Vector'], bsdf.inputs['Base Color'])
    cut = n.new('ShaderNodeMath'); cut.operation = 'GREATER_THAN'; cut.inputs[1].default_value = .5
    l.new(img.outputs['Alpha'], cut.inputs[0]); l.new(cut.outputs['Value'], bsdf.inputs['Alpha']); l.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return m


def bark_material(key, rec):
    m = bpy.data.materials.new('Bark-' + key); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    out = n.new('ShaderNodeOutputMaterial'); bsdf = n.new('ShaderNodeBsdfPrincipled'); bsdf.inputs['Roughness'].default_value = .85
    vc = n.new('ShaderNodeAttribute'); vc.attribute_name = 'Col'
    img = n.new('ShaderNodeTexImage'); img.image = bpy.data.images.load(rec['bark'])
    div = n.new('ShaderNodeVectorMath'); div.operation = 'DIVIDE'; div.inputs[1].default_value = tuple(max(.05, v) for v in rec['barkMean'])
    mul = n.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
    l.new(img.outputs['Color'], div.inputs[0]); l.new(div.outputs['Vector'], mul.inputs[0]); l.new(vc.outputs['Color'], mul.inputs[1])
    l.new(mul.outputs['Vector'], bsdf.inputs['Base Color'])
    nimg = n.new('ShaderNodeTexImage'); nimg.image = bpy.data.images.load(rec['barkNormals']); nimg.image.colorspace_settings.name = 'Non-Color'
    sep = n.new('ShaderNodeSeparateColor'); comb = n.new('ShaderNodeCombineColor'); comb.inputs['Blue'].default_value = 1
    l.new(nimg.outputs['Color'], sep.inputs['Color']); l.new(sep.outputs['Red'], comb.inputs['Red']); l.new(sep.outputs['Green'], comb.inputs['Green'])
    nm = n.new('ShaderNodeNormalMap'); l.new(comb.outputs['Color'], nm.inputs['Color']); l.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    l.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return m


def load(path, x, leaf, bark, name):
    data = json.loads(path.read_text(encoding='utf-8'))
    for part, mat in (('trunk', bark), ('crown', leaf)):
        if part == 'crown' and '--wood' in argv: continue
        d = data[part]; pos, uvs, idx = d['position'], d['uv'], d['index']
        me = bpy.data.meshes.new(f'{name}-{part}')
        me.from_pydata([(pos[i] + x, -pos[i + 2], pos[i + 1]) for i in range(0, len(pos), 3)], [], [tuple(idx[i:i + 3]) for i in range(0, len(idx), 3)])
        me.update()
        layer = me.uv_layers.new(name='UVMap')
        for loop in me.loops: layer.data[loop.index].uv = (uvs[loop.vertex_index * 2], 1 - uvs[loop.vertex_index * 2 + 1])
        if part == 'trunk' and d.get('color'):
            size, col = d['colorSize'], d['color']
            attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
            flat = []
            for i in range(0, len(col), size): flat.extend((col[i], col[i + 1], col[i + 2], 1))
            attr.data.foreach_set('color', flat)
        for p in me.polygons: p.use_smooth = True
        me.materials.append(mat)
        sc.collection.objects.link(bpy.data.objects.new(me.name, me))
    return data['height'], data['radius']


def person(x):
    for z, r, d in ((.675, .2, 1.35),):
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, location=(x, -1.0, z))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.13, location=(x, -1.0, 1.6))


cam_data = bpy.data.cameras.new('Cam'); cam = bpy.data.objects.new('Cam', cam_data); sc.collection.objects.link(cam); sc.camera = cam
def shoot(pos, target, lens, res, name):
    cam.location = Vector(pos); cam.rotation_euler = (Vector(target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_data.lens = lens; sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = str(OUT / name); bpy.ops.render.render(write_still=True)

for key in KEYS:
    rec = species[key]
    for ob in [o for o in sc.collection.objects if o.type == 'MESH' and o is not ground]: bpy.data.objects.remove(ob, do_unlink=True)
    leaf, bark = leaf_material(key, rec), bark_material(key, rec)
    forms = [f for f in FORMS if f < len(rec['forms'])]
    radius = max(rec['forms'][f]['radius'] for f in forms); height = max(rec['forms'][f]['height'] for f in forms)
    gap = radius * 2 + 3
    xs = [(i - (len(forms) - 1) / 2) * gap for i in range(len(forms))]
    for f, x in zip(forms, xs): load(SRC / f'{key}-{f}.json', x, leaf, bark, f'{key}-{f}')
    person(xs[0] + radius * .55)
    width = gap * len(forms)
    dist = max(width * 1.02, height * 2.0)
    shoot((0, -dist, height * .42), (0, 0, height * .46), 42, (1920, 880), f'{key}-forms.jpg')
    if '--under' in argv:
        shoot((xs[0] + radius * .55, -radius * .5, 1.7), (xs[0] - radius * .1, radius * .1, height * .55), 22, (1600, 900), f'{key}-under.jpg')
    if '--close' in argv:
        shoot((xs[0] + radius * .2, -height * .55, height * .5), (xs[0], 0, height * .56), 50, (1280, 880), f'{key}-close.jpg')
    print('STUDIO', key)
