"""Model and bake the individual leaves of Banvy's woodland branchlets in Blender.

From the repository root run Blender with -b -P this-file -- <workdir>, then
node tools/blender-tree-study/realistic/pack_woodland_sprigs.mjs <workdir>.
Metre scale comes from the finished cards: the median hero oak card is 1.70 m,
birch 1.11 m and alder 1.13 m. Each cell is a branch bearing many small shoots.
"""
import math
import os
import random
import sys
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from sprig_atlas import Sprig, ensure_scene, material

SPECS = {
    # Blade length as a fraction of a card, maximum half-width and petiole.
    'ek':    (.034,.048,.34,.10),
    'björk': (.031,.049,.34,.30),
    'al':    (.043,.064,.40,.23),
    'gran':  (.024,.036,.12,.0),
}


def plan(x,y,z=0): return Vector((x,y,z))


def blade(s,key,p,angle,length,rng):
    lo,hi,width,stalk = SPECS[key]
    along = plan(math.cos(angle),math.sin(angle),rng.uniform(-.34,.35)).normalized()
    side = plan(-along.y,along.x,rng.uniform(-.62,.62)).normalized()
    mid = along.cross(side).normalized()
    root = p+along*(stalk*length)
    s.tube([p,root],[.0016,.0008],(.34,.29,.18),3)
    warm=rng.uniform(-1,1);tone=rng.uniform(.66,1.03)
    base=(tone*(1+.065*warm),tone*(1+.024*rng.random()),tone*(1-.085*warm))
    phase=rng.uniform(-.26,.26)
    tilt=rng.uniform(.12,.32);curl=rng.uniform(-.053,.10)
    rows=[]
    for j in range(25):
        t=j/24
        if key=='ek':
            # Rounded lobes and broad outer half on Quercus robur.
            envelope=math.sin(math.pi*t**1.16)**.74*(.63+.37*t)
        elif key=='björk':
            # Rhomboidal base, long finely serrated tip of silver birch.
            envelope=(t/.34)**.72 if t<.34 else max(0,(1-t)/.66)**.80
        else:
            envelope=math.sin(math.pi*t**1.30)**.58
        row=[]
        for u in (-1,-.105,0,.105,1):
            side_phase=phase if u<0 else -phase+.19
            if key=='ek':
                teeth=.63+.37*(.5-.5*math.cos(t*math.tau*4.8+side_phase))
            elif key=='björk':
                teeth=.89+.11*(.5+.5*math.sin(t*91+side_phase))
            else: teeth=.95+.05*math.cos(t*77+side_phase)
            span=u*length*width*envelope*teeth
            curve=length*(curl*t*t + abs(span/length)*tilt)
            tip=t
            if key=='al':
                # A shallow central notch in an otherwise rounded alder blade.
                tip-=max(0,(t-.83)/.17)**2*.078*(1-abs(u))
            v=root+along*(length*tip)+side*span+mid*curve
            rib=(1.085 if u==0 else .98 if abs(u)<.2 else .94)+t*.035
            row.append(s.vert(v,tuple(min(1,c*rib) for c in base),.88+.10*(1-abs(u))))
        rows.append(row)
    s.strip(rows,5)


def shoot(s,key,points,rng,depth):
    spec=SPECS[key]
    count=(10 if key=='ek' else 9) + rng.randrange(4)
    for j in range(count):
        t=.06+.90*(j+rng.uniform(.04,.94))/count
        steps=(len(points)-1)*t
        idx=min(len(points)-2,int(steps))
        x=points[idx].lerp(points[idx+1],steps-idx)
        branch=points[idx+1]-points[idx]
        side=1 if j%2 else -1
        # The more open basal internodes and clustered terminal oak buds
        # are retained on each independent secondary stem.
        angle=math.atan2(branch.y,branch.x)+side*rng.uniform(.55,1.55)
        if key=='björk': angle+=rng.uniform(-.25,.25)
        length=rng.uniform(spec[0],spec[1])*(.88+.12*math.sin(t*math.pi))
        blade(s,key,x,angle,length,rng)


def model(key,seed):
    rng=random.Random(seed)
    twig=Sprig()
    axis=[]
    drift=rng.uniform(-.10,.10)
    for k in range(14):
        t=k/13
        axis.append(plan(.51+drift*t+.029*math.sin(5*t+rng.random()*.22),.026+t*.86,
                         .016*math.sin(t*7)))
    twig.tube(axis,[.0066*(1-k/16)+.0009 for k in range(14)],(.34,.25,.17),6)
    for b in range(13):
        t=.075+.862*(b+rng.uniform(.04,.88))/13
        source=min(12,int(t*13))
        p=axis[source].lerp(axis[source+1],t*13-source)
        sign=1 if b%2 else -1
        span=(.22+.19*math.sin(t*math.pi)**.72)*(1-.54*t)*rng.uniform(.87,1.16)
        rise=rng.uniform(.092,.216)*(1-.39*t)
        if key=='björk':rise-=.046
        end=p+plan(sign*span,rise,rng.uniform(-.045,.045))
        bend=plan(sign*span*.10,.045 if key=='björk' else -.025,.013)
        rachis=[p.lerp(end,j/6)+bend*math.sin(j/6*math.pi) for j in range(7)]
        twig.tube(rachis,[.0041*(1-j/7)+.00065 for j in range(7)],(.37,.28,.18),5)
        for j in range(8):
            u=.14+.84*(j+rng.uniform(.06,.94))/8
            k=min(5,int(u*6))
            start=rachis[k].lerp(rachis[k+1],u*6-k)
            side=1 if j%2 else -1
            angle=math.atan2(rise,span*sign)+side*rng.uniform(.57,1.37)
            reach=(.095+.070*math.sin(math.pi*u))*rng.uniform(.81,1.16)
            direction=plan(math.cos(angle),math.sin(angle),rng.uniform(-.20,.19))
            tip=start+direction*reach
            bend=plan(rng.uniform(-.010,.010),-.043 if key=='björk' else rng.uniform(-.016,.019),.008)
            branch=[start,start.lerp(tip,.48)+bend,tip]
            twig.tube(branch,[.0023,.00165,.00065],(.37,.32,.20),4)
            shoot(twig,key,branch,rng,2)
        shoot(twig,key,rachis,rng,1)
    shoot(twig,key,axis[8:],rng,1)
    # Frame the full bough with a gutter. Keep the calibrated blade size even
    # on unusually narrow branchlets. Fitting laid-out leaves by rejection
    # would lose most of their outer shoots at the four atlas cell edges.
    xs=[v.x for v in twig.V];ys=[v.y for v in twig.V]
    scale=min(.945/(max(xs)-min(xs)),.945/(max(ys)-min(ys)),1.02)
    centre=plan((min(xs)+max(xs))*.5,(min(ys)+max(ys))*.5)
    twig.V=[(v-centre)*scale+plan(.5,.5) for v in twig.V]
    return twig


CURTAIN = .68   # the birch card's width to its length (woodland_trees.BIRCH_CARD): the cell is modelled at it


def birch_blade(s, p, angle, length, rng, depth_shade=1.0):
    """A silver birch (Betula pendula) ovate-deltoid serrated leaf (reference 3): smoothly rounded
    deltoid shoulders, crisp double-serrated margins, acuminate pointed tip, fine midrib/vein detail
    and natural 3D fold/curl so individual leaves sparkle cleanly in sunlight and stay crisp at range."""
    width, stalk = .42, .24
    pitch = rng.uniform(-.60, .60)
    along = plan(math.cos(angle), math.sin(angle), pitch).normalized()
    roll = rng.uniform(-.88, .88)
    side = plan(-along.y, along.x, roll).normalized()
    side = (side - along * side.dot(along)).normalized()
    mid = along.cross(side).normalized()
    root = p + along * (stalk * length)
    s.tube([p, root], [.0015, .00075], (.22, .18, .11), 3)
    warm = rng.uniform(-1, 1)
    # Natural fresh leaf variation: sunlit slightly warmer, interior slightly deeper/cooler (never cyan)
    tone = rng.uniform(.70, 1.06) * depth_shade
    base = (tone * (1 + .055 * warm), tone * (1 + .030 + .018 * warm), tone * (1 - .065 * warm - .025))
    phase = rng.uniform(-.35, .35)
    tilt = rng.uniform(.18, .38)
    curl = rng.uniform(-.08, .15)
    rows = []
    for j in range(23):
        t = j / 22
        # Smooth botanical Betula pendula silhouette: rounded-cuneate shoulder peaking smoothly around t=0.31,
        # tapering cleanly to a fine acuminate point with no hard crease
        envelope = (math.sin(math.pi * (t ** .70)) ** .84) * (1.0 - .18 * t)
        serr_env = min(1.0, max(0.0, (t - .10) / .14)) * min(1.0, (1.0 - t) / .12)
        row = []
        for u in (-1, -.58, -.22, 0, .22, .58, 1):
            side_phase = phase if u < 0 else -phase + .37
            tooth = .5 + .5 * math.sin(t * 48 + side_phase)
            sub = .65 + .35 * math.sin(t * 24 + side_phase)
            teeth = 1.0 - .16 * serr_env * (1.0 - tooth * sub)
            span = u * length * width * envelope * teeth
            # Smooth parabolic cross-camber + longitudinal curl so leaves light as silky curved 3D blades
            camber = (abs(u) ** 1.35) * (length * width * envelope) * tilt
            curve = length * (curl * t * t) + camber
            v = root + along * (length * t) + side * span + mid * curve
            vein = .026 * math.sin((t - abs(u) * .32) * 32)
            rib = (1.07 if u == 0 else .99 if abs(u) < .3 else .95 if abs(u) < .7 else .92) + t * .055 + vein
            row.append(s.vert(v, tuple(min(1.0, max(.12, c * rib)) for c in base), .88 + .10 * (1 - abs(u) * .7)))
        rows.append(row)
    s.strip(rows, 7)


def birch_branchlet(seed, cell):
    """A silver birch's foliage cards in two complementary roles (four cells, NO flat horizontal bar):
    - Cells 0 & 1 (plumes): lush broad arched forked dark twigs clothed in crisp serrated birch leaves,
      depth-shaded front-to-back, for inner/mid branch architecture, 3D crown volume & clean shadows.
    - Cells 2 & 3 (weeping strands): graceful curving forked hair-thin dark-brown cascading switches with
      rhythmic alternating serrated birch leaves tapering to lacy irregular tips (reference 3)."""
    rng = random.Random(seed)
    twig = Sprig()
    W = CURTAIN
    full = cell < 2
    dark_twig = (.15, .11, .075)
    pale_twig = (.32, .29, .26)

    def clothed_shoot(start, length, angle0, curve, sway_amp, z_off, leaf_range, depth_shade, radius0, density=1.0, depth=0):
        n = 20
        phase = rng.uniform(0, math.tau)
        pts = [start]
        q = start.copy()
        step = length / n
        for k in range(1, n + 1):
            t = k / n
            # Smooth graceful droop-curve + gentle natural organic S-sway
            ang = angle0 + curve * (t ** .90) + sway_amp * math.sin(phase + t * 4.4)
            q = q + plan(math.cos(ang) * step, math.sin(ang) * step, z_off * (math.sin(math.pi * t) * .55))
            pts.append(q.copy())
        col = pale_twig if (depth == 0 and radius0 > .0034) else dark_twig
        twig.tube(pts, [radius0 * (1 - .78 * k / n) + .00060 for k in range(n + 1)], col, 5 if depth == 0 else 4)
        s = rng.uniform(.04, .09)
        side = 1 if rng.random() < .5 else -1
        while s < .96:
            steps = s * n
            i = min(n - 1, int(steps))
            p = pts[i].lerp(pts[i + 1], steps - i)
            d = pts[i + 1] - pts[i]
            dir_ang = math.atan2(d.y, d.x)
            # Short shoots gather a few leaves together. Vary their size,
            # pitch and the bare stretch between them, especially at the
            # end of a hanging switch seen against the sky.
            taper = 1.0 - .31 * (s ** 1.15)
            l_len = rng.uniform(*leaf_range) * taper * rng.uniform(.83, 1.16)
            l_ang = dir_ang + side * rng.uniform(.18, 1.31)
            z_bias = depth_shade * (1.0 + .07 * rng.uniform(-1, 1))
            birch_blade(twig, p, l_ang, l_len, rng, z_bias)
            if rng.random() < (.44 if full else .22) and s < .80:
                birch_blade(twig, p, dir_ang - side * rng.uniform(.42, .98), l_len * rng.uniform(.70, .90), rng, z_bias * .92)
            side = -side
            gap = rng.uniform(.022, .051)
            if rng.random() < (.10 if full else .16):
                gap *= 1.82
            s += (gap / density) / max(.20, length)
        d_end = pts[-1] - pts[-2]
        birch_blade(twig, pts[-1], math.atan2(d_end.y, d_end.x) + rng.uniform(-.22, .22),
                    rng.uniform(*leaf_range) * .54, rng, depth_shade * 1.04)
        return pts

    root = plan(W * (.50 + rng.uniform(-.04, .04)), .02, 0.0)
    if full:
        # Cells 0 & 1: Broad, lush arching birch bough plume filling the cell cleanly,
        # widest in lower-mid body and tapering into asymmetric trailing shoots
        main_lean = rng.uniform(-.16, .16)
        main_pts = clothed_shoot(
            root, rng.uniform(.82, .92), math.pi / 2 + main_lean,
            -main_lean * 1.6 + rng.uniform(-.16, .16), rng.uniform(.06, .12),
            .018, (.056, .082), 1.05, .0042, density=1.16, depth=0
        )
        # Wide sweeping lower-mid side shoots arching out across the full width, then drooping forward
        branches = [
            (.05, -1, .56, -.78,  .74, -.020, .78),
            (.08,  1, .54,  .76, -.72, -.018, .80),
            (.15, -1, .70, -.64,  .62,  .014, .98),
            (.19,  1, .68,  .62, -.60,  .016, 1.02),
            (.29, -1, .62, -.52,  .50, -.012, .86),
            (.33,  1, .60,  .50, -.48,  .020, 1.08),
            (.46, -1, .48, -.42,  .38,  .010, .96),
            (.50,  1, .46,  .40, -.36, -.010, .88),
            (.64, -1, .32, -.30,  .24,  .014, 1.04),
            (.68,  1, .30,  .28, -.22, -.008, .92),
        ]
        for u_b, side, frac, spread, curve_back, z_off, shade in branches:
            idx = min(len(main_pts) - 2, int(u_b * (len(main_pts) - 1)))
            start = main_pts[idx].lerp(main_pts[idx + 1], u_b * (len(main_pts) - 1) - idx)
            b_len = frac * rng.uniform(.73, 1.17)
            ang0 = math.pi / 2 + spread * rng.uniform(.71, 1.23)
            clothed_shoot(start, b_len, ang0, curve_back * rng.uniform(.82, 1.18), rng.uniform(.05, .11),
                          z_off, (.052, .076), shade, .0024, density=1.12, depth=1)
    else:
        # Cells 2 & 3: Graceful cascading weeping birch spray (Reference 3: NO coat-hanger bar!):
        # one slender dark-to-pale forked stem splitting near its root into 6 curving pendulous switches
        # that arch gently outward (positive angle = left, negative = right) and then sweep straight down
        # into long staggered lacy weeping trails with clean daylight between strands.
        main_lean = rng.uniform(-.08, .08)
        main_pts = clothed_shoot(
            root, rng.uniform(.86, .95), math.pi / 2 + main_lean,
            -main_lean * 1.2 + rng.uniform(-.10, .10), rng.uniform(.05, .10),
            .016, (.048, .072), 1.06, .0036, density=.96, depth=0
        )
        # Leave space for the leader. The two cells put their long side
        # shoot on opposite sides, with much shorter twigs in its shadow.
        hand = 1 if cell == 2 else -1
        specs = [
            (.04,  1, .39,  .85, -.70, -.016, .82),
            (.09, -1, .61, -.59,  .61, -.012, .86),
            (.15,  1, .78,  .48, -.51,  .014, 1.04),
            (.24, -1, .52, -.31,  .21,  .016, 1.08),
            (.41,  1, .43,  .34, -.22, -.010, .90),
            (.52, -1, .28, -.44,  .28,  .010, .96),
        ]
        for u_b, side, frac, spread, curve_back, z_off, shade in specs:
            side *= hand
            spread *= hand
            curve_back *= hand
            idx = min(len(main_pts) - 2, int(u_b * (len(main_pts) - 1)))
            start = main_pts[idx].lerp(main_pts[idx + 1], u_b * (len(main_pts) - 1) - idx)
            length = frac * rng.uniform(.86, 1.12)
            ang0 = math.pi / 2 + spread * rng.uniform(.82, 1.18)
            s_pts = clothed_shoot(start, length, ang0, curve_back * rng.uniform(.85, 1.18), rng.uniform(.05, .11),
                                  z_off, (.046, .070), shade, .0021, density=.94, depth=1)
            # Fine secondary weep fork mid-way down longer cascading strands (Reference 3!)
            if length > .62 and rng.random() < .62:
                fu = rng.uniform(.22, .42)
                fi = min(len(s_pts) - 2, int(fu * (len(s_pts) - 1)))
                fp = s_pts[fi].lerp(s_pts[fi + 1], fu * (len(s_pts) - 1) - fi)
                f_side = side
                clothed_shoot(fp, length * (1 - fu) * rng.uniform(.56, .82),
                              math.pi / 2 + f_side * rng.uniform(.22, .36),
                              -f_side * rng.uniform(.20, .34), rng.uniform(.04, .09),
                              z_off * .5, (.040, .060), shade * .94, .0015, density=.90, depth=2)

    xs = [v.x for v in twig.V]
    ys = [v.y for v in twig.V]
    sy = .94 / max(1e-4, max(ys) - min(ys))
    # Fill the cell width cleanly while respecting CURTAIN proportions
    sx = .94 / max(W * .82, max(xs) - min(xs))
    cx = (min(xs) + max(xs)) * .5
    twig.V = [plan((v.x - cx) * sx + .5, (v.y - min(ys)) * sy + .03, v.z * sy) for v in twig.V]
    return twig


def spruce_shoot(sp, pts, rng, needle_len=(.028, .042), density=1.32, depth_shade=1.0, radius0=.0040, flush=True):
    """A crisp 3D Norway spruce (Picea abies) bottle-brush shoot: dark reddish-brown twig clothed in
    individually legible 4-angled conifer needles radiating in 3D whorls and swept forward along the shoot.
    Balanced needle thickness & spacing so every shoot reads as bristling conifer needles with real micro-gaps
    rather than fusing into a solid paper fan."""
    n_pts = len(pts) - 1
    twig_col = (.22 * depth_shade, .135 * depth_shade, .085 * depth_shade)
    sp.tube(pts, [radius0 * (1.0 - .68 * k / max(1, n_pts)) + .00085 for k in range(n_pts + 1)], twig_col, 4)
    total_len = sum((pts[k + 1] - pts[k]).length for k in range(n_pts))
    count = max(16, round(total_len * 370 * density))
    Z = Vector((0.0, 0.0, 1.0))
    phase = rng.uniform(0, math.tau)
    for i in range(count):
        t = .02 + .97 * (i + rng.uniform(.15, .85)) / count
        at = t * n_pts
        idx = min(n_pts - 1, int(at))
        pos = pts[idx].lerp(pts[idx + 1], at - idx)
        axis = (pts[idx + 1] - pts[idx]).normalized()
        across = axis.cross(Z)
        across = across.normalized() if across.length > 1e-4 else Vector((1.0, 0.0, 0.0))
        depth = across.cross(axis).normalized()
        phase += 2.39996  # golden-angle phyllotaxis around the 3D twig cylinder
        ang = phase + rng.uniform(-.18, .18)
        fan = across * math.cos(ang) + depth * (math.sin(ang) * .85 + .20)
        fan.normalize()
        # Needles bristle out along the body and sweep sharply forward toward the fresh shoot tip
        fwd = .62 + .62 * t + rng.uniform(-.10, .12)
        d = (axis * fwd + fan * (1.10 - .30 * t)).normalized()
        L = rng.uniform(*needle_len) * (.82 + .32 * math.sin(math.pi * (t ** .74))) * (1.0 - .22 * max(0.0, t - .84) / .16)
        w = d.cross(Z)
        w = w.normalized() if w.length > .01 else across.copy()
        half = w * rng.uniform(.0021, .0030)
        ridge = d.cross(w).normalized() * (half.length * .60)
        # Strong depth shading: forward needles & sunlit tips pop bright; recessed needles fall into deep forest shade
        z_lift = .76 + .30 * max(0.0, min(1.0, (d.z + 1.0) * .5))
        fresh = 1.0 + (.14 if (flush and t > .74) else 0.0)
        warm = rng.uniform(-1, 1)
        tone = rng.uniform(.70, 1.06) * depth_shade * z_lift * (.76 + .28 * t) * fresh
        pig = (tone * (.92 + .06 * warm), tone * (1.04 + .02 * warm), tone * (.90 - .06 * warm))
        pig = tuple(min(1.0, max(.12, c)) for c in pig)
        mid = pos + d * (L * .50) + fan * (L * .04)
        tip = pos + d * L
        lo = sp.vert(pos, tuple(c * .68 for c in pig), .48)
        lv = sp.vert(mid - half, pig, .76)
        mv = sp.vert(mid + ridge, tuple(min(1.0, c * 1.10) for c in pig), .88)
        rv = sp.vert(mid + half, pig, .76)
        hi = sp.vert(tip, tuple(min(1.0, c * 1.06) for c in pig), .94)
        sp.F.extend([(lo, lv, mv), (lo, mv, rv), (lv, hi, mv), (mv, hi, rv)])
    if flush:
        axis_end = (pts[-1] - pts[-2]).normalized()
        sp.tube([pts[-1], pts[-1] + axis_end * .012], [.0028, .0008], (.44, .28, .16), 4)


def spruce_branchlet(seed, cell):
    """Norway spruce (Picea abies) 2x2 sprig atlas in two complementary botanical roles:
    - Cells 0 & 1 (bough plumes): feathery, multi-layered 3D conifer bough sprays with crisp distinct
      bottle-brush shoots, dark woody interior depth, and natural air/sky gaps between shoots (~58% fill,
      NEVER a solid flat paper cutout and NEVER a flat 2D fern comb).
    - Cells 2 & 3 (pendulous spruce drapery): graceful hanging secondary branchlet curtains draping beneath
      mature spruce boughs — forked drooping stems clothed in bristling 3D bottle-brush shoots with crisp
      daylight gaps between each hanging spruce finger."""
    rng = random.Random(seed)
    sp = Sprig()
    drape = cell >= 2

    def curved(start, length, angle0, curve, z0, z1, n=7):
        pts = [start.copy()]
        q = start.copy()
        step = length / n
        for k in range(1, n + 1):
            t = k / n
            ang = angle0 + curve * (t ** 1.05)
            q = q + plan(math.cos(ang) * step, math.sin(ang) * step, (z1 - z0) / n)
            pts.append(q.copy())
        return pts

    if not drape:
        # Cells 0 & 1: Feathery, airy-yet-rich 3D spruce bough plume with distinct separated bottle-brush fingers
        root = plan(.50 + rng.uniform(-.03, .03), .03, -.01)
        main = curved(root, .86, math.pi / 2 + rng.uniform(-.07, .07), rng.uniform(-.12, .12), -.01, .025, 9)
        spruce_shoot(sp, main, rng, (.030, .044), density=1.35, depth_shade=1.02, radius0=.0064)
        pairs = [
            # (u, side, len, spread, curve, z0, z1, shade, sub_count)
            (.08, -1, .44,  .98, -.40, -.032, -.012, .68, 3),
            (.11,  1, .43, -.96,  .38, -.030, -.010, .70, 3),
            (.20, -1, .50,  .84, -.34,  .014,  .036, 1.04, 3),
            (.24,  1, .48, -.82,  .32,  .016,  .038, 1.06, 3),
            (.34, -1, .46,  .72, -.28, -.018,  .004, .78, 3),
            (.38,  1, .45, -.70,  .26, -.016,  .006, .80, 3),
            (.48, -1, .41,  .62, -.22,  .018,  .042, 1.08, 3),
            (.52,  1, .40, -.60,  .20,  .020,  .044, 1.08, 3),
            (.62, -1, .33,  .52, -.16, -.008,  .014, .88, 2),
            (.66,  1, .32, -.50,  .16,  .014,  .036, 1.04, 2),
            (.76, -1, .24,  .44, -.12,  .014,  .034, 1.08, 1),
            (.80,  1, .23, -.42,  .12,  .016,  .036, 1.10, 1),
        ]
        for u, side, frac, spread, crv, z0, z1, shade, n_sub in pairs:
            at = u * (len(main) - 1)
            idx = min(len(main) - 2, int(at))
            start = main[idx].lerp(main[idx + 1], at - idx) + plan(0, 0, z0 * .5)
            ang0 = math.pi / 2 + spread * rng.uniform(.86, 1.14)
            L = frac * rng.uniform(.88, 1.12)
            b_pts = curved(start, L, ang0, crv * rng.uniform(.82, 1.18), z0, z1, 6)
            spruce_shoot(sp, b_pts, rng, (.028, .042), density=1.30, depth_shade=shade, radius0=.0042)
            for s_i in range(n_sub):
                su = .22 + .64 * (s_i + rng.uniform(.15, .85)) / max(1, n_sub)
                sat = su * (len(b_pts) - 1)
                si = min(len(b_pts) - 2, int(sat))
                sp0 = b_pts[si].lerp(b_pts[si + 1], sat - si)
                s_dir = b_pts[si + 1] - b_pts[si]
                s_ang0 = math.atan2(s_dir.y, s_dir.x) + (1 if s_i % 2 else -1) * rng.uniform(.42, .84)
                s_len = L * (.48 - .18 * su) * rng.uniform(.82, 1.16)
                sz = z1 + rng.uniform(-.014, .022)
                sub_pts = curved(sp0, s_len, s_ang0, rng.uniform(-.18, .18), z1, sz, 4)
                spruce_shoot(sp, sub_pts, rng, (.024, .036), density=1.24, depth_shade=shade * rng.uniform(.90, 1.08), radius0=.0028)
        # Select sunlit foreground shoots lifting off the central axis for real 3D relief
        for k in range(5):
            u = .16 + .68 * (k + rng.uniform(.15, .85)) / 5
            at = u * (len(main) - 1); idx = min(len(main) - 2, int(at))
            sp0 = main[idx].lerp(main[idx + 1], at - idx) + plan(rng.uniform(-.04, .04), 0, .028)
            c_ang = math.pi / 2 + rng.uniform(-.50, .50)
            c_pts = curved(sp0, rng.uniform(.18, .26), c_ang, rng.uniform(-.16, .16), .028, .054, 4)
            spruce_shoot(sp, c_pts, rng, (.026, .038), density=1.30, depth_shade=1.12, radius0=.0028)
    else:
        # Cells 2 & 3: Graceful pendulous Norway spruce drapery curtain — clearly separated bristling
        # hanging fingers with organic daylight channels between strands so they never read as a solid curtain slab!
        root = plan(.50 + rng.uniform(-.03, .03), .03, 0.0)
        main = curved(root, .88, math.pi / 2 + rng.uniform(-.06, .06), rng.uniform(-.10, .10), .0, .020, 8)
        spruce_shoot(sp, main, rng, (.028, .040), density=1.28, depth_shade=1.02, radius0=.0050)
        strands = [
            # (u, side, len, spread, curve_back, z0, z1, shade)
            (.04,  1, .60,  .88, -.82, -.024, -.010, .72),
            (.06, -1, .62, -.86,  .80, -.022, -.008, .74),
            (.11,  1, .78,  .64, -.60,  .014,  .030, 1.04),
            (.14, -1, .80, -.62,  .58,  .016,  .032, 1.06),
            (.22,  1, .72,  .40, -.36, -.014,  .004, .84),
            (.26, -1, .70, -.38,  .34,  .014,  .028, 1.00),
            (.38,  1, .52,  .26, -.20,  .016,  .032, 1.08),
            (.42, -1, .50, -.24,  .18, -.008,  .010, .90),
        ]
        for u, side, frac, spread, crv, z0, z1, shade in strands:
            at = u * (len(main) - 1); idx = min(len(main) - 2, int(at))
            start = main[idx].lerp(main[idx + 1], at - idx) + plan(0, 0, z0 * .5)
            L = frac * rng.uniform(.86, 1.12)
            ang0 = math.pi / 2 + spread * rng.uniform(.84, 1.16)
            s_pts = curved(start, L, ang0, crv * rng.uniform(.84, 1.16), z0, z1, 7)
            spruce_shoot(sp, s_pts, rng, (.026, .038), density=1.24, depth_shade=shade, radius0=.0034)
            for f_i in range(3):
                fu = .22 + .54 * (f_i + rng.uniform(.15, .85)) / 3
                fat = fu * (len(s_pts) - 1); fi = min(len(s_pts) - 2, int(fat))
                fp = s_pts[fi].lerp(s_pts[fi + 1], fat - fi)
                f_side = 1 if (f_i % 2 == 0) else -1
                f_ang = math.pi / 2 + f_side * rng.uniform(.26, .48)
                f_pts = curved(fp, L * (.30 - .10 * fu) * rng.uniform(.82, 1.16), f_ang,
                               -f_side * rng.uniform(.20, .36), z1, z1 + rng.uniform(-.010, .016), 4)
                spruce_shoot(sp, f_pts, rng, (.022, .032), density=1.18, depth_shade=shade * .94, radius0=.0022)

    xs = [v.x for v in sp.V]
    ys = [v.y for v in sp.V]
    sx = .94 / max(1e-4, max(xs) - min(xs))
    sy = .94 / max(1e-4, max(ys) - min(ys))
    scale = min(sx, sy)
    cx = (min(xs) + max(xs)) * .5
    if drape:
        sp.V = [plan((v.x - cx) * min(sx, sy * 1.12) + .5, (v.y - min(ys)) * sy + .03, v.z * scale) for v in sp.V]
    else:
        sp.V = [plan((v.x - cx) * scale + .5, (v.y - min(ys)) * scale + .03, v.z * scale) for v in sp.V]
    return sp


def oak_blade(s, p, angle, length, rng, depth_shade=1.0):
    """A Swedish pedunculate oak (Quercus robur) deeply wave-lobed leaf: narrow auricled base widening
    into 4-5 bold rounded irregular lobes broadest toward the upper third, crisp midrib & herringbone veins,
    and rich 3D cup/curl so oak leaves are unmistakably legible up close and billow smoothly at range."""
    width, stalk = .44, .09
    pitch = rng.uniform(-.44, .44)
    along = plan(math.cos(angle), math.sin(angle), pitch).normalized()
    side = plan(-along.y, along.x, rng.uniform(-.60, .60)).normalized()
    side = (side - along * side.dot(along)).normalized()
    mid = along.cross(side).normalized()
    root = p + along * (stalk * length)
    s.tube([p, root], [.0020, .0010], (.24, .18, .11), 3)
    warm = rng.uniform(-1, 1)
    tone = rng.uniform(.70, 1.06) * depth_shade
    base = (tone * (1 + .06 * warm), tone * (1 + .025 + .018 * warm), tone * (1 - .07 * warm - .02))
    phase = rng.uniform(-.35, .35)
    tilt = rng.uniform(.16, .34)
    curl = rng.uniform(-.09, .14)
    rows = []
    for j in range(25):
        t = j / 24
        # Classic Quercus robur obovate envelope: narrow near base, broadest at t ~ 0.62, rounded terminal lobe
        envelope = (math.sin(math.pi * (t ** .92)) ** .66) * (.56 + .52 * t)
        # 4.5 deep sinusoidal oak lobes tapering smoothly into the rounded terminal lobe
        lobe_env = min(1.0, max(0.0, (t - .06) / .14)) * min(1.0, (1.0 - t) / .14)
        row = []
        for u in (-1, -.58, -.22, 0, .22, .58, 1):
            side_phase = phase if u < 0 else -phase + .55
            wave = .5 - .5 * math.cos(t * math.tau * 4.2 + side_phase)
            lobes = 1.0 - .46 * lobe_env * (1.0 - wave)
            span = u * length * width * envelope * lobes
            camber = (abs(u) ** 1.35) * (length * width * envelope * lobes) * tilt
            curve = length * (curl * t * t) + camber
            v = root + along * (length * t) + side * span + mid * curve
            vein = .030 * math.sin((t - abs(u) * .36) * 26.0)
            rib = (1.08 if u == 0 else .99 if abs(u) < .3 else .95 if abs(u) < .7 else .91) + t * .05 + vein
            row.append(s.vert(v, tuple(min(1.0, max(.12, c * rib)) for c in base), .86 + .12 * (1 - abs(u) * .7)))
        rows.append(row)
    s.strip(rows, 7)


def oak_branchlet(seed, cell):
    """A lush, sculptural Swedish pasture oak (Quercus robur) foliage spray: gnarled dark-brown forked twigs
    carrying distinct terminal rosettes and overlapping 3D clusters of deeply lobed oak leaves, depth-shaded
    from deep shadow back-leaves to sunlit upper rosettes with crisp organic sky apertures (~60% fill)."""
    rng = random.Random(seed)
    sp = Sprig()
    twig_col = (.20, .15, .10)

    def rosette(center, heading, n_leaves, l_range, z_base, shade):
        # Characteristic Quercus robur terminal leaf cluster fanning out in 3D around a twig tip
        for k in range(n_leaves):
            spread = ((k + rng.uniform(.15, .85)) / max(1, n_leaves) - .5) * 2.55
            ang = heading + spread
            l_len = rng.uniform(*l_range) * (.86 + .24 * math.cos(spread * .6))
            pos = center + plan(math.cos(ang) * .012, math.sin(ang) * .012, z_base + rng.uniform(-.018, .022))
            oak_blade(sp, pos, ang, l_len, rng, shade * rng.uniform(.90, 1.08))

    def gnarled_twig(start, length, ang0, curve, z0, z1, r0, shade, n_rosettes=3):
        n = 8
        pts = [start.copy()]
        q = start.copy()
        step = length / n
        for k in range(1, n + 1):
            t = k / n
            # Subtle characteristic oak zig-zag/elbow along the twig
            ang = ang0 + curve * t + rng.uniform(-.16, .16) * (1.0 - .3 * t)
            q = q + plan(math.cos(ang) * step, math.sin(ang) * step, (z1 - z0) / n)
            pts.append(q.copy())
        sp.tube(pts, [r0 * (1.0 - .70 * k / n) + .0010 for k in range(n + 1)], twig_col, 4)
        # Side leaves along nearly full twig length + lush terminal oak rosette (no long bare sticks)
        for r_i in range(n_rosettes):
            u = .20 + .75 * (r_i + rng.uniform(.12, .88)) / max(1, n_rosettes)
            at = u * n; idx = min(n - 1, int(at))
            pt = pts[idx].lerp(pts[idx + 1], at - idx)
            d = pts[idx + 1] - pts[idx]
            d_ang = math.atan2(d.y, d.x)
            side = 1 if (r_i % 2 == 0) else -1
            rosette(pt, d_ang + side * rng.uniform(.52, 1.15), 4 + rng.randrange(2), (.062, .088),
                    z0 + (z1 - z0) * u, shade * (.90 + .14 * u))
        d_end = pts[-1] - pts[-2]
        rosette(pts[-1], math.atan2(d_end.y, d_end.x), 5 + rng.randrange(2), (.068, .096), z1 + .012, shade * 1.06)
        return pts

    root = plan(.50 + rng.uniform(-.04, .04), .04, -.01)
    main = gnarled_twig(root, .76, math.pi / 2 + rng.uniform(-.14, .14), rng.uniform(-.18, .18), -.01, .025, .0085, 1.02, 4)
    # 9 irregular gnarled oak side-twigs in two 3D depth strata (shaded interior back layer + bright sunlit foreground)
    limbs = [
        (.12,  .44,  .96, -.22, -.032, -.014, .72, 3),
        (.15,  .42, -.94,  .22, -.030, -.012, .74, 3),
        (.24,  .48,  .74, -.26,  .014,  .038, 1.04, 4),
        (.28,  .46, -.72,  .24,  .016,  .040, 1.06, 4),
        (.42,  .42,  .62, -.18, -.018,  .006, .84, 3),
        (.46,  .40, -.60,  .18, -.016,  .008, .86, 3),
        (.58,  .34,  .52, -.14,  .020,  .044, 1.08, 3),
        (.63,  .32, -.50,  .14,  .022,  .046, 1.08, 3),
        (.76,  .24,  .40 if cell % 2 == 0 else -.40, 0.0, .018, .040, 1.10, 2),
    ]
    for u, frac, spread, crv, z0, z1, shade, n_ros in limbs:
        at = u * (len(main) - 1); idx = min(len(main) - 2, int(at))
        st = main[idx].lerp(main[idx + 1], at - idx) + plan(0, 0, z0 * .5)
        gnarled_twig(st, frac * rng.uniform(.86, 1.14), math.pi / 2 + spread * rng.uniform(.85, 1.15),
                     crv, z0, z1, .0050, shade, n_ros)

    xs = [v.x for v in sp.V]; ys = [v.y for v in sp.V]
    scale = min(.94 / max(1e-4, max(xs) - min(xs)), .94 / max(1e-4, max(ys) - min(ys)))
    cx, cy = (min(xs) + max(xs)) * .5, min(ys)
    sp.V = [plan((v.x - cx) * scale + .5, (v.y - cy) * scale + .03, v.z * scale) for v in sp.V]
    return sp


def alder_blade(s, p, angle, length, rng, depth_shade=1.0):
    """A Swedish black alder (Alnus glutinosa) glossy rounded-obovate leaf with its signature shallowly
    notched (emarginate) tip, finely double-toothed margin, crisp herringbone veins, and 3D sheen/curl."""
    width, stalk = .48, .22
    pitch = rng.uniform(-.42, .42)
    along = plan(math.cos(angle), math.sin(angle), pitch).normalized()
    side = plan(-along.y, along.x, rng.uniform(-.58, .58)).normalized()
    side = (side - along * side.dot(along)).normalized()
    mid = along.cross(side).normalized()
    root = p + along * (stalk * length)
    s.tube([p, root], [.0017, .00085], (.22, .16, .11), 3)
    warm = rng.uniform(-1, 1)
    tone = rng.uniform(.70, 1.06) * depth_shade
    base = (tone * (1 + .045 * warm), tone * (1 + .030 + .015 * warm), tone * (1 - .045 * warm))
    phase = rng.uniform(-.30, .30)
    tilt = rng.uniform(.16, .34)
    curl = rng.uniform(-.07, .12)
    rows = []
    for j in range(23):
        t = j / 22
        # Broadly obovate/rounded Alnus glutinosa silhouette (widest around t ~ 0.58)
        envelope = (math.sin(math.pi * (t ** 1.12)) ** .60) * (.72 + .36 * t)
        serr_env = min(1.0, max(0.0, (t - .15) / .16)) * min(1.0, (1.0 - t) / .10)
        row = []
        for u in (-1, -.58, -.22, 0, .22, .58, 1):
            side_phase = phase if u < 0 else -phase + .33
            teeth = 1.0 - .11 * serr_env * (.5 - .5 * math.cos(t * 42.0 + side_phase))
            span = u * length * width * envelope * teeth
            # Iconic shallow notch at the rounded apex of black alder!
            tip_t = t - max(0.0, (t - .80) / .20) ** 2 * .095 * (1.0 - abs(u))
            camber = (abs(u) ** 1.35) * (length * width * envelope * teeth) * tilt
            curve = length * (curl * t * t) + camber
            v = root + along * (length * tip_t) + side * span + mid * curve
            vein = .028 * math.sin((t - abs(u) * .30) * 28.0)
            rib = (1.07 if u == 0 else .99 if abs(u) < .3 else .95 if abs(u) < .7 else .92) + t * .045 + vein
            row.append(s.vert(v, tuple(min(1.0, max(.12, c * rib)) for c in base), .88 + .10 * (1 - abs(u) * .7)))
        rows.append(row)
    s.strip(rows, 7)


def alder_branchlet(seed, cell):
    """A lush Swedish black alder (Alnus glutinosa) spray: graceful forked dark-brown twigs clothed in
    distinct notched rounded alder leaves in two 3D depth strata, accented with subtle dark woody alder
    cones (strobiles) near inner forks."""
    rng = random.Random(seed)
    sp = Sprig()
    twig_col = (.20, .15, .11)
    cone_col = (.14, .10, .07)

    def shoot_branch(start, length, ang0, curve, z0, z1, r0, shade, n_leaves=13, fork=False):
        n = 8
        pts = [start.copy()]
        q = start.copy()
        step = length / n
        for k in range(1, n + 1):
            t = k / n
            ang = ang0 + curve * t + .07 * math.sin(t * 5.0)
            q = q + plan(math.cos(ang) * step, math.sin(ang) * step, (z1 - z0) / n)
            pts.append(q.copy())
        sp.tube(pts, [r0 * (1.0 - .74 * k / n) + .0008 for k in range(n + 1)], twig_col, 4)
        for k in range(n_leaves):
            u = .08 + .88 * (k + rng.uniform(.12, .88)) / max(1, n_leaves)
            at = u * n; idx = min(n - 1, int(at))
            pt = pts[idx].lerp(pts[idx + 1], at - idx)
            d = pts[idx + 1] - pts[idx]
            d_ang = math.atan2(d.y, d.x)
            side = 1 if (k % 2 == 0) else -1
            l_ang = d_ang + side * rng.uniform(.46, 1.24)
            l_len = rng.uniform(.062, .090) * (.86 + .22 * math.sin(math.pi * u))
            alder_blade(sp, pt, l_ang, l_len, rng, shade * rng.uniform(.90, 1.08))
            # Occasional paired opposite bud leaf for lush fuller clusters
            if rng.random() < .42 and u < .84:
                alder_blade(sp, pt, d_ang - side * rng.uniform(.50, 1.18), l_len * rng.uniform(.74, .92),
                            rng, shade * rng.uniform(.86, 1.02))
        d_end = pts[-1] - pts[-2]
        e_ang = math.atan2(d_end.y, d_end.x)
        alder_blade(sp, pts[-1], e_ang + rng.uniform(-.22, .22), rng.uniform(.058, .082), rng, shade * 1.06)
        alder_blade(sp, pts[-2], e_ang + rng.uniform(.45, .95), rng.uniform(.054, .076), rng, shade * 1.02)
        alder_blade(sp, pts[-2], e_ang - rng.uniform(.45, .95), rng.uniform(.054, .076), rng, shade * .98)
        if fork and length > .30:
            for f_i, fu in enumerate((.34, .60)):
                fat = fu * n; fi = min(n - 1, int(fat))
                fp = pts[fi].lerp(pts[fi + 1], fat - fi)
                fd = pts[fi + 1] - pts[fi]
                fsign = 1 if (f_i % 2 == 0) else -1
                shoot_branch(fp, length * (.48 - .14 * fu), math.atan2(fd.y, fd.x) + fsign * rng.uniform(.45, .82),
                             -fsign * .14, z1, z1 + rng.uniform(-.012, .020), r0 * .52, shade * rng.uniform(.92, 1.06),
                             n_leaves=6, fork=False)
        return pts

    root = plan(.50 + rng.uniform(-.04, .04), .03, -.01)
    main = shoot_branch(root, .82, math.pi / 2 + rng.uniform(-.10, .10), rng.uniform(-.14, .14), -.01, .022, .0070, 1.02, 14)
    branches = [
        (.08, .44,  .90, -.28, -.030, -.010, .72, 10, True),
        (.11, .42, -.88,  .26, -.028, -.008, .74, 10, True),
        (.20, .50,  .74, -.26,  .014,  .036, 1.04, 11, True),
        (.24, .48, -.72,  .24,  .016,  .038, 1.06, 11, True),
        (.36, .44,  .62, -.20, -.016,  .004, .84, 10, True),
        (.40, .42, -.60,  .20, -.014,  .006, .86, 10, True),
        (.52, .36,  .52, -.16,  .018,  .040, 1.08, 9, False),
        (.56, .34, -.50,  .16,  .020,  .042, 1.08, 9, False),
        (.70, .26,  .42, -.12,  .014,  .034, 1.06, 7, False),
        (.74, .24, -.40,  .12,  .016,  .036, 1.08, 7, False),
    ]
    for u, frac, spread, crv, z0, z1, shade, n_l, do_fork in branches:
        at = u * (len(main) - 1); idx = min(len(main) - 2, int(at))
        st = main[idx].lerp(main[idx + 1], at - idx) + plan(0, 0, z0 * .5)
        b_pts = shoot_branch(st, frac * rng.uniform(.86, 1.14), math.pi / 2 + spread * rng.uniform(.85, 1.15),
                             crv, z0, z1, .0042, shade, n_l, fork=do_fork)
        if rng.random() < .35:
            cp = b_pts[2] + plan(rng.uniform(-.015, .015), rng.uniform(-.015, .015), .012)
            sp.tube([cp, cp + plan(0, -.014, .004), cp + plan(0, -.026, .004)], [.003, .0075, .0025], cone_col, 5)

    xs = [v.x for v in sp.V]; ys = [v.y for v in sp.V]
    scale = min(.94 / max(1e-4, max(xs) - min(xs)), .94 / max(1e-4, max(ys) - min(ys)))
    cx, cy = (min(xs) + max(xs)) * .5, min(ys)
    sp.V = [plan((v.x - cx) * scale + .5, (v.y - cy) * scale + .03, v.z * scale) for v in sp.V]
    return sp


def render(out,keys=None):
    """`keys`: render only those species (the others keep their renders)"""
    out.mkdir(exist_ok=True,parents=True)
    scene=ensure_scene();scene.cycles.samples=28
    colour,normal=material('woodland-leaf-pigment','colour'),material('woodland-leaf-normal','normal')
    for idx,key in enumerate(SPECS):
        if keys and key not in keys: continue
        objects=[]
        for cell in range(4):
            if key == 'björk':
                sprig = birch_branchlet(9231+idx*713+cell*61,cell)
            elif key == 'gran':
                sprig = spruce_branchlet(9231+idx*713+cell*61,cell)
            elif key == 'ek':
                sprig = oak_branchlet(9231+idx*713+cell*61,cell)
            elif key == 'al':
                sprig = alder_branchlet(9231+idx*713+cell*61,cell)
            else:
                sprig = model(key,9231+idx*713+cell*61)
            offset=plan(cell%2-1,-(cell//2))
            me=bpy.data.meshes.new(f'woodland-{key}-{cell}')
            me.from_pydata([tuple(p+offset) for p in sprig.V],[],sprig.F);me.update()
            colors=me.color_attributes.new('Col','FLOAT_COLOR','POINT')
            colors.data.foreach_set('color',[c for rgba in sprig.C for c in rgba])
            for face in me.polygons:
                if face.normal.z<0: face.flip()
                face.use_smooth=True
            me.update()
            ob=bpy.data.objects.new(me.name,me);scene.collection.objects.link(ob);objects.append(ob)
        for label,mat,view in (('colour',colour,'Standard'),('normal',normal,'Raw')):
            for ob in objects:
                ob.data.materials.clear();ob.data.materials.append(mat)
            scene.view_settings.view_transform=view;scene.view_settings.look='None'
            scene.render.filepath=str((out/f'{key}-{label}.png').resolve())
            bpy.ops.render.render(write_still=True,scene=scene.name)
        for ob in objects:
            mesh=ob.data;bpy.data.objects.remove(ob,do_unlink=True);bpy.data.meshes.remove(mesh)


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    render(Path(args[0]),args[1].split(',') if len(args)>1 else None)
