"""THE MARTALL: Visby's coastal Scots pine (owner request, 30 November 2026: "the martall is iconic on
Visby, so we really need to get the look and feel of that tree").

A martall is not a species but a growth form of Pinus sylvestris: on Gotland's coast a pine that the
wind and the thin soil over limestone have kept low, crooked and slow for centuries. The club's own
photographs (docs/graphics/visby-martall-2026-11-30/research.md) show what makes one:

- a trunk that snakes: it leans away from the sea, bends back on itself in knees, and often forks low
  or rises as several stems from one foot;
- long limbs held out nearly level, turning at elbows as they go, bare and orange on their inner half;
- the needles only at the limbs' ends, in dense flat pads laid in tiers, flat underneath, with sky
  between the tiers, and a crown sheared flat on top and drawn out to leeward;
- grey dead twigs bristling all through the bare inner wood;
- bark dark grey and fissured below, flaming orange-red up the upper trunk and the limbs.

Three habits stand in the three boxes the course already places (realistic-visby.json `tall`: their
heights, radii and seeds, so plantings, exclusions and the prepared data hold): the wind-leaning tree
of photograph 465, the many-stemmed tree of the owner's reference 3, and the serpentine tree of
photograph 567 and reference 2. The wind blows along -x to +x in the model; the course turns each tree
by its own heading.

Each tree is fitted exactly to its box (the loader's fitFoliageTier then leaves it as it is), its crown
kept above the placement record's crown base (the facility test reads that), and its triangles within
each tier's shipped count (pack_martall.mjs refuses more).

Each habit then grows as two more trees (owner request, 30 November: keep the three, and more variations of
each), from RECIPES: the flagged and the low wind-leaning tree, the twin-stemmed and the splayed, the
stag-headed and the leaning serpentine. They take their habit's box but not its crown's exact faces, so each
keeps its own silhouette (fit_box); the three originals are built exactly as before. variants.json says which
habit each tree is; the player draws them all (ghibli-trees.mjs reads a library's further forms).

    blender -b --factory-startup -P tools/blender-tree-study/realistic/martall.py -- <work>
    (or through the MCP: exec the file, then build(Path(<work>)))

writes <work>/coastal-<variant>-<tier>.json as scots_pine.py does. Seeded: the same trees every run."""
import json
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = (Path(__file__).resolve().parents[3] if '__file__' in globals() else Path('.')) / 'apps/golf/public/models/trees'
UP = Vector((0.0, 1.0, 0.0))
BARK_TILE = 0.6           # metres of bark one repeat of the bark atlas covers (bark_atlas.py)

# ---------------------------------------------------------------------------------------------- the paths

def catmull(ctrl, n_per):
    """A smooth path through control points: n_per samples a span (the ends repeated as phantom points)."""
    if len(ctrl) < 2: return list(ctrl)
    P = [ctrl[0] * 2 - ctrl[1]] + list(ctrl) + [ctrl[-1] * 2 - ctrl[-2]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n_per):
            t = k / n_per
            t2, t3 = t * t, t * t * t
            out.append((p1 * 2 + (p2 - p0) * t + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * t2 + (p1 * 3 - p0 - p2 * 3 + p3) * t3) * 0.5)
    out.append(ctrl[-1].copy())
    return out

def length_of(path):
    return sum((path[i + 1] - path[i]).length for i in range(len(path) - 1))

def at_length(path, s):
    """The point and tangent at arc length s along a dense path."""
    walked = 0.0
    for i in range(len(path) - 1):
        seg = (path[i + 1] - path[i]).length
        if walked + seg >= s or i == len(path) - 2:
            t = 0.0 if seg < 1e-9 else min(1.0, max(0.0, (s - walked) / seg))
            return path[i].lerp(path[i + 1], t), (path[i + 1] - path[i]).normalized()
        walked += seg
    return path[-1], (path[-1] - path[-2]).normalized()

def resample(path, step, minimum=2):
    L = length_of(path)
    n = max(minimum, math.ceil(L / step))
    return [at_length(path, L * i / n)[0] for i in range(n + 1)]

def yawed(d, angle):
    c, s = math.cos(angle), math.sin(angle)
    return Vector((d.x * c - d.z * s, d.y, d.x * s + d.z * c))

def level(d, pitch):
    h = Vector((d.x, 0.0, d.z))
    h = h.normalized() if h.length > 1e-6 else Vector((1.0, 0.0, 0.0))
    return (h * math.cos(pitch) + UP * math.sin(pitch)).normalized()

def elbowed(start, heading, length, rng, run=(0.45, 0.85), turn=0.5, pitch=(-0.05, 0.22), lee=0.18, droop=0.0, ceiling=None):
    """A martall limb: short runs, each turning at an elbow, its pitch held near level, pulled to leeward
    (+x), the outer part sinking by `droop`. Control points, smoothed by catmull()."""
    pts, d, p, walked = [start.copy()], heading.normalized(), start.copy(), 0.0
    side = 1 if rng.random() < 0.5 else -1
    while walked < length - 1e-6:
        r = min(length - walked, rng.uniform(*run))
        side = -side if rng.random() < 0.7 else side          # the elbows zig-zag
        d = yawed(d, side * rng.uniform(0.25, 1.0) * turn)
        a = rng.uniform(*pitch) - droop * (walked + r) / length
        d = level(d, a)
        d = (d + Vector((lee, 0.0, 0.0))).normalized()
        p = p + d * r
        if ceiling is not None and p.y > ceiling: p = Vector((p.x, ceiling - rng.uniform(0.0, 0.25), p.z))
        pts.append(p); walked += r
    return pts

def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)

# ---------------------------------------------------------------------------------------------- the habits
#
# Authored in metres about the box's size, wind along +x. A scaffold path is (control points, base radius,
# kind); a limb is (scaffold, fraction along it, azimuth in degrees from +x toward +z, length, pitch in
# degrees, radius share of the scaffold there, 'live' or 'dead'). The procedural parts (branches, pads, dead
# twigs) grow off these by each habit's own random numbers.

def V(x, y, z): return Vector((x, y, z))

HABITS = [
    # 0: vindpinad -- photograph 465 and the owner's reference 1: a thick trunk leaning hard to leeward from its
    # foot, a knee, a low fork; one leader thrown out level as a long arm, the other climbing and turning
    # leeward over it; the windward side stunted and dead.
    dict(name='vindpinad', seed=30011,
         scaffold=[
             ([V(0, -0.2, 0), V(0.18, 0.8, 0.04), V(0.62, 1.7, 0.1), V(1.35, 2.5, 0.06), V(1.95, 3.05, -0.08)], 0.36, 'trunk'),
             ([V(1.95, 3.05, -0.08), V(2.8, 3.85, 0.12), V(3.85, 4.6, 0.34), V(5.05, 5.1, 0.18), V(6.1, 5.35, -0.1), V(7.0, 5.25, -0.2)], 0.23, 'leader'),
             ([V(1.95, 3.05, -0.08), V(2.3, 4.3, -0.3), V(2.0, 5.5, -0.25), V(2.45, 6.8, 0.05), V(3.3, 7.9, 0.2), V(4.5, 8.4, 0.05), V(5.6, 8.5, -0.1)], 0.24, 'leader'),
         ],
         # the low arm carries a thin tier out to leeward; the upper leader holds the flat top tier; between them
         # the open gap the photograph shows, and a stunted dead limb to windward
         limbs=[
             (0, 0.8, 165, 1.7, 16, 0.5, 'dead'), (0, 0.92, 205, 1.6, 10, 0.45, 'dead'), (2, 0.36, 182, 4.9, 6, 0.55, 'live'),
             (1, 0.22, 80, 2.0, 2, 0.65, 'live'), (1, 0.3, -85, 2.2, 0, 0.65, 'live'),
             (1, 0.5, 70, 2.2, -2, 0.6, 'live'), (1, 0.58, -60, 2.3, -2, 0.6, 'live'),
             (1, 0.78, 45, 1.8, -4, 0.5, 'live'), (1, 0.84, -40, 1.7, -4, 0.5, 'live'),
             (2, 0.3, 120, 1.4, 6, 0.5, 'dead'),
             (2, 0.55, 50, 2.4, 0, 0.55, 'live'), (2, 0.6, -55, 2.3, 0, 0.55, 'live'),
             (2, 0.72, 100, 2.6, 0, 0.6, 'live'), (2, 0.76, -95, 3.6, 0, 0.6, 'live'), (2, 0.8, 172, 3.6, 2, 0.55, 'live'),
             (2, 0.86, 55, 2.6, -2, 0.55, 'live'), (2, 0.9, -50, 2.5, -2, 0.55, 'live'), (2, 0.95, 10, 2.4, -3, 0.5, 'live'),
         ],
         height=9.63, radius=9.53),
    # 1: flerstammig -- the owner's reference 3: three serpentine stems from one foot, twisting apart and back,
    # holding up one broad flat umbrella in tiers.
    dict(name='flerstammig', seed=30127,
         scaffold=[
             ([V(0, -0.2, 0), V(0.35, 0.9, 0.25), V(0.15, 1.9, 0.6), V(0.7, 2.9, 0.85), V(1.6, 3.9, 0.7), V(2.2, 5.1, 0.95), V(3.3, 6.2, 1.2), V(4.4, 6.9, 1.0)], 0.22, 'trunk'),
             ([V(0, -0.2, 0), V(-0.3, 1.0, -0.2), V(-0.2, 2.1, -0.75), V(0.35, 3.1, -1.1), V(0.3, 4.3, -1.6), V(0.9, 5.6, -2.0), V(1.5, 6.9, -2.1), V(1.4, 8.0, -1.8)], 0.21, 'trunk'),
             ([V(0, -0.2, 0), V(-0.25, 0.9, 0.3), V(-0.8, 1.9, 0.25), V(-0.75, 3.0, -0.2), V(-1.3, 4.1, -0.4), V(-1.2, 5.4, 0.1), V(-0.6, 6.6, 0.35), V(-0.3, 7.8, 0.1)], 0.19, 'trunk'),
         ],
         limbs=[
             (0, 0.55, 30, 2.6, 6, 0.65, 'live'), (0, 0.72, 90, 3.7, 4, 0.6, 'live'), (0, 0.88, -20, 2.4, 2, 0.55, 'live'),
             (1, 0.5, -120, 1.8, 10, 0.55, 'dead'), (1, 0.66, -70, 2.0, 6, 0.6, 'live'), (1, 0.8, 10, 2.8, 2, 0.6, 'live'), (1, 0.92, -150, 2.0, 6, 0.5, 'live'),
             (2, 0.55, 170, 2.2, 8, 0.6, 'live'), (2, 0.7, 120, 2.3, 4, 0.6, 'live'), (2, 0.84, -160, 2.0, 6, 0.55, 'live'), (2, 0.95, 88, 3.3, 6, 0.5, 'live'),
             (0, 0.4, 150, 1.5, 12, 0.5, 'dead'),
         ],
         height=10.17, radius=8.63),
    # 2: slingrande -- photograph 567 and the owner's reference 2: one trunk in S-bends, its lowest limbs dead and
    # silver, the living ones thrown out level from its elbows to carry the crown as cloud layers.
    dict(name='slingrande', seed=30251,
         scaffold=[
             ([V(0, -0.2, 0), V(0.45, 1.3, 0.15), V(0.05, 2.6, 0.5), V(0.75, 3.8, 0.25), V(1.55, 4.9, -0.3), V(1.1, 6.2, -0.6), V(1.6, 7.4, -0.35), V(2.3, 8.5, 0.0), V(2.6, 9.4, 0.15)], 0.33, 'trunk'),
         ],
         limbs=[
             (0, 0.3, 200, 2.4, 2, 0.45, 'dead'), (0, 0.37, 20, 2.6, -2, 0.45, 'dead'),
             (0, 0.47, -70, 3.0, 4, 0.55, 'live'), (0, 0.52, 110, 2.9, 2, 0.55, 'live'),
             (0, 0.6, 15, 3.6, 0, 0.55, 'live'), (0, 0.66, 186, 4.4, 6, 0.5, 'live'),
             (0, 0.74, -100, 2.6, 4, 0.5, 'live'), (0, 0.8, 80, 2.7, 4, 0.5, 'live'),
             (0, 0.88, -20, 2.4, 6, 0.45, 'live'), (0, 0.93, 160, 3.0, 8, 0.4, 'live'),
         ],
         # its cloud layers are thicker: thin ones alias away in a low sun's coarse shadow texels (check-tree-shadows)
         pad_thick=1.35, height=11.06, radius=8.01),
]

# ---------------------------------------------------------------------------------------------- the bark

GREY, PLATE, FLAME, TWIG, DEAD = (0.082, 0.07, 0.06), (0.125, 0.104, 0.086), (0.40, 0.165, 0.07), (0.2, 0.125, 0.08), (0.19, 0.182, 0.17)

def bark(kind, p, H, theta, seed, share):
    """Smooth continuous spatial bark colour (zero per-vertex Gouraud triangle noise!): fissured grey plates low on
    the trunk, flame-orange upper bark above, warm grey-brown small branches, silver dead wood."""
    n = (0.96 + 0.045 * math.sin(p.y * 1.8 + theta * 2.0 + seed * 0.11)
         + 0.032 * math.cos(p.y * 3.7 - theta * 3.0 + seed * 0.07))
    if kind == 'dead':
        return tuple(c * n for c in DEAD)
    up = p.y / H
    if kind in ('trunk', 'leader'):
        t = smoothstep(0.24, 0.56, up)
        mottle = 0.5 + 0.5 * math.sin(theta * 3 + p.y * 4.8) * math.sin(p.y * 2.0 + theta)
        plate = tuple(GREY[i] + (PLATE[i] - GREY[i]) * mottle for i in range(3))
        base = tuple(plate[i] + (FLAME[i] - plate[i]) * t for i in range(3))
    elif kind == 'limb':
        t = 0.45 + 0.55 * smoothstep(0.22, 0.5, up)
        base = tuple(GREY[i] + (FLAME[i] - GREY[i]) * t for i in range(3))
    else:   # branch
        base = tuple(FLAME[i] * 0.48 + TWIG[i] * 0.52 for i in range(3))
    return tuple(c * n for c in base)

def smooth_wood_normals(P, I, N_hint):
    """Welded, area-weighted smooth surface normals across gnarled stems, root flares, collars, and seams."""
    groups = {}
    for idx, p in enumerate(P):
        key = (round(p.x * 10000), round(p.y * 10000), round(p.z * 10000))
        groups.setdefault(key, []).append(idx)
    accum = [Vector((0.0, 0.0, 0.0)) for _ in P]
    for t in range(0, len(I), 3):
        a, b, c = I[t], I[t + 1], I[t + 2]
        fn = (P[b] - P[a]).cross(P[c] - P[a])
        hint = N_hint[a] + N_hint[b] + N_hint[c]
        if fn.dot(hint) < 0:
            fn = -fn
            I[t + 1], I[t + 2] = c, b
        accum[a] += fn; accum[b] += fn; accum[c] += fn
    out_N = list(N_hint)
    for indices in groups.values():
        summed = Vector((0.0, 0.0, 0.0))
        hint_sum = Vector((0.0, 0.0, 0.0))
        for idx in indices:
            summed += accum[idx]; hint_sum += N_hint[idx]
        h_n = hint_sum.normalized() if hint_sum.length > 1e-6 else UP
        s_n = summed.normalized() if summed.length > 1e-6 else h_n
        if s_n.dot(h_n) < 0:
            s_n = -s_n
        blended = (s_n * 0.76 + h_n * 0.24).normalized()
        for idx in indices:
            out_N[idx] = blended
    for t in range(0, len(I), 3):
        a, b, c = I[t], I[t + 1], I[t + 2]
        if (P[b] - P[a]).cross(P[c] - P[a]).dot(out_N[a] + out_N[b] + out_N[c]) < 0:
            I[t + 1], I[t + 2] = c, b
    return out_N

class Wood:
    def __init__(self): self.P, self.N, self.C, self.U, self.I = [], [], [], [], []

    def tube(self, pts, radii, sides, kind, H, rng, seed=0, gnarl=0.0, flare=False, collar=0.0):
        """A smooth tapered tube with UV aspect matched to mid-stem radius, optional root flare & branch collar."""
        if len(pts) < 2 or sides < 3: return
        t0 = (pts[1] - pts[0]).normalized()
        a = UP if abs(t0.dot(UP)) < 0.9 else Vector((1.0, 0.0, 0.0))
        nrm = t0.cross(a).normalized()
        base = len(self.P)
        r_mid = radii[min(len(radii) - 1, max(1, len(radii) // 4))]
        rounds = max(1, round(2 * math.pi * r_mid / BARK_TILE))
        ph = [rng.uniform(0, 6.283) for _ in range(3)]
        along_len = 0.0
        for i, p in enumerate(pts):
            if i: along_len += (p - pts[i - 1]).length
            tan = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            nrm = (nrm - tan * nrm.dot(tan)).normalized()
            bin_ = tan.cross(nrm)
            first = None
            foot = max(0.0, 1 - (p.y + 0.2) / 1.1) if flare else 0.0
            u_frac = i / max(1, len(pts) - 1)
            c_flare = 1.0 + collar * (max(0.0, 1.0 - u_frac / 0.18) ** 2.2)
            for s in range(sides + 1):
                th = 2 * math.pi * s / sides
                d = nrm * math.cos(th) + bin_ * math.sin(th)
                lobe = gnarl * (0.6 * math.sin(3 * th + ph[0] + along_len * 0.9) + 0.4 * math.sin(5 * th + ph[1] - along_len * 1.7))
                root = foot * foot * (0.9 + 0.45 * math.sin(4 * th + ph[2]))
                r = radii[i] * c_flare * (1 + lobe + root)
                q = p + d * r
                c = first if s == sides else bark(kind, q, H, th, seed, u_frac)
                if s == 0: first = c
                self.P.append(q); self.N.append(d); self.C.append(c)
                self.U.append((rounds * s / sides, -along_len / BARK_TILE))
        ring = sides + 1
        for i in range(len(pts) - 1):
            for s in range(sides):
                a0 = base + i * ring + s; a1 = a0 + 1
                b0, b1 = a0 + ring, a1 + ring
                self.I += [a0, a1, b1, a0, b1, b0]

    def tris(self): return len(self.I) // 3

# ---------------------------------------------------------------------------------------------- the skeleton

class Stem:
    """One piece of wood at the hero's resolution: a dense path, its radii, its kind."""
    def __init__(self, path, r0, r1, kind, gnarl=0.0, flare=False):
        self.path, self.kind, self.gnarl, self.flare = path, kind, gnarl, flare
        L = length_of(path); acc = 0.0; self.radii = []
        for i, p in enumerate(path):
            if i: acc += (p - path[i - 1]).length
            u = acc / L if L > 0 else 0
            self.radii.append(r0 + (r1 - r0) * u ** 0.85)
        self.length = L

    def radius_at(self, u):
        i = min(int(u * (len(self.radii) - 1)), len(self.radii) - 2)
        f = u * (len(self.radii) - 1) - i
        return self.radii[i] + (self.radii[i + 1] - self.radii[i]) * f

def skeleton(habit):
    """The tree's wood (stems), its foliage pads and its dead twigs, in the habit's metres."""
    rng = random.Random(habit['seed'])
    H = habit['height']
    stems, pads = [], []
    scaffold = []
    for ctrl, r0, kind in habit['scaffold']:
        path = catmull(ctrl, 14)
        top = kind == 'leader'
        forks = kind == 'trunk' and any((ctrl[-1] - c[0][0]).length < 0.05 for c in habit['scaffold'])
        r1 = r0 * (0.32 if top else 0.72 if forks else 0.4 if len(habit['scaffold']) > 1 else 0.22)
        if habit.get('snag') and not scaffold and not forks:
            # a stag-headed pine: its leader died back, and the top of the stem stands bare and grey over the crown
            cut = int(len(path) * 0.8)
            st = Stem(path[:cut + 1], r0, r0 + (r1 - r0) * 0.8, 'trunk', gnarl=0.1, flare=ctrl[0].y < 0)
            stems.append(Stem(path[cut:], st.radii[-1], st.radii[-1] * 0.4, 'dead', gnarl=0.06))
        else:
            st = Stem(path, r0, r1, 'trunk' if kind == 'trunk' else 'leader', gnarl=0.1 if kind == 'trunk' else 0.06, flare=(kind == 'trunk' and ctrl[0].y < 0))
        stems.append(st); scaffold.append(st)
    ceiling = H - 0.55

    def live_limb(start, heading, length, r0, depth):
        """A living limb: elbowed and near level, bare and dead-twigged on its inner half, its outer half
        branching to pads."""
        # a limb thrown to windward is pulled back far less than one already running with the wind, or it would
        # hook round on itself; it reaches out short and level over the trunk, as photograph 465's crown does
        ctrl = elbowed(start, heading, length, rng, run=(0.5, 0.9), turn=0.55, pitch=(-0.04, 0.16), lee=0.16 if heading.x > -0.3 else 0.05,
                       droop=0.1 if depth == 0 else 0.05, ceiling=ceiling)
        limb = Stem(catmull(ctrl, 8), r0, max(0.025, r0 * 0.3), 'limb' if depth == 0 else 'branch', gnarl=0.05 if r0 > 0.07 else 0.0)
        stems.append(limb)
        tip, tip_dir = at_length(limb.path, limb.length)
        pads.append(pad(tip + UP * rng.uniform(-0.1, 0.35), tip_dir, 0.9 + 0.38 * min(length, 2.6), rng, thick=habit.get('pad_thick', 1.0)))
        if depth > 0 and rng.random() < 0.55:   # a second, smaller clump partway out, so a tier fills into a mass
            mid, mid_dir = at_length(limb.path, limb.length * rng.uniform(0.45, 0.7))
            pads.append(pad(mid + UP * rng.uniform(0.0, 0.3), mid_dir, 0.6 + 0.3 * min(length, 2.6), rng, thick=habit.get('pad_thick', 1.0)))
        if depth == 0:
            n = max(2, int(length / 0.75))
            for k in range(n):
                u = 0.42 + 0.5 * (k + rng.uniform(0.15, 0.85)) / n
                at, d = at_length(limb.path, limb.length * u)
                side = 1 if k % 2 else -1
                bd = level(yawed(d, side * math.radians(rng.uniform(38, 72))), math.radians(rng.uniform(0, 10)))
                bl = rng.uniform(0.7, 1.5) * (1.15 - 0.35 * u)
                live_limb(at, bd, bl, max(0.03, limb.radius_at(u) * 0.55), depth + 1)
            # the bare inner half bristles with dead twigs, more of them underneath and to windward
            for k in range(rng.randint(3, 5)):
                u = rng.uniform(0.08, 0.5)
                at, d = at_length(limb.path, limb.length * u)
                dead_twig(at, d, rng.uniform(0.35, 0.9), max(0.014, limb.radius_at(u) * 0.22))

    def dead_twig(at, along, length, r0):
        az = rng.uniform(0, 6.283)
        out = Vector((math.cos(az), rng.uniform(-0.50, 0.55), math.sin(az)))
        out = (out - along * out.dot(along) * 0.65).normalized()
        mid = at + out * length * 0.52 + Vector((rng.uniform(-0.12, 0.12), rng.uniform(-0.14, 0.06), rng.uniform(-0.12, 0.12)))
        end = mid + (out + Vector((rng.uniform(-0.42, 0.42), rng.uniform(-0.34, 0.26), rng.uniform(-0.42, 0.42)))).normalized() * length * 0.48
        stems.append(Stem(catmull([at, mid, end], 3), r0, r0 * 0.32, 'dead'))

    def dead_limb(start, heading, length, r0):
        length, r0 = length * 0.6, r0 * 0.6
        ctrl = elbowed(start, heading, length, rng, run=(0.45, 0.8), turn=0.6, pitch=(-0.1, 0.12), lee=0.1, droop=0.15)
        limb = Stem(catmull(ctrl, 7), r0, max(0.02, r0 * 0.25), 'dead', gnarl=0.04)
        stems.append(limb)
        for k in range(rng.randint(4, 6)):
            u = rng.uniform(0.25, 0.95)
            at, d = at_length(limb.path, limb.length * u)
            dead_twig(at, d, rng.uniform(0.35, 0.8), max(0.012, limb.radius_at(u) * 0.4))

    for (si, u, az, length, pitch, share, state) in habit['limbs']:
        st = scaffold[si]
        at, _ = at_length(st.path, st.length * u)
        heading = level(Vector((math.cos(math.radians(az)), 0.0, math.sin(math.radians(az)))), math.radians(pitch))
        r0 = st.radius_at(u) * share
        (live_limb if state == 'live' else lambda a, h, l, r, d=0: dead_limb(a, h, l, r))(at, heading, length, r0, 0)
    # each leader and stem ends in the crown's top pads; the stems' inner lengths carry stubs
    starts = [ctrl[0] for ctrl, _, _ in habit['scaffold']]
    for st in scaffold:
        tip, d = at_length(st.path, st.length)
        forks = any((tip - s).length < 0.05 for s in starts)
        if habit.get('snag') and st is scaffold[0] and not forks:
            for k in range(3):   # the dead top's own stubs
                dead_twig(tip - d * rng.uniform(0.0, 0.8), d, rng.uniform(0.3, 0.7), max(0.02, st.radius_at(0.95) * 0.3))
        elif not forks:
            pads.append(pad(tip + UP * 0.1, level(d, 0.0), 1.3, rng, top=True, thick=habit.get('pad_thick', 1.0)))
            for k in range(3):
                bd = level(yawed(d, math.radians(rng.uniform(-150, 150))), math.radians(rng.uniform(0, 8)))
                live_limb(tip - d * rng.uniform(0.2, 0.9), bd, rng.uniform(0.9, 1.7), max(0.03, st.radius_at(0.95) * 0.7), 1)
        for k in range(rng.randint(3, 6)):
            u = rng.uniform(0.3, 0.8)
            at, d = at_length(st.path, st.length * u)
            if at.y < 1.6: continue
            dead_twig(at, d, rng.uniform(0.2, 0.55), max(0.022, st.radius_at(u) * 0.18))
    return stems, pads

def pad(centre, direction, size, rng, top=False, thick=1.0):
    """A foliage pad: a flat cushion of shoots, drawn out along its limb's end and further to leeward."""
    d = Vector((direction.x, 0.0, direction.z))
    d = d.normalized() if d.length > 1e-6 else Vector((1.0, 0.0, 0.0))
    a = size * rng.uniform(0.9, 1.15) * (1 + 0.28 * max(0.0, d.x))
    b = size * rng.uniform(0.62, 0.8)
    t = rng.uniform(0.42, 0.62) * (1.1 if top else 1.0) * thick
    return dict(c=centre, d=d, a=a, b=b, t=t, top=top)

# ---------------------------------------------------------------------------------------------- meshes

def wood_mesh(stems, H, seed, hero):
    """High-resolution smooth serpentine martall wood on Hero (15-sided trunks, 0.15 m ring spacing, flared collars)
    and smooth decimated curves on Full."""
    wood, rng = Wood(), random.Random(seed + 102)
    skip = random.Random(seed + 7)
    for st in stems:
        k = st.kind
        if k == 'trunk':    sides, step, col = ((14 if st.radii[0] > 0.26 else 11), 0.22, 0.0) if hero else ((8 if st.radii[0] > 0.26 else 6), 0.56, 0.0)
        elif k == 'leader': sides, step, col = (9, 0.28, 0.22) if hero else (5, 0.72, 0.18)
        elif k == 'limb':   sides, step, col = (6 if st.radii[0] > 0.07 else 5, 0.34, 0.36) if hero else (4, 0.95, 0.25)
        elif k == 'branch': sides, step, col = (4 if st.radii[0] > 0.035 else 3, 0.48, 0.30) if hero else (3, 1.5, 0.20)
        else:               sides, step, col = (3, 0.44, 0.24) if hero else (3, 1.8, 0.15)
        if k == 'dead' and not hero and (st.radii[0] < 0.022 or skip.random() < 0.5): continue
        if k == 'dead' and hero and st.radii[0] < 0.016 and skip.random() < 0.35: continue
        path = resample(st.path, step, 2 if k in ('dead', 'branch') else 3)
        radii = [st.radius_at(i / (len(path) - 1)) for i in range(len(path))]
        wood.tube(path, radii, sides, k, H, rng, seed=seed, gnarl=st.gnarl, flare=st.flare, collar=col)
    return wood

def card_candidates(pads, rng, crown_centre, crown_half):
    """Card places in each pad, by area: wind-sheared reclined dome tufts on top (no vertical combed-hair paper fins!),
    laid flat under it, thrust out at its rim."""
    out = []
    for P in pads:
        n = max(12, int(P['a'] * P['b'] * DENSITY))
        for _ in range(n):
            r = math.sqrt(rng.random()); th = rng.uniform(0, 6.283)
            u, v = r * math.cos(th), r * math.sin(th)
            side = Vector((-P['d'].z, 0.0, P['d'].x))
            horiz = P['d'] * (u * P['a']) + side * (v * P['b'])
            dome = math.sqrt(max(0.0, 1 - r * r))
            h = rng.uniform(-0.45, 0.25 + 0.75 * dome)
            pos = P['c'] + horiz + UP * (h * P['t'])
            radial = (P['d'] * u + side * v)
            radial = radial.normalized() if radial.length > 1e-4 else P['d']
            if r > 0.76:
                role = 'rim'
                up_dir = (radial * 0.86 + P['d'] * 0.22 + UP * rng.uniform(0.20, 0.52)).normalized()
            elif h < 0.05:
                role = 'under'
                up_dir = (radial * 0.90 + P['d'] * 0.30 + UP * rng.uniform(-0.05, 0.15)).normalized()
            else:
                role = 'top'
                # Wind-sheared reclined dome angle (eliminates vertical paper fins sticking straight up!)
                up_dir = (UP * rng.uniform(0.46, 0.68) + radial * rng.uniform(0.38, 0.68) + P['d'] * 0.32).normalized()
            out.append((role, pos, up_dir, P, horiz))
    rng.shuffle(out)
    return out

def crown_mesh(cands, rem_tris, size, rng, crown_centre, crown_half, hero=True):
    crown = dict(P=[], N=[], U=[], I=[])
    tris_used = 0
    idx = 0
    while tris_used + 2 <= rem_tris:
        role, pos, up_dir, P, horiz = cands[idx % len(cands)]
        idx += 1
        use_curved = hero and (rem_tris - tris_used >= 4) and ((idx % 20) < 13)
        card_tris = 4 if use_curved else 2
        if tris_used + card_tris > rem_tris:
            use_curved = False
            card_tris = 2

        s = size * rng.uniform(0.82, 1.18)
        jitter = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
        if role == 'under':
            face = (-UP * 0.85 + (P['d'] + jitter * 0.4) * 0.35).normalized()
        else:
            az = rng.uniform(0, 6.283)
            face = Vector((math.cos(az) * 0.72, rng.uniform(0.28, 0.68), math.sin(az) * 0.72)).normalized()
        up = (up_dir - face * up_dir.dot(face))
        if up.length < 1e-3: up = face.cross(Vector((1.0, 0.0, 0.0)))
        up.normalize()
        right = up.cross(face).normalized()
        pad_out = pos - (P['c'] - UP * 0.22)
        if role != 'under' and face.dot(pad_out) < 0:
            face = -face
            right = -right

        cell = (rng.randrange(2) + 2) if role == 'under' else rng.randrange(2) if role == 'top' else rng.randrange(4)
        mirror = rng.random() < 0.5
        o = pos - up * s * (0.28 if role == 'top' else 0.15)
        camber = s * (0.08 if role == 'under' else rng.uniform(0.11, 0.18))
        twist = rng.uniform(-0.10, 0.10)
        base = len(crown['P'])

        b_rows = (0.0, 0.5, 1.0) if use_curved else (0.0, 1.0)
        for b in b_rows:
            arch_lift = camber * (4.0 * b * (1.0 - b))
            for a in (-0.5, 0.5):
                q = o + right * (a * s) + up * (b * s) + face * (arch_lift + twist * (2 * a) * b * s)
                rq = Vector(((q.x - crown_centre.x) / crown_half.x, (q.y - crown_centre.y) / crown_half.y, (q.z - crown_centre.z) / crown_half.z))
                rq = rq.normalized() if rq.length > 1e-4 else UP
                pl = Vector(((q - P['c']).x / P['a'], (q - P['c']).y / (P['t'] * 1.6), (q - P['c']).z / P['b']))
                pl = (pl + UP * 0.35).normalized() if pl.length > 1e-4 else UP
                crown['P'].append(q)
                crown['N'].append((rq * 0.40 + pl * 0.52 + face * 0.08).normalized())
                uu = (0.5 - a) if mirror else (a + 0.5)
                crown['U'].append(((cell % 2 + 0.02 + 0.96 * uu) / 2, (cell // 2 + 0.98 - 0.96 * b) / 2))

        if use_curved:
            crown['I'] += [base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 5, base + 2, base + 5, base + 4]
        else:
            crown['I'] += [base, base + 1, base + 3, base, base + 3, base + 2]
        tris_used += card_tris
    return crown

def ambient_normals(crown):
    """BVH ambient sky openness supporting mixed 4-vertex and 6-vertex curved 3D cushion shells."""
    tris = [tuple(crown['I'][k:k + 3]) for k in range(0, len(crown['I']), 3)]
    bvh = BVHTree.FromPolygons(crown['P'], tris)
    dirs = [Vector((x, y, z)).normalized() for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    accum = [Vector((0.0, 0.0, 0.0)) for _ in crown['P']]
    counts = [0] * len(crown['P'])
    for a, b, c in tris:
        centre = (crown['P'][a] + crown['P'][b] + crown['P'][c]) / 3.0
        open_light = Vector((0.0, 0.0, 0.0))
        for d in dirs:
            hit, _, _, dist = bvh.ray_cast(centre + d * 0.09, d, 3.0)
            open_light += d * (1.0 if hit is None else 0.31 + 0.14 * dist)
        for idx in (a, b, c):
            accum[idx] += open_light; counts[idx] += 1
    for idx in range(len(crown['P'])):
        if counts[idx]:
            crown['N'][idx] = (crown['N'][idx] + (accum[idx] / counts[idx]) * 0.22).normalized()

def reference_crown(variant):
    """The shipped crown's six faces, fitted as the loader fits it (fitFoliageTier): the envelope the course's
    shadows, impostors and placement records were made against. scots-pine-assets.test.mjs holds every tier to it."""
    import struct
    blob = (ROOT / variant['tiers']['hero']['file']).read_bytes()
    gltf = json.loads(blob[20:20 + struct.unpack_from('<I', blob, 12)[0]])
    lo, hi = [], []
    for name in ('crown', 'trunk'):
        node = next(n for n in gltf['nodes'] if n['name'] == name)
        a = gltf['accessors'][gltf['meshes'][node['mesh']]['primitives'][0]['attributes']['POSITION']]
        lo.append(Vector([v * node['scale'][0] / 32767 + t for v, t in zip(a['min'], node['translation'])]))
        hi.append(Vector([v * node['scale'][0] / 32767 + t for v, t in zip(a['max'], node['translation'])]))
    r0 = max(max(abs(p.x), abs(p.z)) for p in lo + hi)
    sx, sy = variant['templateRadius'] / r0, variant['templateHeight'] / max(p.y for p in hi)
    return [Vector((p.x * sx, p.y * sy, p.z * sx)) for p in (lo[0], hi[0])]

def fit_envelope(parts, crown, bounds):
    """Each side of the crown to the reference's face (scots_pine.py's fit): +x and -x, +z and -z on their own, the
    crown's height between its base and top, and the wood under the crown's base by the base's own share."""
    lo = [min(p[k] for p in crown['P']) for k in range(3)]
    hi = [max(p[k] for p in crown['P']) for k in range(3)]
    k = dict(px=bounds[1].x / hi[0], nx=bounds[0].x / lo[0], pz=bounds[1].z / hi[2], nz=bounds[0].z / lo[2],
             y=(bounds[1].y - bounds[0].y) / (hi[1] - lo[1]), under=bounds[0].y / lo[1])
    for part in parts:
        for i, p in enumerate(part['P']):
            sx = k['px'] if p.x > 0 else k['nx']
            sz = k['pz'] if p.z > 0 else k['nz']
            if p.y >= lo[1]:
                y, sy = bounds[0].y + (p.y - lo[1]) * k['y'], k['y']
            else:
                y, sy = p.y * k['under'], k['under']
            part['P'][i] = Vector((p.x * sx, y, p.z * sz))
            n = part['N'][i]
            part['N'][i] = Vector((n.x / sx, n.y / sy, n.z / sz)).normalized()
    return {key: round(v, 3) for key, v in k.items()}

def fit_box(parts, crown, radius, height, base):
    """A variation to its habit's box only: the reach round the foot to `radius` on both axes alike, the tree's top to
    `height` and its crown's lowest card to `base` (the placement record's crown base, which the facility test
    reads), the wood under the crown by the base's own share. So a variation keeps its own silhouette."""
    P = [p for part in parts for p in part['P']]
    r, top, lo = max(max(abs(p.x), abs(p.z)) for p in P), max(p.y for p in P), min(p.y for p in crown['P'])
    k = dict(xz=radius / r, y=(height - base) / (top - lo), under=base / lo)
    for part in parts:
        for i, p in enumerate(part['P']):
            y, sy = (base + (p.y - lo) * k['y'], k['y']) if p.y >= lo else (p.y * k['under'], k['under'])
            part['P'][i] = Vector((p.x * k['xz'], y, p.z * k['xz']))
            n = part['N'][i]
            part['N'][i] = Vector((n.x / k['xz'], n.y / sy, n.z / k['xz'])).normalized()
    return {key: round(v, 3) for key, v in k.items()}

MARTALL_BUDGETS = {'hero': 11500, 'full': 2920}

def grow(habit, tier, budget, card_size, bounds, box=None):
    """One tier of one habit, fitted to the shipped crown's envelope, or with `box` (radius, height, crown base) to
    that box alone: (crown, wood, stats)."""
    hero = tier == 'hero'
    stems, pads = skeleton(habit)
    wood = wood_mesh(stems, habit['height'], habit['seed'], hero)
    rem_tris = budget - wood.tris()
    if rem_tris < 600: raise ValueError(f"{habit['name']} {tier}: {wood.tris()} wood triangles leave too few crown tris ({rem_tris})")
    est_cards = int(rem_tris / (3.3 if hero else 2.0))
    rng = random.Random(habit['seed'] + 202)
    lo = Vector((min(P['c'].x - P['a'] for P in pads), min(P['c'].y for P in pads), min(P['c'].z - P['a'] for P in pads)))
    hi = Vector((max(P['c'].x + P['a'] for P in pads), max(P['c'].y for P in pads), max(P['c'].z + P['a'] for P in pads)))
    centre = (lo + hi) / 2
    half = Vector((max(1.0, (hi.x - lo.x) / 2), max(1.0, (hi.y - lo.y) / 2 + 0.6), max(1.0, (hi.z - lo.z) / 2)))
    cands = card_candidates(pads, rng, centre, half)
    for _ in range(3):
        if len(cands) >= est_cards + 100: break
        cands += card_candidates(pads, rng, centre, half)
    # Scale card size cleanly to actual card count so every pad keeps thick, shadow-proof coverage near and far!
    size = card_size * math.sqrt(2050.0 / max(400, est_cards)) * (0.98 if hero else 0.94)
    wood_d = dict(P=wood.P, N=wood.N, C=wood.C, U=wood.U, I=wood.I)
    crown = crown_mesh(cands, rem_tris, size, random.Random(habit['seed'] + 303), centre, half, hero=hero)
    k = fit_box([crown, wood_d], crown, *box) if box else fit_envelope([crown, wood_d], crown, bounds)
    wood_d['N'] = smooth_wood_normals(wood_d['P'], wood_d['I'], wood_d['N'])
    ambient_normals(crown)
    crown_tris = len(crown['I']) // 3
    P = crown['P'] + wood_d['P']
    stats = dict(habit=habit['name'], tier=tier, wood=wood.tris(), cards=est_cards, tris=wood.tris() + crown_tris, budget=budget,
                 floor=round(min(p.y for p in crown['P']), 3), height=round(max(p.y for p in P), 3),
                 radius=round(max(max(abs(p.x), abs(p.z)) for p in P), 3), fit=k, pads=len(pads), size=round(size, 3))
    return crown, wood_d, stats

def flat(vs, n):
    return [round(float(v[i]), 5) for v in vs for i in range(n)]

def shipped():
    """The boxes, seeds and triangle counts the course ships (realistic-visby.json `tall`)."""
    entry = next(s for s in json.loads((ROOT / 'realistic-visby.json').read_text(encoding='utf-8'))['species'] if s['key'] == 'tall')
    return entry['variants']

CARD_SIZE = 1.05
DENSITY = 40

# ---------------------------------------------------------------------------------------------- variations
#
# The owner's second request (30 November): keep the three trees and grow more of each habit, so no two
# neighbours stand alike. A variation keeps its habit's character, box, envelope and triangle budget and is
# a different tree: its scaffold re-bent (more or less lean, the fork higher or lower, another S in the stem,
# a slow twist up it, sometimes the mirror image across the wind), its limbs thrown again (their angles,
# lengths and pitch; now and then one dead or lost to the wind), and every branch, pad and twig grown from
# its own random numbers. The three originals are built exactly as before.

FIT_RANGE = (0.7, 1.45) # a variation whose crown would be stretched or squeezed more than this to its box is grown again

# Each variation's idea, habit by habit (the variation's own random numbers jitter it a little):
#   lean      the stems' reach downwind, against the original's
#   fork      the fork's (or the stems' bend's) height
#   wobble    another S in the stems, metres
#   twist     the stems turning round the vertical up the tree, radians at the top
#   mirror    the mirror image across the wind
#   spread    every limb's length
#   stretch   {scaffold: factor}: one stem's or leader's reach
#   flag      the limbs thrown to windward die: everything living streams downwind
#   drop      scaffold pieces left out, with their limbs
#   snag      the leader died back: a grey dead top over the crown
RECIPES = [
    [  # vindpinad
        dict(name='flagga', lean=1.15, fork=0.92, wobble=0.18, twist=0.15, flag=True, stretch={1: 1.05}),
        # (spread out more, its tiers stood apart and the impostor ghosted their offset: check-tree-shadows)
        dict(name='lag', lean=1.05, fork=0.85, wobble=0.3, twist=-0.35, mirror=True, spread=1.0, stretch={2: 0.95}),
    ],
    [  # flerstammig
        dict(name='tvilling', lean=1.1, wobble=0.35, twist=0.3, drop=[2]),
        dict(name='spretig', lean=1.35, fork=1.1, wobble=0.25, twist=-0.45, mirror=True, spread=1.12),
    ],
    [  # slingrande
        dict(name='torrtopp', lean=0.9, wobble=0.5, twist=0.25, snag=True),
        dict(name='lutande', lean=1.55, fork=0.9, wobble=0.35, twist=-0.2, mirror=True, spread=1.1),
    ],
]
VARIATIONS = len(RECIPES[0])   # new trees a habit, beyond its original

def varied(habit, k, attempt=0, h=0):
    """The k-th variation (k >= 1) of habit `h`; `attempt` draws it again when its fit fell outside FIT_RANGE."""
    r = random.Random(habit['seed'] * 31 + k * 7919 + attempt * 104729)
    R = RECIPES[h][k - 1]
    H = habit['height']
    j = lambda value, spread: value * r.uniform(1 - spread, 1 + spread)
    lean, twist, wob, phase = j(R.get('lean', 1.0), 0.06), j(R.get('twist', 0.0), 0.2), j(R.get('wobble', 0.2), 0.15), r.uniform(0, math.tau)
    fork, mirror = j(R.get('fork', 1.0), 0.03), R.get('mirror', False)
    knee = habit['scaffold'][0][0][-1].y     # the first stem's end: the fork, or the top of a stem
    def move(p):
        if p.y <= 0: return p.copy()
        t = p.y / H
        # the fork rises or sinks; the top stays where the box puts it
        y = p.y * fork if p.y <= knee else p.y + knee * (fork - 1) * max(0.0, 1 - (p.y - knee) / max(0.5, H - knee))
        rise = min(1.0, t * 3)               # the foot stays on its roots
        x = p.x * lean + wob * math.sin(phase + 5.5 * t) * rise
        z = p.z + wob * 0.6 * math.cos(phase * 1.3 + 4.2 * t) * rise
        a = twist * t
        x, z = x * math.cos(a) - z * math.sin(a), x * math.sin(a) + z * math.cos(a)
        return V(x, y, -z if mirror else z)
    def reach(ctrl, f):   # a stem's or leader's reach from its own start, longer or shorter
        return [ctrl[0]] + [ctrl[0] + Vector(((p - ctrl[0]).x * f, (p - ctrl[0]).y, (p - ctrl[0]).z * f)) for p in ctrl[1:]]
    stretch, drop = R.get('stretch', {}), set(R.get('drop', []))
    # a stretched piece moves the pieces that grow from its end with it
    shift = {}
    for i, (ctrl, r0, kind) in enumerate(habit['scaffold']):
        if i in stretch:
            moved = reach(ctrl, stretch[i])
            shift[i] = (ctrl[-1], moved[-1] - ctrl[-1])
    scaffold = []
    for i, (ctrl, r0, kind) in enumerate(habit['scaffold']):
        if i in drop: continue
        if i in stretch: ctrl = reach(ctrl, stretch[i])
        if R.get('snag') and i == 0:   # the dead top stands well clear of the crown
            up = (ctrl[-1] - ctrl[-2]).normalized()
            kink = ctrl[-1] + up * 0.5 + V(0.35, 0.55, -0.1)
            ctrl = ctrl + [kink, kink + V(-0.25, 0.75, 0.15)]
        for (end, d) in shift.values():
            if (ctrl[0] - end).length < 0.05: ctrl = [p + d for p in ctrl]
        scaffold.append(([move(p) for p in ctrl], r0 * r.uniform(0.92, 1.1), kind))
    index = {old: new for new, old in enumerate(i for i in range(len(habit['scaffold'])) if i not in drop)}
    limbs = []
    for (si, u, az, length, pitch, share, state) in habit['limbs']:
        if si in drop: continue
        if state == 'live' and r.random() < 0.06: continue          # a limb the wind took
        if state == 'live' and r.random() < 0.08: state = 'dead'    # and one it killed
        a = az + r.uniform(-30, 30) + math.degrees(twist * 0.6)
        if R.get('flag') and state == 'live' and math.cos(math.radians(a)) < -0.2: state = 'dead'
        if R.get('snag') and si == 0 and u > 0.84: state = 'dead'   # the top's last limbs died with it
        limbs.append((index[si], min(0.97, max(0.15, u + r.uniform(-0.06, 0.06))), -a if mirror else a,
                      length * r.uniform(0.85, 1.2) * R.get('spread', 1.0), pitch + r.uniform(-4, 4), share, state))
    return dict(habit, name=f"{habit['name']}-{R['name']}", seed=habit['seed'] + 1000 * k + 17 * attempt, scaffold=scaffold, limbs=limbs,
                snag=R.get('snag', False),
                variation=dict(recipe=R['name'], lean=round(lean, 2), twist=round(twist, 2), wobble=round(wob, 2), fork=round(fork, 2), mirror=mirror))

def write_tree(directory, index, tier, crown, wood):
    data = {}
    for name, part in (('crown', crown), ('trunk', wood)):
        data[name] = dict(position=flat(part['P'], 3), normal=flat(part['N'], 3), uv=flat(part['U'], 2), index=part['I'])
    data['trunk']['color'] = flat(wood['C'], 3)
    (directory / f'coastal-{index}-{tier}.json').write_text(json.dumps(data, separators=(',', ':')), encoding='utf-8')

def build(directory, preview=None, variations=VARIATIONS):
    """The three originals as coastal-0..2, then each habit's variations in turn (coastal-3.., habit by habit),
    and variants.json: which habit each tree is and the seed the course gives it."""
    directory = Path(directory); directory.mkdir(parents=True, exist_ok=True)
    report, forms = [], []
    boxes = []
    for i, (habit, variant) in enumerate(zip(HABITS, shipped())):
        # the box is the shipped variant's, to the millimetre
        habit = dict(habit, height=variant['templateHeight'], radius=variant['templateRadius'])
        boxes.append((habit, variant, reference_crown(variant)))
        for tier in ('hero', 'full'):
            crown, wood, stats = grow(habit, tier, MARTALL_BUDGETS[tier], CARD_SIZE, boxes[-1][2])
            write_tree(directory, i, tier, crown, wood)
            report.append(stats)
            if preview: preview(i, tier, crown, wood)
        forms.append(dict(index=i, habit=i, seed=variant['seed']))
    for h, (habit, variant, bounds) in enumerate(boxes):
        for k in range(1, variations + 1):
            index = len(forms)
            box = (variant['templateRadius'], variant['templateHeight'], bounds[0].y)
            for attempt in range(16):
                hv = varied(habit, k, attempt, h)
                crown, wood, stats = grow(hv, 'hero', MARTALL_BUDGETS['hero'], CARD_SIZE, bounds, box)
                if all(FIT_RANGE[0] <= f <= FIT_RANGE[1] for f in stats['fit'].values()): break
            else:
                raise ValueError(f"{hv['name']}: no draw fits its box within {FIT_RANGE}")
            stats.update(attempt=attempt, variation=hv['variation'])
            write_tree(directory, index, 'hero', crown, wood)
            report.append(stats)
            if preview: preview(index, 'hero', crown, wood)
            crown, wood, stats = grow(hv, 'full', MARTALL_BUDGETS['full'], CARD_SIZE, bounds, box)
            write_tree(directory, index, 'full', crown, wood)
            report.append(stats)
            if preview: preview(index, 'full', crown, wood)
            forms.append(dict(index=index, habit=h, seed=variant['seed'] + 10 * k))
    (directory / 'variants.json').write_text(json.dumps(forms, indent=1), encoding='utf-8')
    (directory / 'martall-report.json').write_text(json.dumps(report, indent=1), encoding='utf-8')
    return report

if __name__ == '__main__' and '--' in sys.argv:
    print(json.dumps(build(Path(sys.argv[sys.argv.index('--') + 1])), indent=1))
