"""Blender models for the inland and Kronholmen Scots pines.

Run from the repository root:
  blender -b --factory-startup -P tools/blender-tree-study/realistic/scots_pine.py -- <work>
  blender -b --factory-startup -P tools/blender-tree-study/realistic/martall_sprigs.py -- <work> inland
  node tools/blender-tree-study/realistic/pack_scots_pine.mjs <work>

(Since 30 November 2026 the inland pine's needles are the martall's dense cushions, martall_sprigs.py:
scots_pine_sprigs.py's fans read as broadleaf.)

Metres, original variant seeds, all six faces of the crown envelope, the root
anchor, and both tiers' budgets come from the corresponding shipped catalogue.

Since 30 November 2026 Visby draws the martall (martall.py, pack_martall.mjs):
the Kronholmen family built here is no longer packed.
"""
import json
import math
import random
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from realistic_trees import Wood, coastal_wood, flat, preview, variant_params

ROOT = Path('apps/golf/public/models/trees')
UP = Vector((0, 1, 0))
GOLDEN = math.pi * (3 - math.sqrt(5))


def along(path, t):
    at = min(1, max(0, t)) * (len(path) - 1)
    index = min(int(at), len(path) - 2)
    return path[index].lerp(path[index + 1], at - index)


def radial(angle):
    return Vector((math.cos(angle), 0, math.sin(angle)))


def bowed(a, b, bend, n):
    return [a.lerp(b, t) + bend * (4 * t * (1 - t)) for t in (i / n for i in range(n + 1))]


class Skeleton:
    def __init__(self):
        self.stems = []

    def tube(self, path, radii, sides, kind='trunk', *unused):
        self.stems.append((path, radii, sides, kind))


def _smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / max(1e-6, b - a)))
    return t * t * (3.0 - 2.0 * t)


def _pine_bark_colour(kind, q, h, th, rng):
    """Authentic Swedish Scots pine (Pinus sylvestris) bark colour: dark grey-brown fissured lower
    plates transitioning into luminous papery terracotta-orange upper bark and limbs, with silver-grey
    weathered dead branch stubs."""
    n = .88 + .22 * rng.random()
    if kind == 'dead':
        return (.19 * n, .182 * n, .170 * n)
    up = min(1.0, max(0.0, q.y / max(1.0, h)))
    lo_grey = (.105, .088, .074)
    lo_plate = (.145, .116, .092)
    flame = (.44, .185, .075)
    twig = (.22, .135, .085)
    if kind in ('trunk', 'leader'):
        t = _smoothstep(.30, .58, up)
        mottle = .5 + .5 * math.sin(th * 3.0 + q.y * 2.4) * math.sin(q.y * 1.3 + th)
        lo = tuple(lo_grey[i] + (lo_plate[i] - lo_grey[i]) * mottle for i in range(3))
        base = tuple(lo[i] + (flame[i] - lo[i]) * t for i in range(3))
    elif kind == 'limb':
        t = .35 + .65 * _smoothstep(.32, .56, up)
        base = tuple(lo_plate[i] + (flame[i] - lo_plate[i]) * t for i in range(3))
    else:  # outer branch
        base = tuple(flame[i] * .48 + twig[i] * .52 for i in range(3))
    return tuple(c * n for c in base)


def inland_skeleton(skeleton, h, r, rng, variant):
    """Three distinct mature Swedish inland Scots pine (Pinus sylvestris) growth forms:
    - Variant 0: Classic tall fairway umbrella pine — clear gently-bowed bole splitting into 2 gnarled
      orange co-leaders at ~60% height with tiered cloud pads and visible terracotta limbs underneath.
    - Variant 1: Gnarled asymmetric forest-edge pine — stronger organic lean & upper S-crook, picturesque
      sweeping lower-mid bough and asymmetric terraced needle cushions.
    - Variant 2: Broad ancient veteran pine — stouter buttressed trunk, muscular fork into 3 sweeping
      co-leaders around ~48% height, broad flat-domed crown and silver weathered deadwood snags."""
    phase = rng.uniform(0, math.tau)
    lean = radial(phase + 1.0) * r * (.11, .19, .15)[variant]
    sway_dir = radial(phase + 2.5)
    trunk_radius = h * (.0182, .0195, .0215)[variant]
    split_h = (.60, .56, .48)[variant]

    # Smooth continuous lower-to-mid bole with organic sweep & liquid-smooth root flare
    trunk_path, trunk_rads = [], []
    bole_ts = (0.0, 0.04, 0.09, 0.16, 0.26, 0.38, 0.52, 0.66, 0.82, 1.0)
    for t in bole_ts:
        y = -.12 + (h * split_h + .12) * t
        sway = sway_dir * (r * (.035, .055, .040)[variant] * math.sin(t * math.pi * 1.25))
        p = UP * y + lean * (t ** 1.35) + sway
        trunk_path.append(p)
        flare = 1.0 + .58 * max(0.0, 1.0 - max(0.0, y) / 1.45) ** 2.4
        trunk_rads.append(trunk_radius * (1.0 - .34 * (t ** .9)) * flare)
    skeleton.tube(trunk_path, trunk_rads, 12, 'trunk')

    # Fork seamlessly into 2-3 gnarled ascending terracotta-orange co-leaders carrying the umbrella crown
    n_leaders = (2, 2, 3)[variant]
    top_r = trunk_rads[-1]
    bole_tan = (trunk_path[-1] - trunk_path[-2]).normalized()
    leaders = []
    for li in range(n_leaders):
        la = phase + li * (math.tau / n_leaders) + rng.uniform(-.35, .35)
        ld, ls = radial(la), radial(la + math.pi / 2)
        foot = trunk_path[-1] if li == 0 else along(trunk_path, .86)
        summit_y = h * ((.96, .95, .94)[variant] if li == 0 else rng.uniform(.84, .91))
        reach_l = r * ((.16, .22, .28)[variant] if li == 0 else rng.uniform(.32, .48))
        r0_l = top_r * (.98 if li == 0 else .66)
        l_pts, l_rads = [foot], [r0_l]
        for k in range(1, 7):
            tk = k / 6
            crook = ls * (reach_l * .18 * math.sin(tk * math.tau * .85 + li * 1.7))
            spread = ld * (reach_l * (tk ** 1.12))
            pt = foot + UP * ((summit_y - foot.y) * tk) + spread + crook
            if li == 0 and k == 1:
                pt = foot + (bole_tan * .65 + (pt - foot).normalized() * .35).normalized() * (pt - foot).length
            l_pts.append(pt)
            l_rads.append(max(.016, r0_l * ((1.0 - tk) ** .80)))
        skeleton.tube(l_pts, l_rads, 8 if li == 0 else 6, 'leader')
        leaders.append((l_pts, l_rads, la))

    # Gnarled spreading primary boughs & forked outer branches carrying distinct layered needle cushions
    pads = []  # (pad_centre, limb_dir, limb_side, pad_radius, pad_thick)
    # 1. Lower/mid character boughs springing off the upper bole just below the fork
    n_low = (4, 5, 4)[variant]
    for i in range(n_low):
        frac = (i + rng.uniform(.15, .85)) / n_low
        az = phase + i * GOLDEN * 1.35 + rng.uniform(-.32, .32)
        d, side = radial(az), radial(az + math.pi / 2)
        origin = along(trunk_path, .64 + .32 * frac)
        reach = r * (.76 - .18 * frac) * rng.uniform(.84, 1.14)
        rise = h * rng.uniform(.04, .11)
        tip = origin + d * reach + UP * rise
        # Classic Scots pine bough: swoops slightly down through mid-run then elbows gently up at tip
        bend = -UP * (reach * rng.uniform(.12, .22)) + side * (reach * rng.uniform(-.14, .14))
        limb = bowed(origin, tip, bend, 5)
        br = trunk_radius * (.48 - .10 * frac) * rng.uniform(.86, 1.14)
        skeleton.tube(limb, [br * f for f in (1.0, .80, .62, .44, .26, .09)], 5, 'limb')
        # Outer forked branchlets holding flat-bottomed pine needle cushions (inner 45% stays bare orange wood!)
        for j in range(3):
            w = .48 + .46 * (j + rng.uniform(.15, .85)) / 3
            st = along(limb, w)
            b_az = az + (-1 if j % 2 else 1) * rng.uniform(.46, 1.05)
            bd = radial(b_az)
            span = reach * rng.uniform(.28, .44) * (1.0 - .28 * w)
            end = st + bd * span + UP * (span * rng.uniform(.12, .32))
            sub = bowed(st, end, -UP * (span * .10), 2)
            br2 = br * (1.0 - .45 * w) * .52
            skeleton.tube(sub, [br2, br2 * .52, .012], 3, 'branch')
            pads.append((end + UP * .20, bd, radial(b_az + math.pi / 2), span * .82 + r * .09, .55))
        pads.append((tip + UP * .22, d, side, reach * .24 + r * .10, .60))

    # 2. Upper umbrella boughs springing off each co-leader
    for li, (l_pts, l_rads, la) in enumerate(leaders):
        n_arm = 5 if li == 0 else 4
        for i in range(n_arm):
            u = .20 + .76 * (i + rng.uniform(.12, .88)) / n_arm
            origin = along(l_pts, u)
            az = la + i * GOLDEN + rng.uniform(-.38, .38)
            d, side = radial(az), radial(az + math.pi / 2)
            reach = r * (.66 - .36 * u) * rng.uniform(.80, 1.15)
            rise = h * (.04 + .06 * (1.0 - u)) * rng.uniform(.6, 1.2)
            tip = origin + d * reach + UP * rise
            bend = -UP * (reach * rng.uniform(.06, .16)) + side * (reach * rng.uniform(-.12, .12))
            limb = bowed(origin, tip, bend, 4)
            br = l_rads[min(len(l_rads) - 1, int(u * (len(l_rads) - 1)))] * .56 * rng.uniform(.84, 1.14)
            skeleton.tube(limb, [br * f for f in (1.0, .74, .48, .25, .09)], 4, 'limb')
            for j in range(2):
                w = .45 + .46 * (j + rng.uniform(.15, .85)) / 2
                st = along(limb, w)
                b_az = az + (-1 if j % 2 else 1) * rng.uniform(.48, 1.05)
                bd = radial(b_az)
                span = reach * rng.uniform(.32, .48) * (1.0 - .24 * w)
                end = st + bd * span + UP * (span * rng.uniform(.10, .28))
                sub = bowed(st, end, -UP * (span * .08), 2)
                br2 = br * (1.0 - .40 * w) * .48
                skeleton.tube(sub, [br2, br2 * .50, .010], 3, 'branch')
                pads.append((end + UP * .18, bd, radial(b_az + math.pi / 2), span * .85 + r * .08, .58))
            pads.append((tip + UP * .22, d, side, reach * .26 + r * .10, .62))
        # Crowning apex umbrella pad atop each co-leader
        top_dir = (l_pts[-1] - l_pts[-2]).normalized()
        top_h = Vector((top_dir.x, 0, top_dir.z))
        top_h = top_h.normalized() if top_h.length > .05 else radial(la)
        pads.append((l_pts[-1] + UP * .25, top_h, radial(la + math.pi / 2), r * .24, .68))

    # 3. Characterful weathered silver-grey broken dead snags along the bare lower trunk (blunt snapped ends)
    for i in range(5 + variant):
        start = along(trunk_path, .34 + .40 * ((i + rng.uniform(.15, .85)) / (5 + variant)))
        sa = phase + i * GOLDEN * 1.4
        slen = rng.uniform(.22, .52)
        mid = start + radial(sa) * (slen * .55) - UP * rng.uniform(.04, .12)
        end = start + radial(sa + rng.uniform(-.25, .25)) * slen - UP * rng.uniform(.09, .22)
        skeleton.tube([start, mid, end], [trunk_radius * .15, trunk_radius * .11, trunk_radius * .065], 4, 'dead')
    return pads


def coastal_skeleton(skeleton, variant):
    # The approved wind-leaning, low-forked and sheltered scaffolds each
    # retain their own photographed limb layout and trunk inclination.
    s = variant_params('kust', variant)
    limbs = coastal_wood(s, True, s['height'], s['base'], *s['centre'], *s['half'], skeleton)
    return [p for p, _, _ in limbs]


def wood_mesh(skeleton, family, h, seed, hero):
    wood, rng = Wood(), random.Random(seed + 102)
    bark_rng = random.Random(seed + 317)
    for stem_i, item in enumerate(skeleton.stems):
        path, radii, fine = item[:3]
        kind = item[3] if len(item) > 3 else 'trunk'
        if not hero and kind == 'dead':
            continue
        sides = (3 if fine <= 4 else fine) if hero else max(3, round(fine * .58))
        if hero and fine <= 4 and len(path) == 4:
            path = [path[0], path[2], path[-1]]
            radii = [radii[0], radii[2], radii[-1]]
        if not hero and len(path) > 2:
            # Large forks keep their bend. Small branches keep their tip and
            # base and give the cheaper tier room for more translucent shoots.
            ids = list(range(0, len(path) - 1, 3 if fine <= 5 else 2)) + [len(path) - 1]
            path, radii = [path[i] for i in ids], [radii[i] for i in ids]
        first = len(wood.P)
        wood.tube(path, radii, sides, 'coastal' if family == 'coastal' else 'pine', h, rng)
        if family == 'inland':
            # Fix Wood.tube flared-root UV stretch so Poly Haven pine_bark plates keep true 1:1 scale
            rounds_orig = max(1, round(2 * math.pi * radii[0] / .6))
            r_mid = radii[min(len(radii) - 1, max(1, len(radii) // 4))]
            rounds_new = max(1, round(2 * math.pi * r_mid / .6))
            u_scale = rounds_new / rounds_orig
            for idx in range(first, len(wood.P)):
                u_old, v_old = wood.U[idx]
                wood.U[idx] = (u_old * u_scale, v_old)
                q_p = wood.P[idx]
                th = math.atan2(wood.N[idx].z, wood.N[idx].x)
                # Sculpted 4-lobe root buttress flare at the base of the trunk
                if stem_i == 0 and q_p.y < .95:
                    f_r = max(0.0, 1.0 - max(0.0, q_p.y) / .95) ** 2
                    lobe = 1.0 + .10 * math.sin(4 * th + seed) * f_r
                    wood.P[idx] = Vector((q_p.x * lobe, q_p.y, q_p.z * lobe))
                wood.C[idx] = _pine_bark_colour(kind, wood.P[idx], h, th, bark_rng)
    # Wind every bark triangle outward about its radial normals (handles crooked elbows cleanly)
    for i in range(0, len(wood.I), 3):
        a, b, c = wood.I[i:i + 3]
        face = (wood.P[b] - wood.P[a]).cross(wood.P[c] - wood.P[a])
        if face.dot(wood.N[a] + wood.N[b] + wood.N[c]) < 0:
            wood.I[i + 1], wood.I[i + 2] = c, b
    return dict(P=wood.P, N=wood.N, C=wood.C, U=wood.U, I=wood.I)


def foliage_sites(branches, r, seed, coastal=False):
    rng = random.Random(seed + 507)
    sites = []
    if coastal:
        for limb in branches:
            tangent = (limb[-1] - limb[0]).normalized()
            side = tangent.cross(UP).normalized()
            length = (limb[-1] - limb[0]).length
            for q in range(9):
                u = .30 + .67 * (q + rng.random()) / 9
                root = along(limb, u)
                outward = (tangent * rng.uniform(.45, .87) + side * (-1 if q % 2 else 1) * rng.uniform(.65, 1.2)).normalized()
                reach = min(length * .71, r * .16) * rng.uniform(.46, 1.25)
                terminal = root + outward * reach + UP * reach * rng.uniform(.08, .44)
                for k in range(4):
                    d = (outward * rng.uniform(.62, 1.10) + side * rng.uniform(-.92, .92) + UP * rng.uniform(-.19, .76)).normalized()
                    centre = root.lerp(terminal, .53 + .45 * k / 3) + d * r * rng.uniform(.015, .049)
                    sites.append((centre, d, side, rng.uniform(.76, 1.22), 'top', centre))
    else:
        # Inland Scots pine: sculpted, layered, flat-bottomed / slightly-domed umbrella cloud pads
        # matching martall_sprigs.py's two roles: 'top' standing dome tufts (cells 0-1) and 'under' flat
        # shaded pad bases (cells 2-3), leaving glowing orange limbs cleanly visible between pads!
        for pad_c, b_dir, b_side, pad_r, pad_thick in branches:
            # 1. Underside flat shaded cushion cards framing the crisp horizontal underside of each pine cloud pad
            for k in range(7):
                ang = k * GOLDEN + rng.uniform(-.4, .4)
                rad = pad_r * math.sqrt(rng.uniform(.05, .82))
                out = radial(ang)
                pos = pad_c + out * rad - UP * (pad_r * .14 * pad_thick + rng.uniform(0.0, .18))
                aim = (out * .88 + UP * rng.uniform(-.06, .18)).normalized()
                sites.append((pos, aim, b_side, rng.uniform(.86, 1.18), 'under', pad_c))
            # 2. Upper & rim domed bristling needle cushions (cells 0-1) catching golden sunlight
            for k in range(18):
                ang = k * GOLDEN * 1.2 + rng.uniform(-.35, .35)
                frac = math.sqrt(rng.uniform(.02, .96))
                rad = pad_r * frac
                out = radial(ang)
                dome_y = pad_r * .38 * pad_thick * max(0.0, 1.0 - frac * frac * .72)
                pos = pad_c + out * rad + UP * (dome_y + rng.uniform(-.12, .16))
                aim = (out * (.55 + .45 * frac) + UP * (.72 - .35 * frac) + Vector((rng.uniform(-.2, .2), 0, rng.uniform(-.2, .2)))).normalized()
                sites.append((pos, aim, b_side, rng.uniform(.78, 1.18), 'top', pad_c))
    rng.shuffle(sites)
    return sites


def crown_mesh(sites, wood, r, seed, budget, coastal):
    count = (budget - len(wood['I']) // 3) // 2
    if count <= 100:
        raise ValueError('Insufficient needle geometry budget')
    crown = dict(P=[], N=[], U=[], I=[])
    diameter = (6.4 if coastal else 6.6) * r / math.sqrt(count)
    rng = random.Random(seed + 202)
    for i in range(count):
        centre, axis, branch_side, vigour, role, pad_c = sites[i % len(sites)]
        pass_n = i // max(1, len(sites))
        jitter = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        size = diameter * vigour * (1.06 if role == 'under' else .96)
        origin = centre + jitter * (size * rng.uniform(.03, .16))
        if pass_n > 0:
            origin = origin + radial(i * GOLDEN + pass_n * 2.1) * (size * .14) + UP * rng.uniform(-.08, .12)
        aim = (axis + jitter * (.32 if role == 'under' else .48)).normalized()
        if role == 'under':
            # Underside pad cards lie mostly level with gentle roll so they form a real shaded pine pad base
            n = (UP * rng.uniform(.75, 1.0) + branch_side * rng.uniform(-.45, .45) + jitter * .25).normalized()
            cell = 2 + rng.randrange(2)
        else:
            # Upper dome tufts stand at lively 3D angles (cells 0-1) so cushions look deep & bristling from all angles
            cross_az = math.atan2(origin.z - pad_c.z, origin.x - pad_c.x) + pass_n * 1.25 + rng.uniform(-.70, .70)
            n = (UP * rng.uniform(.20, .72) + radial(cross_az) * .78 + jitter * .32).normalized()
            cell = rng.randrange(2)
        width = aim.cross(n)
        if width.length < .04:
            width = aim.cross(branch_side)
        if width.length < .04:
            width = radial(i * GOLDEN)
        width.normalize()
        face = width.cross(aim).normalized()
        outward = Vector((origin.x, r * .18, origin.z)).normalized()
        width_scale = size * rng.uniform(.82, 1.16)
        mirror = rng.random() < .5
        start = len(crown['P'])
        for u, v in ((0, 0), (1, 0), (1, 1), (0, 1)):
            p = origin + width * ((u - .5) * width_scale) + aim * ((v - .30) * size)
            crown['P'].append(p)
            # Per-pad sculpted lighting normal: sunlit dome cap above, rich shadow on flat pad underside!
            pad_dir = p - (pad_c - UP * (size * .22))
            pad_dir = pad_dir.normalized() if pad_dir.length > .05 else outward
            crown['N'].append((pad_dir * .52 + outward * .28 + face * .20).normalized())
            crown['U'].append(((cell % 2 + .02 + .96 * (1 - u if mirror else u)) / 2,
                               (cell // 2 + .98 - .96 * v) / 2))
        crown['I'].extend(start + j for j in (0, 1, 2, 0, 2, 3))
    return crown


def source_crown(variant):
    blob = (ROOT / variant['tiers']['hero']['file']).read_bytes()
    length = struct.unpack_from('<I', blob, 12)[0]
    gltf = json.loads(blob[20:20 + length])
    lo, hi = [], []
    for name in ('crown', 'trunk'):
        node = next(n for n in gltf['nodes'] if n['name'] == name)
        attr = gltf['meshes'][node['mesh']]['primitives'][0]['attributes']['POSITION']
        a = gltf['accessors'][attr]
        for dst, bound in ((lo, 'min'), (hi, 'max')):
            dst.append(Vector([v * s / 32767 + t for v, s, t in zip(a[bound], node['scale'], node['translation'])]))
    r0 = max(abs(p[k]) for p in lo + hi for k in (0, 2))
    sx = variant['templateRadius'] / r0
    sy = variant['templateHeight'] / max(p.y for p in hi)
    return [Vector((p.x * sx, p.y * sy, p.z * sx)) for p in (lo[0], hi[0])]


def fit(tree, bounds):
    crown = tree['crown']['P']
    source = [[min(p[k] for p in crown) for k in range(3)], [max(p[k] for p in crown) for k in range(3)]]
    ky = (bounds[1].y - bounds[0].y) / (source[1][1] - source[0][1])
    for part in (tree['trunk'], tree['crown']):
        for i, p in enumerate(part['P']):
            sx = bounds[p.x > 0].x / source[p.x > 0][0]
            sz = bounds[p.z > 0].z / source[p.z > 0][2]
            sy = ky if p.y >= source[0][1] else bounds[0].y / source[0][1]
            y = bounds[0].y + (p.y - source[0][1]) * ky if p.y >= source[0][1] else p.y * sy
            part['P'][i] = Vector((p.x * sx, y, p.z * sz))
            n = part['N'][i]
            part['N'][i] = Vector((n.x / sx, n.y / sy, n.z / sz)).normalized()


def ambient_normals(crown):
    quads = [tuple(range(i, i + 4)) for i in range(0, len(crown['P']), 4)]
    bvh = BVHTree.FromPolygons(crown['P'], quads)
    directions = [Vector((x, y, z)).normalized() for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    for quad in quads:
        centre = sum((crown['P'][i] for i in quad), Vector()) / 4
        open_light = Vector()
        for d in directions:
            hit, _, _, distance = bvh.ray_cast(centre + d * .09, d, 3)
            open_light += d * (1 if hit is None else .31 + .14 * distance)
        for i in quad:
            crown['N'][i] = (crown['N'][i] + open_light * .24).normalized()


def build(directory):
    directory.mkdir(parents=True, exist_ok=True)
    scene = bpy.data.scenes.new('Scots pine crown and branch studies')
    for family, manifest in [('inland', 'realistic-v2.json'), ('coastal', 'realistic-visby.json')]:
        entries = json.loads((ROOT / manifest).read_text(encoding='utf-8'))['species']
        models = next(s for s in entries if s['key'] == 'tall')['variants']
        for i, variant in enumerate(models):
            seed, h, r = variant['seed'], variant['templateHeight'], variant['templateRadius']
            skeleton = Skeleton()
            coastal = family == 'coastal'
            branches = coastal_skeleton(skeleton, i) if coastal else inland_skeleton(skeleton, h, r, random.Random(seed), i)
            sites = foliage_sites(branches, r, seed, coastal=coastal)
            for tier in ('hero', 'full'):
                wood = wood_mesh(skeleton, family, h, seed, tier == 'hero')
                crown = crown_mesh(sites, wood, r, seed, variant['tiers'][tier]['tris'], coastal)
                tree = dict(key=family, tier=tier, crown=crown, trunk=wood)
                fit(tree, source_crown(variant))
                # Ensure every fitted bark triangle faces outward about its final radial normals
                tp, tn, ti = wood['P'], wood['N'], wood['I']
                for j in range(0, len(ti), 3):
                    a, b, c = ti[j:j + 3]
                    if (tp[b] - tp[a]).cross(tp[c] - tp[a]).dot(tn[a] + tn[b] + tn[c]) < 0:
                        ti[j + 1], ti[j + 2] = c, b
                ambient_normals(crown)
                preview(scene, tree, i * 27, (29 if tier == 'full' else 0) + (58 if coastal else 0))
                data = {}
                for name, part in [('crown', crown), ('trunk', wood)]:
                    data[name] = dict(position=flat(part['P'], 3), normal=flat(part['N'], 3),
                                      uv=flat(part['U'], 2), index=part['I'])
                data['trunk']['color'] = flat(wood['C'], 3)
                (directory / f'{family}-{i}-{tier}.json').write_text(json.dumps(data, separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    build(Path(sys.argv[sys.argv.index('--') + 1]))
