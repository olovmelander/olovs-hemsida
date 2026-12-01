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

sys.path.insert(0, str(Path(__file__).resolve().parent))
from realistic_trees import Wood, flat, preview
from playing_height_trees import GOLDEN, UP, along, fit, light_canopy, radial

BARK = {'björk': 'birch', 'al': 'alder', 'ek': 'oak', 'gran': 'spruce'}
BIRCH_SLANT = (.40, .50)   # the birch's hanging weeping cascades (hero and full tier): outward lean from plumb; paired
# with oblique arched plume cards (cells 0-1) so crowns stay full overhead and pass check-tree-shadows cleanly
BIRCH_CARD = (12.0, .68)   # card size factor and aspect matching woodland_sprigs.CURTAIN (lighter overdraw than r6's 14.0
# while visually fuller thanks to the richer double-serrated deltoid plume/weeping atlas cells)
BIRCH_TRIS = (6500, 2552)   # the birch's own triangle budget, hero and full: the catalogue's ceiling, which the spruce
# already draws, so no tree costs more than one did (owner, 30 November: "use a bit more triangles and budget for the birch")
BIRCH_HEM = .19     # average lowest reach of the weeping skirt (varied organically +/-0.05 by azimuth for a ragged lacy hem)
BIRCH_FOOT = .088   # where the birch's dark fissured foot ends on average, a share of its height (publish_bark.mjs --top)


class Branches:
    def __init__(self):
        self.wood = []
        self.shoots = []

    def add(self, points, radii, sides, coarse=3, detail=False):
        self.wood.append((points, radii, sides, coarse, detail))
        return points

    def shoot(self, foot, vector, spread, lie=False, bough=None):
        # `lie`: for birch, a mode tag ('arch'|'weep'|'core'|'spire'); `bough`: optional plume centroid for sculpted normals
        if bough is None:
            self.shoots.append((foot, vector, spread, lie))
        else:
            self.shoots.append((foot, vector, spread, lie, bough))


def trunk(tree, height, radius, lean, base, breadth, phase):
    foot = UP * -.045
    # The lowest ring flares at the base. The next two anchor the bole around
    # the original survey point even in the strongly leaning forms.
    nodes = [foot, UP * min(height * .025, base * .13), UP * min(height * .12, base * .43) + lean * .04,
             UP * base * .68 + lean * .31 + radial(phase+1.1)*radius*.035,
             UP * base + lean]
    return tree.add(nodes, [breadth*v for v in (1.53,1.1,.94,.79,.66)], 12, 8)


def spray_broadleaf(tree, key, axis, facing, width, height, rng, hanging=False):
    # The secondary rachis is real tapered wood. Leaf-bearing twigs attach at
    # alternate nodes and carry small sprays all along their outer internodes.
    groups = rng.choice((4,5,6)) if key == 'ek' else 6 if key == 'björk' else 7
    first = rng.uniform(.44,.70) if key=='ek' else .23
    for j in range(groups):
        u = first + (.96-first)*(j+rng.uniform(.15,.85))/groups
        root = along(axis, u)
        bearing = facing + (1 if j%2 else -1)*rng.uniform(.48,1.44)
        outward = radial(bearing)
        remaining = width * (.56 + .34*math.sin(math.pi*u)) * rng.uniform(.72,1.10)
        if key == 'björk':
            # Pendulous birch: hanging threadlets spring from arched secondaries.
            elbow = root + outward*remaining*.50 + UP*height*rng.uniform(.008,.035)
            tip = elbow + outward*remaining*.35 - UP*height*rng.uniform(.080,.177)
        elif key == 'al':
            elbow = root + outward*remaining*.46 + UP*height*rng.uniform(.017,.045)
            tip = elbow + outward*remaining*.43 + UP*height*rng.uniform(.015,.066)
        else:
            elbow = root + outward*remaining*.56 + UP*height*rng.uniform(-.015,.026)
            rise = rng.uniform(-.067,-.009) if hanging else rng.uniform(-.018,.058)
            tip = elbow + radial(bearing+rng.uniform(-.57,.57))*remaining*.68 + UP*height*rise
        if j in (1,4):
            twig_r = max(.013,height*.0023*(1-u*.44))
            tree.add([root,elbow,tip], [twig_r,twig_r*.54,.009], 3, detail=True)
        # Distinct buds lie on real paths, leaving apertures between forks.
        for k in range(5):
            t = (k+.5)/5
            pos = along([root,elbow,tip],t)
            segment = (elbow-root if t<.5 else tip-elbow).normalized()
            side = radial(bearing + (-1 if k%2 else 1)*1.38)
            leaf_axis = (segment*.83 + side*rng.uniform(.28,.60)).normalized()
            tree.shoot(pos,leaf_axis*remaining*rng.uniform(.17,.34),rng.uniform(.83,1.20))


def smooth_curve(ctrl, n_out):
    """Uniformly sampled Catmull-Rom spline through control points — eliminates low-poly angular branch elbows."""
    if len(ctrl) < 2:
        return list(ctrl)
    P = [ctrl[0] * 2 - ctrl[1]] + list(ctrl) + [ctrl[-1] * 2 - ctrl[-2]]
    dense = []
    segs = len(P) - 3
    sub = 6
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(sub):
            t = k / sub
            t2, t3 = t * t, t * t * t
            dense.append((p1 * 2 + (p2 - p0) * t + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * t2 + (p1 * 3 - p0 - p2 * 3 + p3) * t3) * .5)
    dense.append(ctrl[-1].copy())
    return [along(dense, j / max(1, n_out - 1)) for j in range(n_out)]


def oak_cluster(tree, center, spread_r, height_scale, rng, count=14):
    """Populate a billowing 3D oak leaf dome around a gnarled limb end so oak crowns read as sculptural
    layered cloud-domes catching golden sun above and throwing deep shadow onto heavy limbs beneath."""
    dome_c = center - UP * (spread_r * .22)
    for k in range(count):
        ang = k * GOLDEN * 1.15 + rng.uniform(-.35, .35)
        frac = math.sqrt((k + rng.uniform(.15, .85)) / count)
        rad = spread_r * frac
        out = radial(ang)
        dome_y = spread_r * height_scale * (.58 * math.sqrt(max(0.0, 1.0 - frac * frac * .76)) - .18)
        pos = center + out * rad + UP * (dome_y + rng.uniform(-.14, .18))
        aim = (out * (.58 + .35 * frac) + UP * (.62 - .30 * frac) + Vector((rng.uniform(-.2, .2), 0, rng.uniform(-.2, .2)))).normalized()
        vigor = (.78 + .36 * (1.0 - .35 * frac)) * rng.uniform(.86, 1.16)
        tree.shoot(pos, aim * max(.32, spread_r * .38), vigor, 'dome', dome_c)


def oak(tree, h, r, form, rng, az):
    """THE SWEDISH PASTURE OAK (Quercus robur), three majestic open-grown & parkland forms:
    - Form 0: Iconic broad Ängsö pasture oak — massive buttressed bole forking at ~28% height into
      smoothly curved gnarled spreading limbs and billowing sunlit dome clusters with crisp sky windows.
    - Form 1: Tall parkland fairway oak — stately higher muscular bole (~35% fork) with vaulted arching
      limbs and layered asymmetric oak crown domes.
    - Form 2: Ancient veteran broad-crowned oak — stoutest buttressed trunk (~24% fork), heavy sweeping
      low pasture bough and rich multi-lobed ancient canopy."""
    lean = radial(az) * r * (.06, .10, .05)[form]
    sway_d = radial(az + 1.8)
    girth = h * (.041, .037, .045)[form]
    split = (.285, .355, .245)[form]

    # ONE continuous seamless muscular bole -> primary vaulted leader (ZERO fork collar slit!)
    ca0 = az + rng.uniform(-.45, .45)
    cd0, cs0 = radial(ca0), radial(ca0 + math.pi / 2)
    reach0 = r * rng.uniform(.26, .42)
    tip_y0 = h * rng.uniform(.90, .95)
    split_pt = UP * (h * split) + lean + sway_d * (r * .005)
    bole, b_rads = [], []
    bole_ts = (0.0, .04, .10, .18, .30, .46, .64, .82, 1.0)
    for t in bole_ts:
        y = -.06 + (h * split + .06) * t
        p = UP * y + lean * (t ** 1.25) + sway_d * (r * .022 * math.sin(t * math.pi))
        flare = 1.0 + .68 * max(0.0, 1.0 - max(0.0, y) / 1.35) ** 2.4
        bole.append(p)
        b_rads.append(girth * (1.0 - .26 * (t ** .85)) * flare)
    top_r = b_rads[-1]
    bole_tan = (bole[-1] - bole[-2]).normalized()
    p0 = bole[-1]
    p1 = p0 + UP * ((tip_y0 - p0.y) * .30) + cd0 * (reach0 * .28) + cs0 * (r * rng.uniform(-.06, .06))
    p1 = p0 + (bole_tan * .65 + (p1 - p0).normalized() * .35).normalized() * (p1 - p0).length
    arm0 = smooth_curve([
        p0, p1,
        p0 + UP * ((tip_y0 - p0.y) * .68) + cd0 * (reach0 * .72) + cs0 * (r * rng.uniform(-.09, .09)),
        p0 + UP * (tip_y0 - p0.y) + cd0 * reach0,
    ], 6)
    arm0_rads = [top_r * v for v in (.84, .66, .48, .28, .12)]
    # Combine bole + primary leader into ONE seamless tube!
    tree.add(bole + arm0[1:], b_rads + arm0_rads, 10, 6)

    # 1. Secondary central vaulted crown leader + branches off both central leaders
    ca1 = ca0 + math.pi + rng.uniform(-.45, .45)
    cd1, cs1 = radial(ca1), radial(ca1 + math.pi / 2)
    p0_1 = along(bole, .76)
    reach1 = r * rng.uniform(.28, .44)
    tip_y1 = h * rng.uniform(.82, .88)
    arm1 = smooth_curve([
        p0_1,
        p0_1 + UP * ((tip_y1 - p0_1.y) * .30) + cd1 * (reach1 * .28) + cs1 * (r * rng.uniform(-.06, .06)),
        p0_1 + UP * ((tip_y1 - p0_1.y) * .68) + cd1 * (reach1 * .72) + cs1 * (r * rng.uniform(-.09, .09)),
        p0_1 + UP * (tip_y1 - p0_1.y) + cd1 * reach1,
    ], 6)
    r0_1 = top_r * .64
    tree.add(arm1, [r0_1 * v for v in (1.0, .82, .64, .46, .28, .12)], 6, 4)

    for ci, (arm, ca, r0) in enumerate(((arm0, ca0, top_r), (arm1, ca1, r0_1))):
        for j in range(3):
            u = .38 + .54 * (j + rng.uniform(.12, .88)) / 3
            fp = along(arm, u)
            a2 = ca + (1 if j % 2 else -1) * rng.uniform(.62, 1.32)
            d2 = radial(a2)
            ext = r * (.34 - .08 * u) * rng.uniform(.82, 1.14)
            end = fp + d2 * ext + UP * (h * rng.uniform(.06, .13))
            sub_end = fp.lerp(end, .80)
            sub = smooth_curve([fp, fp.lerp(sub_end, .48) + UP * (ext * .12), sub_end], 4)
            rr = r0 * (1.0 - .52 * u) * .44
            tree.add(sub, [rr, rr * .66, rr * .32, .016], 4, 3, detail=(j == 2))
            oak_cluster(tree, end + UP * .18, r * rng.uniform(.25, .33), .78, rng, count=14)
        oak_cluster(tree, arm[-1] + UP * .28, r * rng.uniform(.28, .35), .72, rng, count=18)

    # 2. Mighty spreading primary boughs creating the broad, rounded pasture-oak silhouette
    n_spread = (5, 5, 6)[form]
    for i in range(n_spread):
        a = az + (i + .45) * (math.tau / n_spread) + rng.uniform(-.22, .22)
        d, side = radial(a), radial(a + math.pi / 2)
        low = (i == 0 and form != 1) or (form == 2 and i == 3)
        p0 = along(bole, .62 + .30 * (i / max(1, n_spread - 1))) if not low else along(bole, rng.uniform(.66, .78))
        reach = r * (rng.uniform(.74, .92) if low else rng.uniform(.68, .88))
        tip_y = h * (rng.uniform(.46, .55) if low else rng.uniform(.60, .82))
        side_sway = side * (r * rng.uniform(-.14, .14))
        mid1 = p0 + d * (reach * .30) + UP * ((tip_y - p0.y) * (.44 if not low else .55)) + side_sway * .45
        mid2 = p0 + d * (reach * .68) + UP * ((tip_y - p0.y) * (.76 if not low else .62)) + side_sway
        end_p = p0 + d * reach + UP * (tip_y - p0.y) + side_sway * .55
        arm = smooth_curve([p0, mid1, mid2, end_p], 7)
        thick = top_r * (rng.uniform(.58, .70) if low else rng.uniform(.48, .62))
        tree.add(arm, [thick * v for v in (1.0, .86, .72, .56, .40, .24, .10)], 6, 4)

        # Forked smooth secondary limbs — wood stops at 78% of dome reach so foliage cleanly wraps every branch tip!
        n_sub = 4 if low else 3
        for j in range(n_sub):
            u = .34 + .58 * (j + rng.uniform(.15, .85)) / n_sub
            fp = along(arm, u)
            a2 = a + (1 if j % 2 else -1) * rng.uniform(.52, 1.25)
            d2, c2 = radial(a2), radial(a2 + math.pi / 2)
            ext = r * (.34 - .12 * u) * rng.uniform(.82, 1.14)
            rise = h * (rng.uniform(.02, .10) if low else rng.uniform(.05, .13))
            end = fp + d2 * ext + UP * rise
            sub_end = fp.lerp(end, .78)
            mid = fp.lerp(sub_end, .52) + c2 * (ext * rng.uniform(-.12, .12)) + UP * (ext * rng.uniform(-.02, .10))
            sub = smooth_curve([fp, mid, sub_end], 4)
            rr = thick * (1.0 - .52 * u) * .46
            tree.add(sub, [rr, rr * .66, rr * .32, .015], 4, 3, detail=(j == n_sub - 1))
            oak_cluster(tree, end + UP * .14, r * rng.uniform(.24, .32), .76, rng, count=14)
        # Lush outer dome crowning the sweeping bough end
        oak_cluster(tree, end_p + UP * .22, r * rng.uniform(.27, .35), .74, rng, count=16)


def alder_cluster(tree, center, spread_r, rng, count=9):
    """Layered 3D riparian alder foliage cluster around an arching bough end — zero edge-on flat slabs."""
    dome_c = center - UP * (spread_r * .18)
    for k in range(count):
        ang = k * GOLDEN * 1.2 + rng.uniform(-.35, .35)
        frac = math.sqrt((k + rng.uniform(.12, .88)) / count)
        rad = spread_r * frac
        out = radial(ang)
        dy = spread_r * (.56 * math.sqrt(max(0.0, 1.0 - frac * frac * .72)) - .18)
        pos = center + out * rad + UP * (dy + rng.uniform(-.10, .14))
        aim = (out * (.64 + .30 * frac) + UP * (.54 - .24 * frac) + Vector((rng.uniform(-.2, .2), 0, rng.uniform(-.2, .2)))).normalized()
        vigor = (.82 + .32 * (1.0 - .35 * frac)) * rng.uniform(.86, 1.14)
        tree.shoot(pos, aim * max(.22, spread_r * .42), vigor, 'dome', dome_c)


def alder(tree, h, r, form, rng, az):
    """THE SWEDISH BLACK ALDER (Alnus glutinosa, klibbal), three distinct riparian forms:
    - Form 0: Classic conical-oval lakeshore alder — single continuous buttressed dark-fissured stem
      with gracefully ascending-then-arching tiered limbs and lush airy notched-leaf clusters.
    - Form 1: Twin-stemmed waterside alder — ONE continuous buttressed main stem with a seamless
      embedded twin co-stem forking at ~16% height (ZERO trunk collar step!) under a broad leafy canopy.
    - Form 2: Multi-stemmed coppice alder clump — three graceful curving dark stems fanning organically
      from a shared root crown (iconic Swedish stream-bank alder clump)."""
    n_stems = (1, 2, 3)[form]
    lean = radial(az) * r * (.045, .055, .040)[form]
    girth = h * (.0255, .0260, .0235)[form]
    stems = []

    if n_stems == 1:
        # Continuous smooth buttressed stem from root (-0.05) to summit (0.93*h)
        side0 = radial(az + math.pi / 2)
        axis, rads = [], []
        ts = (0.0, .035, .085, .16, .26, .38, .50, .62, .74, .86, 1.0)
        for t in ts:
            y = -.05 + (h * .93 + .05) * t
            sway = side0 * (r * .034 * math.sin(t * math.tau * .80 + .6))
            axis.append(UP * y + lean * (t ** 1.2) + sway)
            flare = 1.0 + .56 * max(0.0, 1.0 - max(0.0, y) / .80) ** 2.3
            rads.append(girth * ((1.0 - t) ** .82) * flare + .010)
        tree.add(axis, rads, 11, 6)
        stems.append((axis, rads, az, radial(az)))
    elif n_stems == 2:
        # Form 1: ONE continuous smooth main stem from root to summit + deeply embedded twin fork (ZERO step!)
        a0 = az
        fd0, sd0 = radial(a0), radial(a0 + math.pi / 2)
        axis0, rads0 = [], []
        ts = (0.0, .035, .085, .15, .24, .36, .48, .62, .76, .88, 1.0)
        for t in ts:
            y = -.05 + (h * .93 + .05) * t
            drift0 = fd0 * (r * .20 * max(0.0, (t - .12) / .88) ** 1.15)
            sway0 = sd0 * (r * .030 * math.sin(t * math.tau * .82))
            axis0.append(UP * y + drift0 + sway0)
            flare = 1.0 + .54 * max(0.0, 1.0 - max(0.0, y) / .78) ** 2.3
            rads0.append(girth * ((1.0 - t) ** .82) * flare + .010)
        tree.add(axis0, rads0, 11, 6)
        stems.append((axis0, rads0, a0, fd0))
        # Twin co-stem embedded smoothly into main stem at ~15% height
        a1 = az + math.pi + rng.uniform(-.35, .35)
        fd1, sd1 = radial(a1), radial(a1 + math.pi / 2)
        foot1 = along(axis0, .15)
        summit1 = h * rng.uniform(.82, .88)
        span1 = r * .34
        ctrl1 = [
            foot1,
            foot1 + UP * ((summit1 - foot1.y) * .28) + fd1 * (span1 * .46) + sd1 * (r * .03),
            foot1 + UP * ((summit1 - foot1.y) * .64) + fd1 * (span1 * .84) - sd1 * (r * .025),
            foot1 + UP * (summit1 - foot1.y) + fd1 * span1,
        ]
        axis1 = smooth_curve(ctrl1, 9)
        sr1 = girth * .68
        rads1 = [sr1 * ((1.0 - k / 8) ** .80) + .010 for k in range(9)]
        tree.add(axis1, rads1, 8, 5)
        stems.append((axis1, rads1, a1, fd1))
    else:
        # Form 2: Three graceful coppice alder stems rising from one buttressed root crown
        for i in range(3):
            a = az + i * (math.tau / 3) + rng.uniform(-.26, .26)
            fd, sd = radial(a), radial(a + math.pi / 2)
            foot = UP * -.05 + fd * (girth * .35)
            summit = h * (.91 if i == 0 else rng.uniform(.80, .87))
            span = r * (.20 if i == 0 else rng.uniform(.30, .42))
            ctrl = [
                foot,
                foot + UP * ((summit - foot.y) * .24) + fd * (span * .46) + sd * (r * rng.uniform(-.04, .04)),
                foot + UP * ((summit - foot.y) * .62) + fd * (span * .85) + sd * (r * rng.uniform(-.05, .05)),
                foot + UP * (summit - foot.y) + fd * span,
            ]
            axis = smooth_curve(ctrl, 9)
            sr = girth * (.74 if i == 0 else .64)
            rads = []
            for k, pt in enumerate(axis):
                t = k / 8
                flare = 1.0 + .46 * max(0.0, 1.0 - max(0.0, pt.y) / .65) ** 2.2
                rads.append(sr * ((1.0 - t) ** .82) * flare + .009)
            tree.add(axis, rads, 8, 5)
            stems.append((axis, rads, a, fd))

    for si, (axis, rads, a, facing) in enumerate(stems):
        n_limbs = 18 if n_stems == 1 else (13 if n_stems == 2 else 10)
        u_lo = .22 if n_stems == 1 else .24
        for j in range(n_limbs):
            u = u_lo + (.94 - u_lo) * (j + rng.uniform(.14, .86)) / n_limbs
            p = along(axis, u)
            ang = a + j * GOLDEN + rng.uniform(-.24, .24)
            drift = radial(ang)
            if n_stems > 1 and drift.dot(facing) < -.25:
                drift = (drift + facing * .50).normalized()
            t = min(1.0, max(0.0, (p.y / h - .18) / .78))
            # Continuous, lush conical-oval alder crown envelope (no pom-pom gaps, no detached top puff!)
            env = (math.sin(math.pi * (t ** .70)) ** .68) * (1.0 - .18 * t)
            reach = r * (.82 if n_stems == 1 else .66) * max(.26, env) * rng.uniform(.86, 1.06)
            rise = h * (.12 - .05 * t) * rng.uniform(.76, 1.16)
            side = radial(ang + math.pi / 2)
            w_reach = reach * .72
            ctrl = [
                p,
                p + drift * (w_reach * .45) + UP * (rise * .60) + side * (w_reach * rng.uniform(-.10, .10)),
                p + drift * w_reach + UP * (rise * .86) + side * (w_reach * rng.uniform(-.06, .06)),
            ]
            branch = smooth_curve(ctrl, 4)
            r_idx = min(len(rads) - 1, int(u * (len(rads) - 1)))
            rr = max(.012, rads[r_idx] * .44)
            tree.add(branch, [rr, rr * .70, rr * .38, .009], 4, 3, detail=(t > .68 and j % 2 == 1))
            # Cohesive overlapping inner, mid & outer alder foliage clusters for a unified natural canopy
            inner_c = along(branch, .38) + UP * .14
            tip_c = p + drift * (reach * .88) + UP * (rise * .90)
            alder_cluster(tree, inner_c, r * (.26 - .07 * t), rng, count=6)
            alder_cluster(tree, tip_c, r * (.30 - .08 * t), rng, count=8)
        # Connected rounded-oval crown top bridging smoothly down into the upper limbs (never detached!)
        alder_cluster(tree, along(axis, .90) + UP * .10, r * (.28 if si == 0 else .24), rng, count=8)
        alder_cluster(tree, axis[-1] + UP * .14, r * (.26 if si == 0 else .22), rng, count=10)


def arched_limb(p, drift, side, length, rise0, rise1, sway, h, n=5):
    """A silver birch's limb as it grows: leaving the stem climbing smoothly at `rise0` (radians above level),
    arching over organically and ending at `rise1` (drooping at its tip), with a gentle sideways S-sway."""
    pts = [p]
    q = p
    for k in range(n):
        s = (k + .5) / n
        th = rise0 + (rise1 - rise0) * (s ** 1.22)
        d = (drift * math.cos(th) + UP * math.sin(th) + side * sway * math.sin(math.pi * s)).normalized()
        q = q + d * (length / n)
        if q.y < h * (BIRCH_HEM + .04):
            q = Vector((q.x, h * (BIRCH_HEM + .04), q.z))
        pts.append(q)
    return pts


def birch_envelope(t, ascending=False):
    """Graceful conical-teardrop silver birch silhouette (reference 1 & 2): widest across the lush
    lower-mid weeping skirt (t ~ 0.24-0.36), tapering smoothly upward into a delicate softly drooping
    apex with no flat shoulder or bare spike."""
    t = min(1.0, max(0.0, t))
    if ascending:
        # Reference 2: slenderer, graceful tiered upright silhouette tapering softly to the crown tip
        raw = math.sin(math.pi * (t ** .64)) * ((1.0 - .34 * t) ** .50)
        return max(.14, min(1.0, raw / .89))
    raw = math.sin(math.pi * (t ** .56)) * ((1.0 - .48 * t) ** .58)
    return max(.14, min(1.0, raw / .89))


def birch_spray(tree, branch, angle, h, t, rng, ascending=False, secondary=False):
    """Populate a birch primary or secondary limb with two harmonious, non-shingled foliage layers:
    - 'arch' (cells 0-1): airy tumbled birch plumes clothing the limb's forks and inner-mid body at
      varied 3D angles (NEVER flat horizontal roof shelves!), giving sculpted 3D volume and solid shadows;
    - 'weep' (cells 2-3): cascading pendulous outer strands draped in uneven overlapping waterfalls
      for the iconic lacy weeping Betula pendula silhouette (references 1 & 3)."""
    bough = along(branch, .60) - UP * (h * .025 * (1.0 - .45 * t))
    n = (4 if secondary else 7) if ascending else (4 if secondary else 8)
    for j in range(n):
        u = (.16 if not secondary else .18) + (.82 if not secondary else .80) * (j + rng.uniform(.15, .85)) / n
        root = along(branch, u)
        tangent = (along(branch, min(1.0, u + .05)) - along(branch, max(0.0, u - .05))).normalized()
        side_sign = 1 if (j % 2) else -1
        out = radial(angle + side_sign * rng.uniform(.35, 1.20))
        # Layer A: Tumbled airy birch plume along limb body (seated slightly atop the limb arch so no bare dark
        # branch wire pokes above the leaves; ascending & lively on Form 2, gently draped on Forms 0-1)
        if ascending:
            arch_dir = (tangent * .62 + out * .58 + UP * rng.uniform(-.05, .36)).normalized()
        else:
            arch_dir = (tangent * .52 + out * .48 - UP * rng.uniform(.38, .66)).normalized()
        arch_vigor = (.74 + .28 * (1.0 - .45 * t)) * (.82 if secondary else 1.0) * rng.uniform(.84, 1.14)
        tree.shoot(root + out * rng.uniform(.04, .18) + UP * .14, arch_dir * rng.uniform(.28, .52),
                   arch_vigor, 'asc' if ascending else 'arch', bough)
        # Layer B: Cascading weeping pendulous trails (primary silhouette character on Forms 0-1; delicate tips on Form 2)
        weep_start = .46 if ascending else .18
        if u >= weep_start:
            reach = rng.uniform(.16, .44) * (1.0 - .32 * t)
            drop_scale = (.48 if ascending else 1.05) * (1.0 - .48 * t)
            drop = h * rng.uniform(.048, .102) * drop_scale
            elbow = root + out * reach * .55 + UP * rng.uniform(.01, .08)
            tip = elbow + out * reach * .45 - UP * drop
            if tip.y < h * (BIRCH_HEM - .04):
                tip = Vector((tip.x, max(h * (BIRCH_HEM - .04), min(elbow.y - .15, tip.y)), tip.z))
            hang = (tip - elbow).normalized()
            steps = (0.35,) if (secondary or ascending) else (0.22, 0.70)
            for frac in steps:
                p_w = along([root, elbow, tip], frac)
                w_vigor = (.86 + .30 * (1.0 - .42 * t)) * (.86 if secondary else 1.0) * rng.uniform(.86, 1.16)
                tree.shoot(p_w, hang * rng.uniform(.36, .66), w_vigor, 'weep', bough)
            # Extra lush outer waterfall on weeping lower-mid boughs (references 1 & 3)
            if not ascending and not secondary and u > .48 and j % 2 == 1:
                out2 = radial(angle - side_sign * rng.uniform(.25, .85))
                p_w2 = root + out2 * rng.uniform(.10, .28) - UP * rng.uniform(.10, .35)
                tree.shoot(p_w2, (out2 * .35 - UP * .94).normalized() * rng.uniform(.38, .66),
                           (.88 + .26 * (1.0 - .45 * t)) * rng.uniform(.86, 1.14), 'weep', bough)
    # Limb tip: airy feathery shoot + graceful drooping terminal weeping tassel
    end = branch[-1]
    tangent = (branch[-1] - branch[-2]).normalized()
    tip_vigor = (.74 + .22 * (1.0 - .5 * t)) * (.84 if secondary else 1.0)
    tree.shoot(end - tangent * rng.uniform(.04, .22),
               (tangent + (UP * .25 if ascending else -UP * .30)).normalized() * rng.uniform(.26, .44),
               tip_vigor, 'asc' if ascending else 'arch', bough)
    tree.shoot(end - tangent * rng.uniform(0.0, .14), (tangent * .38 - UP * .92).normalized() * rng.uniform(.36, .62),
               tip_vigor * rng.uniform(.92, 1.16), 'weep', bough)


def weeping_birch(tree, h, r, form, rng, az):
    """THE SILVER BIRCH (Betula pendula), three distinct Scandinavian forms after the owner's references:
    - Form 0: Classic mature weeping silver birch (reference 1): ONE continuous, seamless tapered white
      stem from root flare to drooping apex (no trunk seam/step!), crisp dark fissured foot, gracefully
      arching forked white limbs, lush teardrop weeping crown widest at 25-35% height, ragged lacy skirt
      and softly nodding weeping crown tip.
    - Form 1: Twin-stemmed weeping birch: seamless low fork into two gracefully diverging-then-rising
      white stems under a lush broad weeping crown.
    - Form 2: Ascending-tiered silver birch (reference 2): continuous luminous white stem with crisp dark
      branch-collar knots, steeper ascending forked white limbs, airy lively feathery clusters and delicate
      weeping outer tips."""
    ascending = (form == 2)
    leaders = (1, 2, 1)[form]
    lean = radial(az) * r * (.026, .032, .034)[form]
    girth = h * (.0172, .0182, .0165)[form]

    stems = []
    if leaders == 1:
        # ONE continuous seamless stem from root (-0.05) to summit (0.96*h): ZERO join step or kink!
        a = az
        side = radial(a + math.pi / 2)
        summit = h * .96
        axis = []
        rads = []
        n_seg = 18
        for j in range(n_seg + 1):
            t_s = j / n_seg
            y = -.05 + (summit + .05) * t_s
            # Gentle graceful organic S-curve + very subtle lean
            sway = side * r * .020 * math.sin(t_s * math.tau * .78 + form * 1.4) * (t_s ** .7)
            p = UP * y + lean * (t_s ** 1.15) + sway
            axis.append(p)
            flare = 1.0 + .48 * max(0.0, 1.0 - max(0.0, y) / .65) ** 2.2
            rad = girth * ((1.0 - t_s) ** .82) * flare + .008
            rads.append(rad)
        tree.add(axis, rads, 11, 6)
        stems.append((axis, girth * .72, a, radial(a)))
    else:
        # Form 1: Twin-stemmed birch — silky-smooth lower bole (NO trunk() elbow kink!) splitting cleanly at 15% height
        split = .15
        side0 = radial(az + math.pi / 2)
        bole, bole_r = [], []
        for j in range(7):
            tb = j / 6
            yb = -.05 + (h * split + .05) * tb
            pb = UP * yb + lean * (tb ** 1.15) * .65 + side0 * r * .010 * math.sin(tb * math.pi)
            flare = 1.0 + .46 * max(0.0, 1.0 - max(0.0, yb) / .65) ** 2.2
            rb = girth * (1.0 - .28 * tb) * flare
            bole.append(pb); bole_r.append(rb)
        tree.add(bole, bole_r, 11, 6)
        top_bole_r = bole_r[-1]
        for i in range(2):
            a = az + i * math.pi + rng.uniform(-.25, .25)
            facing, side = radial(a), radial(a + math.pi / 2)
            # Start deeply embedded on bole's centerline and flare smoothly outward into a seamless Y-fork
            foot = along(bole, .82)
            summit = h * (.96 if i == 0 else rng.uniform(.84, .89))
            span = r * .18
            axis = [foot]
            for j in range(1, 9):
                t_s = j / 8
                sway = side * r * .018 * math.sin(t_s * math.tau * .82 + i * 1.9)
                curve_out = facing * span * (math.sin(t_s * math.pi * .56) ** .95)
                axis.append(foot + UP * ((summit - foot.y) * t_s) + curve_out + sway)
            stem_r = top_bole_r * (.86 if i == 0 else .74)
            tree.add(axis, [stem_r * v for v in (1.0, .88, .77, .65, .52, .38, .24, .12, .035)], 8, 5)
            stems.append((axis, stem_r, a, facing))

    for i, (axis, stem_r, a, facing) in enumerate(stems):
        limbs = 13 if leaders == 2 else (20 if ascending else 22)
        u_start = .21 if leaders == 1 else .14
        u_end = .93
        for j in range(limbs):
            u = u_start + (u_end - u_start) * (j + rng.uniform(.15, .85)) / limbs
            p = along(axis, u)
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
            branch = arched_limb(p, drift, limb_side, length, rise0, rise1, rng.uniform(-.16, .16), h, n=5)
            rr = stem_r * (1.0 - .58 * t) * .36
            tree.add(branch, [rr, rr * .84, rr * .66, rr * .46, rr * .26, .005], 4, 3)
            birch_spray(tree, branch, angle, h, t, rng, ascending=ascending, secondary=False)

            # Organic secondary forks on major lower/mid limbs (references 1 & 2!)
            if t < .74 and reach > r * .34:
                n_forks = 2 if (leaders == 1 and t < .46 and j % 2 == 0) else 1
                for f_idx in range(n_forks):
                    uf = rng.uniform(.28, .48) if f_idx == 0 else rng.uniform(.52, .68)
                    fp = along(branch, uf)
                    f_sign = 1 if ((j + f_idx) % 2 == 0) else -1
                    f_ang = angle + f_sign * rng.uniform(.46, .92)
                    f_drift = radial(f_ang)
                    f_len = length * (1.0 - uf * .52) * rng.uniform(.46, .66)
                    f_r0 = rise0 * .78 if ascending else rise0 * .62
                    f_r1 = rise1 * (1.05 if not ascending else 1.15)
                    sub = arched_limb(fp, f_drift, radial(f_ang + math.pi / 2), f_len, f_r0, f_r1,
                                      rng.uniform(-.14, .14), h, n=3)
                    sr = rr * (1.0 - uf * .55) * .60
                    tree.add(sub, [sr, sr * .68, sr * .36, .0045], 3, 3, detail=(f_idx > 0 or t > .50))
                    birch_spray(tree, sub, f_ang, h, t, rng, ascending=ascending, secondary=True)

        # Compact interior stem spurs: soften the central core while keeping luminous windows to the white trunk
        # (start above the clear lower bole / twin Y-fork so the white stems gleam cleanly)
        n_core = 12 if leaders == 1 else 8
        c_start = .30 if leaders == 1 else .28
        for k in range(n_core):
            u_c = c_start + (.84 - c_start) * (k + rng.uniform(.2, .8)) / n_core
            q = along(axis, u_c)
            out_c = radial(a + k * GOLDEN * 1.65)
            d_c = (out_c * .65 + (UP * .18 if ascending else -UP * .55)).normalized()
            tree.shoot(q + out_c * (girth * .8 + .16), d_c * rng.uniform(.26, .48),
                       rng.uniform(.68, .92), 'core', q)

        # Graceful weeping crown apex (reference 1): soft arching-and-drooping plumes tapering smoothly from
        # u=0.84 to the peak, nodding delicately over — NO flat shoulder and NO vertical needle spike!
        n_spire = 18 if i == 0 else 10
        for k in range(n_spire):
            f_sp = k / max(1, n_spire - 1)
            q = along(axis, .84 + .16 * f_sp)
            out_s = radial(a + k * GOLDEN)
            d_s = (out_s * (.58 - .14 * f_sp) - UP * (.52 + .22 * f_sp)).normalized()
            tree.shoot(q + out_s * (.18 * (1.0 - f_sp)), d_s * rng.uniform(.24, .46) * (1.0 - .32 * f_sp),
                       (.84 - .28 * f_sp) * rng.uniform(.88, 1.12), 'spire', axis[-1] - UP * 1.2)


def upright_broadleaf(tree,key,h,r,form,rng,az):
    birch = key=='björk'
    leaders = (2,3,2)[form] if birch else (3,2,4)[form]
    split = ((.36,.20,.48) if birch else (.10,.25,.065))[form]
    lean = radial(az)*r*((.12,.08,.29) if birch else (.08,.20,.10))[form]
    girth = h*(.019 if birch else .025)
    bole = trunk(tree,h,r,lean,h*split,girth,az)
    for i in range(leaders):
        a = az + i*math.tau/leaders+rng.uniform(-.24,.24)
        facing,side = radial(a),radial(a+math.pi/2)
        foot = along(bole,.87+.13*rng.random())
        summit = h * (1 if i==0 else rng.uniform(.79,.94))
        span = r*((.16 if birch else .27) if i==0 else rng.uniform(.46,.74))
        axis = [foot]
        for j in range(1,6):
            t=j/5
            kink = side*r*.062*math.sin(t*math.tau*.8+i)
            axis.append(foot+UP*((summit-foot.y)*t)+facing*span*(t**1.15)+kink)
        stem = girth*(.91 if i==0 else .61)
        tree.add(axis,[stem*v for v in (1,.84,.63,.45,.26,.045)],8,5)
        limbs = (12 if birch else 11) - (1 if i else 0)
        for j in range(limbs):
            u = .09 + .88*(j+rng.uniform(.06,.83))/limbs
            p = along(axis,u)
            angle = a+GOLDEN*j+rng.uniform(-.32,.32)
            drift = radial(angle)
            # A few entire limbs grow into the crown, changing depth as the
            # tree rotates. Its lowest limbs and the summit are shorter.
            if i and drift.dot(facing)<-.3:
                drift = (drift+facing*.63).normalized()
            breadth = (.38 + .65*math.sin(math.pi*min(1,u+.13))**.79) if birch else (.51 + .47*math.sin(math.pi*u))
            length = r*breadth*(1-.63*u)*rng.uniform(.64,.98)
            rise = h*(1-.7*u)*rng.uniform(.115,.230) if birch else h*(1-.48*u)*rng.uniform(.074,.169)
            bend = radial(angle+math.pi/2)*length*rng.uniform(-.18,.18)
            middle = p+drift*length*.54+bend+UP*rise*(.88 if birch else .46)
            tip = p+drift*length+UP*rise
            if birch: tip -= UP*rise*.30
            branch = [p,p.lerp(middle,.49)+UP*rise*.09,middle,tip]
            rr=stem*(1-.63*u)*(.37 if birch else .46)
            tree.add(branch,[rr,rr*.75,rr*.42,.011],4,3)
            spray_broadleaf(tree,key,branch,angle,r*(.25 if birch else .34),h,rng)
        # The leader's last extension carries a few terminal shoots too.
        tree.shoot(axis[-2],axis[-1]-axis[-2],.74)


def spruce(tree, h, r, form, rng, az):
    """THE NORWAY SPRUCE (Picea abies), three distinct Scandinavian forms:
    - Form 0: Classic dense Nordic forest spruce — lush low sweeping skirt, smoothly swooping-then-upturned
      pagoda boughs clothed in dense 3D bottle-brush fans and pendulous hanging drapery curtains, tapering
      into a crisp slender spire apex.
    - Form 1: Mature tall woodland spruce — higher clear bole (revealing the scaly reddish-brown PBR bark
      and weathered dead lower branch stubs), broad sweeping mid-crown tiers with deep inter-whorl shadows.
    - Form 2: Old-growth weeping spruce (slokgran) — deeply swooping boughs with long dramatic hanging
      curtain drapery and a tall slender concave-tapered northern spire."""
    base = (.092, .198, .085)[form]
    n_whorls = (15, 14, 16)[form]
    tilt = radial(az) * r * (.042, .062, .036)[form]
    sway_dir = radial(az + 1.7)
    # Continuous smooth tapered trunk (15 segments, zero kinks) with subtle organic Nordic lean & root flare
    n_seg = 15
    axis, rads = [], []
    bole = h * (.0195, .0208, .0185)[form]
    for j in range(n_seg + 1):
        t = j / n_seg
        y = -.05 + (h * .972 + .05) * t
        p = UP * y + tilt * (t ** 1.35) + sway_dir * (r * .026 * math.sin(t * math.pi * 1.4 + form))
        axis.append(p)
        flare = 1.0 + .54 * max(0.0, 1.0 - max(0.0, y) / .85) ** 2.2
        rads.append(bole * ((1.0 - t) ** .82) * flare + .008)
    tree.add(axis, rads, 11, 6)

    def leader_at(y):
        for p, q in zip(axis, axis[1:]):
            if q.y >= y:
                return p.lerp(q, (y - p.y) / max(1e-6, q.y - p.y))
        return axis[-1]

    # Form 1 mature woodland spruce: a few short weathered dead branch stubs along the clear lower bole (blunt snapped ends)
    if form == 1:
        for d_i in range(6):
            dt = .070 + .120 * (d_i + rng.uniform(.15, .85)) / 6
            da = az + d_i * GOLDEN * 1.7 + rng.uniform(-.3, .3)
            df = radial(da)
            dp = leader_at(h * dt)
            dlen = r * rng.uniform(.045, .095)
            dr = bole * .12
            tree.add([dp, dp + df * (dlen * .55) - UP * (dlen * .14), dp + df * dlen - UP * (dlen * .24)],
                     [dr, dr * .68, dr * .42], 4, 3, detail=True)

    droop_factor = (.24, .18, .36)[form]
    taper_exp = (.88, .92, .98)[form]
    drape_vigor = (.92, .76, 1.14)[form]

    for whorl in range(n_whorls):
        t = base + (.910 - base) * (whorl + .10 + rng.uniform(-.10, .16)) / max(1, n_whorls - 1)
        if t > .94: continue
        # Natural variation in whorl count & azimuth spacing so shadows and sky windows feel wild, not mechanical
        branches = (6 if t < .50 else 5 if t < .76 else 4) - (1 if (whorl + form) % 4 == 0 and t > .24 else 0)
        az += rng.uniform(.52, 1.25)
        for j in range(branches):
            a = az + j * math.tau / branches + rng.uniform(-.28, .28)
            f, s = radial(a), radial(a + math.pi / 2)
            z = h * (t + rng.uniform(-.018, .016))
            p = leader_at(z)
            # Slender, stately northern steeple silhouette (broad plush lower skirt tapering cleanly to a fine spire)
            belly = 1.0 + .08 * math.sin(math.pi * min(1.0, (t - base) / max(.1, .85 - base)))
            span = r * ((1.0 - t) ** taper_exp) * belly * rng.uniform(.78, 1.08)
            if span < .26: continue
            droop = span * droop_factor * ((1.0 - t) ** .85)
            # Keep lowest boughs cleanly above ground
            droop = min(droop, max(0.0, z - h * (.052 + .010 * math.sin(a + form))))
            upturn = span * (.16 + .28 * t)
            side_sway = rng.uniform(-.08, .08) * span
            # Smooth ski-jump curve (5 points on exposed lower boughs for liquid curvature, 4 higher up)
            wood_span = span * .78
            n_b = 5 if t < .34 else 4
            path, prads = [], []
            rr = max(.011, bole * (1.0 - t) * .24)
            for m in range(n_b):
                sm = m / (n_b - 1)
                y_off = -droop * math.sin(math.pi * (sm ** .76)) * (1.0 - .35 * sm) + upturn * (sm ** 2.15)
                pt = p + f * (wood_span * sm) + s * (side_sway * math.sin(math.pi * sm)) + UP * y_off
                if pt.y < h * .038:
                    pt = Vector((pt.x, h * .038, pt.z))
                path.append(pt)
                prads.append(max(.006, rr * (1.0 - .82 * (sm ** 1.1))))
            tree.add(path, prads, 3, 3, detail=(t > .68 and j % 2 == 1))

            # Full foliage reach path (extends past wood tip to 100% span for feathery needle ends)
            tip_full = p + f * span + s * (side_sway * .4) + UP * (upturn * 1.05 - droop * .32)
            if tip_full.y < h * .048:
                tip_full = Vector((tip_full.x, h * .048, tip_full.z))
            f_path = path + [tip_full]
            bough_c = along(f_path, .52) - UP * (span * .18 + .25)

            # Layer A: Lush sweeping 3D bough plumes (cells 0-1) clothing upper/lateral bough face
            n_plumes = 6 if t < .50 else (5 if t < .76 else 4)
            for k in range(n_plumes):
                u = .14 + .84 * (k + rng.uniform(.15, .85)) / n_plumes
                orig = along(f_path, u)
                for sign in (-1, 1):
                    wing = span * (.13 + .20 * math.sin(math.pi * u)) * (1.0 - .24 * u) * rng.uniform(.82, 1.12)
                    p_dir = (f * .64 + s * (sign * .66) + UP * (.08 + .30 * t - .18 * (1.0 - t) * (1.0 - u))).normalized()
                    anchor = orig + s * (sign * wing * .24) + UP * (.06 + .04 * (1.0 - t))
                    vigor = (.56 + .50 * (1.0 - t)) * (1.0 - .20 * u) * rng.uniform(.84, 1.14)
                    tree.shoot(anchor, p_dir * max(.20, wing * .68), vigor, 'bough', bough_c)

            # Tip plume wrapping cleanly beyond the wood end (zero bare stick tips!)
            tip_tan = (tip_full - path[-1]).normalized()
            tree.shoot(path[-1] + UP * .04, (tip_tan * .85 + UP * (.20 + .24 * t)).normalized() * max(.22, span * .20),
                       (.54 + .40 * (1.0 - t)) * rng.uniform(.88, 1.12), 'bough', bough_c)

            # Layer B: Pendulous Nordic spruce drapery curtains (cells 2-3) hanging gracefully beneath lower/mid boughs
            # On Form 1 (clear-bole forest spruce), keep the lowest whorl free of long curtain skirts so the bole shows!
            if t < .74 and span > r * .24 and not (form == 1 and whorl == 0):
                n_drape = 5 if t < .48 else 3
                for k in range(n_drape):
                    u = .24 + .66 * (k + rng.uniform(.15, .85)) / n_drape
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

    # Layer C: Short interwhorl shoots on upper half + crisp slender northern spruce spire apex (t = 0.85..1.0)
    for k in range(18):
        t = .52 + .40 * (k + .4) / 18
        f = radial(az + k * GOLDEN)
        p = leader_at(h * t)
        reach = r * ((1.0 - t) ** taper_exp) * rng.uniform(.42, .78)
        end = p + f * reach + UP * (reach * (.22 + .18 * t))
        if k % 2 == 0:
            tree.add([p, p.lerp(end, .72)], [bole * (1.0 - t) * .11, .006], 3, 3, detail=True)
        for step in (.25, .62, .92):
            side = radial(az + k * GOLDEN + (1 if int(step * 10) % 2 else -1) * .95)
            direction = (f * .68 + side * .52 + UP * (.14 + .28 * t)).normalized()
            tree.shoot(p.lerp(end, step), direction * max(.16, reach * .38),
                       (.44 + .52 * (1.0 - t)) * rng.uniform(.86, 1.14), 'bough', p - UP * .3)

    # Crisp tufted spire leader (last 28 shoots guaranteed drawn on both hero & full tiers!)
    for k in range(28):
        f_sp = k / 27
        t = .86 + .138 * f_sp
        p = leader_at(h * t)
        out_s = radial(k * GOLDEN)
        d = (out_s * (.68 - .46 * f_sp) + UP * (.74 + .45 * f_sp)).normalized()
        tree.shoot(p + out_s * (.08 * (1.0 - f_sp)), d * (.26 - .14 * f_sp),
                   (.56 - .28 * f_sp) * rng.uniform(.88, 1.12), 'spire', axis[-1] - UP * 1.4)


def resampled(path, radii, step):
    """A stem's path at rings `step` metres apart, its radii carried along, so the bark's marks can be drawn on it."""
    lengths = [0.0]
    for p, q in zip(path, path[1:]): lengths.append(lengths[-1] + (q - p).length)
    n = max(len(path) - 1, math.ceil(lengths[-1] / step))
    out, rad = [], []
    for k in range(n + 1):
        s = lengths[-1] * k / n
        i = max(0, min(len(path) - 2, next((j for j in range(len(lengths) - 1) if lengths[j + 1] >= s), len(path) - 2)))
        t = 0 if lengths[i + 1] == lengths[i] else (s - lengths[i]) / (lengths[i + 1] - lengths[i])
        out.append(path[i].lerp(path[i + 1], t)); rad.append(radii[i] + (radii[i + 1] - radii[i]) * t)
    return out, rad


def birch_bark(q, d, radius, h, junctions, rng):
    """A silver birch's bark tone at a vertex (references 1, 2 & 3): luminous chalky silver-white bark;
    a compact, crisp dark-charcoal fissured foot rising in tight vertical bark plates; narrow horizontal
    dark crack bands low on the bole; and crisp dark triangular branch-collar chevrons right below every
    major ascending white limb. barkSurface draws the rugged Bark004 plates wherever this colour is dark."""
    th = math.atan2(d.z, d.x)
    n = .95 + .09 * rng.random()
    # Rich charcoal foot (keeps Bark004 relief legible instead of crushing to pitch black) & luminous white upper bark
    dark, white = (.095 * n, .092 * n, .088 * n), .94 * n
    # Tight vertical fissure ridges on the dark base (smooth organic gnarling without single-vertex spikes)
    top = h * BIRCH_FOOT * max(.68, min(1.12, .93 + .11 * math.sin(3 * th + 1.1) + .065 * math.sin(7 * th + .4)
                                        + .04 * (rng.random() - .5)))
    if q.y < top:
        if q.y > top * .62 and rng.random() < .05:
            return (white * .90, white * .89, white * .86)
        return dark
    # Narrow crisp dark horizontal peel/lenticel bands on the lower-mid white bole (15 cm rings)
    ring = round(q.y / .16)
    band = random.Random(ring * 7919 + 29)
    if radius > .055 and band.random() < .11 * max(0.0, 1.0 - (q.y - top) / (.36 * h)):
        start, span = band.uniform(0, math.tau), band.uniform(.16, .34) * math.tau
        if (th - start) % math.tau < span:
            return dark
    tone = white
    if radius > .042:
        for j, b in junctions:
            below = j.y - q.y
            flat = Vector((q.x - j.x, 0, q.z - j.z))
            # Crisp dark triangular/chevron branch-collar scar directly underneath each white branch fork (refs 2 & 3)
            if -.02 < below < .24 and flat.length < radius * 2.3:
                side = Vector((d.x, 0, d.z))
                side = side.normalized() if side.length > 1e-4 else side
                # Wider just below the branch, tapering to a point downward like a birch chevron
                chevron = .78 - .14 * max(0.0, 1.0 - max(0.0, below) / .22)
                if side.dot(b) > chevron:
                    tone *= .09 + .91 * min(1.0, abs(below - .07) / .16)
    return (tone, tone * .992, tone * .965)


def bake_tree(tree,key,h,r,seed,tier,limit):
    hero=tier=='hero'
    wood=Wood()
    noise=random.Random(seed+716)
    birch=key=='björk'
    if birch:
        # where each branch leaves its stem, and which way it goes: the bark's black diamonds hang under them
        bark_rng=random.Random(seed+733)
        junctions=[]
        for path,radii,fine,coarse,small in tree.wood[1:]:
            if len(path)>1 and radii[0]>.014:
                b=Vector((path[1].x-path[0].x,0,path[1].z-path[0].z))
                if b.length>1e-4: junctions.append((path[0],b.normalized()))
    for stem,(path,radii,fine,coarse,small) in enumerate(tree.wood):
        if not hero:
            if small: continue
            keep=list(range(0,len(path)-1,2))+[len(path)-1]
            path,radii=[path[i] for i in keep],[radii[i] for i in keep]
        if birch and radii[0]>.07:
            # Fine rings on the lower bole (0.18 m hero on single continuous stem, 0.15 m on twin bole) so foot & scars stay crisp
            if stem == 0 and path[-1].y > h * .5:
                # Continuous single stem: dense rings only in lower 2.8 m (foot & clear bole), leaner above to save leaf tris!
                low_pts, low_rad, hi_pts, hi_rad = [], [], [], []
                split_y = h * .22
                for idx_p, (pt, rd) in enumerate(zip(path, radii)):
                    if pt.y <= split_y:
                        low_pts.append(pt); low_rad.append(rd)
                    else:
                        if not hi_pts and low_pts:
                            # Exact split point interpolated at split_y
                            p0, p1 = low_pts[-1], pt
                            r0, r1 = low_rad[-1], rd
                            f_sp = (split_y - p0.y) / max(1e-5, p1.y - p0.y)
                            pm = p0.lerp(p1, f_sp); rm = r0 + (r1 - r0) * f_sp
                            low_pts.append(pm); low_rad.append(rm)
                            hi_pts.append(pm); hi_rad.append(rm)
                        hi_pts.append(pt); hi_rad.append(rd)
                if len(low_pts) >= 2 and len(hi_pts) >= 2:
                    lp, lr = resampled(low_pts, low_rad, .18 if hero else .48)
                    hp, hr = resampled(hi_pts, hi_rad, .52 if hero else 1.25)
                    path, radii = lp + hp[1:], lr + hr[1:]
                else:
                    path, radii = resampled(path, radii, .35 if hero else .85)
            else:
                step = (.16 if hero else .45) if stem==0 else (.52 if hero else 1.15)
                path,radii=resampled(path,radii,step)
        first = len(wood.P)
        sides = fine if hero else coarse
        wood.tube(path,radii,sides,BARK[key],h,noise)
        if birch:
            # Fix bark UV aspect on birch: Wood.tube computed `rounds` from the flared root radii[0], compressing U
            # by ~2.3x and stretching horizontal birch lenticels vertically. Use the representative mid-segment radius
            # and slightly tighter V so horizontal lenticels wrap cleanly and crisply around the trunk (refs 2 & 3).
            rounds_orig = max(1, round(2 * math.pi * radii[0] / .6))
            ref_idx = len(radii) // 6 if (stem == 0 and path[-1].y > h * .5) else len(radii) // 3
            r_mid = radii[min(len(radii) - 1, max(1, ref_idx))]
            rounds_new = max(1, round(2 * math.pi * r_mid / .6))
            u_scale = rounds_new / rounds_orig
            v_scale = 1.25 if radii[0] > .06 else 1.0
            for index in range(first, len(wood.P)):
                u_old, v_old = wood.U[index]
                wood.U[index] = (u_old * u_scale, v_old * v_scale)
                # Subtle organic 4-lobe root buttress modulation at the very bottom of the bole
                if stem == 0 and wood.P[index].y < .55:
                    q_p = wood.P[index]
                    f_root = max(0.0, 1.0 - max(0.0, q_p.y) / .55) ** 2
                    th_r = math.atan2(wood.N[index].z, wood.N[index].x)
                    lobe = 1.0 + .08 * math.sin(4 * th_r + seed) * f_root
                    wood.P[index] = Vector((q_p.x * lobe, q_p.y, q_p.z * lobe))
                radius = radii[(index-first)//(sides+1)]
                wood.C[index] = birch_bark(wood.P[index],wood.N[index],radius,h,junctions,bark_rng)
                # Primary limbs stay luminous white well into the crown (down to 3.6 cm), transitioning to crisp dark twigs
                young = max(0,min(1,(.036-radius)/.020))
                wood.C[index] = tuple(c*(1-young)+young*d for c,d in zip(wood.C[index],(.14,.095,.065)))
        else:
            # Fix Wood.tube root-flare UV stretch on spruce, oak & alder: wrap using representative mid-bole radius
            rounds_orig = max(1, round(2 * math.pi * radii[0] / .6))
            r_mid = radii[min(len(radii) - 1, max(1, len(radii) // 4))]
            rounds_new = max(1, round(2 * math.pi * r_mid / .6))
            u_scale = rounds_new / rounds_orig
            v_scale = 1.0
            for index in range(first, len(wood.P)):
                u_old, v_old = wood.U[index]
                wood.U[index] = (u_old * u_scale, v_old * v_scale)
                q_p = wood.P[index]
                # Organic root buttress lobes at ground line
                if stem == 0 and q_p.y < .78:
                    f_root = max(0.0, 1.0 - max(0.0, q_p.y) / .78) ** 2
                    th_r = math.atan2(wood.N[index].z, wood.N[index].x)
                    lobe = 1.0 + (.11 if key == 'ek' else .09) * math.sin(4 * th_r + seed) * f_root
                    wood.P[index] = Vector((q_p.x * lobe, q_p.y, q_p.z * lobe))
                if key == 'gran':
                    # Authentic Picea abies reddish-brown flaking bark (legible warm cinnamon-brown scales in shade)
                    n_c = .90 + .18 * noise.random()
                    up = min(1.0, max(0.0, q_p.y / h))
                    wood.C[index] = ((.145 + .032 * up) * n_c, (.102 + .020 * up) * n_c, (.076 + .012 * up) * n_c)
                elif key == 'ek':
                    # Rich weathered grey-brown pasture oak bark (no synthetic vertex stripe; PBR map supplies deep furrows)
                    n_c = .90 + .18 * noise.random()
                    radius_i = radii[(index - first) // (sides + 1)]
                    shade_u = .82 + .18 * max(0.0, min(1.0, wood.N[index].y * .5 + .5))
                    young = max(0.0, min(1.0, (.08 - radius_i) / .06))
                    wood.C[index] = ((.135 - .025 * young) * n_c * shade_u,
                                     (.122 - .024 * young) * n_c * shade_u,
                                     (.104 - .024 * young) * n_c * shade_u)
                elif key == 'al':
                    # Mature dark weathered grey-brown black alder bark
                    n_c = .90 + .18 * noise.random()
                    shade_u = .84 + .16 * max(0.0, min(1.0, wood.N[index].y * .5 + .5))
                    wood.C[index] = (.122 * n_c * shade_u, .114 * n_c * shade_u, .102 * n_c * shade_u)
    trunk_part=dict(P=wood.P,N=wood.N,U=wood.U,I=wood.I,C=wood.C)
    budget=(limit-len(wood.I)//3)//2
    count=budget
    if count<240: raise ValueError(f'{key}/{tier} wood leaves only {count} sprigs')
    crown=dict(P=[],N=[],U=[],I=[])
    rng=random.Random(seed+893)
    population=tree.shoots.copy()
    rng.shuffle(population)
    if birch:
        # Ensure the graceful apical spire shoots are always drawn even on the leaner phone tier
        spires = [s for s in population if s[3] == 'spire']
        rest = [s for s in population if s[3] != 'spire']
        population = spires + rest
    elif key == 'gran':
        # Ensure the crisp spruce spire leader is always drawn on both hero and phone tiers
        spires = [s for s in population if s[3] == 'spire']
        rest = [s for s in population if s[3] != 'spire']
        population = spires + rest
    # A card carries one complete published sprig, rooted at its stem. Far
    # tier cards occupy more area so the branch silhouette holds at the swap.
    size=r*{'björk':BIRCH_CARD[0],'ek':7.5,'al':9.6,'gran':10.8}[key]/math.sqrt(budget)
    for i in range(count):
        rec = population[i%len(population)]
        foot,shoot,vigor,lie = rec[:4]
        bough = rec[4] if len(rec) > 4 else None
        pass_n = i // max(1, len(population))
        a=shoot.normalized()
        around=a.cross(UP)
        if around.length<.02: around=radial(i*GOLDEN)
        around.normalize()
        j=rng.uniform(-1,1)
        direction=(a+around*j*(.34 if key=='gran' else .75 if birch else .58)+UP*rng.uniform(-.11,.18)).normalized()
        if birch:
            horiz = Vector((direction.x, 0, direction.z))
            if horiz.length < .05: horiz = radial(i * GOLDEN)
            horiz.normalize()
            if lie == 'arch':
                # Tumbled drooping-arched bough plumes (cells 0-1): steep natural 45-68 deg drape (NO flat roof shingles!)
                direction = (horiz * .56 - UP * rng.uniform(.66, .88)).normalized()
            elif lie == 'asc':
                # Reference 2 ascending-tiered silver birch: lively feathery outward-and-upward clusters
                direction = (horiz * .80 + UP * rng.uniform(-.12, .44)).normalized()
            elif lie == 'core':
                direction = (horiz * .64 - UP * rng.uniform(.46, .74)).normalized()
            elif lie == 'spire':
                # Softly nodding apical weeping crown (reference 1): arches gently over & down (NO vertical spike!)
                direction = (horiz * .54 - UP * rng.uniform(.62, .84)).normalized()
            else:
                # Cascading weeping outer trails (cells 2-3): hang gracefully outward-and-downward
                slant = BIRCH_SLANT[0 if hero else 1] * rng.uniform(.74, 1.20)
                direction = (horiz * slant - UP * .90).normalized()
        elif key == 'gran' and lie == 'drape':
            # Hanging spruce drapery curtains (cells 2-3) drape gracefully down & slightly outward
            horiz = Vector((direction.x, 0, direction.z))
            if horiz.length < .05: horiz = radial(i * GOLDEN)
            horiz.normalize()
            direction = (horiz * rng.uniform(.26, .46) - UP * .90).normalized()
        offset=rng.uniform(.09,.92)
        anchor=foot+shoot*offset
        if pass_n > 0:
            # Spread repeated cards at the same shoot gently in 3D so overlapping plumes feel lush and volumetric
            anchor = anchor + radial(i * GOLDEN + pass_n * 2.1) * (size * .14) + UP * rng.uniform(-.12, .14)
        roll=rng.uniform(-.95,.95)
        if key=='gran':
            cross_az = math.atan2(anchor.z, anchor.x) + pass_n * 1.25 + rng.uniform(-.62, .62)
            if lie == 'drape':
                # Cross-pair hanging drapery curtains so they read full 3D from every angle and never vanish edge-on
                surface = (radial(cross_az) * .88 + UP * rng.uniform(.18, .44)).normalized()
            elif lie == 'spire':
                surface = (radial(cross_az) * .82 + UP * rng.uniform(.34, .64)).normalized()
            else:
                # Sweeping bough plumes: rich 3D rolled conifer cushion orientation (varied pitch & roll, never flat plates)
                surface = (UP * rng.uniform(.56, .88) + around * (roll * .82) + radial(cross_az) * .30).normalized()
        elif birch:
            cross_az = math.atan2(anchor.z, anchor.x) + pass_n * 1.28 + rng.uniform(-.68, .68)
            if lie == 'arch':
                # Varied 3D tumbled facing around the steep drape axis — lush depth & solid 62-deg shadows WITHOUT flat shelves!
                surface = (radial(cross_az) * .78 + UP * rng.uniform(.32, .68)).normalized()
            elif lie == 'asc':
                # Lively airy 3D leaf cluster orientations on ascending Form 2
                surface = (UP * rng.uniform(.30, .75) + radial(cross_az) * .72).normalized()
            elif lie == 'core':
                surface = (radial(cross_az) * .80 + UP * rng.uniform(.28, .64)).normalized()
            elif lie == 'spire':
                surface = (radial(cross_az) * .82 + UP * rng.uniform(.34, .62)).normalized()
            else:
                # Cross-pair weeping trails around the fall axis (~60-115 deg between repeats) so every weeping cascade
                # reads as a full 3D tassel from every viewing angle and never vanishes edge-on
                surface = (radial(cross_az) * .88 + UP * rng.uniform(.22, .48)).normalized()
        else:
            # Oak & alder billowing 3D leaf dome puffs: orient face outward from each bough dome with organic
            # cross-tumbling so leaves read lush and full from every angle with ZERO razor-thin edge-on slices!
            dome_out = (anchor - bough).normalized() if (bough is not None and (anchor - bough).length > .08) else radial(math.atan2(anchor.z, anchor.x))
            cross_az = math.atan2(dome_out.z, dome_out.x) + pass_n * 1.18 + rng.uniform(-.68, .68)
            surface = (dome_out * .54 + UP * rng.uniform(.28, .72) + radial(cross_az) * .56).normalized()
        across=direction.cross(surface)
        if across.length<.02: across=around
        across.normalize()
        face=across.cross(direction).normalized()
        if birch:
            if lie == 'arch':
                diameter = size * vigor * rng.uniform(.72, 1.02)
                aspect = (BIRCH_CARD[1] * 1.06) * rng.uniform(.86, 1.14)
            elif lie == 'asc':
                diameter = size * vigor * rng.uniform(.74, 1.04)
                aspect = (BIRCH_CARD[1] * 1.12) * rng.uniform(.86, 1.14)
            elif lie == 'core':
                diameter = size * vigor * rng.uniform(.64, .92)
                aspect = (BIRCH_CARD[1] * 1.04) * rng.uniform(.88, 1.12)
            elif lie == 'spire':
                diameter = size * vigor * rng.uniform(.58, .86)
                aspect = BIRCH_CARD[1] * rng.uniform(.86, 1.12)
            else:
                diameter = size * vigor * rng.uniform(.86, 1.24)
                aspect = (BIRCH_CARD[1] * .94) * rng.uniform(.84, 1.12)
            # Ragged, natural undulating weeping hem (well above a golfer's head, never a flat horizontal shelf)
            az_a = math.atan2(anchor.z, anchor.x)
            hem_y = h * (BIRCH_HEM + .040 * math.sin(3 * az_a + seed) + .026 * math.cos(5 * az_a + 1.4))
            drop = max(-direction.y * .88, .05)
            diameter = max(size * .32, min(diameter, (anchor.y - hem_y) / drop))
        elif key == 'gran':
            if lie == 'drape':
                diameter = size * vigor * rng.uniform(.82, 1.16)
                aspect = .78 * rng.uniform(.86, 1.12)
            elif lie == 'spire':
                diameter = size * vigor * rng.uniform(.66, .96)
                aspect = .82 * rng.uniform(.86, 1.12)
            else:
                diameter = size * vigor * rng.uniform(.84, 1.20)
                aspect = .90 * rng.uniform(.84, 1.14)
        else:
            diameter=size*vigor*rng.uniform(.80,1.20)
            aspect=({'björk':BIRCH_CARD[1],'gran':.79,'al':.92,'ek':.94}[key])*rng.uniform(.84,1.14)
        if key=='gran' and anchor.y<diameter*1.75:
            # Needled fans & curtains drape until there is insufficient room, then turn
            # sideways and taper individually so no spruce needle ever dips below ground.
            floor=h*(.012+.010*(.5+.5*math.sin(anchor.x*.83+anchor.z*.61)))
            room=max(.04,anchor.y-floor)
            free=min(1,room/max(.22,diameter*1.32))
            if direction.y<0: direction.y*=free
            direction.normalize()
            flat=direction.cross(UP)
            if flat.length>.02:
                flat.normalize()
                if flat.dot(across)<0: flat.negate()
                across=flat.lerp(across,free).normalized()
            face=across.cross(direction).normalized()
            downward=abs(across.y)*aspect*.5 + max(-direction.y*.88,direction.y*.12)
            if downward>0: diameter=min(diameter,room/downward)
        outer=Vector((anchor.x,(anchor.y-h*.54)*r/h*2.1,anchor.z)).normalized()
        if birch:
            # Cells 0-1: lush arched plumes for bough shoulders & core; Cells 2-3: lacy weeping strands for outer cascades
            if lie in ('arch', 'asc', 'core'):
                cell = rng.randrange(2)
            elif lie == 'weep':
                cell = 2 + rng.randrange(2)
            else:
                cell = rng.randrange(4)
        elif key == 'gran':
            # Cells 0-1: sweeping 3D conifer bough plumes & spire; Cells 2-3: pendulous spruce drapery curtains
            cell = (2 + rng.randrange(2)) if lie == 'drape' else rng.randrange(2)
        else:
            cell=rng.randrange(4)
        flip=rng.random()<.5
        first=len(crown['P'])
        twist = rng.uniform(-.12,.12) if key in ('ek', 'al') else (rng.uniform(-.10,.10) if (birch or key=='gran') else 0)
        for u,v in ((0,0),(1,0),(1,1),(0,1)):
            vertex=anchor+across*((u-.5)*aspect*diameter)+direction*((v-.12)*diameter)
            if twist: vertex+=face*(twist*(2*u-1)*v*diameter)
            if key == 'gran' and vertex.y < .02:
                vertex = Vector((vertex.x, .02, vertex.z))
            if bough is not None:
                # Blend whole-crown volume with per-bough dome sculpting so every limb lobe catches crisp
                # sunlit highlights on its upper-outer cheek and falls into deep rich shade underneath
                b_dir = vertex - bough
                b_dir = b_dir.normalized() if b_dir.length > .05 else outer
                crown['P'].append(vertex)
                if birch:
                    crown['N'].append((outer * .42 + b_dir * .36 + face * .22 + UP * .06).normalized())
                else:
                    crown['N'].append((outer * .40 + b_dir * .40 + face * .20 + UP * .06).normalized())
            else:
                local=(across*((u-.5)*.95)+direction*((v-.5)*.51)+outer*.74).normalized()
                crown['P'].append(vertex)
                crown['N'].append((outer*.45+local*.34+face*.24+UP*.08).normalized())
            crown['U'].append(((cell%2+.02+.96*(1-u if flip else u))*.5,
                               (cell//2+.98-.96*v)*.5))
        crown['I'].extend(first+j for j in (0,1,2,0,2,3))
    fit((trunk_part,crown),h,r)
    # Wind every bark triangle about its authored radial normals. This also
    # handles the tight elbow where a silver birch's twig turns downwards.
    for i in range(0,len(wood.I),3):
        a,b,c=trunk_part['I'][i:i+3]
        p=trunk_part['P']
        face=(p[b]-p[a]).cross(p[c]-p[a])
        n=trunk_part['N']
        if face.dot(n[a]+n[b]+n[c])<0:
            trunk_part['I'][i+1],trunk_part['I'][i+2]=c,b
    light_canopy(crown)
    return dict(key=key,tier=tier,trunk=trunk_part,crown=crown)


def build(out):
    out.mkdir(parents=True,exist_ok=True)
    scene=bpy.data.scenes.new('Banvy woodland specimens')
    catalog=json.loads(Path('apps/golf/public/models/trees/realistic-v2.json').read_text(encoding='utf-8'))
    for row,item in enumerate(catalog['species']):
        key=item['key']
        if key not in BARK: continue
        for form,spec in enumerate(item['variants']):
            seed,h,r=spec['seed'],spec['templateHeight'],spec['templateRadius']
            rng=random.Random(seed+4118)
            az=rng.uniform(0,math.tau)
            tree=Branches()
            if key=='ek': oak(tree,h,r,form,rng,az)
            elif key=='gran': spruce(tree,h,r,form,rng,az)
            elif key=='björk': weeping_birch(tree,h,r,form,rng,az)
            elif key=='al': alder(tree,h,r,form,rng,az)
            else: upright_broadleaf(tree,key,h,r,form,rng,az)
            for level,tier in enumerate(('hero','full')):
                model=bake_tree(tree,key,h,r,seed,tier,BIRCH_TRIS[level] if key=='björk' else spec['tiers'][tier]['tris'])
                preview(scene,model,row*26,form*56+level*28)
                data={}
                for label in ('trunk','crown'):
                    obj=model[label]
                    data[label] = dict(position=flat(obj['P'],3),normal=flat(obj['N'],3),
                                       uv=flat(obj['U'],2),index=obj['I'])
                    if label=='trunk': data[label]['color']=flat(obj['C'],3)
                (out/f'{key}-{form}-{tier}.json').write_text(json.dumps(data,separators=(',',':')),encoding='utf-8')
                print(key,form,tier,len(model['trunk']['I'])//3,len(model['crown']['I'])//3,flush=True)


if __name__=='__main__':
    build(Path(sys.argv[sys.argv.index('--')+1]))
