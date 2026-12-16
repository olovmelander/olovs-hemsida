"""Blender models for the inland Scots pines (Pinus sylvestris).

Run from the repository root:
  blender -b --factory-startup -P tools/blender-tree-study/realistic/scots_pine.py -- <work>
  blender -b --factory-startup -P tools/blender-tree-study/realistic/martall_sprigs.py -- <work> inland
  node tools/blender-tree-study/realistic/pack_scots_pine.mjs <work>

Metres, original variant seeds, all six faces of the crown envelope, and the root
anchor come from the shipped catalogue; Hero & Full triangle budgets use the
upgraded smooth-detail budgets (11,400 / 2,880 within 12,000 / 3,000 ceilings).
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
from realistic_trees import Wood, flat, preview

ROOT = Path('apps/golf/public/models/trees')
UP = Vector((0, 1, 0))
GOLDEN = math.pi * (3 - math.sqrt(5))
PINE_BUDGETS = {'hero': 11400, 'full': 2880}

# Each old branch has grown towards its own patch of open sky. Heading
# around the bole in degrees, reach relative to the envelope, net rise as
# a share of height, and lateral sweep as a share of reach. Each form
# keeps one low, long arm and a window above it. The upper leaders keep
# their original random stream, shared by both tiers.
LOW_BOUGHS = (
    # Tall umbrella. One short, steep arm nearly rejoins the first fork.
    ((0, .79, .005, -.08), (143, .64, .074, .11), (261, .51, .117, -.13),
     (74, .74, .025, .04), (199, .59, .079, -.08)),
    # A forest edge. A long horizontal arm with a pair of shorter ones
    # behind it. The next long arm comes out higher on the shaded side.
    ((0, .79, -.002, .11), (152, .63, .084, -.12), (259, .62, .086, .08),
     (52, .69, .043, -.10), (209, .77, .026, .13), (309, .55, .082, -.10)),
    # Broad old pine. Two spreading boughs and one reaching back up.
    ((0, .86, -.008, -.12), (109, .56, .059, .16), (219, .81, .018, -.09),
     (292, .58, .108, .08), (154, .69, .046, -.12)),
)


def along(path, t):
    at = min(1, max(0, t)) * (len(path) - 1)
    index = min(int(at), len(path) - 2)
    return path[index].lerp(path[index + 1], at - index)


def radial(angle):
    return Vector((math.cos(angle), 0, math.sin(angle)))


def smooth_curve(ctrl, n_out):
    """Uniformly sampled Catmull-Rom spline through control points — eliminates polygonal elbows."""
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


def collar_radii(base_r, tip_r, n, power=.82, collar=.38):
    out = []
    for k in range(n):
        t = k / max(1, n - 1)
        flare = 1.0 + collar * (max(0.0, 1.0 - t / .18) ** 2.2)
        r = (tip_r + (base_r - tip_r) * ((1.0 - t) ** power)) * flare
        out.append(max(tip_r, r))
    return out


def smooth_wood_normals(P, I, N_hint):
    """Welded, area-weighted smooth surface normals across root flutes, collars, and seams."""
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
    for t in range(0, len(I), 3):
        a, b, c = I[t], I[t + 1], I[t + 2]
        if (P[b] - P[a]).cross(P[c] - P[a]).dot(out_N[a] + out_N[b] + out_N[c]) < 0:
            I[t + 1], I[t + 2] = c, b
    return out_N


class Skeleton:
    def __init__(self):
        self.stems = []

    def tube(self, path, radii, sides, kind='trunk', *unused):
        self.stems.append((path, radii, sides, kind))


def _smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / max(1e-6, b - a)))
    return t * t * (3.0 - 2.0 * t)


def _pine_bark_colour(kind, q, h, th, seed):
    """Smooth spatial Scots pine (Pinus sylvestris) bark colour — zero per-vertex Gouraud triangle noise!
    Dark fissured grey-brown lower plates transitioning smoothly into glowing papery copper-terracotta upper wood."""
    n = (.96 + .045 * math.sin(q.y * 1.6 + th * 2.0 + seed * .11)
         + .032 * math.cos(q.y * 3.5 - th * 3.0 + seed * .07))
    if kind == 'dead':
        return (.195 * n, .186 * n, .174 * n)
    up = min(1.0, max(0.0, q.y / max(1.0, h)))
    lo_grey = (.105, .088, .074)
    lo_plate = (.148, .118, .094)
    flame = (.33, .162, .084)
    twig = (.19, .125, .082)
    if kind in ('trunk', 'leader'):
        t = _smoothstep(.28, .55, up)
        mottle = .5 + .5 * math.sin(th * 3.0 + q.y * 2.2) * math.sin(q.y * 1.2 + th)
        lo = tuple(lo_grey[i] + (lo_plate[i] - lo_grey[i]) * mottle for i in range(3))
        base = tuple(lo[i] + (flame[i] - lo[i]) * t for i in range(3))
    elif kind == 'limb':
        t = .38 + .62 * _smoothstep(.30, .54, up)
        base = tuple(lo_plate[i] + (flame[i] - lo_plate[i]) * t for i in range(3))
    else:
        base = tuple(flame[i] * .52 + twig[i] * .48 for i in range(3))
    return tuple(c * n for c in base)


def inland_skeleton(skeleton, h, r, rng, variant):
    """Three graceful, organic Swedish inland Scots pine (Pinus sylvestris) growth forms:
    - Variant 0: Stately fairway umbrella pine — gently S-curved tall bole dividing into 2 crooked
      copper-terracotta co-leaders (~56% h) with distinct horizontal cloud tiers & sunlit air gaps.
    - Variant 1: Picturesque forest-edge pine — expressive S-sweep, sweeping low crooked bough,
      and terraced asymmetric needle cushions revealing glowing orange limbs.
    - Variant 2: Broad ancient veteran pine — stouter fluted trunk dividing (~45% h) into 3 wide
      sinuous orange co-leaders, flat-domed layered canopy, and curved silver deadwood snags."""
    phase = rng.uniform(0, math.tau)
    lean_d = radial(phase + 1.0)
    sway_d = radial(phase + 2.55)
    trunk_radius = h * (.0188, .0202, .0225)[variant]
    split_h = (.56, .52, .45)[variant]
    lean_amp = r * (.13, .22, .16)[variant]
    sway_amp = r * (.068, .095, .076)[variant]

    # Silky 26-ring S-curved lower-to-mid bole (NEVER a rigid straight telegraph pole!)
    trunk_path, trunk_rads = [], []
    n_bole = 20
    for j in range(n_bole + 1):
        t = j / n_bole
        y = -.12 + (h * split_h + .12) * t
        # Graceful compound Nordic pine sweep: subtle lean + expressive S-bend
        s_bend = sway_d * (sway_amp * math.sin(t * math.pi * 1.45 + variant * .8) * (t ** .75))
        l_bend = lean_d * (lean_amp * (t ** 1.28) - lean_amp * .22 * math.sin(t * math.pi))
        p = UP * y + l_bend + s_bend
        trunk_path.append(p)
        flare = 1.0 + .64 * max(0.0, 1.0 - max(0.0, y) / 1.50) ** 2.3
        trunk_rads.append(trunk_radius * (1.0 - .32 * (t ** .88)) * flare)
    skeleton.tube(trunk_path, trunk_rads, 14, 'trunk')

    # Seamless fork into 2-3 crooked ascending copper-terracotta co-leaders
    n_leaders = (2, 2, 3)[variant]
    top_r = trunk_rads[-1]
    bole_tan = (trunk_path[-1] - trunk_path[-2]).normalized()
    leaders = []
    for li in range(n_leaders):
        la = phase + li * (math.tau / n_leaders) + rng.uniform(-.32, .32)
        ld, ls = radial(la), radial(la + math.pi / 2)
        foot = trunk_path[-1] if li == 0 else along(trunk_path, .86)
        summit_y = h * ((.96, .95, .94)[variant] if li == 0 else rng.uniform(.83, .90))
        reach_l = r * ((.18, .25, .30)[variant] if li == 0 else rng.uniform(.35, .52))
        r0_l = top_r * (.94 if li == 0 else .68)

        c1 = foot + (bole_tan * (.62 if li == 0 else .38) + (ld * .5 + UP * .85).normalized() * (.38 if li == 0 else .62)).normalized() * ((summit_y - foot.y) * .26)
        c2 = foot + UP * ((summit_y - foot.y) * .56) + ld * (reach_l * .64) + ls * (reach_l * .24 * (1 if li % 2 == 0 else -1))
        c3 = foot + UP * ((summit_y - foot.y) * .82) + ld * (reach_l * .92) - ls * (reach_l * .18 * (1 if li % 2 == 0 else -1))
        c4 = foot + UP * (summit_y - foot.y) + ld * reach_l
        l_pts = smooth_curve([foot, c1, c2, c3, c4], 12)
        l_rads = collar_radii(r0_l, max(.018, r0_l * .14), 12, power=.80, collar=(.12 if li == 0 else .38))
        skeleton.tube(l_pts, l_rads, 9 if li == 0 else 8, 'leader')
        leaders.append((l_pts, l_rads, la))

    pads = []
    n_low = len(LOW_BOUGHS[variant])
    for i, (heading, length, lift, bend) in enumerate(LOW_BOUGHS[variant]):
        frac = (i + rng.uniform(.14, .86)) / n_low
        az = phase + math.radians(heading) + rng.uniform(-.16, .16)
        d, side = radial(az), radial(az + math.pi / 2)
        u_b = .58 + .38 * frac
        origin = along(trunk_path, u_b)
        btan = (along(trunk_path, min(1.0, u_b + .03)) - along(trunk_path, max(0.0, u_b - .03))).normalized()
        reach = r * length * rng.uniform(.95, 1.05)
        rise = h * (lift + rng.uniform(-.012, .012))
        tip = origin + d * reach + UP * rise
        # A single shallow bow. Heavy arms settle under their own weight,
        # short ones rise into the gap instead of repeating the same arch.
        sway = bend + rng.uniform(-.025, .025)
        weight = length * length * rng.uniform(.09, .16)
        upturn = rng.uniform(.012, .045)
        k1 = origin.lerp(tip, .22) + (btan * (.11 - .10 * length) + side * (sway * .35)) * reach
        k2 = origin.lerp(tip, .56) + (side * sway - UP * weight) * reach
        k3 = origin.lerp(tip, .82) + (side * (sway * .63) - UP * (.6 * weight + upturn)) * reach
        limb = smooth_curve([origin, k1, k2, k3, tip], 11)
        br = trunk_radius * (.24 + .30 * length - .065 * frac) * rng.uniform(.88, 1.12)
        skeleton.tube(limb, collar_radii(br, max(.014, br * .12), 11, collar=.40), 6, 'limb')

        for j in range(3):
            w = .48 + .46 * (j + rng.uniform(.15, .85)) / 3
            st = along(limb, w)
            b_az = az + (-1 if j % 2 else 1) * rng.uniform(.48, 1.08)
            bd = radial(b_az)
            span = reach * rng.uniform(.28, .44) * (1.0 - .26 * w)
            end = st + bd * span + UP * (span * rng.uniform(.08, .24))
            # leaves the bough along the bough, then turns to its own heading: a fork, never an elbow
            lead = (along(limb, min(1.0, w + .06)) - along(limb, max(0.0, w - .06))).normalized()
            sub = smooth_curve([st, st + (lead * .62 + bd * .38) * (span * .30), st.lerp(end, .64) - UP * (span * .04), end], 6)
            br2 = br * (1.0 - .45 * w) * .54
            skeleton.tube(sub, collar_radii(br2, .011, 6, collar=.32), 4, 'branch')
            pads.append((end + UP * .16, bd, radial(b_az + math.pi / 2), span * .90 + r * .105, .54))
        pads.append((tip + UP * .18, d, side, reach * .27 + r * .115, .58))

    # 2. Terraced upper umbrella boughs off each co-leader — thinner pad_thick (.48-.56) keeps sky windows open!
    for li, (l_pts, l_rads, la) in enumerate(leaders):
        n_arm = 5 if li == 0 else 4
        for i in range(n_arm):
            u = .22 + .74 * (i + rng.uniform(.12, .88)) / n_arm
            origin = along(l_pts, u)
            ltan = (along(l_pts, min(1.0, u + .04)) - along(l_pts, max(0.0, u - .04))).normalized()
            az = la + i * GOLDEN + rng.uniform(-.36, .36)
            d, side = radial(az), radial(az + math.pi / 2)
            reach = r * (.68 - .36 * u) * rng.uniform(.82, 1.15)
            rise = h * (.03 + .05 * (1.0 - u)) * rng.uniform(.6, 1.2)
            tip = origin + d * reach + UP * rise
            init_d = (ltan * .28 + (d * .90 + UP * .25).normalized() * .72).normalized()
            limb = smooth_curve([
                origin,
                origin + init_d * (reach * .26),
                origin.lerp(tip, .62) - UP * (reach * rng.uniform(.02, .07)) + side * (reach * rng.uniform(-.06, .06)),
                tip,
            ], 10)
            br = l_rads[min(len(l_rads) - 1, int(u * (len(l_rads) - 1)))] * .58 * rng.uniform(.86, 1.14)
            skeleton.tube(limb, collar_radii(br, max(.012, br * .12), 10, collar=.36), 7, 'limb')
            for j in range(2):
                w = .46 + .46 * (j + rng.uniform(.15, .85)) / 2
                st = along(limb, w)
                b_az = az + (-1 if j % 2 else 1) * rng.uniform(.48, 1.05)
                bd = radial(b_az)
                span = reach * rng.uniform(.32, .48) * (1.0 - .24 * w)
                end = st + bd * span + UP * (span * rng.uniform(.08, .24))
                lead = (along(limb, min(1.0, w + .06)) - along(limb, max(0.0, w - .06))).normalized()
                sub = smooth_curve([st, st + (lead * .62 + bd * .38) * (span * .30), st.lerp(end, .64) - UP * (span * .04), end], 6)
                br2 = br * (1.0 - .40 * w) * .50
                skeleton.tube(sub, collar_radii(br2, .010, 6, collar=.30), 5, 'branch')
                pads.append((end + UP * .15, bd, radial(b_az + math.pi / 2), span * .90 + r * .092, .54))
            pads.append((tip + UP * .18, d, side, reach * .27 + r * .105, .58))

        top_dir = (l_pts[-1] - l_pts[-2]).normalized()
        top_h = Vector((top_dir.x, 0, top_dir.z))
        top_h = top_h.normalized() if top_h.length > .05 else radial(la)
        pads.append((l_pts[-1] + UP * .22, top_h, radial(la + math.pi / 2), r * .23, .58))

    # 3. Curved, gnarled weathered silver-grey dead snags along the upper-mid clear bole
    for i in range(6 + variant):
        u_s = .34 + .42 * ((i + rng.uniform(.15, .85)) / (6 + variant))
        start = along(trunk_path, u_s)
        sa = phase + i * GOLDEN * 1.4
        sd, ss = radial(sa), radial(sa + math.pi / 2)
        slen = rng.uniform(.28, .68)
        snag = smooth_curve([
            start,
            start + sd * (slen * .45) - UP * rng.uniform(.02, .10) + ss * (slen * rng.uniform(-.15, .15)),
            start + sd * slen - UP * rng.uniform(.08, .24) - ss * (slen * rng.uniform(-.12, .12)),
        ], 6)
        skeleton.tube(snag, collar_radii(trunk_radius * .16, trunk_radius * .055, 6, collar=.35), 5, 'dead')
    return pads


def wood_mesh(skeleton, h, seed, hero):
    wood, rng = Wood(), random.Random(seed + 102)
    for stem_i, item in enumerate(skeleton.stems):
        path, radii, fine = item[:3]
        kind = item[3] if len(item) > 3 else 'trunk'
        if not hero and kind in ('dead', 'branch'):
            continue
        sides = fine if hero else max(4 if kind in ('trunk', 'leader') else 3, round(fine * .52))
        if not hero and len(path) > 4:
            n_keep = max(4, (len(path) + 1) // 2)
            pts_d = [along(path, k / (n_keep - 1)) for k in range(n_keep)]
            rads_d = []
            for k in range(n_keep):
                u_k = k / (n_keep - 1) * (len(radii) - 1)
                i_k = min(len(radii) - 2, int(u_k))
                rads_d.append(radii[i_k] + (radii[i_k + 1] - radii[i_k]) * (u_k - i_k))
            path, radii = pts_d, rads_d

        first = len(wood.P)
        wood.tube(path, radii, sides, 'pine', h, rng)
        rounds_orig = max(1, round(2 * math.pi * radii[0] / .6))
        r_mid = radii[min(len(radii) - 1, max(1, len(radii) // 4))]
        rounds_new = max(1, round(2 * math.pi * r_mid / .6))
        u_scale = rounds_new / rounds_orig
        for idx in range(first, len(wood.P)):
            u_old, v_old = wood.U[idx]
            wood.U[idx] = (u_old * u_scale, v_old)
            q_p = wood.P[idx]
            th = math.atan2(wood.N[idx].z, wood.N[idx].x)
            if stem_i == 0 and q_p.y < 1.05:
                f_r = max(0.0, 1.0 - max(0.0, q_p.y) / 1.05) ** 2.1
                lobe = 1.0 + .11 * (.70 * math.sin(5 * th + seed) + .30 * math.cos(3 * th + seed * .6)) * f_r
                wood.P[idx] = Vector((q_p.x * lobe, q_p.y, q_p.z * lobe))
            wood.C[idx] = _pine_bark_colour(kind, wood.P[idx], h, th, seed)
    return dict(P=wood.P, N=wood.N, C=wood.C, U=wood.U, I=wood.I)


def foliage_sites(branches, r, seed):
    rng = random.Random(seed + 507)
    sites = []
    for pad_c, b_dir, b_side, pad_r, pad_thick in branches:
        for k in range(8):
            ang = k * GOLDEN + rng.uniform(-.4, .4)
            rad = pad_r * math.sqrt(rng.uniform(.05, .84))
            out = radial(ang)
            pos = pad_c + out * rad - UP * (pad_r * .13 * pad_thick + rng.uniform(0.0, .16))
            aim = (out * .88 + UP * rng.uniform(-.06, .16)).normalized()
            sites.append((pos, aim, b_side, rng.uniform(.86, 1.16), 'under', pad_c))
        for k in range(20):
            ang = k * GOLDEN * 1.2 + rng.uniform(-.35, .35)
            frac = math.sqrt(rng.uniform(.02, .96))
            rad = pad_r * frac
            out = radial(ang)
            dome_y = pad_r * .36 * pad_thick * max(0.0, 1.0 - frac * frac * .74)
            pos = pad_c + out * rad + UP * (dome_y + rng.uniform(-.10, .14))
            # Reclined cushion angle (no vertical combed-hair paper fins!)
            aim = (out * (.68 + .32 * frac) + UP * (.52 - .28 * frac)
                   + Vector((rng.uniform(-.18, .18), 0, rng.uniform(-.18, .18)))).normalized()
            sites.append((pos, aim, b_side, rng.uniform(.80, 1.18), 'top', pad_c))
    rng.shuffle(sites)
    return sites


def crown_mesh(sites, wood, r, seed, budget, hero):
    rem_tris = budget - len(wood['I']) // 3
    if rem_tris <= 300:
        raise ValueError(f'Insufficient needle geometry budget ({rem_tris} tris left)')
    crown = dict(P=[], N=[], U=[], I=[])
    curved_share = .65 if hero else .30
    est_cards = int(rem_tris / (2.0 + 2.0 * curved_share))
    diameter = 7.1 * r / math.sqrt(max(200, est_cards))
    rng = random.Random(seed + 202)

    tris_used = 0
    i = 0
    while tris_used + 2 <= rem_tris:
        centre, axis, branch_side, vigour, role, pad_c = sites[i % len(sites)]
        pass_n = i // max(1, len(sites))
        i += 1

        use_curved = (rem_tris - tris_used >= 4) and ((hero and (i % 20) < 13) or ((not hero) and role != 'under' and (i % 10) < 3))
        card_tris = 4 if use_curved else 2
        if tris_used + card_tris > rem_tris:
            use_curved = False
            card_tris = 2

        jitter = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        size = diameter * vigour * (1.06 if role == 'under' else .96)
        origin = centre + jitter * (size * rng.uniform(.03, .16))
        if pass_n > 0:
            origin = origin + radial(i * GOLDEN + pass_n * 2.1) * (size * .15) + UP * rng.uniform(-.08, .12)
        aim = (axis + jitter * (.30 if role == 'under' else .44)).normalized()

        if role == 'under':
            n = (UP * rng.uniform(.76, 1.0) + branch_side * rng.uniform(-.42, .42) + jitter * .22).normalized()
            cell = 2 + rng.randrange(2)
        else:
            cross_az = math.atan2(origin.z - pad_c.z, origin.x - pad_c.x) + pass_n * 1.25 + rng.uniform(-.68, .68)
            n = (UP * rng.uniform(.32, .76) + radial(cross_az) * .72 + jitter * .28).normalized()
            cell = rng.randrange(2)

        width = aim.cross(n)
        if width.length < .04:
            width = aim.cross(branch_side)
        if width.length < .04:
            width = radial(i * GOLDEN)
        width.normalize()
        face = width.cross(aim).normalized()
        pad_out = origin - (pad_c - UP * .25)
        if face.dot(pad_out) < 0:
            face = -face
            width = -width

        outward = Vector((origin.x, r * .18, origin.z)).normalized()
        width_scale = size * rng.uniform(.84, 1.16)
        mirror = rng.random() < .5
        twist = rng.uniform(-.11, .11)
        camber = size * rng.uniform(.10, .18)
        start = len(crown['P'])

        v_rows = (0.0, 0.5, 1.0) if use_curved else (0.0, 1.0)
        for v in v_rows:
            arch_lift = camber * (4.0 * v * (1.0 - v))
            for u in (0.0, 1.0):
                p = (origin + width * ((u - .5) * width_scale)
                     + aim * ((v - .30) * size)
                     + face * (arch_lift + twist * (2 * u - 1) * v * size))
                crown['P'].append(p)
                pad_dir = p - (pad_c - UP * (size * .24))
                pad_dir = pad_dir.normalized() if pad_dir.length > .05 else outward
                crown['N'].append((pad_dir * .58 + outward * .34 + face * .08).normalized())
                crown['U'].append(((cell % 2 + .02 + .96 * (1 - u if mirror else u)) / 2,
                                   (cell // 2 + .98 - .96 * v) / 2))

        if use_curved:
            crown['I'].extend(start + j for j in (0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4))
        else:
            crown['I'].extend(start + j for j in (0, 1, 3, 0, 3, 2))
        tris_used += card_tris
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
    tris = [tuple(crown['I'][k:k + 3]) for k in range(0, len(crown['I']), 3)]
    bvh = BVHTree.FromPolygons(crown['P'], tris)
    directions = [Vector((x, y, z)).normalized() for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    accum = [Vector((0.0, 0.0, 0.0)) for _ in crown['P']]
    counts = [0] * len(crown['P'])
    for a, b, c in tris:
        centre = (crown['P'][a] + crown['P'][b] + crown['P'][c]) / 3.0
        open_light = Vector((0.0, 0.0, 0.0))
        for d in directions:
            hit, _, _, distance = bvh.ray_cast(centre + d * .09, d, 3.0)
            open_light += d * (1.0 if hit is None else .31 + .14 * distance)
        for idx in (a, b, c):
            accum[idx] += open_light
            counts[idx] += 1
    for idx in range(len(crown['P'])):
        if counts[idx]:
            crown['N'][idx] = (crown['N'][idx] + (accum[idx] / counts[idx]) * .22).normalized()


def build(directory):
    directory.mkdir(parents=True, exist_ok=True)
    scene = bpy.data.scenes.new('Scots pine crown and branch studies')
    entries = json.loads((ROOT / 'realistic-v2.json').read_text(encoding='utf-8'))['species']
    models = next(s for s in entries if s['key'] == 'tall')['variants']
    for i, variant in enumerate(models):
        seed, h, r = variant['seed'], variant['templateHeight'], variant['templateRadius']
        skeleton = Skeleton()
        branches = inland_skeleton(skeleton, h, r, random.Random(seed), i)
        sites = foliage_sites(branches, r, seed)
        for tier in ('hero', 'full'):
            hero = tier == 'hero'
            wood = wood_mesh(skeleton, h, seed, hero)
            crown = crown_mesh(sites, wood, r, seed, PINE_BUDGETS[tier], hero)
            tree = dict(key='inland', tier=tier, crown=crown, trunk=wood)
            fit(tree, source_crown(variant))
            wood['N'] = smooth_wood_normals(wood['P'], wood['I'], wood['N'])
            ambient_normals(crown)
            preview(scene, tree, i * 27, 29 if tier == 'full' else 0)
            data = {}
            for name, part in [('crown', crown), ('trunk', wood)]:
                data[name] = dict(position=flat(part['P'], 3), normal=flat(part['N'], 3),
                                  uv=flat(part['U'], 2), index=part['I'])
            data['trunk']['color'] = flat(wood['C'], 3)
            (directory / f'inland-{i}-{tier}.json').write_text(json.dumps(data, separators=(',', ':')), encoding='utf-8')
            print('inland', i, tier, 'wood:', len(wood['I']) // 3, 'crown:', len(crown['I']) // 3,
                  'total:', (len(wood['I']) + len(crown['I'])) // 3, flush=True)


if __name__ == '__main__':
    build(Path(sys.argv[sys.argv.index('--') + 1]))
