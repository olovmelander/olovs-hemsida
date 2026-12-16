"""Author the detailed non-pine tree templates in a separate Blender scene.

From the repository root:
  blender -b -P tools/blender-tree-study/realistic/woodland_trees.py -- <work>
  node tools/blender-tree-study/realistic/pack_woodland_trees.mjs <work>

Coordinates are metres in the player's Y-up template frame until the preview
meshes are linked. Course coordinates never enter this generator.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from realistic_trees import Wood, flat, preview
from playing_height_trees import GOLDEN, UP, along, fit, radial

BARK = {'björk': 'birch', 'al': 'alder', 'ek': 'oak', 'gran': 'spruce'}
BIRCH_SLANT = (.21, .26)   # outward lean of a hanging shoot, Hero and Full
BIRCH_CARD = (13.2, .68)   # card size factor and aspect matching woodland_sprigs.CURTAIN (scaled for ~2,450 hero plumes)
BIRCH_HEM = .19            # average lowest reach of the weeping skirt (undulating +/-0.05 by azimuth)
BIRCH_FOOT = .088          # where the birch's dark fissured foot ends on average, a share of its height

# Explicit high-detail Hero & smooth mid/phone Full triangle budgets (within catalogue 12,000 / 3,000 ceilings)
SPECIES_BUDGETS = {
    'björk': (11960, 2940),
    'gran':  (11960, 2940),
    'ek':    (11800, 2920),
    'al':    (11200, 2840),
}


class Branches:
    def __init__(self):
        self.wood = []
        self.shoots = []

    def add(self, points, radii, sides, coarse=4, detail=False):
        self.wood.append((points, radii, sides, coarse, detail))
        return points

    def shoot(self, foot, vector, spread, lie=False, bough=None):
        if bough is None:
            self.shoots.append((foot, vector, spread, lie))
        else:
            self.shoots.append((foot, vector, spread, lie, bough))


def smooth_curve(ctrl, n_out):
    """Uniformly arc-length-sampled Catmull-Rom spline through control points — eliminates polygonal branch elbows."""
    if len(ctrl) < 2:
        return list(ctrl)
    P = [ctrl[0] * 2 - ctrl[1]] + list(ctrl) + [ctrl[-1] * 2 - ctrl[-2]]
    dense = []
    sub = 10
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(sub):
            t = k / sub
            t2, t3 = t * t, t * t * t
            dense.append((p1 * 2 + (p2 - p0) * t + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * t2
                          + (p1 * 3 - p0 - p2 * 3 + p3) * t3) * .5)
    dense.append(ctrl[-1].copy())
    return [along(dense, j / max(1, n_out - 1)) for j in range(n_out)]


def tangent_at(path, u):
    u0 = max(0.0, min(1.0, u - .03))
    u1 = max(0.0, min(1.0, u + .03))
    d = along(path, u1) - along(path, u0)
    return d.normalized() if d.length > 1e-6 else UP


def collar_radii(base_r, tip_r, n, power=.82, collar=.38):
    """Smoothly tapered limb radii with an organic flared branch collar over the basal 18%."""
    out = []
    for k in range(n):
        t = k / max(1, n - 1)
        flare = 1.0 + collar * (max(0.0, 1.0 - t / .18) ** 2.2)
        r = (tip_r + (base_r - tip_r) * ((1.0 - t) ** power)) * flare
        out.append(max(tip_r, r))
    return out


def limb_radii(base_r, tip_r, n, collar=.18, shape=1.5):
    """A LIMB, NOT A CONE (2 December 2026). collar_radii runs a limb's girth down almost straight from a flared
    foot to a needle point: on the oak's boughs, half a metre through at the stem and eight metres long, that drew
    every bough as a blade ending in a thorn, at head height. A limb keeps its girth along its first half, gives it
    up toward its end, and ends blunt inside its leaves; its foot swells a little into the stem, no more."""
    out = []
    for k in range(n):
        t = k / max(1, n - 1)
        flare = 1.0 + collar * (max(0.0, 1.0 - t / .14) ** 2.0)
        out.append(max(tip_r, (base_r - (base_r - tip_r) * (t ** shape)) * flare))
    return out


def smooth_wood_normals(P, I, N_hint):
    """Compute welded, area-weighted smooth surface normals across displaced root flutes, collars, and seams,
    oriented outward along N_hint, and wind all bark triangles consistently outward."""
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
        accum[a] += fn
        accum[b] += fn
        accum[c] += fn
    out_N = list(N_hint)
    for indices in groups.values():
        summed = Vector((0.0, 0.0, 0.0))
        hint_sum = Vector((0.0, 0.0, 0.0))
        for idx in indices:
            summed += accum[idx]
            hint_sum += N_hint[idx]
        h_n = hint_sum.normalized() if hint_sum.length > 1e-6 else UP
        s_n = summed.normalized() if summed.length > 1e-6 else h_n
        if s_n.dot(h_n) < 0:
            s_n = -s_n
        blended = (s_n * .76 + h_n * .24).normalized()
        for idx in indices:
            out_N[idx] = blended
    # Final outward triangle winding check against welded smooth normals
    for t in range(0, len(I), 3):
        a, b, c = I[t], I[t + 1], I[t + 2]
        fn = (P[b] - P[a]).cross(P[c] - P[a])
        if fn.dot(out_N[a] + out_N[b] + out_N[c]) < 0:
            I[t + 1], I[t + 2] = c, b
    return out_N


# ---------------------------------------------------------------------------
# 1. SWEDISH PASTURE OAK (Quercus robur)
# ---------------------------------------------------------------------------

def oak_cluster(tree, center, spread_r, height_scale, rng, count=15, role='dome'):
    """Billowing 3D oak leaf cloud-dome around a gnarled bough end — sunlit rounded upper cheeks,
    deep shaded undersides, and crisp sky windows between neighboring bough domes."""
    dome_c = center - UP * (spread_r * .26)
    for k in range(count):
        ang = k * GOLDEN * 1.15 + rng.uniform(-.34, .34)
        frac = math.sqrt((k + rng.uniform(.14, .86)) / count)
        rad = spread_r * frac
        out = radial(ang)
        dome_y = spread_r * height_scale * (.62 * math.sqrt(max(0.0, 1.0 - frac * frac * .78)) - .20)
        pos = center + out * rad + UP * (dome_y + rng.uniform(-.13, .16))
        aim = (out * (.62 + .32 * frac) + UP * (.58 - .32 * frac)
               + Vector((rng.uniform(-.18, .18), 0, rng.uniform(-.18, .18)))).normalized()
        vigor = (.80 + .34 * (1.0 - .32 * frac)) * rng.uniform(.86, 1.15)
        tag = 'core' if (role == 'core' or frac < .34) else 'dome'
        tree.shoot(pos, aim * max(.30, spread_r * .36), vigor, tag, dome_c)


def oak(tree, h, r, form, rng, az):
    """THE SWEDISH PASTURE OAK (Quercus robur), three majestic open-grown & parkland forms:
    - Form 0: Iconic broad Ängsö pasture oak — stout fluted bole dividing low (~25% h) into heavy,
      sinuously curving nearly-horizontal lower pasture boughs and vaulted upper dome clouds.
    - Form 1: Stately parkland fairway oak — muscular gently-curved bole (~31% fork) with wide
      sweeping crooked limbs and layered asymmetric sunlit oak domes with sky bays.
    - Form 2: Ancient veteran oak — massive buttressed trunk (~22% fork), sweeping low crooked
      boughs dipping gently before rising at their tips, crowning a rich multi-lobed canopy."""
    lean = radial(az) * r * (.055, .085, .045)[form]
    sway_d = radial(az + 1.75)
    girth = h * (.035, .032, .038)[form]
    split = (.255, .315, .225)[form]

    # Seamless continuous muscular bole -> primary sinuous central crown bough (22 bole + 13 leader rings!)
    ca0 = az + rng.uniform(-.40, .40)
    cd0, cs0 = radial(ca0), radial(ca0 + math.pi / 2)
    reach0 = r * rng.uniform(.28, .44)
    tip_y0 = h * rng.uniform(.91, .96)
    bole, b_rads = [], []
    n_bole = 16
    for j in range(n_bole + 1):
        t = j / n_bole
        y = -.06 + (h * split + .06) * t
        sway = sway_d * (r * .028 * math.sin(t * math.pi * 1.15))
        p = UP * y + lean * (t ** 1.2) + sway
        flare = 1.0 + .74 * max(0.0, 1.0 - max(0.0, y) / 1.45) ** 2.3
        bole.append(p)
        b_rads.append(girth * (1.0 - .24 * (t ** .85)) * flare)

    top_r = b_rads[-1]
    bole_tan = (bole[-1] - bole[-2]).normalized()
    p0 = bole[-1]
    c1 = p0 + (bole_tan * .62 + (cd0 * .45 + UP * .88).normalized() * .38).normalized() * ((tip_y0 - p0.y) * .28)
    c2 = p0 + UP * ((tip_y0 - p0.y) * .56) + cd0 * (reach0 * .58) + cs0 * (r * rng.uniform(-.11, .11))
    c3 = p0 + UP * ((tip_y0 - p0.y) * .82) + cd0 * (reach0 * .86) - cs0 * (r * rng.uniform(-.09, .09))
    c4 = p0 + UP * (tip_y0 - p0.y) + cd0 * reach0
    arm0 = smooth_curve([p0, c1, c2, c3, c4], 13)
    arm0_rads = limb_radii(top_r * .95, max(.03, top_r * .13), 12, collar=0)
    tree.add(bole + arm0[1:], b_rads + arm0_rads, 15, 8)

    # Secondary opposing vaulted leader with flared muscular crotch collar
    ca1 = ca0 + math.pi + rng.uniform(-.42, .42)
    cd1, cs1 = radial(ca1), radial(ca1 + math.pi / 2)
    p0_1 = along(bole, .82)
    tan_1 = tangent_at(bole, .82)
    reach1 = r * rng.uniform(.32, .48)
    tip_y1 = h * rng.uniform(.84, .90)
    out1 = (tan_1 * .38 + (cd1 * .58 + UP * .80).normalized() * .62).normalized()
    arm1 = smooth_curve([
        p0_1,
        p0_1 + out1 * ((tip_y1 - p0_1.y) * .28),
        p0_1 + UP * ((tip_y1 - p0_1.y) * .60) + cd1 * (reach1 * .65) + cs1 * (r * rng.uniform(-.11, .11)),
        p0_1 + UP * ((tip_y1 - p0_1.y) * .84) + cd1 * (reach1 * .88) - cs1 * (r * rng.uniform(-.08, .08)),
        p0_1 + UP * (tip_y1 - p0_1.y) + cd1 * reach1,
    ], 12)
    r0_1 = top_r * .62
    tree.add(arm1, limb_radii(r0_1, .03, 12), 10, 5)

    # Sub-limbs & crown domes off both vaulted central leaders
    for arm, ca, r0 in ((arm0, ca0, top_r * .86), (arm1, ca1, r0_1)):
        for j in range(4):
            u = .32 + .60 * (j + rng.uniform(.14, .86)) / 4
            fp = along(arm, u)
            ftan = tangent_at(arm, u)
            a2 = ca + (1 if j % 2 else -1) * rng.uniform(.60, 1.35)
            d2, s2 = radial(a2), radial(a2 + math.pi / 2)
            ext = r * (.35 - .09 * u) * rng.uniform(.84, 1.14)
            end = fp + d2 * ext + UP * (h * rng.uniform(.04, .12))
            sub_end = fp.lerp(end, .80)
            init_d = (ftan * .58 + (sub_end - fp).normalized() * .42).normalized()
            sub = smooth_curve([
                fp,
                fp + init_d * (ext * .30),
                fp.lerp(sub_end, .64) + s2 * (ext * rng.uniform(-.06, .06)) + UP * (ext * .07),
                sub_end,
            ], 8)
            rr = max(.026, r0 * (1.0 - .52 * u) * .52)
            tree.add(sub, limb_radii(rr, max(.016, rr * .28), 8), 6, 3, detail=(j >= 2))
            oak_cluster(tree, end + UP * .16, r * rng.uniform(.24, .32), .76, rng, count=14)
        oak_cluster(tree, arm[-1] + UP * .26, r * rng.uniform(.28, .35), .72, rng, count=18)

    # Mighty wide-spreading gnarled primary pasture-oak boughs!
    # Lower boughs sweep wide & nearly horizontal (dipping gently mid-span before turning up at tips)
    # so the oak has broad, muscular low shoulders instead of a narrow V-broom!
    n_spread = (6, 6, 7)[form]
    for i in range(n_spread):
        tier_f = i / max(1, n_spread - 1)
        low = i < (3 if form != 1 else 2)
        a = az + i * GOLDEN * 1.32 + rng.uniform(-.24, .24)
        d, side = radial(a), radial(a + math.pi / 2)
        u_bole = (.84 + .05 * i) if low else (.80 + .18 * tier_f)
        p0_b = along(bole, min(.98, u_bole))
        btan = tangent_at(bole, min(.98, u_bole))
        reach = r * (rng.uniform(.80, .95) if low else rng.uniform(.68, .86))
        tip_y = h * (rng.uniform(.42, .52) if low else rng.uniform(.56, .76))
        # A pasture oak's bough leaves the top of the stem, climbs out of it and levels into its leaves: one sweep.
        # (Leaving the stem at 60% of its height and sagging, the lowest boughs ran level at two metres, and a
        # sideways jog of a metre at each control point made every one a zig-zag: 2 December.)
        sag = h * (rng.uniform(.0, .015) if low else rng.uniform(.01, .04))
        sway1 = side * (r * rng.uniform(-.05, .05))
        sway2 = sway1 * rng.uniform(.2, .6)
        out_init = (btan * .34 + (d * .80 + UP * (.50 if low else .58)).normalized() * .66).normalized()
        k1 = p0_b + out_init * (reach * .24)
        k2 = p0_b + d * (reach * .54) + UP * ((tip_y - p0_b.y) * (.34 if low else .55) + sag) + sway1
        k3 = p0_b + d * (reach * .80) + UP * ((tip_y - p0_b.y) * (.72 if low else .82)) + sway2
        end_p = p0_b + d * reach + UP * (tip_y - p0_b.y) + sway1 * .35
        arm = smooth_curve([p0_b, k1, k2, k3, end_p], 14)
        thick = top_r * (rng.uniform(.46, .56) if low else rng.uniform(.38, .48))
        tree.add(arm, limb_radii(thick, max(.028, thick * .16), 14), 10 if low else 9, 5)

        # Crooked secondary limbs & tertiary gnarled forks framing open sky windows
        n_sub = 4 if low else 3
        for j in range(n_sub):
            u = .28 + .62 * (j + rng.uniform(.15, .85)) / n_sub
            fp = along(arm, u)
            atan = tangent_at(arm, u)
            a2 = a + (1 if j % 2 else -1) * rng.uniform(.55, 1.28)
            d2, c2 = radial(a2), radial(a2 + math.pi / 2)
            ext = r * (.35 - .11 * u) * rng.uniform(.84, 1.15)
            rise = h * (rng.uniform(.02, .09) if low else rng.uniform(.05, .13))
            end = fp + d2 * ext + UP * rise
            sub_end = fp.lerp(end, .80)
            init2 = (atan * .58 + (sub_end - fp).normalized() * .42).normalized()
            sub = smooth_curve([
                fp,
                fp + init2 * (ext * .30),
                fp.lerp(sub_end, .64) + c2 * (ext * rng.uniform(-.06, .06)) + UP * (ext * rng.uniform(.0, .08)),
                sub_end,
            ], 8)
            rr = max(.022, thick * (1.0 - .50 * u) * .54)
            tree.add(sub, limb_radii(rr, max(.015, rr * .28), 8), 6, 3, detail=(j == n_sub - 1 and not low))
            oak_cluster(tree, end + UP * .14, r * rng.uniform(.23, .31), .75, rng, count=13)

            # Fine tertiary gnarled twig fork on major lower boughs
            if low and j < 2:
                tfp = along(sub, .52)
                ta = a2 + (-1 if j % 2 else 1) * rng.uniform(.50, .95)
                td = radial(ta)
                tend = tfp + td * (ext * .48) + UP * (h * rng.uniform(.01, .06))
                twig = smooth_curve([tfp, tfp.lerp(tend, .5) + UP * .05, tend], 5)
                tree.add(twig, limb_radii(rr * .48, .011, 5, collar=.1), 5, 3, detail=True)
                oak_cluster(tree, tend + UP * .10, r * .20, .72, rng, count=8, role='core')

        oak_cluster(tree, along(arm, .48) + UP * .22, r * rng.uniform(.21, .27), .68, rng, count=9, role='core')
        oak_cluster(tree, end_p + UP * .20, r * rng.uniform(.26, .34), .74, rng, count=16)


# ---------------------------------------------------------------------------
# 2. SWEDISH BLACK ALDER (Alnus glutinosa)
# ---------------------------------------------------------------------------

def alder_cluster(tree, center, spread_r, rng, count=9, role='dome'):
    """Layered 3D riparian alder foliage lobe — sunlit glossy upper cluster with crisp sky windows between tiers."""
    dome_c = center - UP * (spread_r * .22)
    for k in range(count):
        ang = k * GOLDEN * 1.2 + rng.uniform(-.34, .34)
        frac = math.sqrt((k + rng.uniform(.12, .88)) / count)
        rad = spread_r * frac
        out = radial(ang)
        dy = spread_r * (.54 * math.sqrt(max(0.0, 1.0 - frac * frac * .74)) - .16)
        pos = center + out * rad + UP * (dy + rng.uniform(-.09, .13))
        aim = (out * (.66 + .28 * frac) + UP * (.52 - .24 * frac)
               + Vector((rng.uniform(-.18, .18), 0, rng.uniform(-.18, .18)))).normalized()
        vigor = (.80 + .32 * (1.0 - .34 * frac)) * rng.uniform(.86, 1.14)
        tag = 'core' if (role == 'core' or frac < .30) else 'dome'
        tree.shoot(pos, aim * max(.20, spread_r * .40), vigor, tag, dome_c)


def alder(tree, h, r, form, rng, az):
    """THE SWEDISH BLACK ALDER (Alnus glutinosa, klibbal), three graceful riparian forms:
    - Form 0: Single sinuous buttressed stem with tiered, airy horizontal-arching limbs and sky bays.
    - Form 1: Seamless twin-stemmed waterside alder curving apart from a shared buttressed collar.
    - Form 2: Three-stem riparian alder clump with graceful S-curved dark stems from a sculpted root mound."""
    n_stems = (1, 2, 3)[form]
    lean = radial(az) * r * (.055, .065, .048)[form]
    girth = h * (.027, .0275, .025)[form]
    stems = []

    if n_stems == 1:
        side0 = radial(az + math.pi / 2)
        axis, rads = [], []
        n_s = 24
        for k in range(n_s + 1):
            t = k / n_s
            y = -.05 + (h * .93 + .05) * t
            sway = side0 * (r * .048 * math.sin(t * math.tau * .88 + .5))
            axis.append(UP * y + lean * (t ** 1.15) + sway)
            flare = 1.0 + .64 * max(0.0, 1.0 - max(0.0, y) / .88) ** 2.2
            rads.append(girth * ((1.0 - t) ** .82) * flare + .010)
        tree.add(axis, rads, 15, 8)
        stems.append((axis, rads, az, radial(az)))
    elif n_stems == 2:
        a0 = az
        fd0, sd0 = radial(a0), radial(a0 + math.pi / 2)
        axis0, rads0 = [], []
        n_s = 24
        for k in range(n_s + 1):
            t = k / n_s
            y = -.05 + (h * .93 + .05) * t
            # Smooth S-curve outward then gently back so stems look alive, never straight V-pipes!
            drift0 = fd0 * (r * .22 * (math.sin(max(0.0, (t - .10) / .90) * math.pi * .62) ** 1.05))
            sway0 = sd0 * (r * .042 * math.sin(t * math.tau * .85))
            axis0.append(UP * y + drift0 + sway0)
            flare = 1.0 + .62 * max(0.0, 1.0 - max(0.0, y) / .85) ** 2.2
            rads0.append(girth * ((1.0 - t) ** .82) * flare + .010)
        tree.add(axis0, rads0, 15, 8)
        stems.append((axis0, rads0, a0, fd0))

        a1 = az + math.pi + rng.uniform(-.32, .32)
        fd1, sd1 = radial(a1), radial(a1 + math.pi / 2)
        foot1 = along(axis0, .13)
        tan1 = tangent_at(axis0, .13)
        summit1 = h * rng.uniform(.83, .89)
        span1 = r * .36
        out1 = (tan1 * .42 + (fd1 * .52 + UP * .84).normalized() * .58).normalized()
        ctrl1 = [
            foot1,
            foot1 + out1 * ((summit1 - foot1.y) * .24),
            foot1 + UP * ((summit1 - foot1.y) * .56) + fd1 * (span1 * .76) + sd1 * (r * .045),
            foot1 + UP * ((summit1 - foot1.y) * .82) + fd1 * (span1 * .96) - sd1 * (r * .035),
            foot1 + UP * (summit1 - foot1.y) + fd1 * (span1 * .90),
        ]
        axis1 = smooth_curve(ctrl1, 18)
        rads1 = collar_radii(girth * .72, .010, 18, power=.80, collar=.42)
        tree.add(axis1, rads1, 12, 6)
        stems.append((axis1, rads1, a1, fd1))
    else:
        # Form 2: Sculpted shared basal root mound + 3 gracefully S-curved stems (arch out low, curve gently upward!)
        mound = [UP * -.06, UP * .18, UP * .48]
        tree.add(mound, [girth * 1.48, girth * 1.18, girth * .82], 14, 8)
        for i in range(3):
            a = az + i * (math.tau / 3) + rng.uniform(-.24, .24)
            fd, sd = radial(a), radial(a + math.pi / 2)
            foot = UP * -.05 + fd * (girth * .28)
            summit = h * (.92 if i == 0 else rng.uniform(.81, .88))
            span = r * (.22 if i == 0 else rng.uniform(.32, .44))
            ctrl = [
                foot,
                foot + UP * ((summit - foot.y) * .18) + fd * (span * .44) + sd * (r * rng.uniform(-.04, .04)),
                foot + UP * ((summit - foot.y) * .48) + fd * (span * .88) + sd * (r * rng.uniform(-.06, .06)),
                foot + UP * ((summit - foot.y) * .78) + fd * (span * 1.02) - sd * (r * rng.uniform(-.05, .05)),
                foot + UP * (summit - foot.y) + fd * (span * .92),
            ]
            axis = smooth_curve(ctrl, 18)
            sr = girth * (.78 if i == 0 else .68)
            rads = []
            for k, pt in enumerate(axis):
                t = k / 17
                flare = 1.0 + .54 * max(0.0, 1.0 - max(0.0, pt.y) / .72) ** 2.2
                rads.append(sr * ((1.0 - t) ** .82) * flare + .009)
            tree.add(axis, rads, 11, 6)
            stems.append((axis, rads, a, fd))

    for si, (axis, rads, a, facing) in enumerate(stems):
        n_limbs = 16 if n_stems == 1 else (12 if n_stems == 2 else 9)
        u_lo = .22 if n_stems == 1 else .25
        for j in range(n_limbs):
            u = u_lo + (.93 - u_lo) * (j + rng.uniform(.14, .86)) / n_limbs
            p = along(axis, u)
            stan = tangent_at(axis, u)
            ang = a + j * GOLDEN + rng.uniform(-.24, .24)
            drift = radial(ang)
            if n_stems > 1 and drift.dot(facing) < -.25:
                drift = (drift + facing * .52).normalized()
            t = min(1.0, max(0.0, (p.y / h - .18) / .78))
            env = (math.sin(math.pi * (t ** .70)) ** .68) * (1.0 - .18 * t)
            reach = r * (.84 if n_stems == 1 else .68) * max(.26, env) * rng.uniform(.84, 1.08)
            rise = h * (.11 - .06 * t) * rng.uniform(.74, 1.18)
            side = radial(ang + math.pi / 2)
            w_reach = reach * .76
            init_b = (stan * .28 + (drift * .82 + UP * .36).normalized() * .72).normalized()
            ctrl = [
                p,
                p + init_b * (w_reach * .28),
                p + drift * (w_reach * .64) + UP * (rise * .62) + side * (w_reach * rng.uniform(-.12, .12)),
                p + drift * w_reach + UP * (rise * .88) + side * (w_reach * rng.uniform(-.07, .07)),
            ]
            branch = smooth_curve(ctrl, 7)
            r_idx = min(len(rads) - 1, int(u * (len(rads) - 1)))
            rr = max(.014, rads[r_idx] * .44)
            tree.add(branch, collar_radii(rr, .008, 7, collar=.36), 6, 4, detail=(t > .68 and j % 2 == 1))

            # Secondary fork on main alder limbs for distinct layered leaf clouds with dappled air pockets
            if reach > r * .34:
                fp = along(branch, .52)
                fa = ang + (1 if j % 2 else -1) * rng.uniform(.52, .98)
                fd2 = radial(fa)
                fend = fp + fd2 * (reach * .44) + UP * (rise * .45)
                fsub = smooth_curve([fp, fp.lerp(fend, .5) + UP * .06, fend], 5)
                tree.add(fsub, collar_radii(rr * .48, .007, 5, collar=.26), 5, 3, detail=True)
                alder_cluster(tree, fend + UP * .10, r * (.21 - .05 * t), rng, count=7)

            inner_c = along(branch, .40) + UP * .12
            tip_c = p + drift * (reach * .90) + UP * (rise * .92)
            alder_cluster(tree, inner_c, r * (.22 - .06 * t), rng, count=6, role='core')
            alder_cluster(tree, tip_c, r * (.26 - .07 * t), rng, count=9)

        alder_cluster(tree, along(axis, .90) + UP * .10, r * (.26 if si == 0 else .22), rng, count=8)
        alder_cluster(tree, axis[-1] + UP * .14, r * (.24 if si == 0 else .20), rng, count=10)


# ---------------------------------------------------------------------------
# 3. SILVER BIRCH (Betula pendula)
# ---------------------------------------------------------------------------

def arched_limb(p, parent_tan, drift, side, length, rise0, rise1, sway, h, n=14):
    """A silver birch's limb as a silky-smooth continuous integral curve (14+ rings, zero polygonal elbows):
    emerges smoothly out of parent_tan, climbs gracefully at rise0, and arches into a weeping droop rise1."""
    pts = [p]
    q = p.copy()
    for k in range(n):
        s = (k + .5) / n
        th = rise0 + (rise1 - rise0) * (s ** 1.18)
        natural = (drift * math.cos(th) + UP * math.sin(th) + side * sway * math.sin(math.pi * s)).normalized()
        collar_w = max(0.0, 1.0 - s / .16) ** 1.8 * .32
        d = (parent_tan * collar_w + natural * (1.0 - collar_w)).normalized()
        q = q + d * (length / n)
        if q.y < h * (BIRCH_HEM + .04):
            q = Vector((q.x, h * (BIRCH_HEM + .04), q.z))
        pts.append(q)
    return pts


def birch_envelope(t, ascending=False):
    t = min(1.0, max(0.0, t))
    if ascending:
        raw = math.sin(math.pi * (t ** .64)) * ((1.0 - .34 * t) ** .50)
        return max(.14, min(1.0, raw / .89))
    raw = math.sin(math.pi * (t ** .56)) * ((1.0 - .48 * t) ** .58)
    return max(.14, min(1.0, raw / .89))


def birch_spray(tree, branch, angle, h, t, rng, ascending=False, secondary=False):
    bough = along(branch, .58) - UP * (h * .028 * (1.0 - .45 * t))
    # One side of a branch has longer current growth. Keep that rhythm
    # through the two tiers, independent of how many cards each can draw.
    fall = .5 + .5 * math.sin(angle * 2.0 + branch[-1].y * 1.7)
    n = (5 if secondary else 8) if ascending else (5 if secondary else 9)
    for j in range(n):
        u = (.15 if not secondary else .18) + (.83 if not secondary else .80) * (j + rng.uniform(.15, .85)) / n
        root = along(branch, u)
        tangent = tangent_at(branch, u)
        side_sign = 1 if (j % 2) else -1
        out = radial(angle + side_sign * rng.uniform(.35, 1.20))
        if ascending:
            arch_dir = (tangent * .62 + out * .58 + UP * rng.uniform(-.05, .36)).normalized()
        else:
            arch_dir = (tangent * .52 + out * .48 - UP * rng.uniform(.38, .66)).normalized()
        arch_vigor = (.72 + .28 * (1.0 - .45 * t)) * (.82 if secondary else 1.0) * rng.uniform(.84, 1.14)
        tree.shoot(root + out * rng.uniform(.04, .18) + UP * .13, arch_dir * rng.uniform(.28, .52),
                   arch_vigor, 'asc' if ascending else 'arch', bough)

        weep_start = .44 if ascending else .16
        if u >= weep_start:
            reach = rng.uniform(.16, .44) * (1.0 - .32 * t)
            drop_scale = (.83 if ascending else 1.22) * (1.0 - .48 * t)
            drop = h * rng.uniform(.046, .112) * drop_scale * (.68 + .72 * fall)
            elbow = root + out * reach * .55 + UP * rng.uniform(.01, .08)
            tip = elbow + out * reach * .45 - UP * drop
            if tip.y < h * (BIRCH_HEM - .04):
                tip = Vector((tip.x, max(h * (BIRCH_HEM - .04), min(elbow.y - .15, tip.y)), tip.z))
            hang = (tip - elbow).normalized()
            # along() spaces the elbow at 0.5. The old single sample
            # stopped before that elbow, hiding the fall on upright trees.
            steps = (.59 + .20 * u,) if (secondary or ascending) else (.34, .82)
            for frac in steps:
                p_w = along([root, elbow, tip], frac)
                w_vigor = (.84 + .30 * (1.0 - .42 * t)) * (.86 if secondary else 1.0) * rng.uniform(.86, 1.16)
                tree.shoot(p_w, hang * rng.uniform(.36, .66), w_vigor * (.86 + .24 * fall), 'weep', bough)
            if not ascending and not secondary and u > .44 and j % 2 == 1:
                out2 = radial(angle - side_sign * rng.uniform(.25, .85))
                p_w2 = root + out2 * rng.uniform(.10, .28) - UP * rng.uniform(.10, .35)
                tree.shoot(p_w2, (out2 * .35 - UP * .94).normalized() * rng.uniform(.38, .66),
                           (.86 + .26 * (1.0 - .45 * t)) * rng.uniform(.86, 1.14), 'weep', bough)

    end = branch[-1]
    tangent = (branch[-1] - branch[-2]).normalized()
    tip_vigor = (.72 + .22 * (1.0 - .5 * t)) * (.84 if secondary else 1.0)
    tree.shoot(end - tangent * rng.uniform(.04, .20),
               (tangent + (UP * .25 if ascending else -UP * .30)).normalized() * rng.uniform(.26, .44),
               tip_vigor, 'asc' if ascending else 'arch', bough)
    tree.shoot(end - tangent * rng.uniform(0.0, .12), (tangent * .38 - UP * .92).normalized() * rng.uniform(.36, .62),
               tip_vigor * rng.uniform(.92, 1.16), 'weep', bough)


def weeping_birch(tree, h, r, form, rng, az):
    """THE SILVER BIRCH (Betula pendula), three porcelain-smooth Scandinavian forms:
    - Form 0: Classic mature weeping silver birch — 16-sided smooth white bole, dark fissured foot,
      15-segment liquid-smooth arched white limbs and cascading 3D weeping waterfalls.
    - Form 1: Twin-stemmed weeping birch — seamless low Y-fork into two curving white stems.
    - Form 2: Ascending-tiered silver birch — luminous white bole with airy ascending-and-nodding boughs."""
    ascending = (form == 2)
    leaders = (1, 2, 1)[form]
    lean = radial(az) * r * (.028, .034, .036)[form]
    girth = h * (.0176, .0186, .0168)[form]

    stems = []
    if leaders == 1:
        a = az
        side = radial(a + math.pi / 2)
        summit = h * .96
        axis, rads = [], []
        n_seg = 22
        for j in range(n_seg + 1):
            t_s = j / n_seg
            y = -.05 + (summit + .05) * t_s
            sway = side * r * .022 * math.sin(t_s * math.tau * .80 + form * 1.4) * (t_s ** .7)
            p = UP * y + lean * (t_s ** 1.15) + sway
            axis.append(p)
            flare = 1.0 + .52 * max(0.0, 1.0 - max(0.0, y) / .68) ** 2.2
            rads.append(girth * ((1.0 - t_s) ** .82) * flare + .008)
        tree.add(axis, rads, 14, 7)
        stems.append((axis, girth * .74, a, radial(a)))
    else:
        split = .15
        side0 = radial(az + math.pi / 2)
        bole, bole_r = [], []
        for j in range(9):
            tb = j / 8
            yb = -.05 + (h * split + .05) * tb
            pb = UP * yb + lean * (tb ** 1.15) * .65 + side0 * r * .010 * math.sin(tb * math.pi)
            flare = 1.0 + .50 * max(0.0, 1.0 - max(0.0, yb) / .68) ** 2.2
            bole.append(pb)
            bole_r.append(girth * (1.0 - .26 * tb) * flare)
        tree.add(bole, bole_r, 14, 7)
        top_bole_r = bole_r[-1]
        for i in range(2):
            a = az + i * math.pi + rng.uniform(-.24, .24)
            facing, side = radial(a), radial(a + math.pi / 2)
            foot = along(bole, .82)
            summit = h * (.96 if i == 0 else rng.uniform(.84, .89))
            span = r * .19
            axis = [foot]
            n_l = 14
            for j in range(1, n_l + 1):
                t_s = j / n_l
                sway = side * r * .020 * math.sin(t_s * math.tau * .84 + i * 1.9)
                curve_out = facing * span * (math.sin(t_s * math.pi * .56) ** .95)
                axis.append(foot + UP * ((summit - foot.y) * t_s) + curve_out + sway)
            stem_r = top_bole_r * (.86 if i == 0 else .74)
            tree.add(axis, collar_radii(stem_r, stem_r * .035, n_l + 1, power=.82, collar=.18), 10, 5)
            stems.append((axis, stem_r, a, facing))

    for i, (axis, stem_r, a, facing) in enumerate(stems):
        limbs = 13 if leaders == 2 else (20 if ascending else 22)
        u_start = .21 if leaders == 1 else .14
        u_end = .93
        for j in range(limbs):
            u = u_start + (u_end - u_start) * (j + rng.uniform(.15, .85)) / limbs
            p = along(axis, u)
            stan = tangent_at(axis, u)
            angle = a + GOLDEN * j + rng.uniform(-.24, .24)
            drift = radial(angle)
            if leaders > 1 and drift.dot(facing) < -.35:
                drift = (drift + facing * .48).normalized()
            t = min(1.0, max(0.0, (p.y / h - .18) / .82))
            env = birch_envelope(t, ascending=ascending)
            reach = r * (.80 if ascending else .88) * env * rng.uniform(.82, 1.02)
            if ascending:
                rise0 = math.radians(rng.uniform(52, 66) + 12 * t)
                rise1 = math.radians(rng.uniform(-8, 12) + 8 * t)
            else:
                rise0 = math.radians(rng.uniform(44, 56) + 20 * t)
                rise1 = -math.radians(rng.uniform(30, 44) * (1.0 - .62 * t))
            length = reach / (.64 if ascending else .72)
            limb_side = radial(angle + math.pi / 2)
            branch = arched_limb(p, stan, drift, limb_side, length, rise0, rise1, rng.uniform(-.16, .16), h, n=8)
            rr = stem_r * (1.0 - .58 * t) * .37
            tree.add(branch, collar_radii(rr, .0055, len(branch), power=.80, collar=.38), 5 if t < .55 else 4, 3)
            birch_spray(tree, branch, angle, h, t, rng, ascending=ascending, secondary=False)

            if t < .76 and reach > r * .32:
                n_forks = 2 if (leaders == 1 and t < .46 and j % 2 == 0) else 1
                for f_idx in range(n_forks):
                    uf = rng.uniform(.28, .46) if f_idx == 0 else rng.uniform(.52, .68)
                    fp = along(branch, uf)
                    btan = tangent_at(branch, uf)
                    f_sign = 1 if ((j + f_idx) % 2 == 0) else -1
                    f_ang = angle + f_sign * rng.uniform(.46, .92)
                    f_drift = radial(f_ang)
                    f_len = length * (1.0 - uf * .52) * rng.uniform(.48, .68)
                    f_r0 = rise0 * .78 if ascending else rise0 * .62
                    f_r1 = rise1 * (1.05 if not ascending else 1.15)
                    sub = arched_limb(fp, btan, f_drift, radial(f_ang + math.pi / 2), f_len, f_r0, f_r1,
                                      rng.uniform(-.14, .14), h, n=5)
                    sr = rr * (1.0 - uf * .52) * .60
                    tree.add(sub, collar_radii(sr, .0045, len(sub), power=.78, collar=.32), 4, 3, detail=(f_idx > 0 or t > .46))
                    birch_spray(tree, sub, f_ang, h, t, rng, ascending=ascending, secondary=True)

        n_core = 14 if leaders == 1 else 9
        c_start = .30 if leaders == 1 else .28
        for k in range(n_core):
            u_c = c_start + (.84 - c_start) * (k + rng.uniform(.2, .8)) / n_core
            q = along(axis, u_c)
            out_c = radial(a + k * GOLDEN * 1.65)
            d_c = (out_c * .65 + (UP * .18 if ascending else -UP * .55)).normalized()
            tree.shoot(q + out_c * (girth * .8 + .16), d_c * rng.uniform(.26, .48),
                       rng.uniform(.68, .92), 'core', q)

        n_spire = 20 if i == 0 else 12
        for k in range(n_spire):
            f_sp = k / max(1, n_spire - 1)
            q = along(axis, .84 + .16 * f_sp)
            out_s = radial(a + k * GOLDEN)
            d_s = (out_s * (.58 - .14 * f_sp) - UP * (.52 + .22 * f_sp)).normalized()
            tree.shoot(q + out_s * (.18 * (1.0 - f_sp)), d_s * rng.uniform(.24, .46) * (1.0 - .32 * f_sp),
                       (.84 - .28 * f_sp) * rng.uniform(.88, 1.12), 'spire', axis[-1] - UP * 1.2)


# ---------------------------------------------------------------------------
# 4. NORWAY SPRUCE (Picea abies)
# ---------------------------------------------------------------------------

def spruce(tree, h, r, form, rng, az):
    """THE NORWAY SPRUCE (Picea abies), three smooth, lush Scandinavian forms:
    - Form 0: Classic Nordic forest spruce — sweeping ski-jump pagoda boughs & lush hanging curtains.
    - Form 1: Tall clear-bole woodland spruce — cinnamon-scaly lower bole with weathered stubs.
    - Form 2: Old-growth weeping spruce (slokgran) — dramatic pendulous curtains & tall concave spire."""
    base = (.088, .195, .082)[form]
    n_whorls = (18, 16, 19)[form]
    tilt = radial(az) * r * (.042, .062, .036)[form]
    sway_dir = radial(az + 1.7)

    n_seg = 18
    axis, rads = [], []
    bole = h * (.0198, .0212, .0188)[form]
    for j in range(n_seg + 1):
        t = j / n_seg
        y = -.05 + (h * .974 + .05) * t
        p = UP * y + tilt * (t ** 1.32) + sway_dir * (r * .026 * math.sin(t * math.pi * 1.35 + form))
        axis.append(p)
        flare = 1.0 + .58 * max(0.0, 1.0 - max(0.0, y) / .88) ** 2.2
        rads.append(bole * ((1.0 - t) ** .82) * flare + .007)
    tree.add(axis, rads, 14, 7)

    def leader_at(y):
        for p, q in zip(axis, axis[1:]):
            if q.y >= y:
                return p.lerp(q, (y - p.y) / max(1e-6, q.y - p.y))
        return axis[-1]

    if form == 1:
        for d_i in range(7):
            dt = .068 + .122 * (d_i + rng.uniform(.15, .85)) / 7
            da = az + d_i * GOLDEN * 1.7 + rng.uniform(-.3, .3)
            df = radial(da)
            dp = leader_at(h * dt)
            dlen = r * rng.uniform(.050, .105)
            dr = bole * .13
            stub = smooth_curve([dp, dp + df * (dlen * .52) - UP * (dlen * .12), dp + df * dlen - UP * (dlen * .26)], 5)
            tree.add(stub, collar_radii(dr, dr * .38, 5, collar=.30), 5, 3, detail=True)

    droop_factor = (.24, .18, .36)[form]
    taper_exp = (.87, .91, .97)[form]
    drape_vigor = (.94, .78, 1.16)[form]

    for whorl in range(n_whorls):
        t = base + (.930 - base) * (whorl + .10 + rng.uniform(-.09, .14)) / max(1, n_whorls - 1)
        if t > .95:
            continue
        branches = (6 if t < .48 else 5 if t < .78 else 4) - (1 if (whorl + form) % 4 == 0 and t > .24 else 0)
        az += rng.uniform(.54, 1.24)
        for j in range(branches):
            a = az + j * math.tau / branches + rng.uniform(-.26, .26)
            f, s = radial(a), radial(a + math.pi / 2)
            z = h * (t + rng.uniform(-.015, .015))
            p = leader_at(z)
            belly = 1.0 + .09 * math.sin(math.pi * min(1.0, (t - base) / max(.1, .88 - base)))
            span = r * ((1.0 - t) ** taper_exp) * belly * rng.uniform(.80, 1.08)
            if span < .24:
                continue
            droop = span * droop_factor * ((1.0 - t) ** .85)
            droop = min(droop, max(0.0, z - h * (.052 + .010 * math.sin(a + form))))
            upturn = span * (.16 + .28 * t)
            side_sway = rng.uniform(-.08, .08) * span

            wood_span = span * .80
            n_b = 6 if t < .38 else 5
            path = []
            rr = max(.012, bole * (1.0 - t) * .25)
            for m in range(n_b):
                sm = m / (n_b - 1)
                y_off = -droop * math.sin(math.pi * (sm ** .76)) * (1.0 - .35 * sm) + upturn * (sm ** 2.10)
                pt = p + f * (wood_span * sm) + s * (side_sway * math.sin(math.pi * sm)) + UP * y_off
                if pt.y < h * .038:
                    pt = Vector((pt.x, h * .038, pt.z))
                path.append(pt)
            prads = collar_radii(rr, max(.0055, rr * .16), n_b, power=.88, collar=.34)
            tree.add(path, prads, 5 if t < .40 else 4, 3, detail=(t > .58 and j % 2 == 1))

            tip_full = p + f * span + s * (side_sway * .4) + UP * (upturn * 1.05 - droop * .32)
            if tip_full.y < h * .048:
                tip_full = Vector((tip_full.x, h * .048, tip_full.z))
            f_path = path + [tip_full]
            bough_c = along(f_path, .52) - UP * (span * .18 + .25)

            n_plumes = 6 if t < .50 else (5 if t < .78 else 4)
            for k in range(n_plumes):
                u = .13 + .85 * (k + rng.uniform(.15, .85)) / n_plumes
                orig = along(f_path, u)
                for sign in (-1, 1):
                    wing = span * (.13 + .20 * math.sin(math.pi * u)) * (1.0 - .24 * u) * rng.uniform(.82, 1.12)
                    p_dir = (f * .64 + s * (sign * .66) + UP * (.08 + .30 * t - .18 * (1.0 - t) * (1.0 - u))).normalized()
                    anchor = orig + s * (sign * wing * .24) + UP * (.06 + .04 * (1.0 - t))
                    vigor = (.56 + .50 * (1.0 - t)) * (1.0 - .20 * u) * rng.uniform(.84, 1.14)
                    tree.shoot(anchor, p_dir * max(.20, wing * .68), vigor, 'bough', bough_c)

            tip_tan = (tip_full - path[-1]).normalized()
            tree.shoot(path[-1] + UP * .04, (tip_tan * .85 + UP * (.20 + .24 * t)).normalized() * max(.22, span * .20),
                       (.54 + .40 * (1.0 - t)) * rng.uniform(.88, 1.12), 'bough', bough_c)

            if t < .76 and span > r * .22 and not (form == 1 and whorl == 0):
                n_drape = 5 if t < .48 else 3
                for k in range(n_drape):
                    u = .22 + .68 * (k + rng.uniform(.15, .85)) / n_drape
                    orig = along(f_path, u)
                    sign = 1 if (k + j) % 2 == 0 else -1
                    lat = (s * (sign * .58) + f * .42).normalized()
                    d_dir = (lat * rng.uniform(.26, .48) - UP * rng.uniform(.86, .96)).normalized()
                    drop_len = max(.20, span * (.20 + .16 * (1.0 - t)) * drape_vigor * rng.uniform(.78, 1.14))
                    room = max(.06, orig.y - h * (.030 + .008 * math.sin(a + u * 4)))
                    drop_len = min(drop_len, room * .82)
                    if drop_len > .14:
                        d_vig = (.62 + .42 * (1.0 - t)) * drape_vigor * (1.0 - .18 * u) * rng.uniform(.82, 1.14)
                        tree.shoot(orig + lat * (.10 + .10 * (1.0 - t)) - UP * .04, d_dir * drop_len, d_vig, 'drape', bough_c)

    # Dense upper interwhorl shoots bridging seamlessly up to the spire tip (eliminating any neck gap!)
    for k in range(24):
        t = .54 + .41 * (k + .4) / 24
        f = radial(az + k * GOLDEN)
        p = leader_at(h * t)
        reach = r * ((1.0 - t) ** taper_exp) * rng.uniform(.50, .86)
        end = p + f * reach + UP * (reach * (.22 + .20 * t))
        if k % 2 == 0:
            tree.add([p, p.lerp(end, .4), p.lerp(end, .78)], [bole * (1.0 - t) * .12, bole * (1.0 - t) * .07, .006], 4, 3, detail=True)
        for step in (.24, .60, .92):
            side = radial(az + k * GOLDEN + (1 if int(step * 10) % 2 else -1) * .95)
            direction = (f * .68 + side * .52 + UP * (.14 + .28 * t)).normalized()
            tree.shoot(p.lerp(end, step), direction * max(.16, reach * .40),
                       (.46 + .52 * (1.0 - t)) * rng.uniform(.86, 1.14), 'bough', p - UP * .3)

    for k in range(32):
        f_sp = k / 31
        t = .84 + .158 * f_sp
        p = leader_at(h * t)
        out_s = radial(k * GOLDEN)
        d = (out_s * (.68 - .46 * f_sp) + UP * (.74 + .45 * f_sp)).normalized()
        tree.shoot(p + out_s * (.08 * (1.0 - f_sp)), d * (.28 - .15 * f_sp),
                   (.58 - .28 * f_sp) * rng.uniform(.88, 1.12), 'spire', axis[-1] - UP * 1.4)


def light_canopy_any(crown):
    """BVH sky-openness normal sculpting supporting mixed 4-vertex and 6-vertex curved 3D foliage shells."""
    tris = [tuple(crown['I'][k:k + 3]) for k in range(0, len(crown['I']), 3)]
    bvh = BVHTree.FromPolygons(crown['P'], tris)
    dirs = [Vector((x, y, z)).normalized() for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    # Group triangles by card (2 tris for flat, 4 tris for curved) — sample openness per vertex group cleanly
    accum = [Vector((0.0, 0.0, 0.0)) for _ in crown['P']]
    counts = [0] * len(crown['P'])
    for a, b, c in tris:
        centre = (crown['P'][a] + crown['P'][b] + crown['P'][c]) / 3.0
        open_light = Vector((0.0, 0.0, 0.0))
        for d in dirs:
            hit, _, _, dist = bvh.ray_cast(centre + d * .10, d, 3.2)
            open_light += d * (1.0 if hit is None else .30 + .14 * dist)
        for idx in (a, b, c):
            accum[idx] += open_light
            counts[idx] += 1
    for idx in range(len(crown['P'])):
        if counts[idx]:
            crown['N'][idx] = (crown['N'][idx] + (accum[idx] / counts[idx]) * .22).normalized()

def resampled(path, radii, step):
    lengths = [0.0]
    for p, q in zip(path, path[1:]):
        lengths.append(lengths[-1] + (q - p).length)
    n = max(len(path) - 1, math.ceil(lengths[-1] / step))
    out, rad = [], []
    for k in range(n + 1):
        s = lengths[-1] * k / n
        i = max(0, min(len(path) - 2, next((j for j in range(len(lengths) - 1) if lengths[j + 1] >= s), len(path) - 2)))
        t = 0 if lengths[i + 1] == lengths[i] else (s - lengths[i]) / (lengths[i + 1] - lengths[i])
        out.append(path[i].lerp(path[i + 1], t))
        rad.append(radii[i] + (radii[i + 1] - radii[i]) * t)
    return out, rad


def smooth_spatial_tone(q, th, seed):
    """Smooth continuous low-frequency spatial bark variation — eliminates triangle-grid Gouraud noise!"""
    return (.96 + .045 * math.sin(q.y * 1.7 + th * 2.0 + seed * .13)
            + .030 * math.cos(q.y * 3.9 - th * 3.0 + seed * .07))


def birch_bark(q, d, radius, h, junctions, seed):
    """Smooth, high-resolution silver birch vertex tone: charcoal fissured foot with smooth organic lobes,
    crisp dark lenticel bands, and smoothly feathered chevron branch-collar scars beneath limbs."""
    th = math.atan2(d.z, d.x)
    n = smooth_spatial_tone(q, th, seed)
    dark, white = (.095 * n, .092 * n, .088 * n), .94 * n
    lobe_wave = (.93 + .11 * math.sin(3 * th + 1.1 + seed * .1)
                 + .065 * math.sin(7 * th + .4) + .03 * math.cos(11 * th + 2.1))
    top = h * BIRCH_FOOT * max(.68, min(1.12, lobe_wave))
    if q.y < top:
        island = math.sin(th * 9.0 + q.y * 14.0 + seed) * math.cos(th * 5.0 - q.y * 9.0)
        if q.y > top * .66 and island > .72:
            return (white * .88, white * .87, white * .84)
        return dark
    ring = round(q.y / .16)
    band = random.Random(ring * 7919 + 29 + seed)
    if radius > .055 and band.random() < .11 * max(0.0, 1.0 - (q.y - top) / (.36 * h)):
        start, span = band.uniform(0, math.tau), band.uniform(.16, .34) * math.tau
        if (th - start) % math.tau < span:
            return dark
    tone = white
    if radius > .042:
        for j, b in junctions:
            below = j.y - q.y
            flat_v = Vector((q.x - j.x, 0, q.z - j.z))
            if -.02 < below < .24 and flat_v.length < radius * 2.3:
                side = Vector((d.x, 0, d.z))
                side = side.normalized() if side.length > 1e-4 else side
                chevron = .78 - .14 * max(0.0, 1.0 - max(0.0, below) / .22)
                if side.dot(b) > chevron:
                    scar = min(1.0, max(0.0, (side.dot(b) - chevron) / .12))
                    vert = 1.0 - min(1.0, abs(below - .07) / .16)
                    tone *= 1.0 - .88 * scar * vert
    return (tone, tone * .992, tone * .965)


def bake_tree(tree, key, h, r, seed, tier, limit):
    hero = tier == 'hero'
    wood = Wood()
    noise = random.Random(seed + 716)
    birch = key == 'björk'
    junctions = []
    if birch:
        for path, radii, fine, coarse, small in tree.wood[1:]:
            if len(path) > 1 and radii[0] > .014:
                b = Vector((path[1].x - path[0].x, 0, path[1].z - path[0].z))
                if b.length > 1e-4:
                    junctions.append((path[0], b.normalized()))

    for stem, (path, radii, fine, coarse, small) in enumerate(tree.wood):
        if not hero:
            if small or (stem > 0 and radii[0] < .026):
                continue
            # Smooth spline decimation on Full tier so limbs keep graceful curvature without zig-zag elbows!
            n_keep = max(3, (len(path) + 1) // 2)
            if len(path) > n_keep:
                pts_d = [along(path, k / (n_keep - 1)) for k in range(n_keep)]
                rads_d = []
                for k in range(n_keep):
                    u_k = k / (n_keep - 1) * (len(radii) - 1)
                    i_k = min(len(radii) - 2, int(u_k))
                    rads_d.append(radii[i_k] + (radii[i_k + 1] - radii[i_k]) * (u_k - i_k))
                path, radii = pts_d, rads_d
        if birch and radii[0] > .07:
            if stem == 0 and path[-1].y > h * .5:
                low_pts, low_rad, hi_pts, hi_rad = [], [], [], []
                split_y = h * .24
                for pt, rd in zip(path, radii):
                    if pt.y <= split_y:
                        low_pts.append(pt); low_rad.append(rd)
                    else:
                        if not hi_pts and low_pts:
                            p0, p1 = low_pts[-1], pt
                            r0, r1 = low_rad[-1], rd
                            f_sp = (split_y - p0.y) / max(1e-5, p1.y - p0.y)
                            pm = p0.lerp(p1, f_sp); rm = r0 + (r1 - r0) * f_sp
                            low_pts.append(pm); low_rad.append(rm)
                            hi_pts.append(pm); hi_rad.append(rm)
                        hi_pts.append(pt); hi_rad.append(rd)
                if len(low_pts) >= 2 and len(hi_pts) >= 2:
                    lp, lr = resampled(low_pts, low_rad, .15 if hero else .45)
                    hp, hr = resampled(hi_pts, hi_rad, .48 if hero else 1.15)
                    path, radii = lp + hp[1:], lr + hr[1:]
                else:
                    path, radii = resampled(path, radii, .32 if hero else .80)
            else:
                step = (.15 if hero else .45) if stem == 0 else (.48 if hero else 1.05)
                path, radii = resampled(path, radii, step)

        first = len(wood.P)
        sides = fine if hero else coarse
        wood.tube(path, radii, sides, BARK[key], h, noise)

        rounds_orig = max(1, round(2 * math.pi * radii[0] / .6))
        ref_idx = len(radii) // 6 if (birch and stem == 0 and path[-1].y > h * .5) else len(radii) // 4
        r_mid = radii[min(len(radii) - 1, max(1, ref_idx))]
        rounds_new = max(1, round(2 * math.pi * r_mid / .6))
        u_scale = rounds_new / rounds_orig
        v_scale = (1.25 if radii[0] > .06 else 1.0) if birch else 1.0

        for index in range(first, len(wood.P)):
            u_old, v_old = wood.U[index]
            wood.U[index] = (u_old * u_scale, v_old * v_scale)
            q_p = wood.P[index]
            th_r = math.atan2(wood.N[index].z, wood.N[index].x)
            # Sculpted multi-flute organic root buttresses at ground line
            flute_h = .62 if birch else (.95 if key == 'ek' else .78)
            if stem == 0 and q_p.y < flute_h:
                f_root = max(0.0, 1.0 - max(0.0, q_p.y) / flute_h) ** 2.1
                amp = .085 if birch else (.135 if key == 'ek' else .095)
                lobe = 1.0 + amp * (.70 * math.sin(5 * th_r + seed) + .30 * math.cos(3 * th_r + seed * .7)) * f_root
                wood.P[index] = Vector((q_p.x * lobe, q_p.y, q_p.z * lobe))

            radius_i = radii[(index - first) // (sides + 1)]
            if birch:
                wood.C[index] = birch_bark(wood.P[index], wood.N[index], radius_i, h, junctions, seed)
                young = max(0.0, min(1.0, (.034 - radius_i) / .020))
                wood.C[index] = tuple(c * (1 - young) + young * d for c, d in zip(wood.C[index], (.14, .095, .065)))
            elif key == 'gran':
                n_c = smooth_spatial_tone(wood.P[index], th_r, seed)
                up = min(1.0, max(0.0, wood.P[index].y / h))
                wood.C[index] = ((.148 + .034 * up) * n_c, (.104 + .022 * up) * n_c, (.076 + .013 * up) * n_c)
            elif key == 'ek':
                n_c = smooth_spatial_tone(wood.P[index], th_r, seed)
                shade_u = .84 + .16 * max(0.0, min(1.0, wood.N[index].y * .5 + .5))
                young = max(0.0, min(1.0, (.07 - radius_i) / .055))
                wood.C[index] = ((.136 - .022 * young) * n_c * shade_u,
                                 (.123 - .022 * young) * n_c * shade_u,
                                 (.105 - .022 * young) * n_c * shade_u)
            elif key == 'al':
                n_c = smooth_spatial_tone(wood.P[index], th_r, seed)
                shade_u = .85 + .15 * max(0.0, min(1.0, wood.N[index].y * .5 + .5))
                wood.C[index] = (.124 * n_c * shade_u, .115 * n_c * shade_u, .103 * n_c * shade_u)

    trunk_part = dict(P=wood.P, N=wood.N, U=wood.U, I=wood.I, C=wood.C)
    rem_tris = limit - len(wood.I) // 3
    if rem_tris < 480:
        raise ValueError(f'{key}/{tier} wood ({len(wood.I)//3} tris) leaves only {rem_tris} crown tris')

    # On Hero, outer silhouette/drape/dome plumes are 4-triangle 3D-curved shells (ZERO flat razor edges!),
    # and on Full tier, outer silhouette cards also carry 3D camber so Band B and woodland-fill LOD trees
    # read softly rounded instead of flat razor-edged billboards.
    curved_share = .65 if hero else .28
    avg_tris = 2.0 + 2.0 * curved_share
    est_cards = int(rem_tris / avg_tris)

    crown = dict(P=[], N=[], U=[], I=[])
    rng = random.Random(seed + 893)
    population = tree.shoots.copy()
    rng.shuffle(population)
    if birch or key == 'gran':
        spires = [s for s in population if s[3] == 'spire']
        rest = [s for s in population if s[3] != 'spire']
        population = spires + rest

    scale_k = {'björk': BIRCH_CARD[0], 'ek': 8.2, 'al': 10.4, 'gran': 11.8}[key]
    size = r * scale_k / math.sqrt(max(240, est_cards))

    tris_used = 0
    i = 0
    while tris_used + 2 <= rem_tris:
        rec = population[i % len(population)]
        foot, shoot, vigor, lie = rec[:4]
        bough = rec[4] if len(rec) > 4 else None
        pass_n = i // max(1, len(population))
        i += 1

        use_curved = (rem_tris - tris_used >= 4) and (lie != 'core') and ((hero and (i % 20) < 13) or ((not hero) and (i % 10) < 3))
        card_tris = 4 if use_curved else 2
        if tris_used + card_tris > rem_tris:
            use_curved = False
            card_tris = 2

        a = shoot.normalized()
        around = a.cross(UP)
        if around.length < .02:
            around = radial(i * GOLDEN)
        around.normalize()
        j = rng.uniform(-1, 1)
        direction = (a + around * j * (.34 if key == 'gran' else .72 if birch else .56) + UP * rng.uniform(-.11, .18)).normalized()

        if birch:
            horiz = Vector((direction.x, 0, direction.z))
            if horiz.length < .05:
                horiz = radial(i * GOLDEN)
            horiz.normalize()
            if lie == 'arch':
                direction = (horiz * .48 - UP * rng.uniform(.42, 1.06)).normalized()
            elif lie == 'asc':
                # The white limbs climb. Their fine tips turn over, more
                # so low in the crown, where a radial fan showed against sky.
                turn = rng.uniform(-.86, .24) + .36 * foot.y / h
                direction = (horiz * .64 + UP * turn).normalized()
            elif lie == 'core':
                direction = (horiz * .64 - UP * rng.uniform(.46, .74)).normalized()
            elif lie == 'spire':
                direction = (horiz * .54 - UP * rng.uniform(.62, .84)).normalized()
            else:
                slant = BIRCH_SLANT[0 if hero else 1] * rng.uniform(.24, 1.65)
                direction = (horiz * slant - UP * .90).normalized()
        elif key == 'gran' and lie == 'drape':
            horiz = Vector((direction.x, 0, direction.z))
            if horiz.length < .05:
                horiz = radial(i * GOLDEN)
            horiz.normalize()
            direction = (horiz * rng.uniform(.26, .46) - UP * .90).normalized()

        offset = rng.uniform(.09, .92)
        anchor = foot + shoot * offset
        if pass_n > 0:
            anchor = anchor + radial(i * GOLDEN + pass_n * 2.1) * (size * .15) + UP * rng.uniform(-.12, .14)

        roll = rng.uniform(-.95, .95)
        if key == 'gran':
            cross_az = math.atan2(anchor.z, anchor.x) + pass_n * 1.25 + rng.uniform(-.62, .62)
            if lie == 'drape':
                surface = (radial(cross_az) * .88 + UP * rng.uniform(.18, .44)).normalized()
            elif lie == 'spire':
                surface = (radial(cross_az) * .82 + UP * rng.uniform(.34, .64)).normalized()
            else:
                surface = (UP * rng.uniform(.56, .88) + around * (roll * .82) + radial(cross_az) * .30).normalized()
        elif birch:
            cross_az = math.atan2(anchor.z, anchor.x) + pass_n * 1.28 + rng.uniform(-.68, .68)
            if lie == 'arch':
                surface = (radial(cross_az) * .78 + UP * rng.uniform(.32, .68)).normalized()
            elif lie == 'asc':
                surface = (UP * rng.uniform(.30, .75) + radial(cross_az) * .72).normalized()
            elif lie == 'core':
                surface = (radial(cross_az) * .80 + UP * rng.uniform(.28, .64)).normalized()
            elif lie == 'spire':
                surface = (radial(cross_az) * .82 + UP * rng.uniform(.34, .62)).normalized()
            else:
                surface = (radial(cross_az) * .88 + UP * rng.uniform(.22, .48)).normalized()
        else:
            dome_out = (anchor - bough).normalized() if (bough is not None and (anchor - bough).length > .08) else radial(math.atan2(anchor.z, anchor.x))
            cross_az = math.atan2(dome_out.z, dome_out.x) + pass_n * 1.18 + rng.uniform(-.68, .68)
            surface = (dome_out * .56 + UP * rng.uniform(.28, .72) + radial(cross_az) * .54).normalized()

        across = direction.cross(surface)
        if across.length < .02:
            across = around
        across.normalize()
        face = across.cross(direction).normalized()
        # Orient `face` consistently away from bough/crown center so 3D camber always domes outward!
        out_ref = (anchor - bough) if (bough is not None and (anchor - bough).length > .05) else Vector((anchor.x, .3, anchor.z))
        if face.dot(out_ref) < 0:
            face = -face
            across = -across

        if birch:
            if lie == 'arch':
                diameter, aspect = size * vigor * rng.uniform(.74, 1.04), (BIRCH_CARD[1] * 1.06) * rng.uniform(.86, 1.14)
            elif lie == 'asc':
                diameter, aspect = size * vigor * rng.uniform(.58, .98), BIRCH_CARD[1] * rng.uniform(.82, 1.14)
            elif lie == 'core':
                diameter, aspect = size * vigor * rng.uniform(.66, .94), (BIRCH_CARD[1] * 1.04) * rng.uniform(.88, 1.12)
            elif lie == 'spire':
                diameter, aspect = size * vigor * rng.uniform(.60, .88), BIRCH_CARD[1] * rng.uniform(.86, 1.12)
            else:
                diameter, aspect = size * vigor * rng.uniform(.72, 1.39), (BIRCH_CARD[1] * .78) * rng.uniform(.79, 1.14)
            az_a = math.atan2(anchor.z, anchor.x)
            hem_y = h * (BIRCH_HEM + .040 * math.sin(3 * az_a + seed) + .026 * math.cos(5 * az_a + 1.4))
            drop = max(-direction.y * .88, .05)
            diameter = max(size * .32, min(diameter, (anchor.y - hem_y) / drop))
        elif key == 'gran':
            if lie == 'drape':
                diameter, aspect = size * vigor * rng.uniform(.84, 1.18), .78 * rng.uniform(.86, 1.12)
            elif lie == 'spire':
                diameter, aspect = size * vigor * rng.uniform(.68, .98), .82 * rng.uniform(.86, 1.12)
            else:
                diameter, aspect = size * vigor * rng.uniform(.86, 1.22), .90 * rng.uniform(.84, 1.14)
        else:
            diameter = size * vigor * rng.uniform(.82, 1.22)
            aspect = ({'al': .92, 'ek': .94}[key]) * rng.uniform(.84, 1.14)

        if key == 'gran' and anchor.y < diameter * 1.85:
            floor = h * (.016 + .010 * (.5 + .5 * math.sin(anchor.x * .83 + anchor.z * .61)))
            room = max(.05, anchor.y - floor)
            free = min(1.0, room / max(.24, diameter * 1.36))
            if direction.y < 0:
                direction.y *= free
            direction.normalize()
            flat_v = direction.cross(UP)
            if flat_v.length > .02:
                flat_v.normalize()
                if flat_v.dot(across) < 0:
                    flat_v.negate()
                across = flat_v.lerp(across, free).normalized()
            face = across.cross(direction).normalized()
            downward = abs(across.y) * aspect * .5 + max(-direction.y * .88, direction.y * .12) + .12
            if downward > 0:
                diameter = min(diameter, room / downward)

        outer = Vector((anchor.x, (anchor.y - h * .52) * r / h * 2.0, anchor.z)).normalized()
        if birch:
            cell = rng.randrange(2) if lie in ('arch', 'asc', 'core') else (2 + rng.randrange(2) if lie == 'weep' else rng.randrange(4))
        elif key == 'gran':
            cell = (2 + rng.randrange(2)) if lie == 'drape' else rng.randrange(2)
        else:
            cell = (2 + rng.randrange(2)) if lie == 'core' else rng.randrange(4)

        flip = rng.random() < .5
        first_v = len(crown['P'])
        twist = rng.uniform(-.13, .13)
        # 3D shell camber & gravity arch: eliminates straight geometric card edges on Hero!
        camber = diameter * (rng.uniform(.11, .19) if not birch else rng.uniform(.08, .15))

        v_rows = (0.0, 0.5, 1.0) if use_curved else (0.0, 1.0)
        for v in v_rows:
            arch_lift = camber * (4.0 * v * (1.0 - v))
            grav_droop = (-UP * (diameter * .09 * v * v)) if (use_curved and (birch or (key == 'gran' and lie == 'drape'))) else Vector((0, 0, 0))
            for u in (0.0, 1.0):
                vertex = (anchor + across * ((u - .5) * aspect * diameter)
                          + direction * ((v - .12) * diameter)
                          + face * (arch_lift + twist * (2 * u - 1) * v * diameter)
                          + grav_droop)
                if key == 'gran' and vertex.y < .025:
                    vertex = Vector((vertex.x, .025, vertex.z))
                crown['P'].append(vertex)
                if bough is not None:
                    b_dir = vertex - bough
                    b_dir = b_dir.normalized() if b_dir.length > .05 else outer
                    crown['N'].append((outer * .44 + b_dir * .42 + face * .08 + UP * .06).normalized())
                else:
                    local = (across * ((u - .5) * .65) + direction * ((v - .5) * .40) + outer * .82).normalized()
                    crown['N'].append((outer * .48 + local * .36 + face * .08 + UP * .08).normalized())
                crown['U'].append(((cell % 2 + .02 + .96 * (1 - u if flip else u)) * .5,
                                   (cell // 2 + .98 - .96 * v) * .5))

        if use_curved:
            # 6 vertices (rows v=0, 0.5, 1.0 x cols u=0, 1): two smooth connected quads (4 tris)
            crown['I'].extend(first_v + j for j in (0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4))
        else:
            crown['I'].extend(first_v + j for j in (0, 1, 3, 0, 3, 2))
        tris_used += card_tris

    fit((trunk_part, crown), h, r)
    # Clamp any spruce vertex slightly shifted by fit() strictly >= 0.015 m
    if key == 'gran':
        for idx_c, pv in enumerate(crown['P']):
            if pv.y < .015:
                crown['P'][idx_c] = Vector((pv.x, .015, pv.z))
    trunk_part['N'] = smooth_wood_normals(trunk_part['P'], trunk_part['I'], trunk_part['N'])
    light_canopy_any(crown)
    return dict(key=key, tier=tier, trunk=trunk_part, crown=crown)


def build(out):
    out.mkdir(parents=True, exist_ok=True)
    scene = bpy.data.scenes.new('Banvy woodland specimens')
    catalog = json.loads(Path('apps/golf/public/models/trees/realistic-v2.json').read_text(encoding='utf-8'))
    for row, item in enumerate(catalog['species']):
        key = item['key']
        if key not in BARK:
            continue
        for form, spec in enumerate(item['variants']):
            seed, h, r = spec['seed'], spec['templateHeight'], spec['templateRadius']
            rng = random.Random(seed + 4118)
            az = rng.uniform(0, math.tau)
            tree = Branches()
            if key == 'ek':
                oak(tree, h, r, form, rng, az)
            elif key == 'gran':
                spruce(tree, h, r, form, rng, az)
            elif key == 'björk':
                weeping_birch(tree, h, r, form, rng, az)
            elif key == 'al':
                alder(tree, h, r, form, rng, az)
            for level, tier in enumerate(('hero', 'full')):
                budget = SPECIES_BUDGETS[key][level]
                model = bake_tree(tree, key, h, r, seed, tier, budget)
                preview(scene, model, row * 26, form * 56 + level * 28)
                data = {}
                for label in ('trunk', 'crown'):
                    obj = model[label]
                    data[label] = dict(position=flat(obj['P'], 3), normal=flat(obj['N'], 3),
                                       uv=flat(obj['U'], 2), index=obj['I'])
                    if label == 'trunk':
                        data[label]['color'] = flat(obj['C'], 3)
                (out / f'{key}-{form}-{tier}.json').write_text(json.dumps(data, separators=(',', ':')), encoding='utf-8')
                print(key, form, tier, 'wood:', len(model['trunk']['I']) // 3,
                      'crown:', len(model['crown']['I']) // 3,
                      'total:', (len(model['trunk']['I']) + len(model['crown']['I'])) // 3, flush=True)


if __name__ == '__main__':
    build(Path(sys.argv[sys.argv.index('--') + 1]))
