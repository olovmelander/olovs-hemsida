"""Modern athletic tour golf shoes for the v3/v4 golfers.

Sculpted as a sleek athletic tour golf shoe with zero jagged polygon borders or
detached collar tubes:
  upper      smooth 48x36 loft with contoured arch waist, sculpted heel cup,
             domed almond-athletic toe box, and curved low-cut ankle opening;
  collar     flush padded heel-and-quarter cuff running only around the ankle
             opening (never crossing in front of the tongue), plus Achilles tab;
  overlays   smooth geometric midfoot saddle wings, eyestay strips and heel
             counter cap hugging the upper surface (no stair-stepped face flags);
  tongue     plush contoured tongue rising cleanly up the instep;
  laces      flat woven laces seated snugly on the tongue through five eyelet
             pairs, tied in a compact flush bow;
  midsole    sculpted athletic EVA foam rand with heel bevel, heel stabilizer
             clip, darker outsole tread and soft tour cleats seated on z = 0.
"""
import bpy, bmesh, math
import numpy as np
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
import cloth_v3 as C
import textures_v3 as TX
from body_v3 import FS, TOES, FOREFOOT

STATIONS = 48
RING = 36


def mix(a, b, t):
    return a + (b - a) * t


def ease(x):
    x = min(1.0, max(0.0, float(x))); return x * x * (3 - 2 * x)


def spow(c, e):
    return math.copysign(abs(c) ** e, c)


def _smooth1d(a, rounds=3):
    a = np.asarray(a, dtype=np.float64).copy()
    for _ in range(rounds):
        b = a.copy(); b[1:-1] = (a[:-2] + 2 * a[1:-1] + a[2:]) / 4; a = b
    return a


def _mesh(name, verts, faces, col, smooth=True, sharp=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    ob = bpy.data.objects.new(name, me); col.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = smooth
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    if sharp is not None and hasattr(me, 'set_sharp_from_angle'):
        me.set_sharp_from_angle(angle=math.radians(sharp))
    return ob


def foot_weights(ob, side, ball_y, blend=.016):
    """Foot bone, easing to the toe bone forward of the ball joint (the feet point along -Y)."""
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    foot = ob.vertex_groups.new(name='Foot_' + side); toe = ob.vertex_groups.new(name='Toe_' + side)
    for v in ob.data.vertices:
        w = ease((ball_y + blend - v.co.y) / (2 * blend))
        if w < .999:
            foot.add([v.index], 1 - w, 'REPLACE')
        if w > .001:
            toe.add([v.index], w, 'REPLACE')


def _project_patch(name, grid_uv, eval_pt, bvh, lift, col, thickness=None):
    """Build a smooth surface-hugging overlay patch from a (rows x cols) grid projected onto bvh."""
    rows = len(grid_uv); cols = len(grid_uv[0])
    verts = []; ok_row = []
    for r in range(rows):
        row_pts = []
        for c_i in range(cols):
            o, d = eval_pt(grid_uv[r][c_i])
            hit = bvh.ray_cast(o, d, .35)
            if hit[0] is None:
                return None
            row_pts.append(hit[0] + hit[1] * lift)
        ok_row.append(row_pts)
    # Lightly relax interior points along the grid so edges are silky smooth.
    for _ in range(2):
        nxt = [[p.copy() for p in r] for r in ok_row]
        for r in range(1, rows - 1):
            for c_i in range(1, cols - 1):
                avg = (ok_row[r - 1][c_i] + ok_row[r + 1][c_i] + ok_row[r][c_i - 1] + ok_row[r][c_i + 1]) * .25
                nxt[r][c_i] = ok_row[r][c_i].lerp(avg, .35)
        ok_row = nxt
    for r in range(rows):
        for c_i in range(cols):
            verts.append(ok_row[r][c_i])
    faces = [(r * cols + c_i, r * cols + c_i + 1, (r + 1) * cols + c_i + 1, (r + 1) * cols + c_i)
             for r in range(rows - 1) for c_i in range(cols - 1)]
    ob = _mesh(name, verts, faces, col, smooth=True)
    if thickness:
        C.solidify(ob, thickness, -1)
    return ob


def build(O, side, sgn):
    """One modern athletic tour golf shoe on Outfit O. Returns part metadata."""
    P = O.P; k = O.k; J = O.J; v = O.v
    co_body = C.coords(O.me)
    vfs = {}
    for p, f in zip(O.me.polygons, O.fs):
        for i in p.vertices:
            vfs.setdefault(i, set()).add(f)
    ankle = J['ankle_' + side]; ball = J['ball_' + side]
    sets = {FS['foot_' + side], FOREFOOT[side]} | TOES[side] | {FS['shin_' + side]}
    foot = np.array([co_body[i] for i, fs in vfs.items() if fs & sets and co_body[i][2] < ankle.z + .03 * k])
    y0, y1 = foot[:, 1].max() + .007 * k, foot[:, 1].min() - .013 * k   # heel back, toe front
    length = y0 - y1

    # -- foot outline, smoothed with athletic arch waist and streamlined toe taper
    ts = .5 - .5 * np.cos(np.pi * np.linspace(0, 1, STATIONS + 1))
    xmin = np.empty(len(ts)); xmax = np.empty(len(ts)); ztop = np.empty(len(ts))
    for i, t in enumerate(ts):
        y = mix(y0, y1, t)
        band = foot[np.abs(foot[:, 1] - y) < .009 * k]
        if len(band) < 4:
            band = foot[np.abs(foot[:, 1] - y) < .024 * k]
        xmin[i], xmax[i], ztop[i] = band[:, 0].min(), band[:, 0].max(), band[:, 2].max()
    xmin = _smooth1d(xmin, 5); xmax = _smooth1d(xmax, 5); ztop = _smooth1d(ztop, 4)
    xm = (xmin + xmax) / 2
    half = (xmax - xmin) / 2 + .0068 * k
    for i, t in enumerate(ts):
        # Subtle athletic arch waist narrowing through midfoot.
        waist = 1.0 - .055 * math.exp(-((t - .38) / .14) ** 2)
        half[i] *= waist
        if t < .16:
            half[i] *= math.sqrt(max(0.0, 1 - (1 - t / .16) ** 2))     # snug rounded heel
        if t > .76:
            u = (t - .76) / .24
            half[i] *= math.sqrt(max(0.0, 1 - u ** 2.15))              # rounded athletic sneaker toe
    half = np.maximum(half, .0025 * k)

    # -- sculpted athletic sole profile: subtle heel bevel, springy toe rocker
    def sole_bottom(t):
        return (.0028 + .011 * max(0.0, (t - .76) / .24) ** 1.65 + .0045 * max(0.0, (.07 - t) / .07) ** 1.3) * k

    def sole_thick(t):
        # Cushioned athletic heel tapering cleanly toward a responsive forefoot.
        return mix(.0185, .0110, ease(t / .72)) * k

    # -- contoured upper crown
    throat_t = (y0 - (ankle.y - .050 * k)) / length
    def crown(i):
        t = ts[i]
        base = sole_bottom(t) + sole_thick(t)
        instep = ztop[i] + .0068 * k
        if t < throat_t:
            top = ankle.z + .022 * k
        else:
            u = (t - throat_t) / max(1e-6, 1 - throat_t)
            toe_box = base + mix(.035, .025, ease((u - .46) / .54)) * k
            top = max(instep, toe_box)
            top = mix(top, base + .016 * k, max(0.0, (t - .90) / .10) ** 1.45)
        return base, top

    verts = []
    for i, t in enumerate(ts):
        base, top = crown(i)
        ex = mix(.66, .86, ease((t - .58) / .34))
        ex = mix(.92, ex, ease(t / .22))
        ez = mix(.64, .88, ease((t - .56) / .36))
        y = mix(y0, y1, t)
        for j in range(RING):
            th = 2 * math.pi * j / RING
            cx = math.cos(th); sz = math.sin(th)
            x = xm[i] + half[i] * spow(cx, ex)
            if sz >= 0:
                # Snug athletic inward taper toward the ankle collar so the heel & quarters hug the sock cleanly.
                collar_pinch = 1.0 - .14 * ease((.34 - t) / .28) * (sz ** 1.4)
                x = xm[i] + (x - xm[i]) * collar_pinch
                z = base - .002 * k + (top - base + .002 * k) * abs(sz) ** ez
            else:
                z = base - .002 * k - .0028 * k * abs(sz) ** .5
            verts.append((x, y, z))
    faces = []
    for i in range(STATIONS):
        for j in range(RING):
            a = i * RING + j; b = i * RING + (j + 1) % RING
            faces.append((a, b, b + RING, a + RING))
    faces.append(tuple(reversed(range(RING))))
    faces.append(tuple(STATIONS * RING + j for j in range(RING)))
    upper = _mesh(f'Golfer_v3_{v}_Shoe_{side}', verts, faces, O.col)
    C.smooth(upper.data, 2, .35)
    solid_bvh = BVHTree.FromObject(upper, bpy.context.evaluated_depsgraph_get())

    # -- refined modern tour materials
    mats = dict(
        leather=O.mat('shoe leather', P['shoe'], .38, normal_image=O.textures.normal('leather'), normal_strength=.14, specular=.38),
        panel=O.mat('shoe panel', P.get('shoe_panel', '#E2E5EC'), .48, normal_image=O.textures.normal('leather'), normal_strength=.18, specular=.30),
        navy=O.mat('shoe trim', P['navy'], .46, specular=.34),
        accent=O.mat('shoe accent', P['accent'], .45, specular=.36),
        lining=O.mat('shoe lining', P.get('shoe_lining', '#ECEAE4'), .82),
    )
    me = upper.data
    me.materials.clear()
    me.materials.append(mats['leather'])

    # -- contoured athletic ankle opening: lower dip under ankle bones, higher Achilles heel pillow
    # Cut cleanly with a curved opening (no harsh flat slant) by pulling opening verts first, then bisecting.
    cut_p = V((ankle.x, ankle.y + .012 * k, ankle.z - .011 * k))
    cut_n = V((0, .30, 1)).normalized()
    C.cut_plane(upper, cut_p, cut_n, keep_positive=False)

    # Sculpt the opening rim cleanly: gentle Achilles rise at back, clean dip under both ankle bones.
    loops = O._loops(upper)
    rim = max(loops, key=len) if loops else []
    if rim:
        co_u = C.coords(me)
        for i in rim:
            p = co_u[i]
            t = (y0 - p[1]) / length
            # Back heel collar rises softly for comfort; sides dip cleanly below malleoli.
            back_rise = .0085 * k * ease((.14 - t) / .14)
            side_dip = -.0045 * k * math.exp(-((t - .24) / .09) ** 2)
            co_u[i][2] += back_rise + side_dip
        C.set_coords(me, co_u)
        C.smooth(me, 2, .3, pin=set(rim))

    rim_pts = [V(me.vertices[i].co) for i in rim]
    C.solidify(upper, .0024 * k, -1)
    TX.scale_uv_box(upper, 36)
    parts = [upper]

    # -- sleek flush padded collar cuff ONLY around the heel & sides (stops cleanly at throat, never crosses tongue!)
    if len(rim_pts) > 8:
        throat_y = ankle.y - .040 * k
        # Sort rim points into a single open U-arc starting on one side of the throat, going round heel to the other side.
        u_pts = [p for p in rim_pts if p.y > throat_y]
        if len(u_pts) >= 6:
            cx_a = ankle.x; cy_a = ankle.y + .005 * k
            # Angle around ankle: 0 = heel (+Y), +-pi = front (-Y). Sort from -angle to +angle around heel!
            u_pts.sort(key=lambda p: math.atan2(p.x - cx_a, p.y - cy_a))
            # Smooth the U-arc and hug it snugly inward toward the sock (zero dark gap or flared rim).
            for _ in range(3):
                u_pts = [u_pts[0]] + [(u_pts[i - 1] + u_pts[i] * 2 + u_pts[i + 1]) * .25 for i in range(1, len(u_pts) - 1)] + [u_pts[-1]]
            hug_pts = []
            for p in u_pts:
                in_dir = V((cx_a - p.x, cy_a - p.y, 0))
                if in_dir.length > 1e-6:
                    in_dir.normalize()
                hug_pts.append(p + in_dir * (.0014 * k) + V((0, 0, .0002 * k)))
            radii_c = []
            n_u = len(hug_pts)
            for idx_u in range(n_u):
                end_taper = min(1.0, min(idx_u, n_u - 1 - idx_u) / 3.0)
                s_r = .50 + .50 * ease(end_taper)
                radii_c.append((.0022 * k * s_r, .0020 * k * s_r))
            pad = C.tube(f'Golfer_v3_{v}_ShoeCollar_{side}', hug_pts,
                         radii_c, O.col, 10, closed=False, caps=True)
            pad.data.materials.append(mats['lining'])
            parts.append(pad)

    # -- smooth geometric upper overlays (clean curves, ZERO jagged polygon stair-stepping!)
    # 1. Sculpted heel counter wrap (back of shoe, in crisp subtle tour panel leather)
    heel_grid = [[(r / 6, c_i / 14) for c_i in range(15)] for r in range(7)]
    def eval_heel(uv):
        rv, cv = uv
        ang = mix(-math.pi * .44, math.pi * .44, cv)          # wraps cleanly around the back heel
        t_h = .02 + .17 * (1 - math.cos(ang)) * .55
        cx = float(np.interp(t_h, ts, xm))
        y = mix(y0, y1, t_h)
        base = sole_bottom(t_h) + sole_thick(t_h) + .001 * k
        top_h = ankle.z - .010 * k + .008 * k * (math.cos(ang) ** 1.5)
        z = mix(base, top_h, rv)
        d = V((math.sin(ang), math.cos(ang), 0)).normalized()
        return V((cx, y - .03 * k, z)) + d * .16, -d
    heel_cap = _project_patch(f'Golfer_v3_{v}_ShoeHeel_{side}', heel_grid, eval_heel, solid_bvh, .0007 * k, O.col, .0007 * k)
    if heel_cap is not None:
        TX.scale_uv_box(heel_cap, 36)
        heel_cap.data.materials.append(mats['panel'])
        parts.append(heel_cap)

    # 2. Accent Achilles heel pull-tab (crisp vertical tour detail at back center)
    tab_grid = [[(r / 4, c_i / 4) for c_i in range(5)] for r in range(5)]
    def eval_tab(uv):
        rv, cv = uv
        ang = mix(-.16, .16, cv)
        cx = float(np.interp(.04, ts, xm))
        z = mix(ankle.z - .028 * k, ankle.z - .002 * k, rv)
        d = V((math.sin(ang), math.cos(ang), 0)).normalized()
        return V((cx, y0 - .02 * k, z)) + d * .14, -d
    heel_tab = _project_patch(f'Golfer_v3_{v}_ShoeTab_{side}', tab_grid, eval_tab, solid_bvh, .0013 * k, O.col, .0009 * k)
    if heel_tab is not None:
        heel_tab.data.materials.append(mats['navy'] if v == 'female' else mats['accent'])
        parts.append(heel_tab)

    # 3. Clean sleek midfoot tour saddle wings (medial & lateral sides, tapered chevron profile)
    for lat in (-1, 1):
        sad_grid = [[(r / 6, c_i / 8) for c_i in range(9)] for r in range(7)]
        def eval_sad(uv, lat=lat):
            rv, cv = uv
            # Slight dynamic forward sweep from bottom (sole) up toward the lacing eyestay!
            t_s = mix(.34 + .06 * rv, .58 + .04 * rv, cv)
            y = mix(y0, y1, t_s)
            cx = float(np.interp(t_s, ts, xm))
            base = sole_bottom(t_s) + sole_thick(t_s) + .0015 * k
            # Taper height cleanly near the top eyestay.
            top_s = mix(ankle.z - .022 * k, ankle.z - .030 * k, cv)
            z = mix(base, top_s, rv)
            d = V((lat, 0, .18 * rv)).normalized()
            return V((cx, y, z)) + d * .16, -d
        wing = _project_patch(f'Golfer_v3_{v}_ShoeSaddle_{side}_{lat}', sad_grid, eval_sad, solid_bvh, .00075 * k, O.col, .0006 * k)
        if wing is not None:
            TX.scale_uv_box(wing, 36)
            wing.data.materials.append(mats['panel'])
            parts.append(wing)

        # Crisp thin tour accent stripe along the saddle's rear edge
        acc_grid = [[(r / 5, c_i / 2) for c_i in range(3)] for r in range(6)]
        def eval_acc(uv, lat=lat):
            rv, cv = uv
            t_s = mix(.335 + .06 * rv, .365 + .06 * rv, cv)
            y = mix(y0, y1, t_s)
            cx = float(np.interp(t_s, ts, xm))
            base = sole_bottom(t_s) + sole_thick(t_s) + .002 * k
            top_s = ankle.z - .022 * k
            z = mix(base, top_s, rv)
            d = V((lat, 0, .18 * rv)).normalized()
            return V((cx, y, z)) + d * .16, -d
        stripe = _project_patch(f'Golfer_v3_{v}_ShoeStripe_{side}_{lat}', acc_grid, eval_acc, solid_bvh, .0011 * k, O.col, .0005 * k)
        if stripe is not None:
            stripe.data.materials.append(mats['navy'] if v == 'female' else mats['accent'])
            parts.append(stripe)

    # -- plush contoured tongue rising cleanly up the instep (smooth profile so trouser hems glide over it)
    rows_t = []
    cx0 = ankle.x + sgn * .0025
    across = np.linspace(-1, 1, 7)
    def tongue_row(cast, half_w, lift):
        row = []
        for s in across:
            q = cast(cx0 + s * half_w)
            if q is None:
                return None
            row.append(q + lift * (1 - .32 * s * s))
        return row
    for y, hw in ((ankle.y - .072 * k, .018 * k), (ankle.y - .056 * k, .020 * k)):
        def cast(x, y=y):
            hit = O.bvh.ray_cast(V((x, y, ankle.z + .06 * k)), V((0, 0, -1)), .3)
            return hit[0] if hit[0] is not None and hit[0].z > .02 * k else None
        r = tongue_row(cast, hw, V((0, 0, .0062 * k)))
        if r:
            rows_t.append(r)
    for z, hw, lf in ((ankle.z - .014 * k, .020 * k, .0056),
                      (ankle.z - .004 * k, .019 * k, .0050),
                      (ankle.z + .004 * k, .017 * k, .0042),
                      (ankle.z + .010 * k, .013 * k, .0034)):
        def cast(x, z=z):
            hit = O.bvh.ray_cast(V((x, ankle.y - .3, z)), V((0, 1, 0)), .6)
            return hit[0]
        r = tongue_row(cast, hw, V((0, -lf * k, 0)))
        if r:
            rows_t.append(r)
    tongue = None
    if len(rows_t) >= 4:
        nacross = len(across)
        tv = [p for r in rows_t for p in r]
        tf = [(i * nacross + j, i * nacross + j + 1, (i + 1) * nacross + j + 1, (i + 1) * nacross + j)
              for i in range(len(rows_t) - 1) for j in range(nacross - 1)]
        tongue = _mesh(f'Golfer_v3_{v}_ShoeTongue_{side}', tv, tf, O.col)
        sub = tongue.modifiers.new('Tongue density', 'SUBSURF'); sub.levels = 2
        with bpy.context.temp_override(object=tongue, active_object=tongue, selected_objects=[tongue]):
            bpy.ops.object.modifier_apply(modifier=sub.name)
        C.solidify(tongue, .0034 * k, -1)
        for poly in tongue.data.polygons:
            poly.use_smooth = True
        tongue.data.materials.append(mats['leather'])
        TX.scale_uv_box(tongue, 36)
        parts.append(tongue)

    # -- crisp woven flat laces seated snugly on the tongue + clean eyelets + tidy compact bow
    lace_col = P.get('laces', '#F6F5F0' if v == 'male' else P['navy'])
    lace_mat = O.mat('laces', lace_col, .74, normal_image=O.textures.normal('rib'), normal_strength=.35)
    eye_mat = O.mat('eyelet', '#A4AAB2', .32, metal=.85)
    rows_l = 5; gap = .0175 * k
    grid = []
    lace_bvh = BVHTree.FromObject(tongue, bpy.context.evaluated_depsgraph_get()) if tongue is not None else solid_bvh
    def on_shoe(x, y, lift):
        best = None
        for bvh in (lace_bvh, solid_bvh):
            hit = bvh.ray_cast(V((x, y, .4)), V((0, 0, -1)), .6)
            if hit[0] is not None and (best is None or hit[0].z > best.z):
                best = hit[0].copy()
        return None if best is None else best + V((0, 0, lift))
    for r in range(rows_l):
        y = mix(ankle.y - .120 * k, ankle.y - .058 * k, r / (rows_l - 1))
        cx = float(np.interp((y0 - y) / length, ts, xm))
        spread = gap * (1 + .10 * r / (rows_l - 1))
        grid.append((y, cx - spread, cx + spread, cx))
    lace_parts = []; eyelets = []
    def lace(a, b, sag=.0):
        pts = []
        for u in np.linspace(0, 1, 9):
            q = on_shoe(mix(a[0], b[0], u), mix(a[1], b[1], u), .0010 * k + sag * math.sin(math.pi * u))
            if q is not None:
                pts.append(q)
        if len(pts) >= 4:
            lace_parts.append(C.tube(f'Golfer_v3_{v}_Lace', pts, [(.0024 * k, .00078 * k)] * len(pts), O.col, 6))
    for r in range(rows_l):
        y, xl, xr, cx = grid[r]
        for x in (xl, xr):
            q = on_shoe(x, y, .0005 * k)
            if q is not None:
                e = C.tube(f'Golfer_v3_{v}_Eyelet', [q - V((0, 0, .0010 * k)), q + V((0, 0, .0005 * k))], [.0026 * k, .0026 * k], O.col, 10)
                eyelets.append(e)
        if r == 0:
            lace((xl, y), (xr, y))
        if r < rows_l - 1:
            y2, xl2, xr2, _ = grid[r + 1]
            lace((xl, y), (xr2, y2), .00055 * k); lace((xr, y), (xl2, y2), .0)
    # Compact tidy bow lying close to the top of the tongue.
    y, xl, xr, cx = grid[-1]
    knot = on_shoe(cx, y + .004 * k, .0024 * k)
    if knot is not None:
        for s2 in (-1, 1):
            loop = []
            for u in np.linspace(0, 1, 9):
                a = math.pi * u
                p = knot + V((s2 * (.003 + .015 * math.sin(a)) * k, (.002 - .008 * math.sin(a)) * k, (.0015 + .0038 * math.sin(a) ** .8 * (1 - .5 * u)) * k))
                loop.append(p)
            lace_parts.append(C.tube(f'Golfer_v3_{v}_Bow', loop, [(.0020 * k, .0008 * k)] * len(loop), O.col, 6))
            end = [knot + V((s2 * .0025 * k, -.001 * k, .0012 * k)),
                   knot + V((s2 * .010 * k, -.011 * k, -.0005 * k)),
                   knot + V((s2 * .014 * k, -.021 * k, -.0035 * k))]
            lace_parts.append(C.tube(f'Golfer_v3_{v}_BowEnd', end, [(.0019 * k, .00075 * k)] * 3, O.col, 6))
        lace_parts.append(C.tube(f'Golfer_v3_{v}_Knot', [knot - V((.0034 * k, 0, 0)), knot + V((.0034 * k, 0, 0))], [(.0028 * k, .0022 * k)] * 2, O.col, 8))
    lj = C.join(lace_parts, f'Golfer_v3_{v}_Laces_{side}')
    if lj:
        TX.scale_uv_box(lj, 120)
        lj.data.materials.clear(); lj.data.materials.append(lace_mat); parts.append(lj)
    ej = C.join(eyelets, f'Golfer_v3_{v}_Eyelets_{side}')
    if ej:
        ej.data.materials.clear(); ej.data.materials.append(eye_mat); parts.append(ej)

    # -- sculpted athletic midsole + dark/gum outsole + tour soft cleats
    def outline(grow):
        # Smooth continuous perimeter avoiding degenerate sharp chord/pinch at toe & heel tips.
        pts = [(xm[i] + half[i] + grow, mix(y0, y1, ts[i])) for i in range(1, len(ts) - 1)]
        # Smooth rounded toe arc (3 points spanning +x -> center -> -x)
        r_toe = max(.004 * k, half[-2] + grow)
        pts.append((xm[-1] + r_toe * .48, y1 + .0010 * k - max(0.0, grow) * .55))
        pts.append((xm[-1], y1 - max(0.0, grow) * .85))
        pts.append((xm[-1] - r_toe * .48, y1 + .0010 * k - max(0.0, grow) * .55))
        pts += [(xm[i] - half[i] - grow, mix(y0, y1, ts[i])) for i in range(len(ts) - 2, 0, -1)]
        # Smooth rounded heel arc (3 points spanning -x -> center -> +x)
        r_heel = max(.004 * k, half[1] + grow)
        pts.append((xm[0] - r_heel * .48, y0 - .0010 * k + max(0.0, grow) * .55))
        pts.append((xm[0], y0 + max(0.0, grow) * .85))
        pts.append((xm[0] + r_heel * .48, y0 - .0010 * k + max(0.0, grow) * .55))
        # Two gentle periodic smoothing passes guarantee a silky-round toe & heel bumper.
        n_p = len(pts)
        for _ in range(2):
            pts = [((pts[i - 1][0] + 2 * pts[i][0] + pts[(i + 1) % n_p][0]) * .25,
                    (pts[i - 1][1] + 2 * pts[i][1] + pts[(i + 1) % n_p][1]) * .25) for i in range(n_p)]
        return pts
    n_out = len(outline(0.0))
    def t_of(y):
        return max(0.0, min(1.0, (y0 - y) / length))
    # Contoured athletic midsole cross-section: slight outward heel stability flare, sculpted mid groove.
    profile = [(-.0010, 0.0), (.0026, .18), (.0038, .50), (.0032, .80), (.0014, .96), (.0002, 1.0)]
    sv = []; sf = []
    for flare, share in profile:
        for x, y in outline(flare * k):
            t = t_of(y)
            heel_flare = .0015 * k * ease((.26 - t) / .24) * math.sin(math.pi * share)
            dx = x - float(np.interp(t, ts, xm))
            sv.append((x + (math.copysign(heel_flare, dx) if abs(dx) > 1e-4 else 0.0), y, sole_bottom(t) + sole_thick(t) * share))
    for l in range(len(profile) - 1):
        for j in range(n_out):
            a = l * n_out + j; b = l * n_out + (j + 1) % n_out
            sf.append((a, b, b + n_out, a + n_out))
    sf.append(tuple(reversed(range(n_out)))); sf.append(tuple((len(profile) - 1) * n_out + j for j in range(n_out)))
    sole = _mesh(f'Golfer_v3_{v}_Sole_{side}', sv, sf, O.col, smooth=True, sharp=42)
    sole.data.materials.append(O.mat('midsole', P['sole'], .52, specular=.28))
    sole.data.materials.append(O.mat('outsole', P['outsole'], .80))
    sole.data.materials.append(O.mat('sole clip', P['navy'] if v == 'female' else P['accent'], .45, specular=.35))
    for p in sole.data.polygons:
        t = t_of(p.center.y)
        sb = sole_bottom(t); st = sole_thick(t)
        if p.center.z < sb + st * .23:
            p.material_index = 1
        elif t < .22 and sb + st * .62 < p.center.z < sb + st * .94:
            # Sleek heel stabilizer clip along upper midsole heel rim.
            p.material_index = 2
    parts.append(sole)

    # Soft tour cleats seated cleanly on z = 0.
    cleats = []
    for t, across in ((.15, -.45), (.15, .45), (.30, .0), (.58, -.55), (.58, .55), (.72, .0), (.84, -.35), (.84, .35)):
        cx = float(np.interp(t, ts, xm)) + across * float(np.interp(t, ts, half))
        y = mix(y0, y1, t); zb = sole_bottom(t)
        cleats.append(C.tube(f'Golfer_v3_{v}_Cleat', [V((cx, y, zb + .0005 * k)), V((cx, y, max(0.0, zb - .0030 * k)))],
                             [.0070 * k, .0048 * k], O.col, 10))
    cj = C.join(cleats, f'Golfer_v3_{v}_Cleats_{side}')
    if cj:
        cj.data.materials.clear(); cj.data.materials.append(O.mat('cleat', P.get('cleat', '#262A32'), .7)); parts.append(cj)

    for ob in parts:
        foot_weights(ob, side, ball.y)
        ob.parent = O.rig
        mod = ob.modifiers.new('Golfer rig', 'ARMATURE'); mod.object = O.rig
        O.parts.append(ob)
    return dict(parts=parts, top=float(max(p.z for p in rim_pts)) if rim_pts else ankle.z, length=float(length))
