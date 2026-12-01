"""The martall's needles (Visby's coastal pine, 30 November 2026), rendered into its 2 x 2 sprig atlas.

A martall's foliage is not the inland pine's open fans: on a pine kept low by wind and thin soil the
shoots are short and crowded, and every limb's end is a dense brush of tufts -- a flat pad, bristly on
top, darker and twiggy beneath. Each cell is a branchlet about 0.8 m across as martall.py lays it:

- cells 0 and 1 (the cards standing up out of a pad, and its rim): a short woody base forking into
  three or four years' nodes, each node putting out two to four shoots that sweep upward; every shoot
  a bottle brush of paired needles, 2-4 cm, swept forward round its axis, with the year's paler flush
  at its tip and a bud; the older needles lower down darker, some shed;
- cells 2 and 3 (the cards laid under a pad): the same shoots fanned flat and sideways off a longer
  limb, more wood and older needles showing, as a pad is seen from below.

The colours are near-neutral pigments round the palette (the player multiplies them by the `tall`
palette the owner kept, ghibli-foliage-material.mjs); the normal render carries each needle's normal in
the card's frame and the light through it. Rendered with Cycles on the CPU in sprig_atlas.py's own
scene; nothing else in the file is touched.

    blender -b --factory-startup -P tools/blender-tree-study/realistic/martall_sprigs.py -- <work>

writes <work>/coastal-colour.png and <work>/coastal-normal.png for pack_sprigs.mjs --keys coastal."""
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent) if '__file__' in globals() else '.')
from sprig_atlas import Sprig, ensure_scene, material

WOOD = (0.36, 0.27, 0.19)
Z = Vector((0.0, 0.0, 1.0))


def bend(a, b, sag, t):
    return a.lerp(b, t) + sag * (4 * t * (1 - t))


def brush(sp, a, b, sag, rng, flush=True, age=0.0, density=1.0):
    """A shoot from a to b clothed in paired needles swept forward round it: a bottle brush, densest
    and freshest at its tip, its base older, darker and partly bare."""
    axis = (b - a).normalized()
    across = axis.cross(Z)
    across = across.normalized() if across.length > 1e-4 else Vector((1.0, 0.0, 0.0))
    depth = across.cross(axis).normalized()
    L = (b - a).length
    count = max(8, round(L * 760 * density))
    phase = rng.random() * math.tau
    for i in range(count):
        t = 0.04 + 0.95 * (i + rng.random()) / count
        if t < 0.35 and rng.random() < 0.45 + 0.4 * age: continue     # older needles shed near the base
        pos = bend(a, b, sag, t)
        phase += 2.39996
        length = rng.uniform(0.036, 0.056) * (0.8 + 0.25 * t)
        sweep = rng.uniform(0.95, 1.4) - 0.35 * t                     # how far a needle stands off the shoot
        tone = rng.uniform(0.82, 1.02) * (0.72 + 0.3 * t) * (1 - 0.15 * age)
        fresh = flush and t > 0.8
        pig = (0.84 * tone, 0.93 * tone, (0.76 if fresh else 0.9) * tone)
        if fresh: pig = tuple(min(1.0, c * 1.08) for c in pig)
        for angle in (phase - 0.21, phase + 0.21):
            fan = across * math.cos(angle) + depth * math.sin(angle)
            d = (axis * (0.75 + 0.3 * t) + fan * sweep).normalized()
            w = d.cross(Z)
            w = w.normalized() if w.length > 0.01 else across.copy()
            mid = pos + d * length * 0.55 + fan * length * 0.06
            tip = pos + d * length
            half = w * rng.uniform(0.0011, 0.0017)
            ridge = d.cross(w).normalized() * half.length * 0.45
            lo = sp.vert(pos, pig, 0.5)
            l = sp.vert(mid - half, pig, 0.74)
            m = sp.vert(mid + ridge, tuple(min(1.0, c * 1.07) for c in pig), 0.86)
            r = sp.vert(mid + half, pig, 0.74)
            hi = sp.vert(tip, pig, 0.94)
            sp.F.extend([(lo, l, m), (lo, m, r), (l, hi, m), (m, hi, r)])
    if flush:   # the bud at the shoot's tip
        bud = b + axis * 0.006
        sp.tube([b - axis * 0.004, bud, bud + axis * 0.012], [0.0042, 0.0036, 0.0008], (0.62, 0.48, 0.34), sides=5)


def branchlet(cell):
    """One cell's branchlet. Cells 0 and 1 stand up (the pad's top and rim), 2 and 3 lie flat (its underside)."""
    rng = random.Random(91307 + cell * 271)
    sp = Sprig()
    flat = cell >= 2
    base = Vector((rng.uniform(0.45, 0.55), 0.04, -0.03))
    shoots, stems = [], []
    # a cushion: shoots crowded through a dome over one low knot, each pointing out of it and up, so the card is
    # a dense bristling mass of needles; a few spurs and twigs show through it. The standing cells' dome is tall
    # (the pad's top and rim); the flat cells' is low and wide, older and twiggier (its underside).
    knot = Vector((rng.uniform(0.47, 0.53), rng.uniform(0.05, 0.08), 0.0))
    stems.append((base, knot, Vector((0, 0, 0.01)), 0.012))
    half_w, height = (0.44, 0.86) if not flat else (0.46, 0.62)
    for j in range(6):
        ang = math.radians(25 + 130 * (j + rng.uniform(0.2, 0.8)) / 6)
        d = Vector((math.cos(ang) * half_w, math.sin(ang) * height, 0.0)) * rng.uniform(0.45, 0.65)
        stems.append((knot, knot + d, Vector((0, -0.01, rng.uniform(-0.01, 0.01))), 0.0075))
    n = 104 if not flat else 92
    placed = 0
    while placed < n:
        x = rng.uniform(-half_w, half_w)
        y = rng.uniform(0.06, height)
        if (x / half_w) ** 2 + ((y - 0.02) / height) ** 2 > 1: continue
        at = Vector((knot.x + x, knot.y + y * 0.92, rng.uniform(-0.05, 0.05)))
        out = (at - knot); out = out.normalized() if out.length > 1e-4 else Vector((0, 1, 0))
        up = Vector((0, 1, 0)) * (0.55 if not flat else 0.2)
        dd = (out * (0.7 if not flat else 0.9) + up + Vector((rng.uniform(-0.35, 0.35), rng.uniform(-0.1, 0.15), rng.uniform(-0.4, 0.4)))).normalized()
        L = rng.uniform(0.055, 0.095)
        a = at - dd * L * 0.45
        age = rng.uniform(0.0, 0.35) if not flat else rng.uniform(0.25, 0.7)
        shoots.append((a, a + dd * L, Vector((0, -0.004, 0.003)), age))
        if rng.random() < (0.12 if not flat else 0.25):   # a little of the twig behind it shows
            stems.append((knot.lerp(a, rng.uniform(0.7, 0.85)), a, Vector((0, -0.003, 0.002)), 0.0038))
        placed += 1
    for (a, b, sag, r) in stems:
        path = [bend(a, b, sag, t) for t in (0, 0.34, 0.67, 1)]
        sp.tube(path, [r, r * 0.85, r * 0.7, r * 0.5], WOOD, sides=5)
    for (a, b, sag, age) in shoots:
        sp.tube([a, b], [0.0032, 0.0018], WOOD, sides=4)
        brush(sp, a, b, sag, rng, flush=True, age=age, density=1.15 if not flat else 1.0)
    return sp


def render(output, family='coastal'):
    """The four cells into one atlas, colour then normal, in the approved 2 x 2 layout: <family>-colour.png and
    <family>-normal.png. `coastal` is the martall's; `inland` the inland pine's (pack_scots_pine.mjs), the same
    cushions (owner request, 30 November: the inland pines' crowns read as broadleaf). Two inland branch ends were
    tried first, round tufts and then long brushes along open twigs: on its 1.85 m cards their separate masses mipped
    into ovals and read as small round leaves. Dense cushions keep a ragged needle mass at every distance."""
    output = Path(output); output.mkdir(parents=True, exist_ok=True)
    sc = ensure_scene()
    sc.cycles.samples = 10
    mats = [(kind, material('Martall ' + kind, kind), view) for kind, view in [('colour', 'Standard'), ('normal', 'Raw')]]
    objects = []
    for cell in range(4):
        sp = branchlet(cell)
        lo = [min(v[d] for v in sp.V) for d in (0, 1)]
        hi = [max(v[d] for v in sp.V) for d in (0, 1)]
        scale = 0.94 / max(hi[0] - lo[0], hi[1] - lo[1])
        # the branchlet's foot on the cell's lower edge, centred across it (the cards are seated by their foot)
        offset = Vector((-0.5 + cell % 2 - (hi[0] + lo[0]) * scale / 2, 0.5 - cell // 2 - 0.5 + 0.03 - lo[1] * scale, 0))
        mesh = bpy.data.meshes.new(f'sprig-martall-{cell}')
        mesh.from_pydata([p * scale + offset for p in sp.V], [], sp.F)
        mesh.update()
        col = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        col.data.foreach_set('color', [v for rgba in sp.C for v in rgba])
        for poly in mesh.polygons:
            if poly.normal.z < 0: poly.flip()
            poly.use_smooth = True
        obj = bpy.data.objects.new(mesh.name, mesh)
        sc.collection.objects.link(obj)
        objects.append(obj)
    try:
        for kind, mat, view in mats:
            for obj in objects:
                obj.data.materials.clear(); obj.data.materials.append(mat)
            sc.view_settings.view_transform = view
            sc.view_settings.look = 'None'
            sc.render.filepath = str(output / f'{family}-{kind}.png')
            bpy.ops.render.render(write_still=True, scene=sc.name)
    finally:
        for obj in objects:
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.meshes.remove(mesh)
    return [str(output / f'{family}-colour.png'), str(output / f'{family}-normal.png')]


if __name__ == '__main__' and '--' in sys.argv:
    args = sys.argv[sys.argv.index('--') + 1:]
    render(Path(args[0]), args[1] if len(args) > 1 else 'coastal')
