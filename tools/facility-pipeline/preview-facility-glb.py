"""Pictures of an authored campus, on the CPU, before it goes anywhere near the app.

    blender --background --factory-startup --python tools/facility-pipeline/preview-facility-glb.py -- \
        --manifest <dir>/facilities-v1.json [--glb <file>] [--public apps/golf/public] --out <dir> \
        [--only <facility id>,...] [--samples 24] [--size 960x640] [--threads 2]

Each facility of the manifest is drawn from two sides, standing on a plain ground at its own anchor height and lit
by one sun, so a wrong roof, a missing wall or a part that floats shows before the model is published. The cameras
come from the manifest's own bounds: no view is written by hand. Cycles on the CPU, two threads by default, no GPU.
It is a look at the model's shape and colours; how it sits in the course is the first look's to show.

The manifest's frame is the app's (east, up, south); Blender's glTF import turns that to (east, north, up).
"""
import argparse
import hashlib
import json
import math
import sys
from itertools import product
from pathlib import Path

import bpy
from mathutils import Vector


def frame_bounds(camera, target, original_eye, centre, span, scene):
    """Keep the original bearing and move back just far enough for every corner of the subject."""
    backward = (original_eye - target).normalized()
    right = Vector((backward.y, -backward.x, 0)).normalized()
    up = right.cross(backward)
    slopes = camera.data.view_frame(scene=scene)
    half_width = max(abs(p.x / p.z) for p in slopes) * 0.90
    half_height = max(abs(p.y / p.z) for p in slopes) * 0.90
    distance = (original_eye - target).length
    for signs in product((-0.5, 0.5), repeat=3):
        relative = centre - target + Vector(tuple(sign * extent for sign, extent in zip(signs, span)))
        distance = max(distance, relative.dot(backward) + max(abs(relative.dot(right))/half_width,
                                                              abs(relative.dot(up))/half_height))
    return target + backward * distance


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--manifest', type=Path, required=True)
    ap.add_argument('--glb', type=Path)
    ap.add_argument('--public', type=Path, default=Path('apps/golf/public'))
    ap.add_argument('--out', type=Path, required=True)
    ap.add_argument('--only', default='')
    ap.add_argument('--inventory', type=Path, help='Render the authored side of every associated reference photo')
    ap.add_argument('--private-root', type=Path, default=Path('.'))
    ap.add_argument('--samples', type=int, default=24)
    ap.add_argument('--size', default='960x640')
    ap.add_argument('--threads', type=int, default=2)
    args = ap.parse_args(argv)
    manifest = json.loads(args.manifest.read_text(encoding='utf-8'))
    glb = args.glb or (args.manifest.parent / 'facilities.glb' if (args.manifest.parent / 'facilities.glb').exists() else args.public / manifest['asset']['url'])
    only = [s for s in args.only.split(',') if s]
    args.out = args.out.resolve()  # Blender resolves a relative render path against the drive, not the folder it runs in
    args.out.mkdir(parents=True, exist_ok=True)

    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    bpy.ops.import_scene.gltf(filepath=str(glb))
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = args.samples
    scene.cycles.use_denoising = bool(args.inventory)
    scene.cycles.max_bounces = 3
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = args.threads
    scene.render.resolution_x, scene.render.resolution_y = (int(v) for v in args.size.split('x'))
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('preview-sky')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.68, 0.85, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    sun = bpy.data.objects.new('preview-sun', bpy.data.lights.new('preview-sun', 'SUN'))
    sun.data.energy = 2.6
    sun.data.angle = 0.01
    scene.collection.objects.link(sun)
    ground_material = bpy.data.materials.new('preview-ground')
    ground_material.use_nodes = True
    ground_material.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.16, 0.2, 0.1, 1)

    written = []
    comparisons = []
    inventory = json.loads(args.inventory.read_text(encoding='utf-8')) if args.inventory else None
    photos = {p['id']: p for p in inventory['photos']} if inventory else {}
    digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    model_hash = digest(glb)
    for facility in manifest['facilities']:
        if only and facility['id'] not in only:
            continue
        views = [(v['id'], v['bearing'], v) for v in inventory['views'] if v['facility'] == facility['id']] if inventory else [('a', 215.0, None), ('b', 35.0, None)]
        if not views:
            continue
        lo, hi = facility['boundsLocalRh2000']['min'], facility['boundsLocalRh2000']['max']
        # app (east, up, south) -> Blender (east, north, up)
        centre = Vector(((lo[0] + hi[0]) / 2, -(lo[2] + hi[2]) / 2, (lo[1] + hi[1]) / 2))
        span = Vector((hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]))
        radius = max(4.0, span.length / 2)
        level = facility['groundAnchorRh2000M']
        half = radius * 4
        mesh = bpy.data.meshes.new('preview-ground')
        mesh.from_pydata([(centre.x - half, centre.y - half, level), (centre.x + half, centre.y - half, level),
                          (centre.x + half, centre.y + half, level), (centre.x - half, centre.y + half, level)], [], [(0, 1, 2, 3)])
        mesh.materials.append(ground_material)
        ground = bpy.data.objects.new('preview-ground', mesh)
        scene.collection.objects.link(ground)
        target = Vector((centre.x, centre.y, max(level + span.z * 0.45, level + 1.0)))
        for label, azimuth, view in views:
            a = math.radians(azimuth)
            eye = target + Vector((math.sin(a), math.cos(a), 0.0)) * radius * 2.4 + Vector((0, 0, radius * (view.get('elevation', 0.22) if view else 0.75)))
            camera = bpy.data.objects.new('preview-camera', bpy.data.cameras.new('preview-camera'))
            camera.data.lens = 35
            camera.location = frame_bounds(camera, target, eye, centre, span, scene)
            camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
            scene.collection.objects.link(camera)
            scene.camera = camera
            # A photographed directional light can be set relative to grid north.
            if view and 'sunBearing' in view:
                sun.rotation_euler = (math.radians(90 - view['sunElevation']), 0,
                                      math.radians(180 - view['sunBearing']))
            else:
                sun.rotation_euler = (math.radians(52), 0, math.radians(-azimuth - 35))
            scene.render.filepath = str(args.out / f"{facility['id']}-{label}.png")
            bpy.ops.render.render(write_still=True)
            written.append(scene.render.filepath)
            if view:
                import numpy as np
                photo = photos[view['photo']]
                source_path = args.private_root / photo['file']
                if digest(source_path) != photo['sha256']:
                    raise ValueError(f"{label}: the reference photograph changed")
                left = bpy.data.images.load(str(source_path.resolve()), check_existing=False)
                right = bpy.data.images.load(scene.render.filepath, check_existing=False)
                # Preserve the full scene and the photo's aspect ratio. A common-height pair
                # is reproducible and keeps private photo pixels in the private preview only.
                width, height = scene.render.resolution_x, scene.render.resolution_y
                canvas = np.zeros((height, width*2, 4), dtype=np.float32)
                canvas[:, :, 3] = 1
                for index, src in enumerate((left, right)):
                    scale = min(width/src.size[0], height/src.size[1])
                    w, h = max(1, round(src.size[0]*scale)), max(1, round(src.size[1]*scale))
                    src.scale(w, h)
                    arr = np.empty(w*h*4, dtype=np.float32)
                    src.pixels.foreach_get(arr)
                    x = width*index + (width-w)//2
                    y = (height-h)//2
                    canvas[y:y+h, x:x+w] = arr.reshape((h,w,4))
                # Byte-backed photos and renders expose display-encoded samples. A
                # linear float image applies the display transform again when saved.
                pair = bpy.data.images.new(label+'-pair', width*2, height, alpha=False, float_buffer=False)
                pair.pixels.foreach_set(canvas.ravel())
                pair_path = args.out / (label+'-comparison.png')
                pair.filepath_raw = str(pair_path)
                pair.file_format = 'PNG'
                pair.save()
                # Blender decodes a 16-bit colour PNG to linear floats, which can
                # conceal a second display conversion in a same-library round trip.
                with pair_path.open('rb') as encoded:
                    header = encoded.read(26)
                if header[12:16] != b'IHDR' or header[24:26] not in (b'\x08\x02', b'\x08\x06'):
                    raise ValueError(f"{label}: comparison must store the original 8-bit RGB samples")
                saved = bpy.data.images.load(str(pair_path.resolve()), check_existing=False)
                decoded = np.empty(canvas.size, dtype=np.float32)
                saved.pixels.foreach_get(decoded)
                expected_rgb = np.rint(canvas[:, :, :3] * 255).astype(np.uint8)
                actual_rgb = np.rint(decoded.reshape(canvas.shape)[:, :, :3] * 255).astype(np.uint8)
                if not np.array_equal(expected_rgb, actual_rgb):
                    raise ValueError(f"{label}: saved comparison changed the source or rendered RGB samples")
                for image in (left, right, pair, saved):
                    bpy.data.images.remove(image)
                comparisons.append(dict(id=label, facility=facility['id'], photo=photo['id'], photoSha256=photo['sha256'],
                                        bearing=azimuth, modelSha256=model_hash, file=pair_path.name, sha256=digest(pair_path)))
            bpy.data.objects.remove(camera)
        bpy.data.objects.remove(ground)
    if inventory:
        if set(c['id'] for c in comparisons) != {v['id'] for v in inventory['views'] if not only or v['facility'] in only}:
            raise ValueError('a requested facility comparison was not rendered')
        (args.out / 'comparisons.json').write_text(json.dumps(dict(schemaVersion=1, inventorySha256=digest(args.inventory), rendererSha256=digest(Path(__file__)), comparisons=comparisons), indent=2)+'\n', encoding='utf-8')
    print(json.dumps(dict(glb=str(glb), pictures=written), indent=1))


if __name__ == '__main__':
    main()
