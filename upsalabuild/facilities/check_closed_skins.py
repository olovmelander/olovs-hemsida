"""Are Upsala's facility models closed? Rays from outside at points a building encloses.

blender --background upsalabuild/facilities/models-2026-12-01/upsala-facilities.blend --python upsalabuild/facilities/check_closed_skins.py

A point is enclosed when it lies inside a building's mapped outline (0.4 m in from its walls),
under that building's own roof (the first surface a ray from above meets belongs to it), and at
least 15 cm from every surface. Rays come from 30 m outside, at eye height and from 6, 15 and
35 m. A ray that reaches such a point without touching the model has gone through a hole. The
decks and the open range shelter (B07, B08, B09) are meant to be open and are not looked at.
Writes models-2026-12-01/closed-skins.json and exits 1 if any ray got in.

This found what the eye had not (1 December 2026): a side wall left out where a 5 cm closure
strip stood for it, a 2.5 cm slit under every roof edge whose wall stopped at the measured plane,
tile treads standing past a low-pitched roof, the dormers' side slits and the veranda's east wall
stopping under the terrace wing's roof. """
import json
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'upsalabuild/facilities/models-2026-12-01'
plan = json.loads((ROOT / 'upsalabuild/facilities/models-2026-09-10/model-plan.json').read_text(encoding='utf-8'))
report = json.loads((OUT / 'model-build-report.json').read_text(encoding='utf-8'))
AX, AZ = plan['anchorLocalXZ']; AH = plan['anchorHeightRH2000']
scene = bpy.data.scenes[report['sceneName']]
if bpy.context.window: bpy.context.window.scene = scene
depsgraph = bpy.context.evaluated_depsgraph_get()
OPEN = {'B07', 'B08', 'B09'}
SEEDS, SAMPLES = (7, 11, 23), 12000

def inside(p, ring):
    yes = False
    for i, a in enumerate(ring):
        b = ring[(i + 1) % len(ring)]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: yes = not yes
    return yes

def seg_dist(p, a, b):
    ex, ey = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / max(ex * ex + ey * ey, 1e-12)))
    return math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t)

def hit(origin, direction, distance):
    ok, location, normal, index, obj, matrix = scene.ray_cast(depsgraph, origin, direction, distance=distance)
    return (obj, location) if ok else (None, None)

def own(name, fid):
    part = name.split(' | ')[-1]
    if not name.split(' | ')[0].startswith('upsala-'): return False      # the review ground and lights
    if fid == 'B01': return name.startswith('upsala-clubhouse') and not any(k in part for k in ('B02', 'west veranda', 'terrace pavilion', 'P01'))
    if fid == 'B02': return 'B02' in part or 'west veranda' in part
    return fid in part

rows = []
for asset in plan['assets']:
    for f in asset['features']:
        if f['id'] in OPEN: continue
        ring = [(x - AX, y + AZ) for x, y in f['ringXY']]; base = f['baseRH2000'] - AH
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        cx, cy = sum(xs) / len(xs), sum(ys) / len(ys); radius = max(math.hypot(x - cx, y - cy) for x, y in ring) + 30
        rays, holes = 0, []
        for seed in SEEDS:
            rnd = random.Random(f'{seed}-{f["id"]}')
            for _ in range(SAMPLES):
                t = (rnd.uniform(min(xs), max(xs)), rnd.uniform(min(ys), max(ys)))
                if not inside(t, ring) or min(seg_dist(t, ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))) < .4: continue
                obj, top = hit(Vector((t[0], t[1], base + 60)), Vector((0, 0, -1)), 80)
                if obj is None or not own(obj.name, f['id']) or top.z - base < 1.2: continue
                target = Vector((t[0], t[1], rnd.uniform(base + .5, top.z - .35)))
                if any(hit(target, Vector(v), .15)[0] for v in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))): continue
                az = rnd.uniform(0, 2 * math.pi)
                camera = Vector((cx + radius * math.cos(az), cy + radius * math.sin(az), rnd.choice((base + 1.7, base + 6, base + 15, base + 35))))
                d = target - camera; distance = d.length; d.normalize(); rays += 1
                if hit(camera, d, distance - .02)[0] is None:
                    holes.append(dict(target=[round(v, 3) for v in target], camera=[round(v, 2) for v in camera]))
        rows.append(dict(asset=asset['id'], feature=f['id'], rays=rays, holes=len(holes), samples=holes[:5]))
        print(f"{f['id']:4s} {rays:6d} rays  {len(holes)} in")

result = dict(schemaVersion=1, scene=scene.name, meshJsonSha256=report['meshJsonSha256'], seeds=list(SEEDS), samplesPerSeed=SAMPLES,
              blenderVersion=bpy.app.version_string, frame='Blender metres about the campus anchor (course x - 17.783, -279.143 - course z, RH2000 - 34.968)',
              rays=sum(r['rays'] for r in rows), holes=sum(r['holes'] for r in rows), buildings=rows)
(OUT / 'closed-skins.json').write_bytes((json.dumps(result, indent=2) + '\n').encode('utf-8'))
print(f"{result['rays']} rays, {result['holes']} got in")
if result['holes']: sys.exit(1)
