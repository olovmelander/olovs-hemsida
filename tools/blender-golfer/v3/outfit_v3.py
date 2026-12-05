"""Outfits, hair and materials for the v3/v4 golfers.

Original Scandinavian tour golf designs for Banvy's courses (no likeness of any
existing game's character):
  female -- warm terracotta-coral performance pique polo with crisp warm-ivory
            tailored collar, sleeve bands and flag, deep midnight-navy tailored
            mid-thigh athletic shorts with slash pockets and sea-teal belt,
            low-profile ivory visor with midnight-navy underbill, sculpted
            chestnut hair with face-framing wisps and lush plait braid, Cabretta
            glove, petite gold huggie hoops, and modern athletic tour shoes.
  male   -- tour cobalt-blue performance pique polo with integrated warm-gold
            collar tipping and flag, tailored warm-sand golf chinos with slash
            pockets and cognac leather belt, low-profile structured ivory tour
            cap with real open keyhole back strap and tapered espresso fade hair,
            Cabretta glove, GPS sports watch, and white/gum athletic tour shoes.
"""
import bpy, bmesh, math
import numpy as np
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree
import os
import cloth_v3 as C
import drape_v3 as D
import textures_v3 as TX
from body_v3 import FS, FINGERS, TOES, FOREFOOT

# GOLFER_DRAPE=0 builds the garments as the shells they were until 12 November.
DRAPE = os.environ.get('GOLFER_DRAPE', '1') != '0'

PALETTE = {
    # Refined Scandinavian tour golf palettes: rich natural colour, crisp tailored contrast.
    'female': dict(skin='#E7B89A', polo='#DE5444', trim='#F7F4EC', navy='#1B2B4B', hair='#4B3120', hair_hi='#946943',
                   shoe='#FAF8F4', shoe_panel='#E2E5EC', shoe_lining='#ECEAE4', accent='#DE5444', sole='#F8F6F1',
                   outsole='#1B2B4B', laces='#1B2B4B', lip='#C45652', iris='#347FA3',
                   headwear='#FAF8F4', bill_under='#1B2B4B', trousers='#1B2B4B', belt='#2B8A88', tie='#2B8A88'),
    'male': dict(skin='#B07757', polo='#2253A8', trim='#EAC65C', navy='#17336B', hair='#1E1612', hair_hi='#3D2C22',
                 shoe='#FAF8F4', shoe_panel='#E3E2DD', shoe_lining='#EAE8E2', accent='#2253A8', sole='#F5F2EB',
                 outsole='#A87643', laces='#F6F4EE', trousers='#DED2BA', belt='#8C4A22',
                 lip='#945249', iris='#5E3B20', headwear='#FAF8F4', bill_under='#1B3F85', tie='#EAC65C'),
}



def material(name, rgb, rough=.6, metal=0.0):
    return C.material(name, rgb, rough, metal)


def plain_materials(G):
    G['body'].data.materials.clear()
    G['body'].data.materials.append(C.material('Golfer v3 | skin', '#DDB096', .55))
    for e in G['eyes']:
        e.data.materials.clear(); e.data.materials.append(C.material('Golfer v3 | eye', '#EEEDEA', .2))


class Outfit:
    def __init__(self, G, col):
        self.G = G; self.col = col
        self.v = G['variant']; self.P = PALETTE[self.v]
        self.body = G['body']; self.me = self.body.data; self.J = G['joints']; self.rig = G['rig']
        self.k = self.J['head_top'].z / (1.68 if self.v == 'female' else 1.80)
        self.fs = C.face_sets(self.me)
        self.centre = [p.center.copy() for p in self.me.polygons]
        self.hide = np.zeros(len(self.me.polygons), dtype=bool)
        self.parts = []
        self.bvh = BVHTree.FromObject(self.body, bpy.context.evaluated_depsgraph_get())
        J = self.J
        self.hip_z = (J['hip_L'].z + J['hip_R'].z) / 2
        self.waist_z = self.hip_z + .135 * self.k
        self.mats = {}
        self.textures = TX.Library(self.v)

    # -- helpers -------------------------------------------------------------------
    def mask(self, sets=None, pred=None):
        m = np.ones(len(self.fs), dtype=bool) if sets is None else np.isin(self.fs, list(sets))
        if pred is not None:
            m &= np.array([pred(c) for c in self.centre])
        return m

    def keep_off_body(self, ob, gap):
        """Push any vertex that sank under the skin back out to a minimum gap."""
        me = ob.data; co = C.coords(me)
        for i, p in enumerate(co):
            hit = self.bvh.find_nearest(V(p))
            if hit[0] is None:
                continue
            loc, nrm = hit[0], hit[1]
            d = (V(p) - loc).dot(nrm)
            if d < gap:
                co[i] = np.array(loc + nrm * gap)
        C.set_coords(me, co)

    def clamp_drift(self, ob, used, limit):
        """No garment vertex may wander far from the skin it was cut from."""
        co = C.coords(ob.data); body = C.coords(self.me)[used]
        d = co - body; n = np.linalg.norm(d, axis=1)
        far = n > limit
        if far.any():
            co[far] = body[far] + d[far] / n[far, None] * limit
            C.set_coords(ob.data, co)
        return int(far.sum())

    def finish(self, ob, mat, thickness=None, weights=True, offset=-1.0, smooth_weights=3):
        if mat is not None and not ob.data.uv_layers and any(n.type == 'TEX_IMAGE' for n in mat.node_tree.nodes):
            TX.scale_uv_box(ob, 40)
        if thickness:
            C.solidify(ob, thickness, offset)
        if mat is not None:
            ob.data.materials.clear(); ob.data.materials.append(mat)
        if weights:
            C.smooth_weights(ob, smooth_weights)
        ob.parent = self.rig
        mod = ob.modifiers.new('Golfer rig', 'ARMATURE'); mod.object = self.rig
        self.parts.append(ob)
        return ob

    def mat(self, key, color, rough=.7, **kw):
        name = f'Golfer v3 {self.v} | {key}'
        kw.setdefault('specular', .26)        # cloth and leather: a soft, low highlight
        kw.setdefault('ao', True)
        if name not in self.mats:
            self.mats[name] = C.material(name, color, rough, **kw)
        return self.mats[name]

    def arm_frame(self, side):
        sh = self.rig.data.bones['UpperArm_' + side].head_local
        el = self.rig.data.bones['UpperArm_' + side].tail_local
        return sh, el

    # -- polo -------------------------------------------------------------------------
    def polo(self):
        P = self.P; k = self.k; J = self.J
        hem = self.waist_z - (.035 if self.v == 'female' else .025) * k
        sleeve = .40 if self.v == 'female' else .50
        neck_top = J['neck_base'].z + .028 * k   # the torso set runs on up the nape
        def pred(c):
            return hem - .02 < c.z < neck_top
        m = self.mask({FS['torso'], FS['belly'], FS['pelvis'], FS['upper_L'], FS['upper_R']}, pred)
        # Upper arms only down to a little past the sleeve.
        for side in 'LR':
            sh, el = self.arm_frame(side); ax = (el - sh)
            L = ax.length; ax.normalize()
            for i, c in enumerate(self.centre):
                if m[i] and self.fs[i] in (FS['upper_' + side],):
                    if (V(c) - sh).dot(ax) / L > sleeve + .12:
                        m[i] = False
        ob, used = C.extract(self.body, m, f'Golfer_v3_{self.v}_Polo', self.col)
        me = ob.data
        C.inflate(me, ((.0108 if self.v == 'female' else .0116) if DRAPE else (.0090 if self.v == 'female' else .0096)) * k)
        # Bridge the hollows of the trunk (not the arms).
        co = C.coords(me)
        trunk = [i for i, p in enumerate(co) if abs(p[0]) < .145 * k or p[2] > J['shoulder_L'].z - .03]
        C.bridge_slices(me, (0, 0, 0), (0, 0, 1), .95 if self.v == 'female' else .88, step=.012, select=trunk)
        for side in 'LR':
            sh, el = self.arm_frame(side); ax = (el - sh).normalized()
            co = C.coords(me)
            arm = [i for i, p in enumerate(co) if (V(p) - sh).dot(ax) > .03 and (V(p) - (sh + ax * (V(p) - sh).dot(ax))).length < .09 * k]
            if arm:
                C.bridge_slices(me, sh, ax, .68, step=.012, select=arm)
        if DRAPE:
            # The cut: the trunk hangs smoothly from chest and shoulder blades to the waistband.
            co = C.coords(me)
            trunk = np.array([i for i, p in enumerate(co) if abs(p[0]) < .155 * k])
            cy = float(co[trunk, 1].mean())
            C.hang(me, trunk, (0.0, cy), self.waist_z + .005 * k, J['shoulder_L'].z - .075 * k,
                   drop=.28 if self.v == 'female' else .44)
        C.smooth(me, 24, .48, pin=C.boundary_vertices(me))
        self.keep_off_body(ob, (.0058 if self.v == 'female' else .0066) * k)
        C.smooth(me, 6, .35, pin=C.boundary_vertices(me))
        self.keep_off_body(ob, (.0048 if self.v == 'female' else .0052) * k)
        self.clamp_drift(ob, used, (.065 if DRAPE else .042) * k)
        self.tuck(ob)
        if not DRAPE:
            self.folds(ob, sleeve)
        # Hem and sleeve cuts.
        C.cut_plane(ob, (0, 0, hem), (0, 0, 1), keep_positive=True)
        for side in 'LR':
            sh, el = self.arm_frame(side); ax = (el - sh)
            point = sh + ax * sleeve
            self._cut_arm(ob, side, point, -ax.normalized())
        # Refined athletic sleeve ease toward the opening (clean taper, no boxy wings).
        co = C.coords(me); n = C.normals(me)
        bnd = C.boundary_vertices(me)
        add = np.zeros(len(co))
        for side in 'LR':
            sh, el = self.arm_frame(side); ax = el - sh; L = ax.length; ax.normalize()
            for i, p in enumerate(co):
                t = (V(p) - sh).dot(ax) / L
                radial = (V(p) - (sh + ax * t * L)).length
                if t > .08 and radial < .095 * k:
                    add[i] = max(add[i], (.0078 if DRAPE else .0065) * k * smooth_np((t - (sleeve - .30)) / .28))
        for i, p in enumerate(co):
            if abs(p[0]) > .17 * k and i in bnd:
                add[i] = max(add[i], .0025 * k)
        C.inflate(me, add)
        # The sleeve openings are hemmed round: each boundary ring is relaxed in place
        # (the cut leaves a ragged edge where the bisect crosses the arm's triangles).
        nbrs = {}
        bm = bmesh.new(); bm.from_mesh(me)
        for e in bm.edges:
            if e.is_boundary:
                a_, b_ = e.verts[0].index, e.verts[1].index
                nbrs.setdefault(a_, []).append(b_); nbrs.setdefault(b_, []).append(a_)
        bm.free()
        co = C.coords(me)
        arm_edge = [i for i in nbrs if abs(co[i][0]) > .15 * k and len(nbrs[i]) == 2]
        for _ in range(8):
            new = co.copy()
            for i in arm_edge:
                new[i] = co[i] * .5 + (co[nbrs[i][0]] + co[nbrs[i][1]]) * .25
            co = new
        C.set_coords(me, co)
        if DRAPE:
            self.mark_sleeve_bands(ob, sleeve)
            self.drape_polo(ob, sleeve)
        self.polo_ob = ob
        loops = self._loops(ob)
        nb = V((0, J['neck_base'].y, J['neck_base'].z))
        def neck_score(L):
            pts = [V(C.coords(me)[i]) for i in L]; c = sum(pts, V()) / len(pts)
            r = max((p - c).length for p in pts)
            return (c - nb).length + (1.0 if r > .14 * k else 0.0)
        neck = min(loops, key=neck_score)
        self.neck_loop = [V(C.coords(me)[i]) for i in neck]
        self.sleeve_loops = [L for L in loops if L is not neck and np.mean([abs(C.coords(me)[i][0]) for i in L]) > .15 * k]
        self.sleeve_pts = [[V(C.coords(me)[i]) for i in L] for L in self.sleeve_loops]
        pique = self.textures.normal('pique')
        polo_mat = self.mat('polo pique', P['polo'], .86, normal_image=pique, normal_strength=.45, specular=.18)
        TX.cylinder_uv(ob, (0, 0, 0), (0, 0, 1), 55)
        # Clearing a mesh's materials resets every face's slot: read the band flags first.
        self.band_mask = [p.material_index == 1 for p in me.polygons]
        self.finish(ob, polo_mat, None, smooth_weights=3)
        self._clean_polo_weights(ob, sleeve)
        hidden = C.shrink_mask(self.me, m & np.array([c.z > hem + .015 for c in self.centre]), 2)
        for side in 'LR':
            sh, el = self.arm_frame(side); ax = el - sh; L = ax.length; ax.normalize()
            for i, c in enumerate(self.centre):
                if hidden[i] and self.fs[i] == FS['upper_' + side] and (V(c) - sh).dot(ax) / L > sleeve - .06:
                    hidden[i] = False
        self.hide |= hidden
        self.collar(); self.placket()
        if DRAPE:
            self.cut_sleeve_bands()
        else:
            self.sleeve_bands()
        bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
        chest = J['shoulder_L'].lerp(J['shoulder_R'], .5)
        o = V((.085 * k, -.5, J['shoulder_L'].z - .085 * k))
        hit = bvh.ray_cast(o, V((0, 1, 0)), 1)
        self.polo_seams(ob)
        if hit[0] is not None:
            self.emblem(f'Golfer_v3_{self.v}_ChestFlag', hit[0], hit[1], .017,
                        '#FBF9F4' if self.v == 'female' else P['trim'], '#FBF9F4' if self.v == 'female' else P['trim'],
                        weights_from=ob)

    def _clean_polo_weights(self, ob, sleeve):
        """Gently clear torso bleed strictly on the free outer sleeve tip, then smooth so armpits never tear."""
        k = self.k; me = ob.data
        gnames = {g.index: g.name for g in ob.vertex_groups}
        torso_bones = {'Hips', 'Spine', 'Chest', 'UpperChest', 'Neck'}
        for side, sgn in (('L', 1), ('R', -1)):
            sh, el = self.arm_frame(side); ax = el - sh; L = ax.length; ax.normalize()
            arm_bone = 'UpperArm_' + side
            for v in me.vertices:
                p = v.co
                t = (p - sh).dot(ax) / L
                radial = (p - (sh + ax * t * L)).length
                # Strictly free outer sleeve (never touching ribcage or armpit gusset).
                if t > .26 and t < sleeve + .08 and radial < .066 * k and sgn * p.x > abs(sh.x) + .026 * k:
                    pure = smooth_np((t - .26) / .18)
                    wmap = {gnames[ge.group]: ge.weight for ge in v.groups if ge.weight > 1e-4}
                    stripped = 0.0
                    for bn in list(wmap):
                        if bn in torso_bones:
                            drop = wmap[bn] * pure
                            wmap[bn] -= drop
                            stripped += drop
                    if stripped > 1e-4:
                        wmap[arm_bone] = wmap.get(arm_bone, 0.0) + stripped
                        top = sorted(((n, w) for n, w in wmap.items() if w > 1e-4), key=lambda kv: -kv[1])[:4]
                        tot = sum(w for _, w in top) or 1.0
                        for ge in list(v.groups):
                            ob.vertex_groups[ge.group].remove([v.index])
                        for n, w in top:
                            g = ob.vertex_groups.get(n) or ob.vertex_groups.new(name=n)
                            g.add([v.index], w / tot, 'REPLACE')
        # Light post-smooth ensures a seamless transition across the armhole (zero armpit tear or chest ridge).
        C.smooth_weights(ob, 2)

    def mark_sleeve_bands(self, ob, sleeve):
        """Score the sleeves a band's width in from each hem, and flag the cloth beyond the score.

        The band is the sleeve's own cloth (a second material slot survives the
        subdivision and the drape), so it follows every fold of the sleeve it hems.
        """
        k = self.k; me = ob.data
        width = (.016 if self.v == 'female' else .0085) * k
        me.materials.clear()
        for name in ('polo', 'band'):
            me.materials.append(bpy.data.materials.get('Golfer v3 | slot ' + name) or bpy.data.materials.new('Golfer v3 | slot ' + name))
        for side in 'LR':
            sh, el = self.arm_frame(side); ax = el - sh; L = ax.length; ax.normalize()
            point = sh + ax * (sleeve * L) - ax * width
            def on_arm(c):
                t = (c - sh).dot(ax)
                return t > .18 * L and (c - (sh + ax * t)).length < .12 * self.k
            bm = bmesh.new(); bm.from_mesh(me)
            layer = bm.faces.layers.int.get('body_face_set')
            arm_set = FS['upper_' + side]
            faces = [f for f in bm.faces if (layer is None or f[layer] == arm_set) and on_arm(f.calc_center_median())]
            geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
            bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=point, plane_no=ax)
            n = 0
            for f in bm.faces:
                c = f.calc_center_median()
                if (layer is None or f[layer] == arm_set) and on_arm(c) and (c - point).dot(ax) > 0:
                    f.material_index = 1; n += 1
            bm.to_mesh(me); bm.free(); me.update()
            print('BAND', side, n, 'faces')

    def cut_sleeve_bands(self):
        """Lift each flagged band off the sleeve as its own ribbed strip (a hem's doubled cloth)."""
        P = self.P; k = self.k
        polo = self.polo_ob; me = polo.data
        mask = self.band_mask
        if not any(mask) or len(mask) != len(me.polygons):
            print('BAND none', sum(mask), len(mask), len(me.polygons))
            return
        band, used = C.extract(polo, mask, f'Golfer_v3_{self.v}_SleeveBands', self.col)
        # Follow the cleaned polo sleeve weights (pure UpperArm + smooth Clavicle on inner upper arm,
        # zero torso bleed -> smooth overhead arm raise with zero bicep poke-through or cuff buckling).
        C.transfer_weights(band, polo)
        C.smooth_weights(band, 2)
        gnames_b = {g.index: g.name for g in band.vertex_groups}
        torso_bones = {'Hips', 'Spine', 'Chest', 'UpperChest', 'Neck'}
        for v in band.data.vertices:
            arm_b = 'UpperArm_L' if v.co.x >= 0 else 'UpperArm_R'
            wmap = {gnames_b[ge.group]: ge.weight for ge in v.groups if ge.weight > 1e-4}
            stripped = 0.0
            for bn in list(wmap):
                if bn in torso_bones:
                    stripped += wmap.pop(bn)
            if stripped > 1e-4 or not wmap:
                wmap[arm_b] = wmap.get(arm_b, 0.0) + (stripped if stripped > 1e-4 else 1.0)
                top = sorted(wmap.items(), key=lambda kv: -kv[1])[:4]
                tot = sum(w for _, w in top) or 1.0
                for ge in list(v.groups):
                    band.vertex_groups[ge.group].remove([v.index])
                for n, w in top:
                    g = band.vertex_groups.get(n) or band.vertex_groups.new(name=n)
                    g.add([v.index], w / tot, 'REPLACE')
        C.inflate(band.data, .0016 * k)
        rib = self.textures.normal('rib')
        mat = self.mat('sleeve band', P['trim'], .8, specular=.2, normal_image=rib, normal_strength=.5)
        self.finish(band, mat, .0014 * k, weights=False, offset=1.0)

    def drape_polo(self, ob, sleeve):
        """The polo as cloth: held at the collar seam and under the waistband, hanging everywhere else."""
        k = self.k; J = self.J; me = ob.data
        D.subdivide(ob, 1)
        self.keep_off_body(ob, .0045 * k)
        # The waistband and belt are built later: a stand-in for them, for the bloused shirt to rest on.
        top = self.waist_z + .005 * k
        band = C.band_collider(self.body, top - .05 * k, top - .002 * k, .0125 * k, 'Golfer v3 | waistband stand-in', self.col)
        co = C.coords(me)
        loops = self._loops(ob)
        nb = V((0, J['neck_base'].y, J['neck_base'].z))
        def neck_score(L):
            pts = co[L]; c = pts.mean(axis=0)
            return float(np.linalg.norm(c - np.array(nb))) + (1.0 if np.linalg.norm(pts - c, axis=1).max() > .14 * k else 0.0)
        neck = co[min(loops, key=neck_score)]
        pin = np.zeros(len(co))
        # Under the waistband the polo is held by the trousers.
        pin = np.maximum(pin, np.clip((top + .002 * k - co[:, 2]) / (.006 * k), 0, 1))
        # The collar seam holds the neckline, easing out over the yoke.
        d = np.array([np.linalg.norm(neck - p, axis=1).min() for p in co])
        pin = np.maximum(pin, np.clip(1 - (d - .008 * k) / (.022 * k), 0, 1))
        # A sleeve's hem is a stitched ring: it keeps its round opening (the band is fitted to it).
        for L in loops:
            pts = co[L]
            if np.abs(pts[:, 0]).mean() > .15 * k:
                dh = np.array([np.linalg.norm(pts - p, axis=1).min() for p in co])
                pin = np.maximum(pin, np.clip(1 - dh / (.012 * k), 0, 1))
        # In the armpit the cloth is trapped between arm and trunk; there it follows the cut.
        hold = np.zeros(len(co))
        for side, sgn in (('L', 1), ('R', -1)):
            shj = J['shoulder_' + side]
            A = np.array((shj.x - sgn * .035 * k, shj.y + .005, shj.z - .085 * k))
            da = np.linalg.norm(co - A, axis=1)
            hold = np.maximum(hold, np.clip(1 - (da - .035 * k) / (.05 * k), 0, 1))
        pin = np.maximum(pin, hold * .85)
        before = co.copy()
        D.drape(ob, [self.body, band], pin, frames=50, grow=.02, bending=.9, tension=22, shear=7,
                gap=.0035 * k, label=f'{self.v} polo')
        bpy.data.objects.remove(band, do_unlink=True)
        D.calm(ob, limit=.5)
        D.relax(ob, 1, .2)
        self.keep_off_body(ob, .0032 * k)
        # The sleeve bands are cut along the line where the two material slots meet: it stays as it is.
        slots = {}
        for p in me.polygons:
            for i in p.vertices:
                slots.setdefault(i, set()).add(p.material_index)
        seam = [i for i, m in slots.items() if len(m) > 1]
        D.thin(ob, .5, protect=seam, label=f'{self.v} polo')
        self.keep_off_body(ob, .003 * k)

    def tuck(self, ob):
        """Tucked in: snug under the waistband, bloused a little just above it.

        The blouse overhangs the trousers' top edge, so from above no gap between
        the shirt and the waistband shows.
        """
        k = self.k; me = ob.data
        top = self.waist_z + .005 * k                       # the trousers' top edge
        co = C.coords(me)
        for i, p in enumerate(co):
            z = p[2]
            if z > top + (.11 if DRAPE else .07) * k or abs(p[0]) > .2 * k:
                continue
            hit = self.bvh.find_nearest(V(p))
            if hit[0] is None:
                continue
            loc, nrm = hit[0], hit[1]
            gap = (V(p) - loc).dot(nrm)
            flat = V((nrm.x, nrm.y, 0))
            flat = flat.normalized() if flat.length > 1e-6 else nrm
            tuck = smooth_np((top - .004 * k - z) / (.02 * k))
            blouse = smooth_np((z - (top - .008 * k)) / (.014 * k)) * (1 - smooth_np((z - (top + .018 * k)) / (.05 * k)))
            a = math.atan2(p[0], -p[1])
            # Gathered: soft vertical folds where the fabric bunches over the band.
            gather = .55 + .45 * math.sin(11 * a + 1.7 * math.sin(3 * a)) * math.sin(7 * a + .6)
            if DRAPE:
                # Tailored athletic tuck: clean subtle blouse over the waistband (not bulky overhang).
                blouse = smooth_np((z - (top - .006 * k)) / (.02 * k)) * (1 - smooth_np((z - (top + .028 * k)) / (.068 * k)))
                g = mix(gap, .0035 * k, tuck) + (.0145 if self.v == 'male' else .0120) * k * blouse
                g = max(g, gap * (1 - tuck))
            else:
                g = mix(gap, .0035 * k, tuck) + (.0065 if self.v == 'male' else .0055) * k * blouse * (.55 + .9 * gather)
            co[i] = np.array(loc + nrm * g)
        C.set_coords(me, co)

    def folds(self, ob, sleeve):
        """Soft cloth folds a few millimetres deep: radiating from each armpit, rings on
        the sleeves and a low drape between the chest and the belt."""
        k = self.k; J = self.J; me = ob.data
        co = C.coords(me); nrm = C.normals(me)
        disp = np.zeros(len(co))
        fem = self.v == 'female'
        for side, sgn in (('L', 1), ('R', -1)):
            shj = J['shoulder_' + side]
            A = V((shj.x - sgn * .035 * k, shj.y + .005, shj.z - .085 * k))     # the armpit
            sh, el = self.arm_frame(side); ax = el - sh; L = ax.length; ax.normalize()
            for i, p in enumerate(co):
                P = V(p)
                t = (P - sh).dot(ax) / L
                radial = (P - (sh + ax * t * L)).length
                if t > .06 and radial < .1 * k and sgn * p[0] > abs(A.x) - .01:
                    # Sleeve rings, fading out at the shoulder and the opening.
                    env = math.sin(math.pi * min(1.0, max(0.0, (t - .06) / (sleeve - .06)))) ** 1.2
                    disp[i] += .0027 * k * math.sin(2 * math.pi * t * L / (.032 * k) + .8 * math.sin(7 * t)) * env
                    continue
                r = P - A; d = r.length
                if sgn * p[0] > 0 and .015 * k < d < .17 * k:
                    th = math.atan2(r.z, r.y)
                    bump = math.sin(math.pi * (d - .015 * k) / (.155 * k)) ** 1.3
                    disp[i] += (.0042 if not fem else .0029) * k * math.sin(5 * th + 1.1 * sgn) * bump
        waist = self.waist_z
        for i, p in enumerate(co):
            if abs(p[0]) > .17 * k:
                continue
            z = p[2]
            a = math.atan2(p[0], -p[1])
            band = math.sin(math.pi * min(1.0, max(0.0, (z - (waist + .015 * k)) / (.19 * k))))
            front = .6 + .4 * math.cos(a)
            disp[i] += (.0034 if not fem else .0023) * k * band * front * math.sin(
                2 * math.pi * (z - waist) / (.058 * k) + 1.6 * math.sin(2.3 * a) + .9 * math.sin(5 * a))
        co = co + nrm * disp[:, None]
        C.set_coords(me, co)
        C.smooth(me, 1, .25, pin=C.boundary_vertices(me))
        self.keep_off_body(ob, .0042 * k)

    def polo_seams(self, ob):
        """Shoulder seams over the top and side seams from each armpit to the waist."""
        k = self.k; J = self.J
        bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
        nb = J['neck_base']
        parts = []
        for side, sgn in (('L', 1), ('R', -1)):
            sh = J['shoulder_' + side]
            a = V((sgn * .062 * k, nb.y + .004, nb.z + .004 * k)); b = V((sh.x - sgn * .012 * k, sh.y + .004, sh.z + .02 * k))
            pts = []
            for i in range(12):
                q = a.lerp(b, i / 11)
                hit = bvh.ray_cast(q + V((0, 0, .2)), V((0, 0, -1)), .4)
                if hit[0] is not None:
                    pts.append(hit[0] + hit[1] * .0008)
            if len(pts) > 6:
                parts.append(C.tube(f'Golfer_v3_{self.v}_ShoulderSeam', pts, [.0010 * k] * len(pts), self.col, 5))
            pts = []
            z0 = sh.z - .095 * k; z1 = self.waist_z + .03 * k
            for i in range(16):
                z = mix(z0, z1, i / 15)
                o = V((sgn * .5, J['hip_L'].y + .005, z))
                hit = bvh.ray_cast(o, V((-sgn, 0, 0)), .6)
                if hit[0] is not None:
                    pts.append(hit[0] + hit[1] * .0008)
            if len(pts) > 6:
                parts.append(C.tube(f'Golfer_v3_{self.v}_SideSeam', pts, [.0010 * k] * len(pts), self.col, 5))
        sj = C.join(parts, f'Golfer_v3_{self.v}_PoloSeams')
        if sj:
            C.transfer_weights(sj, ob)
            dark = tuple(max(0.0, c * .78) for c in C.hexrgb(self.P['polo']))
            self.finish(sj, self.mat('polo seam', '#%02X%02X%02X' % tuple(int(c * 255) for c in dark), .9))

    def watch(self):
        """A sleek modern GPS golf watch on the trail wrist: contoured strap, low-profile bezel & side crown."""
        k = self.k; J = self.J
        fem = self.v == 'female'
        sz = .80 if fem else .96
        wr = J['wrist_R']; el = J['elbow_R']; ax = (wr - el).normalized()
        c = wr - ax * .025 * k
        ref = V((0, 0, 1)) - ax * ax.dot(V((0, 0, 1))); ref.normalize(); ref2 = ax.cross(ref)
        pts = []
        for j in range(33):
            a = 2 * math.pi * j / 32
            d = ref * math.cos(a) + ref2 * math.sin(a)
            hit = self.bvh.ray_cast(c + d * .15, -d, .2)
            pts.append((hit[0] if hit[0] is not None else c + d * .03 * k) + d * .0016 * k)
        band = self.ribbon(f'Golfer_v3_{self.v}_WatchBand', pts, [(.0082 * k * sz, .0014 * k)] * len(pts), c, sides=8)
        C.transfer_weights(band, self.body)
        self.finish(band, self.mat('watch band', '#F2EFE8' if fem else '#262B33', .48))
        out = V((-1, 0, 0)) - ax * ax.dot(V((-1, 0, 0))); out.normalize()     # the back of the right wrist
        hit = self.bvh.ray_cast(c + out * .15, -out, .2)
        if hit[0] is not None:
            q = hit[0] + out * .0024 * k
            face = C.tube(f'Golfer_v3_{self.v}_WatchFace', [q, q + out * .0038 * k], [.0118 * k * sz, .0112 * k * sz], self.col, 22)
            C.transfer_weights(face, self.body)
            self.finish(face, self.mat('watch face', '#12151B', .14, metal=.35))
            bezel = C.tube(f'Golfer_v3_{self.v}_WatchBezel', [q + out * .0032 * k, q + out * .0044 * k], [.0122 * k * sz, .0120 * k * sz], self.col, 22, caps=False)
            C.transfer_weights(bezel, self.body)
            self.finish(bezel, self.mat('watch bezel', '#D4B26A' if fem else '#B8BEC6', .25, metal=.88))
            crown = C.tube(f'Golfer_v3_{self.v}_WatchCrown',
                           [q + out * .0020 * k + ax * (.0115 * k * sz), q + out * .0020 * k + ax * (.0140 * k * sz)],
                           [.0017 * k * sz, .0015 * k * sz], self.col, 10)
            C.transfer_weights(crown, self.body)
            self.finish(crown, self.mat('watch bezel', '#D4B26A' if fem else '#B8BEC6', .25, metal=.88))

    def emblem(self, name, q, normal, size, staff_col, flag_col, weights_from=None, bone=None):
        """The Banvy flag, embroidered: a staff and a pennant lying on a surface at q."""
        k = self.k
        up = V((0, 0, 1)); n = V(normal).normalized()
        side = up.cross(n).normalized() if up.cross(n).length > 1e-6 else V((1, 0, 0))
        up = n.cross(side).normalized()
        if side.x < 0:
            side = -side
        q = V(q) + n * .0008
        h = size * k
        staff = C.tube(name + 'Staff', [q - up * h, q + up * h], [(.07 * h, .02 * h)] * 2, self.col, 6)
        pennant = C.tube(name + 'Pennant', [q + up * h + side * .03 * h, q + up * h * .62 + side * h * 1.05],
                         [(.36 * h, .03 * h), (.04 * h, .02 * h)], self.col, 4)
        for ob, col in ((staff, staff_col), (pennant, flag_col)):
            if weights_from is not None:
                C.transfer_weights(ob, weights_from)
            else:
                C.rigid(ob, bone)
            self.finish(ob, self.mat('emblem ' + col, col, .7), weights=weights_from is not None)

    def _cut_arm(self, ob, side, point, normal):
        me = ob.data
        sh, el = self.arm_frame(side); ax = (el - sh); L = ax.length; ax.normalize()
        def on_arm(c):
            t = (c - sh).dot(ax)
            return t > .18 * L and (c - (sh + ax * t)).length < .095 * self.k
        bm = bmesh.new(); bm.from_mesh(me)
        layer = bm.faces.layers.int.get('body_face_set')
        arm_set = FS['upper_' + side]
        def on_arm_face(f):
            return (layer is None or f[layer] == arm_set) and on_arm(f.calc_center_median())
        faces = [f for f in bm.faces if on_arm_face(f)]
        geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=V(point), plane_no=V(normal))
        kill = [f for f in bm.faces if on_arm_face(f) and (f.calc_center_median() - V(point)).dot(V(normal)) < 0]
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        bm.to_mesh(me); bm.free(); me.update()

    def _loops(self, ob):
        me = ob.data
        bm = bmesh.new(); bm.from_mesh(me)
        edges = [e for e in bm.edges if e.is_boundary]
        adj = {}
        for e in edges:
            a, b = e.verts[0].index, e.verts[1].index
            adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
        bm.free()
        seen = set(); loops = []
        for s in adj:
            if s in seen:
                continue
            loop = [s]; seen.add(s); prev = None; cur = s
            while True:
                nxt = [n for n in adj[cur] if n != prev and n not in seen]
                if not nxt:
                    break
                prev, cur = cur, nxt[0]; loop.append(cur); seen.add(cur)
            if len(loop) > 8:
                loops.append(loop)
        return loops

    def neck_ring(self, n=96):
        """The neck opening as a smooth closed curve, found by rays onto the polo's top edge."""
        J = self.J; k = self.k
        bvh = BVHTree.FromObject(self.polo_ob, bpy.context.evaluated_depsgraph_get())
        c = V((0, J['neck_base'].y, J['neck_base'].z))
        A = []; R = []; Z = []
        for i in range(72):
            a = -math.pi + 2 * math.pi * i / 72
            d = V((math.sin(a), -math.cos(a), 0))
            for step in range(90):
                z = c.z + .05 * k - step * .001
                hit = bvh.ray_cast(V((c.x, c.y, z)) + d * .25, -d, .25)
                if hit[0] is not None and (hit[0] - V((c.x, c.y, z))).length < .13 * k:
                    A.append(a); R.append(math.hypot(hit[0].x - c.x, hit[0].y - c.y)); Z.append(z)
                    break
        A = np.array(A)
        def basis(a, H=4):
            cols = [np.ones_like(a)]
            for h in range(1, H + 1):
                cols += [np.cos(h * a), np.sin(h * a)]
            return np.stack(cols, axis=1)
        B = basis(A)
        cr = np.linalg.lstsq(B, np.array(R), rcond=None)[0]
        cz = np.linalg.lstsq(B, np.array(Z), rcond=None)[0]
        out = []
        for i in range(n):
            a = -math.pi + 2 * math.pi * i / n
            b = basis(np.array([a]))
            r = float((b @ cr)[0]); z = float((b @ cz)[0])
            out.append((a, V((c.x + r * math.sin(a), c.y - r * math.cos(a), z))))
        return c, out

    def collar(self):
        """A sleek tailored flat-knit polo collar: zero polo poke-through and integrated male tipping.

        All polo vertices near the neck opening are recessed cleanly below the collar stand
        so zero shirt triangles ever poke inside the collar. Male collar tipping is built
        directly as the collar leaf's outer material strip (crisp, flush, zero wiggle).
        """
        P = self.P; k = self.k
        c, ring = self.neck_ring(96)
        polo = self.polo_ob; pme = polo.data
        ring_a = np.array([a for a, _ in ring]); ring_z = np.array([p.z for _, p in ring])
        ring_r = np.array([math.hypot(p.x - c.x, p.y - c.y) for _, p in ring])
        order = np.argsort(ring_a); ring_a = ring_a[order]; ring_z = ring_z[order]; ring_r = ring_r[order]
        co = C.coords(pme)
        # Recess EVERY polo vertex inside the collar footprint cleanly below the collar stand.
        for i, p in enumerate(co):
            dx = p[0] - c.x; dy = p[1] - c.y
            rad = math.hypot(dx, dy)
            if rad < .105 * k and p[2] > c.z - .05 * k:
                a_ = math.atan2(dx, -dy)
                rz = float(np.interp(a_, ring_a, ring_z, period=2 * math.pi))
                rr = float(np.interp(a_, ring_a, ring_r, period=2 * math.pi))
                # Inner neckline drops 12 mm below ring_z, tapering smoothly to 0 past 28 mm outside the seam.
                w_in = 1.0 - smooth_np((rad - rr) / (.026 * k))
                zf = rz - (.0125 * w_in + .0015) * k
                if co[i][2] > zf and w_in > .02:
                    co[i][2] = zf
        C.set_coords(pme, co)
        bvh = BVHTree.FromObject(polo, bpy.context.evaluated_depsgraph_get())
        gap = math.radians(10)
        fem = self.v == 'female'
        rows = []
        for a, p in sorted(((a if a > 0 else a + 2 * math.pi, p) for a, p in ring), key=lambda t: t[0]):
            if a < gap or a > 2 * math.pi - gap:
                continue
            aa = a if a <= math.pi else a - 2 * math.pi
            out = V((math.sin(aa), -math.cos(aa), 0))
            front = max(0.0, 1 - abs(aa) / math.radians(60))
            stand_h = ((.0135 if fem else .0155) - .0035 * front) * k
            q0 = p + V((0, 0, -.013 * k)) - out * .0006
            q1 = p + V((0, 0, stand_h)) + out * .0008
            q2 = q1 + out * .0028 * k + V((0, 0, .0010 * k))                   # crisp flat-knit roll crest
            leaf = ((.020 if fem else .025) + (.012 if fem else .016) * front ** 1.6) * k
            point = smooth_np(1 - (abs(aa) - gap) / math.radians(30))
            leaf += (.020 if fem else .024) * k * point ** 1.4
            q5 = q2 + out * leaf * (.42 + .10 * point) + V((0, 0, -leaf * .88)) + V((0, -.007 * front - .005 * k * point, 0))
            hit = bvh.ray_cast(q5 + V((0, 0, .05)), V((0, 0, -1)), .12)
            if hit[0] is not None and abs(hit[0].z - q5.z) < .03:
                q5 = hit[0] + V((0, 0, .0024 * k)) + out * .0008
            rows.append([q0, q1, q2, None, None, q5, out])
        edge = [r[5].copy() for r in rows]
        for _ in range(4):
            edge = [edge[i] if i in (0, len(edge) - 1) else (edge[i - 1] + edge[i] * 2 + edge[i + 1]) / 4 for i in range(len(edge))]
        for r, e in zip(rows, edge):
            r[5] = e
            r[3] = r[2].lerp(e, .46) + r[6] * .0020 * k + V((0, 0, .0014 * k))
            # Outer tipping strip (crisp 3.2 mm integrated trim band along leaf edge).
            d_edge = (e - r[3])
            tip_t = min(.30, (.0034 * k) / max(d_edge.length, 1e-5))
            r[4] = e.lerp(r[3], tip_t)
            del r[6]
        verts = [tuple(v) for r in rows for v in r]; faces = []; cols = 6; face_mats = []
        for i in range(len(rows) - 1):
            for j in range(cols - 1):
                a_ = i * cols + j
                faces.append((a_, a_ + cols, a_ + cols + 1, a_ + 1))
                face_mats.append(1 if (not fem and j == cols - 2) else 0)
        me = bpy.data.meshes.new(f'Golfer_v3_{self.v}_Collar'); me.from_pydata(verts, [], faces); me.update()
        uv = me.uv_layers.new(name='UVMap')
        for poly, mi in zip(me.polygons, face_mats):
            poly.material_index = mi
            for li in poly.loop_indices:
                i, j = divmod(me.loops[li].vertex_index, cols)
                uv.data[li].uv = (i * .22, j * .22)
        ob = bpy.data.objects.new(me.name, me); self.col.objects.link(ob)
        rib = self.textures.normal('rib')
        trim = self.mat('collar', P['trim'] if fem else P['polo'], .82, specular=.18, normal_image=rib, normal_strength=.42)
        ob.data.materials.append(trim)
        if not fem:
            ob.data.materials.append(self.mat('tipping', P['trim'], .76, specular=.22, normal_image=rib, normal_strength=.35))
        D.subdivide(ob, 1)
        C.transfer_weights(ob, polo)
        C.solidify(ob, .0011 * k, 0)
        C.smooth_weights(ob, 3)
        ob.parent = self.rig
        mod = ob.modifiers.new('Golfer rig', 'ARMATURE'); mod.object = self.rig
        self.parts.append(ob)

    def placket(self):
        P = self.P; k = self.k
        top = max(self.neck_loop, key=lambda p: -p.y if abs(p.x) < .03 else -9)
        bvh = BVHTree.FromObject(self.polo_ob, bpy.context.evaluated_depsgraph_get())
        pts = []
        for i in range(9):
            z = top.z - .006 - i * .0132 * k
            hit = bvh.ray_cast(V((0, -1, z)), V((0, 1, 0)), 2)
            if hit[0] is not None:
                pts.append(hit[0] + V((0, -.0009, 0)))
        if len(pts) < 3:
            return
        strip = C.tube(f'Golfer_v3_{self.v}_Placket', pts, [(.012 * k, .0011)] * len(pts), self.col, 8)
        C.transfer_weights(strip, self.polo_ob)
        self.finish(strip, self.mat('placket', P['polo'] if self.v == 'male' else P['trim'], .8))
        buttons = []
        for p in (pts[2], pts[5]):
            b = C.tube(f'Golfer_v3_{self.v}_Button', [p + V((0, .0004, 0)), p + V((0, -.0022, 0))], [.0038 * k, .0036 * k], self.col, 14)
            buttons.append(b)
        b = C.join(buttons, f'Golfer_v3_{self.v}_Buttons')
        C.transfer_weights(b, self.polo_ob)
        self.finish(b, self.mat('buttons', '#F7F5EF', .30))

    def sleeve_bands(self):
        P = self.P; k = self.k
        sleeve = .40 if self.v == 'female' else .50
        bvh = BVHTree.FromObject(self.polo_ob, bpy.context.evaluated_depsgraph_get())
        for side in 'LR':
            sh, el = self.arm_frame(side); ax = (el - sh); centre = sh + ax * sleeve; ax.normalize()
            # Follow the sleeve's real opening: its loop's centre and plane, not the bone's.
            loops = [j for j, L in enumerate(getattr(self, 'sleeve_pts', [])) if (sum(L, V()) / len(L) - centre).length < .08 * k]
            open_ids = []
            if loops:
                j = min(loops, key=lambda j: (sum(self.sleeve_pts[j], V()) / len(self.sleeve_pts[j]) - centre).length)
                L = self.sleeve_pts[j]; open_ids = list(self.sleeve_loops[j])
                c2 = sum(L, V()) / len(L)
                # Plane normal by the loop's area vector, oriented along the arm.
                nrm = V()
                for i in range(len(L)):
                    nrm += (L[i] - c2).cross(L[(i + 1) % len(L)] - c2)
                if nrm.length > 1e-8:
                    nrm.normalize()
                    if nrm.dot(ax) < 0:
                        nrm = -nrm
                    if nrm.angle(ax) < math.radians(40):
                        ax = nrm
                centre = c2
            ref = (V((0, -1, 0)) - ax * ax.dot(V((0, -1, 0)))).normalized(); ref2 = ax.cross(ref)
            width = (.016 if self.v == 'female' else .006) * k
            rows = []
            for off in (-width, -width * .5, -.0008):
                ring = []; radius = []
                o = centre + ax * off
                dirs = [ref * math.cos(2 * math.pi * j / 48) + ref2 * math.sin(2 * math.pi * j / 48) for j in range(48)]
                for d in dirs:
                    hit = bvh.ray_cast(o, d, .12)
                    radius.append((hit[0] - o).length + .0056 if hit[0] is not None else None)
                # A missed ray borrows its neighbours' radius (a fixed fallback made a flap).
                known = [r for r in radius if r is not None]
                fill = sum(known) / len(known) if known else .05
                for j in range(48):
                    if radius[j] is None:
                        near = [radius[(j + o_) % 48] for o_ in (-2, -1, 1, 2) if radius[(j + o_) % 48] is not None]
                        radius[j] = sum(near) / len(near) if near else fill
                for _ in range(3):
                    radius = [radius[j] * .5 + (radius[j - 1] + radius[(j + 1) % 48]) * .25 for j in range(48)]
                rows.append([o + d * r for d, r in zip(dirs, radius)])
            # A soft roll at the very edge.
            rows.append([p + ax * .0016 - (p - centre - ax * (p - centre).dot(ax)).normalized() * .0016 for p in rows[-1]])
            verts = [tuple(v) for r in rows for v in r]; n = 48; faces = []
            for r in range(len(rows) - 1):
                for j in range(n):
                    a_ = r * n + j; b_ = r * n + (j + 1) % n
                    faces.append((a_, b_, b_ + n, a_ + n))
            me = bpy.data.meshes.new(f'Golfer_v3_{self.v}_SleeveBand_{side}'); me.from_pydata(verts, [], faces); me.update()
            ob = bpy.data.objects.new(me.name, me); self.col.objects.link(ob)
            for p in me.polygons:
                p.use_smooth = True
            C.transfer_weights(ob, self.polo_ob)
            if open_ids:
                # Each band vertex takes the weights of the nearest point of the opening it
                # hems, so it moves exactly with the sleeve's edge (nearest-surface weights
                # gave its underside the torso's, and it flared out with the arm akimbo).
                pv = self.polo_ob.data.vertices
                gname = {g.index: g.name for g in self.polo_ob.vertex_groups}
                src = {i: {gname[ge.group]: ge.weight for ge in pv[i].groups if ge.weight > 1e-4} for i in open_ids}
                at = {i: pv[i].co.copy() for i in open_ids}
                for g in list(ob.vertex_groups):
                    ob.vertex_groups.remove(g)
                for v in ob.data.vertices:
                    i = min(open_ids, key=lambda i: (at[i] - v.co).length_squared)
                    for name, w in src[i].items():
                        (ob.vertex_groups.get(name) or ob.vertex_groups.new(name=name)).add([v.index], w, 'REPLACE')
            self.finish(ob, self.mat('sleeve band', P['trim'], .8, specular=.2), .0016 * k, offset=0)

    # -- skort -------------------------------------------------------------------------
    def skort(self):
        P = self.P; k = self.k; J = self.J
        top = self.waist_z + .012 * k
        hem = J['knee_L'].z + .16 * k
        co_body = C.coords(self.me)
        lower = [p for p, f in zip(self.centre, self.fs) if f in (FS['pelvis'], FS['belly'], FS['torso'], FS['thigh_L'], FS['thigh_R'])]
        lower = np.array(lower)
        rows = 26; sides = 192; pleats = 24
        verts = []; uvs = []; weights = []
        hipline = self.hip_z - .02 * k
        for r in range(rows + 1):
            t = r / rows; z = mix(top, hem, t)
            band = lower[np.abs(lower[:, 2] - z) < .012]
            if len(band) < 8:
                band = lower[np.abs(lower[:, 2] - z) < .03]
            if z < self.hip_z:
                # Below the hips the skirt hangs from the widest section above it.
                wide = lower[np.abs(lower[:, 2] - self.hip_z) < .015]
                band = np.concatenate([band, wide * np.array([1, 1, 0]) + np.array([0, 0, z])])
            hull = C.hull2d([tuple(np.round(p[:2], 5)) for p in band])
            centre = band[:, :2].mean(axis=0)
            flare = .008 * k + .078 * k * max(0.0, (hipline - z) / (hipline - hem)) ** 1.05
            amp = .0065 * k * smooth_np(max(0.0, (hipline + .03 - z) / (hipline - hem + .03)))
            for i in range(sides):
                a = 2 * math.pi * i / sides
                d = np.array([math.sin(a), -math.cos(a)])
                q = C.project_to_hull(centre + d * .5, hull, centre) if len(hull) >= 3 else centre + d * .16
                rr = np.linalg.norm(q - centre) + flare
                s = (i * pleats / sides) % 1.0
                saw = (s if s < .82 else (1 - s) / .18 * .82) - .41
                rr += amp * saw * 2
                p = centre + d * rr
                verts.append((p[0], p[1], z))
                uvs.append((i / sides * 6, -z * 6))
                # Front panels ride the thighs, the back follows the hips; no seams in between.
                front = max(0.0, -d[1])
                leg = (.70 + .18 * front) * smooth_np(max(0.0, (hipline + .05 - z) / (hipline + .05 - hem))) ** .8
                left = smooth_np(.5 + p[0] / (.20 * k))
                weights.append({'Hips': 1 - leg, 'Thigh_L': leg * left, 'Thigh_R': leg * (1 - left)})
        faces = []
        for r in range(rows):
            for i in range(sides):
                a = r * sides + i; b = r * sides + (i + 1) % sides
                faces.append((a, b, b + sides, a + sides))
        me = bpy.data.meshes.new(f'Golfer_v3_{self.v}_Skort'); me.from_pydata(verts, [], faces); me.update()
        ob = bpy.data.objects.new(me.name, me); self.col.objects.link(ob)
        for p in me.polygons:
            p.use_smooth = True
        uv = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index; u, vv = uvs[vi]
                if vi % sides == 0 and any(me.loops[l2].vertex_index % sides == sides - 1 for l2 in poly.loop_indices):
                    u = 6.0
                uv.data[li].uv = (u, vv)
        groups = {}
        for i, w in enumerate(weights):
            for n_, x in w.items():
                if x <= 1e-4:
                    continue
                groups.setdefault(n_, ob.vertex_groups.new(name=n_)).add([i], x, 'REPLACE')
        twill = self.textures.normal('twill')
        self.finish(ob, self.mat('skort', P['navy'], .78, sheen=.25, normal_image=twill, normal_strength=.35), .0025 * k, weights=False)
        # Waistband with a white stripe.
        band_pts = [V(verts[i]) for i in range(sides)]
        for z_off, col, r in ((-.006, 'trim', .0028), ):
            pts = [p + V((0, 0, z_off * k)) + V((p.x, p.y, 0)).normalized() * .002 for p in band_pts]
            t = C.tube(f'Golfer_v3_{self.v}_SkortStripe', pts, [r * k] * len(pts), self.col, 8, closed=True, caps=False)
            C.transfer_weights(t, ob)
            self.finish(t, self.mat('collar', P['trim'], .78, sheen=.3))
        # Undershorts keep every stride and swing covered.
        crotch = J['hip_L'].z - .085 * k
        m = self.mask({FS['pelvis'], FS['thigh_L'], FS['thigh_R'], FS['belly']}, lambda c: crotch - .07 * k < c.z < top)
        sh, used = C.extract(self.body, m, f'Golfer_v3_{self.v}_Undershorts', self.col)
        C.inflate(sh.data, .0035 * k); C.smooth(sh.data, 6, .5, pin=C.boundary_vertices(sh.data))
        self.keep_off_body(sh, .003 * k)
        C.cut_plane(sh, (0, 0, crotch - .06 * k), (0, 0, 1))
        self.finish(sh, self.mat('undershorts', P['navy'], .85), .0015 * k)
        self.hide |= C.shrink_mask(self.me, m & np.array([c.z > crotch - .045 * k for c in self.centre]), 1)

    # -- trousers ------------------------------------------------------------------------
    def trousers(self, shorts=False):
        P = self.P; k = self.k; J = self.J
        top = self.waist_z + .005 * k
        # Modern athletic mid-thigh tailored golf shorts for her; crisp tour chino hem hovering cleanly above shoe collar for him.
        hem_z = (J['knee_L'].z + .190 * k) if shorts else (J['ankle_L'].z + .039 * k)
        m = self.mask({FS['pelvis'], FS['belly'], FS['thigh_L'], FS['thigh_R'], FS['shin_L'], FS['shin_R']},
                      lambda c: hem_z - .03 < c.z < top + .02)
        ob, used = C.extract(self.body, m, f'Golfer_v3_{self.v}_Trousers', self.col)
        me = ob.data
        C.inflate(me, ((.0120 if shorts else .0205) if DRAPE else (.009 if shorts else .016)) * k)
        co = C.coords(me)
        for side, sgn in (('L', 1), ('R', -1)):
            hip = J['hip_L' if side == 'L' else 'hip_R']; ankle = J['ankle_' + side]
            leg = [i for i, p in enumerate(co) if sgn * p[0] > .012 and p[2] < J['hip_L'].z - .06 * k]
            C.bridge_slices(me, ankle, hip - ankle, .96, step=.014, select=leg)
        co = C.coords(me)
        seat = [i for i, p in enumerate(co) if p[2] > J['hip_L'].z - .09 * k]
        C.bridge_slices(me, (0, 0, 0), (0, 0, 1), .82, step=.012, select=seat)
        co = C.coords(me)
        back = [i for i, p in enumerate(co) if p[1] > J['hip_L'].y and J['hip_L'].z - .075 * k < p[2] < J['hip_L'].z + .06 * k]
        if back:
            C.bridge_slices(me, (0, 0, 0), (0, 0, 1), .97, step=.012, select=back)
        if not shorts:
            # Tailored athletic golf chino: relaxed thigh flowing into a clean tapered straight leg
            # (never vacuum-clinging like leggings), plus a subtle pressed front vertical crease.
            co = C.coords(me)
            for side, sgn in (('L', 1), ('R', -1)):
                hip = J['hip_' + side]; knee = J['knee_' + side]; ankle = J['ankle_' + side]
                for i, p in enumerate(co):
                    if sgn * p[0] <= .010:
                        continue
                    if p[2] < knee.z + .16 * k:
                        if p[2] >= knee.z:
                            t_hi = (knee.z + .16 * k - p[2]) / (.16 * k)
                            cx = mix(hip.x, knee.x, (hip.z - p[2]) / max(hip.z - knee.z, 1e-4))
                            cy = mix(hip.y, knee.y, (hip.z - p[2]) / max(hip.z - knee.z, 1e-4))
                            r_want = mix(.106, .093, t_hi) * k
                            w = .35 * smooth_np(t_hi)
                        else:
                            t = (knee.z - p[2]) / max(knee.z - ankle.z, 1e-4)
                            cx = mix(knee.x, ankle.x, t); cy = mix(knee.y, ankle.y + .004, t)
                            r_want = mix(.093, .078, t) * k
                            w = .55 + .40 * smooth_np(t * 1.2)
                        d = np.array([p[0] - cx, p[1] - cy]); n = np.linalg.norm(d)
                        if n > 1e-6:
                            r_target = max(r_want, n * .35 + r_want * .65)
                            q = np.array([cx, cy]) + d / n * r_target
                            co[i][:2] = co[i][:2] * (1 - w) + q * w
                        # Subtle pressed chino crease down front & back center line.
                        dx = abs(co[i][0] - cx)
                        if dx < .026 * k and p[2] < hip.z - .14 * k:
                            cr = (1 - dx / (.026 * k)) ** 2 * .0024 * k
                            co[i][1] += -cr if co[i][1] < cy else cr * .75
        if shorts:
            # Sleek tailored athletic golf shorts with subtle clean A-line ease at the hem.
            for side, sgn in (('L', 1), ('R', -1)):
                hip = J['hip_L' if side == 'L' else 'hip_R']; knee = J['knee_' + side]
                ax = (knee - hip).normalized()
                for i, p in enumerate(co):
                    if sgn * p[0] > .012 and p[2] < hem_z + .075 * k:
                        c = hip + ax * (V(p) - hip).dot(ax)
                        d = V(p) - c
                        if d.length > 1e-6:
                            w = smooth_np((hem_z + .075 * k - p[2]) / (.08 * k))
                            co[i] = np.array(V(p) + d.normalized() * .011 * k * w)
        C.set_coords(me, co)
        # Cloth falls from the seat's fullest point: below it, the back of each leg is
        # held out to a line dropping almost straight down (no tuck under the cheeks).
        co = C.coords(me); hipz = J['hip_L'].z
        for sgn in (1, -1):
            leg = [i for i, p in enumerate(co) if sgn * p[0] > .005 and p[1] > J['hip_L'].y - .01]
            if not leg:
                continue
            LP = co[leg]
            bins = {}
            for i, p in zip(leg, LP):
                if hipz - .11 * k < p[2] < hipz + .03 * k:
                    b = int(p[0] / (.02 * k))
                    if b not in bins or p[1] > bins[b][0]:
                        bins[b] = (p[1], p[2])
            for i, p in zip(leg, LP):
                b = int(p[0] / (.02 * k))
                if b not in bins:
                    continue
                ymax, zmax = bins[b]
                if hipz - (.32 if not shorts else .2) * k < p[2] < zmax:
                    drop = zmax - p[2]
                    target = ymax - .06 * drop - .45 * drop * drop / k
                    if co[i][1] < target:
                        reach = (.32 if not shorts else .2) * k
                        w = smooth_np((reach - drop) / (reach * .5))
                        co[i][1] = co[i][1] + (target - co[i][1]) * w
        C.set_coords(me, co)
        C.smooth(me, 16, .5, pin=C.boundary_vertices(me))
        # The front rise drapes straight from the hips: smooth the crotch hard, so the
        # cloth spans the hollows instead of following the anatomy.
        co = C.coords(me); hipz = J['hip_L'].z
        rise = {i for i, p in enumerate(co) if abs(p[0]) < .075 * k and hipz - .17 * k < p[2] < hipz + .03 * k}
        if rise:
            pin = set(range(len(co))) - rise
            C.smooth(me, 30, .5, pin=pin | C.boundary_vertices(me))
            co = C.coords(me)
            for i in rise:
                if co[i][1] < J['hip_L'].y and abs(co[i][0]) < .045 * k:
                    co[i][1] -= .004 * k * smooth_np(1 - abs(co[i][0]) / (.045 * k))
            C.set_coords(me, co)
        self.keep_off_body(ob, (.008 if shorts else .013) * k)
        self.clamp_drift(ob, used, (.085 if DRAPE else .06) * k)
        # The waistband closes on the tucked shirt: no opening shows above the belt.
        polo = getattr(self, 'polo_ob', None)
        if DRAPE:
            # The draped shirt blouses over the band: the band itself sits on the tucked
            # cloth under it, a set distance off the body all the way round.
            z_lo = top - .045 * k
            co = C.coords(me)
            for i, p in enumerate(co):
                if p[2] < z_lo or p[2] > top + .03 * k:
                    continue
                hit = self.bvh.find_nearest(V(p))
                if hit[0] is None:
                    continue
                w = smooth_np((p[2] - z_lo) / max(top - z_lo, 1e-4))
                target = hit[0] + hit[1] * .0078 * k
                co[i] = co[i] * (1 - w) + np.array(target) * w
            C.set_coords(me, co)
        elif polo is not None:
            pbvh = BVHTree.FromObject(polo, bpy.context.evaluated_depsgraph_get())
            hem = self.waist_z - (.035 if self.v == 'female' else .025) * k
            z_lo = max(top - .045 * k, hem + .012 * k)
            co = C.coords(me)
            for i, p in enumerate(co):
                if p[2] < z_lo or p[2] > top + .03 * k:
                    continue
                hit = pbvh.find_nearest(V(p))
                if hit[0] is None:
                    continue
                w = smooth_np((p[2] - z_lo) / max(top - z_lo, 1e-4))
                target = hit[0] + hit[1] * .0032 * k
                co[i] = co[i] * (1 - w) + np.array(target) * w
            C.set_coords(me, co)
        C.cut_plane(ob, (0, 0, top), (0, 0, -1), keep_positive=True)
        # The hem breaks a little lower at the back over the shoe.
        C.cut_plane(ob, (0, .0, hem_z), V((0, -.18, 1)).normalized(), keep_positive=True)
        if DRAPE:
            if not shorts:
                self.extend_hems(ob, hem_z)
            self.drape_trousers(ob, top, hem_z, shorts)
        self.fly(ob, top, J)
        self.tailoring(ob, top, hem_z, J)
        twill = self.textures.normal('twill')
        TX.cylinder_uv(ob, (0, 0, 0), (0, 0, 1), 34)
        self.finish(ob, self.mat('trousers', P['trousers'], .86, normal_image=twill, normal_strength=.22), None)
        C.smooth_weights(ob, 8 if DRAPE else 5, .35)
        self.trouser_ob = ob
        self.hide |= C.shrink_mask(self.me, m & np.array([hem_z + .02 < c.z < top - .01 for c in self.centre]), 2)
        self.belt(top)

    def extend_hems(self, ob, hem_z):
        """Carry each chino hem smoothly down in one tailored cuff ring stopping cleanly above the shoe laces."""
        k = self.k; me = ob.data
        bm = bmesh.new(); bm.from_mesh(me)
        hem = [e for e in bm.edges if e.is_boundary and all(v.co.z < hem_z + .03 * k for v in e.verts)]
        if hem:
            ret = bmesh.ops.extrude_edge_only(bm, edges=hem)
            new_v = [g for g in ret['geom'] if isinstance(g, bmesh.types.BMVert)]
            by_leg = {1: [v for v in new_v if v.co.x > 0], -1: [v for v in new_v if v.co.x <= 0]}
            for vs in by_leg.values():
                if not vs:
                    continue
                c = sum((v.co for v in vs), V()) / len(vs)
                for v in vs:
                    out = V((v.co.x - c.x, v.co.y - c.y, 0))
                    out = out.normalized() if out.length > 1e-6 else V((0, 0, 0))
                    # Clean slight-break tour cuff sitting smoothly over the shoe collar with zero lace collision.
                    fwd_ease = .0045 * k * max(0.0, -out.y)
                    v.co += V((0, -fwd_ease, -.014 * k)) + out * .0038 * k
        bm.to_mesh(me); bm.free(); me.update()

    def keep_off_shoes(self, ob, gap):
        """Ensure male trouser hems clear the shoe upper and tongue cleanly without poking through."""
        shoes = list(getattr(self, 'shoe_colliders', []))
        if not shoes:
            return
        dg = bpy.context.evaluated_depsgraph_get()
        bvhs = [BVHTree.FromObject(s, dg) for s in shoes]
        me = ob.data; co = C.coords(me)
        for i, p in enumerate(co):
            if p[2] > self.J['ankle_L'].z + .08 * self.k:
                continue
            pv = V(p)
            for bvh in bvhs:
                hit = bvh.find_nearest(pv)
                if hit[0] is None:
                    continue
                loc, nrm, _idx, dist = hit
                if dist < .025 * self.k:
                    d = (pv - loc).dot(nrm)
                    if d < gap:
                        pv = loc + nrm * gap
                        co[i] = np.array(pv)
        C.set_coords(me, co)

    def drape_trousers(self, ob, top, hem_z, shorts):
        """Trousers as cloth: held by waistband, seat and tailored chino silhouette with clean hem."""
        k = self.k; J = self.J; me = ob.data
        D.subdivide(ob, 1)
        self.keep_off_body(ob, .0045 * k)
        if not shorts:
            self.keep_off_shoes(ob, .0045 * k)
        co = C.coords(me)
        hipz = J['hip_L'].z
        pin = np.clip((co[:, 2] - (top - .05 * k)) / (.014 * k), 0, 1)
        seat = np.clip((co[:, 2] - (hipz - .10 * k)) / (.07 * k), 0, 1)
        pin = np.maximum(pin, seat * (.42 if shorts else .58))
        rise = np.clip(1 - np.abs(co[:, 0]) / (.05 * k), 0, 1) * np.clip((co[:, 2] - (hipz - .2 * k)) / (.04 * k), 0, 1) \
            * np.clip((hipz + .04 * k - co[:, 2]) / (.03 * k), 0, 1)
        pin = np.maximum(pin, rise * .78)
        # Keep the hem clean, cylindrical & unbroken (zero shredding over the shoe collar/laces).
        for L in self._loops(ob):
            pts = co[L]
            if pts[:, 2].mean() < hem_z + .06 * k:
                dh = np.array([np.linalg.norm(pts - p, axis=1).min() for p in co])
                pin = np.maximum(pin, np.clip(1 - dh / (.024 * k), 0, 1) * (.35 if shorts else .82))
        if not shorts:
            # Chino weave holds its tailored straight-tapered leg cleanly while adding natural knee folds.
            pin = np.maximum(pin, .48)
        colliders = [self.body] + ([] if shorts else list(getattr(self, 'shoe_colliders', [])))
        D.drape(ob, colliders, pin, frames=36, grow=.016 if shorts else .004, bending=1.6 if shorts else 2.8,
                tension=26, shear=9, gap=.0036 * k, label=f'{self.v} trousers')
        D.calm(ob, limit=.42)
        D.relax(ob, 1 if shorts else 4, .2 if shorts else .38)
        self.keep_off_body(ob, .0035 * k)
        if not shorts:
            self.keep_off_shoes(ob, .0032 * k)
        D.thin(ob, .7 if shorts else .45, label=f'{self.v} trousers')
        self.keep_off_body(ob, .0032 * k)
        if not shorts:
            self.keep_off_shoes(ob, .0030 * k)
            # Final smoothing pass on the bottom 3 cm chino cuff so the hem rim is silky-clean and crisp.
            co_h = C.coords(me)
            above_cuff = {i for i, p in enumerate(co_h) if p[2] > hem_z + .018 * k}
            C.smooth(me, 4, .45, pin=above_cuff)
            self.keep_off_shoes(ob, .0026 * k)

    def tailoring(self, ob, top, hem_z, J):
        """Side seams, angled front slash pockets, and welt back pockets with tonal buttons."""
        k = self.k
        bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
        dark = tuple(max(0.0, c * .84) for c in C.hexrgb(self.P['trousers']))
        deep_s = tuple(max(0.0, c * .55) for c in C.hexrgb(self.P['trousers']))
        seam_mat = self.mat('fly seam', '#%02X%02X%02X' % tuple(int(c * 255) for c in dark), .9)
        slit_mat = self.mat('pocket slit', '#%02X%02X%02X' % tuple(int(c * 255) for c in deep_s), .95)
        parts = []; slits = []; buttons = []
        for side, sgn in (('L', 1), ('R', -1)):
            hip = J['hip_' + side]; knee = J['knee_' + side]; ankle = J['ankle_' + side]
            pts = []
            steps = 24
            for i in range(steps + 1):
                z = mix(top - .045 * k, hem_z + .006 * k, i / steps)
                if z > knee.z:
                    t = (hip.z - z) / max(hip.z - knee.z, 1e-4); cx = mix(hip.x, knee.x, max(0.0, t)); cy = mix(hip.y, knee.y, max(0.0, t))
                else:
                    t = (knee.z - z) / max(knee.z - ankle.z, 1e-4); cx = mix(knee.x, ankle.x, t); cy = mix(knee.y, ankle.y, t)
                o = V((cx + sgn * .4, cy + .004, z))
                hit = bvh.ray_cast(o, V((-sgn, 0, 0)), .5)
                if hit[0] is not None:
                    pts.append(hit[0] + hit[1] * .0007)
            if len(pts) > 6:
                parts.append(C.tube(f'Golfer_v3_{self.v}_SideSeam', pts, [.00085 * k] * len(pts), self.col, 5))
            # Crisp angled front slash pocket running diagonally from upper hip toward outer side seam.
            p_pts = []
            for j in range(9):
                u = j / 8
                ang = sgn * mix(math.radians(38), math.radians(80), u)
                z = mix(top - .036 * k, top - .145 * k, u)
                d = V((math.sin(ang), -math.cos(ang), 0))
                o = V((0, hip.y, z)) + d * .45
                hit = bvh.ray_cast(o, -d, .5)
                if hit[0] is not None:
                    p_pts.append(hit[0] + hit[1] * .0008)
            if len(p_pts) >= 5:
                slits.append(C.tube(f'Golfer_v3_{self.v}_SlashPocket', p_pts, [(.0013 * k, .0006)] * len(p_pts), self.col, 5))
            # Welt back pocket with a subtle tonal button.
            row = []
            for j in range(7):
                x = sgn * mix(.035, .105, j / 6) * k
                z = top - .070 * k - .005 * k * (j / 6)
                hit = bvh.ray_cast(V((x, .6, z)), V((0, -1, 0)), 1)
                if hit[0] is not None:
                    row.append(hit[0] + hit[1] * .0009)
            if len(row) > 4:
                parts.append(C.tube(f'Golfer_v3_{self.v}_Welt', row, [(.0020 * k, .0007)] * len(row), self.col, 5))
                mid_w = row[len(row) // 2]
                buttons.append(C.tube(f'Golfer_v3_{self.v}_PocketBtn',
                                      [mid_w + V((0, -.0002, .003 * k)), mid_w + V((0, .0016 * k, .003 * k))],
                                      [.0032 * k, .0030 * k], self.col, 10))
        sj = C.join(parts, f'Golfer_v3_{self.v}_Tailoring')
        if sj:
            C.transfer_weights(sj, ob)
            self.finish(sj, seam_mat)
        sl = C.join(slits, f'Golfer_v3_{self.v}_SlashPockets')
        if sl:
            C.transfer_weights(sl, ob)
            self.finish(sl, slit_mat)
        bt = C.join(buttons, f'Golfer_v3_{self.v}_PocketButtons')
        if bt:
            C.transfer_weights(bt, ob)
            self.finish(bt, seam_mat)

    def box(self, name, c, ax_w, ax_h, ax_d, w, h, d):
        """A small box on explicit axes (half sizes w, h, d), bevel-free."""
        verts = []
        for sz in (-1, 1):
            for sy in (-1, 1):
                for sx in (-1, 1):
                    verts.append(tuple(V(c) + ax_w * (sx * w) + ax_h * (sy * h) + ax_d * (sz * d)))
        faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
        me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(name, me); self.col.objects.link(ob)
        return ob

    def fly(self, ob, top, J):
        """The fly: a subtle tonal stitched J-curve on the front of the trousers or shorts."""
        k = self.k
        bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
        pts = []
        for i in range(12):
            t = i / 11
            z = top - .030 * k - t * .128 * k
            x = .016 * k * math.sin(math.pi / 2 * min(1.0, t * 1.25)) if t < .8 else .016 * k * (1 - (t - .8) / .2 * .9)
            hit = bvh.ray_cast(V((x, -.6, z)), V((0, 1, 0)), 1)
            if hit[0] is not None:
                pts.append(hit[0] + V((0, -.0007, 0)))
        if len(pts) > 5:
            t = C.tube(f'Golfer_v3_{self.v}_Fly', pts, [(.0008 * k, .00038)] * len(pts), self.col, 5)
            C.transfer_weights(t, ob)
            dark = tuple(max(0.0, c * .88) for c in C.hexrgb(self.P['trousers']))
            self.finish(t, self.mat('fly stitch', '#%02X%02X%02X' % tuple(int(c * 255) for c in dark), .88))

    def belt(self, top):
        P = self.P; k = self.k
        z = top - .0175 * k
        band = [c for c, f in zip(self.centre, self.fs) if abs(c[2] - z) < .01 and f in (FS['pelvis'], FS['belly'], FS['torso'])]
        band = np.array(band)
        hull = C.hull2d([tuple(np.round(p[:2], 5)) for p in band]); cen = band[:, :2].mean(axis=0)
        pts = []
        tbvh = BVHTree.FromObject(self.trouser_ob, bpy.context.evaluated_depsgraph_get())
        for i in range(96):
            a = 2 * math.pi * i / 96
            d = V((math.sin(a), -math.cos(a), 0))
            o = V((cen[0], cen[1], z))
            hit = tbvh.ray_cast(o + d * .4, -d, .4)
            if hit[0] is not None:
                pts.append(V((hit[0].x, hit[0].y, z)) + d * .0026 * k)
            else:
                q = C.project_to_hull(cen + np.array([d.x, d.y]) * .5, hull, cen)
                q = q + (q - cen) / np.linalg.norm(q - cen) * .0105 * k
                pts.append(V((q[0], q[1], z)))
        # A belt is a smooth band: relax the ring.
        for _ in range(6):
            pts = [pts[i] * .5 + (pts[i - 1] + pts[(i + 1) % len(pts)]) * .25 for i in range(len(pts))]
        b = C.tube(f'Golfer_v3_{self.v}_Belt', pts, [(.0165 * k, .0026 * k)] * len(pts), self.col, 12, closed=True, caps=False)
        C.transfer_weights(b, self.trouser_ob)
        leather = self.textures.normal('leather')
        self.finish(b, self.mat('belt', P['belt'], .45, normal_image=leather, normal_strength=.15))
        self.belt_ob = b
        # Belt loops: small tabs of trouser cloth over the belt.
        loops = []
        n = len(pts)
        for deg in (28, -28, 72, -72, 140, -140, 180):
            a = math.radians(deg)
            i = int(round((a % (2 * math.pi)) / (2 * math.pi) * n)) % n
            p = pts[i]; t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
            out = V((p.x - cen[0], p.y - cen[1], 0)).normalized()
            loops.append(self.box(f'Golfer_v3_{self.v}_BeltLoop', p + out * .0030 * k, t, V((0, 0, 1)), out,
                                  .0052 * k, .0205 * k, .0011 * k))
        lj = C.join(loops, f'Golfer_v3_{self.v}_BeltLoops')
        if lj:
            C.transfer_weights(lj, self.trouser_ob)
            self.finish(lj, self.mat('trousers', P['trousers'], .86, normal_image=self.textures.normal('twill'), normal_strength=.22))
        # The buckle: a rounded frame with a prong, the belt's tip running on through a keeper.
        fi = min(range(n), key=lambda i: pts[i].y)
        front = pts[fi]
        tan = (pts[(fi + 1) % n] - pts[fi - 1]).normalized()
        if tan.x < 0:
            tan = -tan                                         # toward the wearer's left (+x)
        up = V((0, 0, 1)); out = tan.cross(up).normalized()
        if out.y > 0:
            out = -out
        frame_pts = []
        for i in range(28):
            a = 2 * math.pi * i / 28
            cx = math.copysign(abs(math.cos(a)) ** .4, math.cos(a)); sz = math.copysign(abs(math.sin(a)) ** .4, math.sin(a))
            # Within the belt's own height: a frame that stood taller poked through the bloused shirt above it.
            frame_pts.append(front + out * .0040 * k + tan * (.0200 * k * cx) + up * (.0146 * k * sz))
        metal = self.mat('buckle', '#C9CCCF', .22, metal=1.0, specular=.5)
        hardware = [C.tube(f'Golfer_v3_{self.v}_BuckleFrame', frame_pts, [.0021 * k] * len(frame_pts), self.col, 8, closed=True, caps=False),
                    C.tube(f'Golfer_v3_{self.v}_BuckleProng', [front + out * .0046 * k - tan * .0200 * k, front + out * .0060 * k,
                                                             front + out * .0050 * k + tan * .0210 * k],
                           [.0015 * k, .0016 * k, .0012 * k], self.col, 6)]
        hj = C.join(hardware, f'Golfer_v3_{self.v}_Buckle')
        C.transfer_weights(hj, self.trouser_ob)
        self.finish(hj, metal)
        # The tip: the belt's end lying over itself, round at its end.
        step = 1 if pts[(fi + 1) % n].x > pts[fi].x else -1
        tip = []
        for j in range(3, 15):
            q = pts[(fi + step * j) % n]
            o_ = V((q.x - cen[0], q.y - cen[1], 0)).normalized()
            tip.append(q + o_ * .0046 * k)
        radii = [(.0158 * k, .0020 * k)] * (len(tip) - 2) + [(.0128 * k, .0019 * k), (.0055 * k, .0016 * k)]
        strap = C.tube(f'Golfer_v3_{self.v}_BeltTip', tip, radii, self.col, 12)
        keeper_at = pts[(fi + step * 7) % n]
        k_out = V((keeper_at.x - cen[0], keeper_at.y - cen[1], 0)).normalized()
        k_tan = (pts[(fi + step * 8) % n] - pts[(fi + step * 6) % n]).normalized()
        keeper = self.box(f'Golfer_v3_{self.v}_BeltKeeper', keeper_at + k_out * .0046 * k, k_tan, up, k_out, .0052 * k, .0182 * k, .0036 * k)
        lj2 = C.join([strap, keeper], f'Golfer_v3_{self.v}_BeltTip')
        C.transfer_weights(lj2, self.trouser_ob)
        self.finish(lj2, self.mat('belt', P['belt'], .45, normal_image=leather, normal_strength=.15))

    # -- shoes and socks -------------------------------------------------------------------
    def shoes(self):
        """Golf shoes (shoes_v3.py), and her ankle socks."""
        import shoes_v3
        for side, sgn in (('L', 1), ('R', -1)):
            shoes_v3.build(self, side, sgn)
            self.hide |= self.mask({FS['foot_' + side], FOREFOOT[side]} | TOES[side])
            self.sock(side, self.J['ankle_' + side].z - .012 * self.k)
        self.shoe_colliders = [ob for ob in self.parts if any(tag in ob.name for tag in ('_Shoe_', '_ShoeCollar_'))]

    def sock(self, side, shoe_top):
        P = self.P; k = self.k
        lo, hi = shoe_top - .02 * k, shoe_top + .035 * k
        m = self.mask({FS['shin_' + side]}, lambda c: lo < c.z < hi + .01)
        ob, used = C.extract(self.body, m, f'Golfer_v3_{self.v}_Sock_{side}', self.col)
        C.inflate(ob.data, .0018 * k)
        C.cut_plane(ob, (0, 0, hi), (0, 0, -1))
        rib = self.textures.normal('rib')
        TX.cylinder_uv(ob, self.J['ankle_' + side], (0, 0, 1), 70, .05)
        self.finish(ob, self.mat('sock', '#F7F6F2', .9, normal_image=rib, normal_strength=.5), .0015 * k)
        self.hide |= C.shrink_mask(self.me, m & np.array([c.z < hi - .006 for c in self.centre]), 1)

    # -- glove ------------------------------------------------------------------------------
    def glove(self):
        P = self.P; k = self.k; J = self.J
        wrist = J['wrist_L']
        sets = {FS['hand_L']} | {s for f in FINGERS['L'].values() for s in f} | {FS['forearm_L']}
        el = J['elbow_L']; ax = (wrist - el).normalized()
        m = self.mask(sets, lambda c: (V(c) - wrist).dot(ax) > -.03 * k)
        ob, used = C.extract(self.body, m, f'Golfer_v3_{self.v}_Glove', self.col)
        C.inflate(ob.data, .0011 * k)
        C.cut_plane(ob, wrist - ax * .022 * k, ax, keep_positive=True)
        leather = self.textures.normal('leather')
        cuff_loop = max(self._loops(ob), key=len, default=[])
        cuff_pts = [V(ob.data.vertices[i].co) for i in cuff_loop]
        TX.scale_uv_box(ob, 60)
        self.finish(ob, self.mat('glove', '#F6F4EE', .5, normal_image=leather, normal_strength=.32, specular=.3), None)
        self.hide |= C.shrink_mask(self.me, m & np.array([(V(c) - wrist).dot(ax) > -.012 * k for c in self.centre]), 1)
        self.glove_details(ob, cuff_pts)
        # The closure tab across the back of the hand, in the outfit's accent.
        knuck = (J['Index1_L'] + J['Pinky1_L']) / 2
        hd = (knuck - wrist).normalized()
        wd = (J['Index1_L'] - J['Pinky1_L']).normalized()
        wd = (wd - hd * hd.dot(wd)).normalized()
        dd = hd.cross(wd).normalized()
        if dd.x < 0:
            dd = -dd
        gb = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
        o = wrist + hd * .022 * k + dd * .1
        hit = gb.ray_cast(o, -dd, .2)
        if hit[0] is not None:
            # A round closure tab with a pale stud.
            tab = C.tube(f'Golfer_v3_{self.v}_GloveTab', [hit[0] + dd * .0004 * k, hit[0] + dd * .0021 * k],
                         [(.0125 * k, .0095 * k), (.0118 * k, .0088 * k)], self.col, 20)
            C.transfer_weights(tab, ob)
            self.finish(tab, self.mat('glove tab', P['accent'], .6))
            stud = C.tube(f'Golfer_v3_{self.v}_GloveStud', [hit[0] + dd * .002 * k, hit[0] + dd * .0031 * k],
                          [.0034 * k, .0028 * k], self.col, 12)
            C.transfer_weights(stud, ob)
            self.finish(stud, self.mat('glove stud', '#F2F0EA', .35))

    def glove_details(self, glove, cuff_pts):
        """A rolled cuff, and the three stitched lines down the back of a golf glove."""
        k = self.k; J = self.J
        wrist = J['wrist_L']
        knuck = (J['Index1_L'] + J['Pinky1_L']) / 2
        hd = (knuck - wrist).normalized()
        wd = (J['Index1_L'] - J['Pinky1_L']).normalized(); wd = (wd - hd * hd.dot(wd)).normalized()
        dd = hd.cross(wd).normalized()
        if dd.x < 0:
            dd = -dd
        gb = BVHTree.FromObject(glove, bpy.context.evaluated_depsgraph_get())
        parts = []
        if len(cuff_pts) > 8:
            parts.append(C.tube(f'Golfer_v3_{self.v}_GloveCuff', cuff_pts, [(.0021 * k, .0017 * k)] * len(cuff_pts), self.col, 8,
                                closed=True, caps=False))
        stitches = []
        valleys = [(J['Index1_L'] + J['Middle1_L']) / 2, (J['Middle1_L'] + J['Ring1_L']) / 2, (J['Ring1_L'] + J['Pinky1_L']) / 2]
        for q in valleys:
            pts = []
            for u in np.linspace(.0, 1.0, 8):
                # From just behind the knuckles toward the wrist, drawing in a little.
                o = q.lerp(wrist + (q - wrist).dot(wd) * wd * .55, u * .62) - hd * .006 * k
                hit = gb.ray_cast(o + dd * .08, -dd, .16)
                if hit[0] is not None:
                    pts.append(hit[0] + hit[1] * .0006 * k)
            if len(pts) >= 5:
                stitches.append(C.tube(f'Golfer_v3_{self.v}_GloveStitch', pts, [.0007 * k] * len(pts), self.col, 4))
        sj = C.join(stitches, f'Golfer_v3_{self.v}_GloveStitches')
        for part in parts:
            C.transfer_weights(part, glove)
            self.finish(part, self.mat('glove cuff', '#ECE9E2', .7))
        if sj:
            C.transfer_weights(sj, glove)
            self.finish(sj, self.mat('glove stitch', '#B9B4AA', .8))

    # -- head: hair, visor or cap, braid --------------------------------------------------------
    def head_frame(self):
        J = self.J
        eye = (J['eye_L'] + J['eye_R']) / 2
        centre = V((0, J['ears'].y + .01, J['ears'].z + .03 * self.k))
        return eye, centre

    def hairline_z(self, a, eye):
        """The hairline's height at an azimuth (0 front, +-pi back)."""
        front = eye.z + .062 * self.k
        side = self.J['ears'].z + (.004 if self.v == 'female' else .022) * self.k
        nape = self.J['ears'].z - (.075 if self.v == 'female' else .055) * self.k
        u = abs(a) / math.pi
        if u < .5:
            return mix(front, side, smooth_np(u / .5))
        # Natural gently rounded nape hairline (avoiding a harsh trapezoid box cut).
        span = .50 if self.v == 'female' else .44
        base = mix(side, nape, smooth_np(min(1.0, (u - .5) / span)))
        if self.v == 'male':
            base -= .0055 * self.k * smooth_np((u - .72) / .28)
        return base

    def hairline(self, c, eye, centre):
        """True above the hairline (front: forehead, sides: above the ears, back: the nape)."""
        a = math.atan2(c[0] - centre.x, -(c[1] - centre.y))        # 0 front, +-pi back
        return c[2] > self.hairline_z(a, eye)

    def snap_hairline(self, ob, eye, centre):
        """Move the cut's sawtooth boundary onto the smooth hairline curve on the scalp."""
        me = ob.data; co = C.coords(me)
        bnd = sorted(C.boundary_vertices(me))
        for i in bnd:
            p = co[i]
            a = math.atan2(p[0] - centre.x, -(p[1] - centre.y))
            z = self.hairline_z(a, eye)
            d = V((math.sin(a), -math.cos(a), 0))
            o = V((centre.x, centre.y, z))
            hit = self.bvh.ray_cast(o + d * .3, -d, .3)
            # By the ear the ray meets the ear first (it stands two centimetres off the head):
            # a vertex snapped there became a flap of hair in front of the ear. Keep such a vertex.
            if hit[0] is not None and abs(z - p[2]) < .03 * self.k and (hit[0] - V(p)).length < .014 * self.k:
                co[i] = np.array(hit[0])
        C.set_coords(me, co)
        # Relax the first rows inside the edge so the snap leaves no crease.
        C.smooth(me, 3, .5, pin=set(bnd))

    def hair(self):
        P = self.P; k = self.k
        eye, centre = self.head_frame()
        excluded = {FS['ear_L'], FS['ear_R'], FS['eyelid_L'], FS['eyelid_R'], FS['mouth'], FS['chin'], FS['jaw']}
        m = self.mask({FS['head']}, lambda c: self.hairline(c, eye, centre)) & ~np.isin(self.fs, list(excluded))
        ob, used = C.extract(self.body, m, f'Golfer_v3_{self.v}_Hair', self.col)
        me = ob.data
        self.snap_hairline(ob, eye, centre)
        co = C.coords(me)
        bnd = C.boundary_vertices(me)
        thick = np.zeros(len(co))
        for i, p in enumerate(co):
            h = p[2] - (eye.z + .03 * k)
            base = (.0122 if self.v == 'female' else .0038) * k
            thick[i] = base * (.38 + .62 * smooth_np(h / (.065 * k)))
            if self.v == 'female' and p[1] > centre.y and p[2] < centre.z:
                thick[i] += .0055 * k * smooth_np((p[1] - centre.y) / .055)
        # Fade smoothly to the skin at the hairline.
        dist_edge = self._edge_distance(me, bnd)
        thick *= np.clip(dist_edge / ((.011 if self.v == 'female' else .018) * k), .18 if self.v == 'female' else 0.0, 1.0)
        C.inflate(me, thick)
        C.smooth(me, 4, .4, pin=bnd)
        # Place the spherical UV convergence pole at the back braid root (female) / occiput (male)
        # so its antipole falls on the face/nose where there is no hair -> ZERO crown pinch!
        if self.v == 'female':
            broot = self.rig.data.bones['Braid1'].head_local
            root_dir = (broot - centre).normalized()
        else:
            root_dir = V((0, .86, -.50)).normalized()
        TX.hair_uv(ob, centre, root_dir)
        hair_col = self.textures.hair_color(P['hair'], P['hair_hi'])
        if self.v == 'female':
            strands = self.textures.normal('hair')
            mat = self.mat('hair', P['hair'], .42, normal_image=strands, normal_strength=1.0, color_image=hair_col, specular=.44)
        else:
            mat = self.mat('hair', P['hair'], .60, normal_image=self.textures.normal('crop'), normal_strength=.75, specular=.32)
        self.finish(ob, mat, None)
        if self.v == 'female':
            self.hair_locks(ob, eye, centre, mat)
            self.braid(centre)

    def hair_locks(self, hair_ob, eye, centre, mat):
        """Silky tapered swept-back crown locks hugging the hair dome plus soft face-framing temple wisps."""
        k = self.k; J = self.J
        bones = [b for b in self.rig.data.bones if b.name.startswith('Braid')]
        root = bones[0].head_local.copy() + V((0, -.008 * k, .006 * k))
        hbvh = BVHTree.FromObject(hair_ob, bpy.context.evaluated_depsgraph_get())
        c = V((0, J['ears'].y + .01, J['ears'].z + .03 * k))
        front_z = eye.z + .040 * k
        def visor_edge(a):
            u = abs(a) / math.pi
            return mix(front_z, J['ears'].z + .027 * k, smooth_np(u / .5)) if u < .5 else mix(J['ears'].z + .027 * k, J['ears'].z - .005 * k, smooth_np((u - .5) / .5))
        def surface(d):
            hit = hbvh.ray_cast(c + d * .30, -d, .30)
            if hit[0] is not None:
                return hit[0]
            bhit = self.bvh.ray_cast(c + d * .30, -d, .30)
            return (bhit[0] + d * .0045 * k) if bhit[0] is not None else c + d * .088 * k
        rd = (root - c).normalized()
        objs = []
        import random
        rng = random.Random(19)
        # Part A: 30 silky, slender, smoothly tapered sculpted locks swept from under the visor crown
        # back into the braid tie (zero boxy starts, zero floating ear-flaps).
        n = 30
        for i in range(n):
            a = -math.pi * .66 + 2 * math.pi * .66 * i / (n - 1) + rng.uniform(-.025, .025)
            # Start cleanly tucked beneath the visor band's upper rim so roots are never blunt steps.
            z0 = visor_edge(a) + .012 * k
            d_az = V((math.sin(a), -math.cos(a), 0))
            h0 = hbvh.ray_cast(V((c.x, c.y, z0)) + d_az * .28, -d_az, .28)
            p_start = h0[0] if h0[0] is not None else surface((d_az * .09 * k + V((0, 0, z0 - c.z))).normalized())
            d0 = (p_start - c).normalized()
            side_axis = V((0, 0, 1)).cross(d0)
            side_axis = side_axis.normalized() if side_axis.length > 1e-6 else V((1, 0, 0))
            pts = []; steps = 20
            layer = (i % 3) / 2.0
            wander = rng.uniform(-.022, .022); phase = rng.uniform(0, 6.28)
            for j in range(steps + 1):
                t = j / steps
                d = d0.slerp(rd, t) if d0.angle(rd) > 1e-3 else d0
                d = (d + side_axis * wander * math.sin(math.pi * t) * math.sin(2.4 * t + phase)).normalized()
                p = surface(d)
                # Subtle organic hair-bundle relief hugging the scalp dome, tucking flush at both ends.
                arch = math.sin(math.pi * t) ** .85
                lift = (.0001 + (.0007 + .0010 * layer) * arch) * k
                pts.append(p + (p - c).normalized() * lift)
            pts[-1] = pts[-1].lerp(root, .72)
            # Smoothly taper both root and tail to delicate thin points (zero rectangular brick ends!).
            w = (.0052 + .0020 * rng.random()) * k
            thick = (.00075 + .00045 * layer) * k
            radii = []
            for j in range(steps + 1):
                t = j / steps
                env = math.sin(math.pi * t) ** .72
                radii.append((max(.00035 * k, w * env), max(.00020 * k, thick * env)))
            objs.append(self.ribbon(f'Golfer_v3_{self.v}_Lock', pts, radii, c, sides=8, u0=rng.random()))

        # Part B: 2 soft curved face-framing wispy strands per side tucked under the visor temple
        # and sweeping smoothly back over the sideburn toward the ear (hugging the skin cleanly).
        for sgn in (1, -1):
            for idx_w, (a0, drop_l, w0, back_sw) in enumerate((
                (.66, .036, .0034, .026),
                (.74, .030, .0028, .022),
            )):
                a = sgn * a0
                z0 = visor_edge(a) + .005 * k
                d0 = V((math.sin(a), -math.cos(a), 0))
                hit = self.bvh.ray_cast(V((c.x, c.y, z0)) + d0 * .28, -d0, .28)
                if hit[0] is None:
                    continue
                p0 = hit[0] + hit[1] * .0024 * k
                pts = []; radii = []
                for j in range(11):
                    t = j / 10
                    q_raw = p0 + V((0, back_sw * k * (t ** 1.1), -drop_l * k * (t ** .95)))
                    nh = self.bvh.find_nearest(q_raw)
                    if nh[0] is not None:
                        q = nh[0] + nh[1] * (.0020 + .0014 * math.sin(math.pi * t)) * k
                    else:
                        q = q_raw
                    pts.append(q)
                    taper = math.sin(math.pi * t) ** .65 * (1.0 - .35 * t)
                    radii.append((max(.00028 * k, w0 * k * taper), max(.00018 * k, .00085 * k * taper)))
                objs.append(self.ribbon(f'Golfer_v3_{self.v}_Wisp', pts, radii, c, sides=6, u0=.23 * idx_w))

        sj = C.join(objs, f'Golfer_v3_{self.v}_HairLocks')
        if sj:
            C.rigid(sj, 'Head')
            self.finish(sj, mat, None, weights=False)

    def ribbon(self, name, pts, radii, centre, sides=6, u0=0.0):
        """A flattened tube lying on the head: wide along the scalp, thin off it."""
        verts = []; faces = []; n = len(pts)
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            nrm = (p - centre); nrm = (nrm - t * t.dot(nrm)).normalized()
            b = t.cross(nrm).normalized()
            rx, ry = radii[i]
            for j in range(sides):
                a = 2 * math.pi * j / sides
                verts.append(tuple(p + b * (rx * math.cos(a)) + nrm * (ry * math.sin(a))))
        for i in range(n - 1):
            for j in range(sides):
                a = i * sides + j; b2 = i * sides + (j + 1) % sides
                faces.append((a, b2, b2 + sides, a + sides))
        faces.append(tuple(reversed(range(sides)))); faces.append(tuple((n - 1) * sides + j for j in range(sides)))
        me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
        # Recalculate face normals outward natively so vertex AO shading never has to flip ribbons.
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        me.update()
        # UVs run along the strand (U, the hair texture's streak direction).
        acc = [0.0]
        for i in range(1, n):
            acc.append(acc[-1] + (pts[i] - pts[i - 1]).length)
        uv = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                if vi >= n * sides:
                    uv.data[li].uv = (0.0, u0); continue
                i, j = divmod(vi, sides)
                uv.data[li].uv = (acc[i] * 3.0, u0 + .3 * j / sides)
        ob = bpy.data.objects.new(name, me); self.col.objects.link(ob)
        for poly in me.polygons:
            poly.use_smooth = True
        return ob

    def _edge_distance(self, me, boundary):
        nb = C.neighbours(me); co = C.coords(me)
        dist = np.full(len(co), 1e9)
        frontier = list(boundary)
        for i in frontier:
            dist[i] = 0.0
        import heapq
        heap = [(0.0, i) for i in frontier]
        while heap:
            d, i = heapq.heappop(heap)
            if d > dist[i]:
                continue
            for j in nb[i]:
                nd = d + float(np.linalg.norm(co[i] - co[j]))
                if nd < dist[j]:
                    dist[j] = nd; heapq.heappush(heap, (nd, j))
        return dist

    def _weight_braid(self, ob, pts, bones):
        """Smooth continuous bone weights along the braid polyline (eliminates rigid segment kinks)."""
        for g in list(ob.vertex_groups):
            ob.vertex_groups.remove(g)
        groups = {b.name: ob.vertex_groups.new(name=b.name) for b in bones}
        groups['Head'] = ob.vertex_groups.new(name='Head')
        # Cumulative arc-length at each joint (pts[0..len(bones)]).
        cum = [0.0]
        for i in range(len(pts) - 1):
            cum.append(cum[-1] + (pts[i + 1] - pts[i]).length)
        total = cum[-1] or 1.0
        n_b = len(bones)
        for v in ob.data.vertices:
            p = v.co
            best_s = 0.0; best_d2 = 1e9
            for i in range(n_b):
                a, b_p = pts[i], pts[i + 1]
                ab = b_p - a; L2 = ab.length_squared or 1e-9
                u = max(0.0, min(1.0, (p - a).dot(ab) / L2))
                q = a + ab * u
                d2 = (p - q).length_squared
                if d2 < best_d2:
                    best_d2 = d2; best_s = cum[i] + u * (cum[i + 1] - cum[i])
            # Smoothly blend adjacent braid bones centered at each segment midpoint.
            f = best_s / total * n_b - .5
            i0 = max(0, min(n_b - 1, int(math.floor(f))))
            i1 = max(0, min(n_b - 1, i0 + 1))
            w1 = max(0.0, min(1.0, f - i0)) if i0 != i1 else 0.0
            w1 = w1 * w1 * (3 - 2 * w1)
            w0 = 1.0 - w1
            # Root gently transitions from Head into Braid1.
            if best_s < .024 * self.k:
                wh = (1.0 - best_s / (.024 * self.k)) * .55
                groups['Head'].add([v.index], wh, 'REPLACE')
                w0 *= (1.0 - wh); w1 *= (1.0 - wh)
            if w0 > 1e-4:
                groups[bones[i0].name].add([v.index], w0, 'REPLACE')
            if w1 > 1e-4 and i1 != i0:
                groups[bones[i1].name].add([v.index], w1, 'REPLACE')

    def braid(self, centre):
        """A lush, continuous sculpted 3-strand braid with smooth bone weights and multi-lock tassel."""
        P = self.P; k = self.k
        bones = [b for b in self.rig.data.bones if b.name.startswith('Braid')]
        pts = [b.head_local.copy() for b in bones] + [bones[-1].tail_local.copy()]
        objs = []
        n_lobes = 24
        total = sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))
        def at(s):
            acc = 0
            for i in range(len(pts) - 1):
                L = (pts[i + 1] - pts[i]).length
                if acc + L >= s:
                    return pts[i].lerp(pts[i + 1], (s - acc) / L), (pts[i + 1] - pts[i]).normalized(), i
                acc += L
            return pts[-1], (pts[-1] - pts[-2]).normalized(), len(pts) - 2
        # Tightly overlapping diagonal 3-strand plaits (smooth continuous weave, zero beaded gaps).
        for j in range(n_lobes):
            u_j = j / n_lobes
            s = (j + .45) / n_lobes * total * .88
            p, d, seg = at(s)
            taper = 1.0 - .48 * (u_j ** 1.35)
            back = d.cross(V((1, 0, 0))).normalized()
            sgn = 1 if j % 2 else -1
            off = V((1, 0, 0)) * (.0125 * k * sgn) * taper
            # Diagonal interlocking chevron sweep: enters wide at side, weaves cleanly into midline below.
            a = p + off * 1.15 - d * .020 * k - back * .0025 * k
            b_pt = p - off * .55 + d * .022 * k - back * .0020 * k
            m = p + off * .52 + back * .0065 * k * taper
            lobe_pts = []; radii = []
            for t in (0, .14, .32, .52, .72, .88, 1.0):
                lobe_pts.append(a * (1 - t) ** 2 + m * 2 * t * (1 - t) + b_pt * t * t)
                f = math.sin(math.pi * (.08 + .84 * t)) ** .50
                radii.append((max(.0028 * k, .0165 * k * taper * f), max(.0022 * k, .0115 * k * taper * f)))
            lobe = C.tube(f'Golfer_v3_{self.v}_BraidLobe', lobe_pts, radii, self.col, 14, uv=(4.5, .85, j * .17))
            objs.append(lobe)
        # Soft inner braid spine tucked forward inside the plaits (solid at bends, never poking out the back!).
        core_pts = []
        for i in range(29):
            p_c, d_c, _ = at(total * .89 * i / 28)
            bk_c = d_c.cross(V((1, 0, 0))).normalized()
            core_pts.append(p_c - bk_c * .0038 * k)
        core = C.tube(f'Golfer_v3_{self.v}_BraidCore', core_pts,
                      [((.0108 - .0048 * (i / 28) ** 1.2) * k, (.0062 - .0028 * (i / 28) ** 1.2) * k) for i in range(29)],
                      self.col, 14, uv=(6.0, 1.0, 0.0))
        objs.append(core)
        # Gathered crown-to-braid transition funnel at the nape.
        root = C.tube(f'Golfer_v3_{self.v}_BraidRoot',
                      [pts[0] - V((0, .026 * k, -.014 * k)), pts[0] - V((0, .006 * k, -.004 * k)), pts[0] + (pts[1] - pts[0]) * .38],
                      [(.030 * k, .022 * k), (.022 * k, .016 * k), (.015 * k, .012 * k)], self.col, 16, uv=(2.5, 1.5, 0.2))
        objs.append(root)
        # Lush 5-lock wavy tapered hair tail below the hair tie (organic natural end, no single spike!).
        end, d, seg = at(total * .87)
        back_e = d.cross(V((1, 0, 0))).normalized()
        for idx_t, (ox, obk, ln, rw) in enumerate((
            (0.0, .001, .072, .0075),
            (.0055, -.001, .065, .0058),
            (-.0055, -.001, .064, .0058),
            (.0035, .0045, .058, .0050),
            (-.0035, .0045, .056, .0050),
        )):
            tpts = []; tradii = []
            for j in range(7):
                u = j / 6
                wave = math.sin(u * math.pi * 1.4 + idx_t * 1.1) * .0035 * k * u
                spread = 1.0 + 1.1 * math.sin(math.pi * min(1.0, u * 1.15))
                p_t = end + d * (ln * k * u) + V((ox * k * spread + wave, 0, 0)) + back_e * (obk * k * spread)
                tpts.append(p_t)
                r_sc = (.85 + .35 * math.sin(math.pi * u)) * (1 - u ** 1.65)
                tradii.append((max(.0009 * k, rw * k * r_sc), max(.0007 * k, rw * .75 * k * r_sc)))
            objs.append(C.tube(f'Golfer_v3_{self.v}_BraidTail', tpts, tradii, self.col, 10, uv=(3.5, .6, idx_t * .21)))
        for part in objs:
            if not part.data.uv_layers:
                TX.scale_uv_box(part, 18)
        braid = C.join(objs, f'Golfer_v3_{self.v}_Braid')
        self._weight_braid(braid, pts, bones)
        self.finish(braid, self.mats[f'Golfer v3 {self.v} | hair'], None, weights=False)
        # Sleek double-wrapped elastic hair tie.
        tie_p, d, seg = at(total * .855)
        ties = [
            C.tube(f'Golfer_v3_{self.v}_BraidTieA', [tie_p - d * .0055 * k, tie_p - d * .0008 * k], [.0092 * k, .0094 * k], self.col, 16),
            C.tube(f'Golfer_v3_{self.v}_BraidTieB', [tie_p + d * .0008 * k, tie_p + d * .0055 * k], [.0092 * k, .0088 * k], self.col, 16),
        ]
        tie = C.join(ties, f'Golfer_v3_{self.v}_BraidTie')
        self._weight_braid(tie, pts, bones)
        self.finish(tie, self.mat('tie', P['tie'], .52), None, weights=False)

    def head_dome(self, z_lo, z_hi, lift, rows=14, cols=72, front_only=None):
        """A shell over the head between two edge heights (functions of azimuth)."""
        J = self.J; k = self.k
        c = V((0, J['ears'].y + .008, J['ears'].z + .02 * k))
        verts = []
        for r in range(rows + 1):
            t = r / rows
            for j in range(cols):
                a = -math.pi + 2 * math.pi * j / cols
                zl, zh = z_lo(a), (z_hi(a) if z_hi else None)
                el_lo = math.asin(max(-.99, min(.99, (zl - c.z) / (.105 * k))))
                el_hi = math.asin(max(-.99, min(.99, (zh - c.z) / (.105 * k)))) if zh is not None else math.radians(89)
                e = mix(el_lo, el_hi, t)
                d = V((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))
                hit = self.bvh.ray_cast(c + d * .35, -d, .35)
                base = hit[0] if hit[0] is not None else c + d * .1 * k
                verts.append(base + d * lift(a, e))
        faces = []
        for r in range(rows):
            for j in range(cols):
                a_ = r * cols + j; b_ = r * cols + (j + 1) % cols
                faces.append((a_, b_, b_ + cols, a_ + cols))
        return c, verts, faces

    def band(self, edge, lift, cols=72):
        """The headwear's band line: the head surface at the edge height, lifted off it."""
        J = self.J; k = self.k
        c = V((0, J['ears'].y + .008, J['ears'].z + .02 * k))
        pts = []
        for j in range(cols):
            a = -math.pi + 2 * math.pi * j / cols
            d = V((math.sin(a), -math.cos(a), 0))
            z = edge(a)
            hit = self.bvh.ray_cast(V((c.x, c.y, z)) + d * .3, -d, .3)
            base = hit[0] if hit[0] is not None else V((c.x, c.y, z)) + d * .09 * k
            l_val = lift(a) if callable(lift) else lift
            pts.append(base + d * l_val)
        return c, pts

    def bill(self, name, edge, c, reach_c, half_angle=.94, pitch=9.0, curve=.012, thick=.0033, base_lift=.0055):
        """A sleek curved tour bill that tapers flush to zero at the temples (zero cliff) with topstitching."""
        P = self.P; k = self.k
        rows = 10; cols = 39
        top = []
        for r in range(rows + 1):
            t = r / rows
            row = []
            for cc in range(cols):
                a = mix(-half_angle, half_angle, cc / (cols - 1))
                dir_ = V((math.sin(a), -math.cos(a), 0))
                z0 = edge(a) + .0032 * k
                hit = self.bvh.ray_cast(V((c.x, c.y, z0)) + dir_ * .3, -dir_, .35)
                base = hit[0] if hit[0] is not None else V((c.x, c.y, z0)) + dir_ * .09 * k
                u = abs(a) / half_angle
                # Smooth cosine zero-slope taper into the temples (zero boxy step or vertical cliff!).
                base = base + dir_ * (base_lift * (1.0 - .48 * (u ** 2)) * k)
                reach = reach_c * k * (math.cos(u * math.pi * .5) ** 1.35)
                fwd = V((0, -1, 0)).lerp(dir_, .55).normalized()
                p = base + fwd * reach * t
                p.z -= reach * t * math.tan(math.radians(pitch)) + curve * k * (u ** 2) * (.25 + .75 * t)
                row.append(p)
            top.append(row)
        nb = V((0, math.sin(math.radians(pitch)), math.cos(math.radians(pitch))))
        verts = []; faces = []; mats = []
        idx_top = {}; idx_bot = {}
        for r in range(rows + 1):
            t = r / rows
            for cc in range(cols):
                idx_top[r, cc] = len(verts); verts.append(tuple(top[r][cc]))
        for r in range(rows + 1):
            t = r / rows
            for cc in range(cols):
                u = abs(mix(-1.0, 1.0, cc / (cols - 1)))
                # Subtle edge taper so the bill rim looks sleek and authentic.
                T = thick * k * (.70 + .30 * (1.0 - .35 * t)) * max(.35, 1.0 - .55 * (u ** 3))
                idx_bot[r, cc] = len(verts); verts.append(tuple(top[r][cc] - nb * T))
        for r in range(rows):
            for cc in range(cols - 1):
                faces.append((idx_top[r, cc], idx_top[r, cc + 1], idx_top[r + 1, cc + 1], idx_top[r + 1, cc])); mats.append(0)
                faces.append((idx_bot[r, cc], idx_bot[r + 1, cc], idx_bot[r + 1, cc + 1], idx_bot[r, cc + 1])); mats.append(1)
        ring = [(r, 0) for r in range(rows + 1)] + [(rows, cc) for cc in range(1, cols)] + [(r, cols - 1) for r in range(rows - 1, -1, -1)]
        for (a1, b1), (a2, b2) in zip(ring[:-1], ring[1:]):
            faces.append((idx_top[a1, b1], idx_bot[a1, b1], idx_bot[a2, b2], idx_top[a2, b2])); mats.append(0)
        me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
        for p, m in zip(me.polygons, mats):
            p.material_index = m; p.use_smooth = True
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        me.update()
        ob = bpy.data.objects.new(name, me); self.col.objects.link(ob)
        ob.data.materials.append(self.mat('headwear', P['headwear'], .78, normal_image=self.textures.normal('twill'), normal_strength=.25))
        ob.data.materials.append(self.mat('bill under', P['bill_under'], .85))
        TX.scale_uv_box(ob, 40)
        C.rigid(ob, 'Head')
        ob.parent = self.rig; mod = ob.modifiers.new('Golfer rig', 'ARMATURE'); mod.object = self.rig
        self.parts.append(ob)
        # Subtle twin curved bill topstitch rings for tour craftsmanship.
        stitches = []
        for r_idx in (rows - 2, rows - 4):
            s_pts = [top[r_idx][cc] + nb * .00035 * k for cc in range(3, cols - 3)]
            stitches.append(C.tube(name + 'Stitch', s_pts, [.00042 * k] * len(s_pts), self.col, 4))
        sj = C.join(stitches, name + 'Stitches')
        if sj:
            C.rigid(sj, 'Head'); self.finish(sj, self.mat('cap stitch', '#E6E3DB', .82), weights=False)
        return ob

    def headwear(self):
        P = self.P; k = self.k; J = self.J
        eye, centre = self.head_frame()
        front_z = eye.z + (.040 if self.v == 'female' else .043) * k
        def edge(a):
            u = abs(a) / math.pi
            return mix(front_z, J['ears'].z + .027 * k, smooth_np(u / .5)) if u < .5 else mix(J['ears'].z + .027 * k, J['ears'].z - .005 * k, smooth_np((u - .5) / .5))
        twill = self.textures.normal('twill')
        cloth = self.mat('headwear', P['headwear'], .78, normal_image=twill, normal_strength=.25)
        if self.v == 'female':
            hair_lift = .0088 * k
            def tall(a):
                return (.033 - .011 * smooth_np(abs(a) / (math.pi * .55))) * k
            rows_v = 5; cols_v = 72
            c = V((0, J['ears'].y + .008, J['ears'].z + .02 * k))
            verts = []
            for r in range(rows_v + 1):
                for j in range(cols_v):
                    a = -math.pi + 2 * math.pi * j / cols_v
                    d = V((math.sin(a), -math.cos(a), 0))
                    z = edge(a) + tall(a) * r / rows_v
                    hit = self.bvh.ray_cast(V((c.x, c.y, z)) + d * .3, -d, .3)
                    base = hit[0] if hit[0] is not None else V((c.x, c.y, z)) + d * .09 * k
                    verts.append(V((base.x, base.y, z)) + d * (hair_lift + .0012 * k * max(0.0, math.cos(a)) * (1 - r / rows_v)))
            faces = [(r * cols_v + j, r * cols_v + (j + 1) % cols_v, (r + 1) * cols_v + (j + 1) % cols_v, (r + 1) * cols_v + j)
                     for r in range(rows_v) for j in range(cols_v)]
            me = bpy.data.meshes.new(f'Golfer_v3_{self.v}_Visor'); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
            ob = bpy.data.objects.new(me.name, me); self.col.objects.link(ob)
            for p in me.polygons:
                p.use_smooth = True
            C.smooth(me, 4, .4, pin=C.boundary_vertices(me))
            TX.cylinder_uv(ob, c, (0, 0, 1), 40, .1)
            self.finish(ob, cloth, .0024 * k, weights=False)
            C.rigid(ob, 'Head')
            self.bill(f'Golfer_v3_{self.v}_Bill', edge, c, .072, half_angle=.94, pitch=11, curve=.011, base_lift=.0082)
            vbvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
            hit = vbvh.ray_cast(V((0, -.5, front_z + .0135 * k)), V((0, 1, 0)), 1)
            if hit[0] is not None:
                self.emblem(f'Golfer_v3_{self.v}_VisorFlag', hit[0], hit[1], .0082, P['navy'], P['polo'], bone='Head')
            return

        # Sleek low-profile 6-panel athletic tour cap with silky-smooth semicircular back keyhole arch.
        def cap_lift(a):
            front = max(0.0, math.cos(a)) ** 1.4
            return (.0036 + .0015 * front) * k
        c, band = self.band(edge, cap_lift, cols=108)
        top_z = J['head_top'].z + .0058 * k
        axis = V((c.x, c.y + .005 * k, 0))
        rows = 28; cols = len(band)
        arch_half = .31
        arch_h = .035 * k
        def arch_top_at(a):
            ab = abs(abs(a) - math.pi)
            if ab >= arch_half:
                return None
            return edge(a) + arch_h * (math.sqrt(max(0.0, 1.0 - (ab / arch_half) ** 2)) ** .85)
        def in_back_arch(a, z):
            at_z = arch_top_at(a)
            return at_z is not None and z < at_z

        grid_v = []
        verts = []
        for r in range(rows + 1):
            th = (math.pi / 2) * (r / rows)
            row_v = []
            for j, B in enumerate(band):
                a = -math.pi + 2 * math.pi * j / cols
                front = max(0.0, math.cos(a)) ** 1.5
                pexp = 2.15 + .65 * front                  # streamlined athletic tour crown (no bloat!)
                rvec = V((B.x - axis.x, B.y - axis.y, 0))
                r0 = rvec.length; dirh = rvec.normalized()
                H = top_z - B.z
                ct, st = math.cos(th), math.sin(th)
                rr = r0 * (abs(ct) ** (2 / pexp)) if r < rows else 0.0
                zz = B.z + H * (abs(st) ** (2 / pexp))
                pt = axis + dirh * rr + V((0, 0, zz))
                verts.append(pt); row_v.append(pt)
            grid_v.append(row_v)
        faces = []
        for r in range(rows):
            for j in range(cols):
                a_ = r * cols + j; b_ = r * cols + (j + 1) % cols
                fc = (verts[a_] + verts[b_] + verts[b_ + cols] + verts[a_ + cols]) * .25
                fa = math.atan2(fc.x - axis.x, -(fc.y - axis.y))
                # Cut out the real open keyhole arch at the back!
                if in_back_arch(fa, fc.z):
                    continue
                faces.append((a_, b_, b_ + cols, a_ + cols))
        me = bpy.data.meshes.new(f'Golfer_v3_{self.v}_Cap'); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0006 * k)
        # Drop any orphaned vertices left inside the cutout arch.
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        # Snap every boundary vertex of the back keyhole opening directly onto the exact smooth arch
        # curve so the opening is a crisp semicircle (zero jagged stair-stepped quad edges!).
        for v in bm.verts:
            if not v.is_boundary:
                continue
            va = math.atan2(v.co.x - axis.x, -(v.co.y - axis.y))
            ab = abs(abs(va) - math.pi)
            if ab < arch_half + .05 and v.co.z > edge(va) + .0015 * k and v.co.z < edge(va) + arch_h + .018 * k:
                # Project radially/vertically onto the smooth ellipse (ab/arch_half)^2 + ((z - edge)/arch_h)^2 = 1.
                u_a = min(1.0, ab / arch_half)
                z_e = edge(va)
                u_z = max(0.0, (v.co.z - z_e) / arch_h)
                rad_e = math.hypot(u_a, u_z) or 1e-6
                u_a2 = min(1.0, u_a / rad_e)
                u_z2 = max(0.0, u_z / rad_e)
                a_new = math.copysign(math.pi - u_a2 * arch_half, va if va != 0 else 1.0)
                z_new = edge(a_new) + arch_h * (u_z2 ** .85)
                d_new = V((math.sin(a_new), -math.cos(a_new), 0))
                bh = self.bvh.ray_cast(V((axis.x, axis.y, z_new)) + d_new * .3, -d_new, .35)
                if bh[0] is not None:
                    v.co = bh[0] + d_new * (.0042 * k)
        bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(me.name, me); self.col.objects.link(ob)
        for p in me.polygons:
            p.use_smooth = True
        self.keep_off_body(ob, .0038 * k)
        C.smooth(me, 2, .30, pin=C.boundary_vertices(me))
        self.keep_off_body(ob, .0036 * k)
        TX.cylinder_uv(ob, c, (0, 0, 1), 40, .1)
        self.finish(ob, cloth, .0021 * k, weights=False)
        C.rigid(ob, 'Head')
        crown = ob
        cbvh = BVHTree.FromObject(crown, bpy.context.evaluated_depsgraph_get())

        # Flush full-length 6-panel seams from bottom hem all the way to the top button (zero floating pipes!).
        seams = []
        top = V((axis.x, axis.y, top_z))
        for deg in (30, 90, 150, -30, -90, -150):
            j_col = int(round(((math.radians(deg) + math.pi) / (2 * math.pi)) * cols)) % cols
            pts = []
            for r in range(rows + 1):
                p_ref = grid_v[r][j_col]
                d_out = (p_ref - V((axis.x, axis.y, c.z))).normalized()
                hit = cbvh.ray_cast(p_ref + d_out * .04, -d_out, .08)
                if hit[0] is not None:
                    pts.append(hit[0] + hit[1] * .00045 * k)
            if len(pts) > 6:
                seams.append(C.tube(f'Golfer_v3_{self.v}_CapSeam', pts, [.00058 * k] * len(pts), self.col, 5))
        sj = C.join(seams, f'Golfer_v3_{self.v}_CapSeams')
        if sj:
            C.rigid(sj, 'Head'); self.finish(sj, self.mat('cap seam', '#E8E5DC', .82), weights=False)

        # Six crisp tiny embroidered crown eyelets centered in each panel.
        eyelets = []
        for deg in (0, 60, 120, 180, -60, -120):
            j_col = int(round(((math.radians(deg) + math.pi) / (2 * math.pi)) * cols)) % cols
            p_ref = grid_v[int(rows * .68)][j_col]
            d_out = (p_ref - V((axis.x, axis.y, c.z))).normalized()
            hit = cbvh.ray_cast(p_ref + d_out * .05, -d_out, .10)
            if hit[0] is not None:
                n = hit[1].normalized()
                t1 = n.orthogonal().normalized(); t2 = n.cross(t1).normalized()
                ring_e = [hit[0] + n * .0004 * k + (t1 * math.cos(2 * math.pi * m / 10) + t2 * math.sin(2 * math.pi * m / 10)) * .0024 * k for m in range(10)]
                eyelets.append(C.tube(f'Golfer_v3_{self.v}_CapEyelet', ring_e, [.00055 * k] * 10, self.col, 4, closed=True, caps=False))
        ej = C.join(eyelets, f'Golfer_v3_{self.v}_CapEyelets')
        if ej:
            C.rigid(ej, 'Head'); self.finish(ej, self.mat('cap seam', '#E4E1D8', .80), weights=False)

        # Low-profile top fabric button.
        hit = cbvh.ray_cast(top + V((0, 0, .1)), V((0, 0, -1)), .2)
        tp = hit[0] if hit[0] is not None else top
        btn = C.tube(f'Golfer_v3_{self.v}_CapButton', [tp - V((0, 0, .0008)), tp + V((0, 0, .0026 * k)), tp + V((0, 0, .0034 * k))],
                     [.0062 * k, .0056 * k, .0018 * k], self.col, 14)
        C.rigid(btn, 'Head'); self.finish(btn, cloth, weights=False)

        # Sleek curved bill blending flush into the crown side seam.
        self.bill(f'Golfer_v3_{self.v}_Bill', edge, c, .078, half_angle=.96, pitch=9.5, curve=.022, base_lift=.0048)

        # Back keyhole arch piping + real spanning fabric strap + brushed-silver metal slide buckle!
        arch_pts = []
        for i in range(19):
            th = math.pi * i / 18
            a = math.pi + arch_half * math.cos(th)
            aa = a if a <= math.pi else a - 2 * math.pi
            z = edge(aa) + arch_h * (math.sin(th) ** .85)
            d = V((math.sin(aa), -math.cos(aa), 0))
            hit = self.bvh.ray_cast(V((axis.x, axis.y, z)) + d * .3, -d, .35)
            if hit[0] is not None:
                arch_pts.append(hit[0] + d * (.0042 * k))
        if len(arch_pts) > 8:
            piping = C.tube(f'Golfer_v3_{self.v}_CapArchPipe', arch_pts, [.0014 * k] * len(arch_pts), self.col, 8)
            C.rigid(piping, 'Head'); self.finish(piping, cloth, weights=False)
        strap_pts = []
        for i in range(15):
            a = math.pi - arch_half * 1.08 + (2 * arch_half * 1.08) * i / 14
            aa = a if a <= math.pi else a - 2 * math.pi
            z = edge(aa) + .0065 * k
            d = V((math.sin(aa), -math.cos(aa), 0))
            hit = self.bvh.ray_cast(V((axis.x, axis.y, z)) + d * .3, -d, .35)
            if hit[0] is not None:
                strap_pts.append(hit[0] + d * (.0054 * k))
        if len(strap_pts) > 6:
            strap = self.ribbon(f'Golfer_v3_{self.v}_CapStrap', strap_pts, [(.0052 * k, .0010 * k)] * len(strap_pts), V((axis.x, axis.y, strap_pts[0].z)))
            C.rigid(strap, 'Head'); self.finish(strap, cloth, weights=False)
            mid_s = len(strap_pts) // 2 + 2
            q = strap_pts[mid_s]; t = (strap_pts[mid_s + 1] - strap_pts[mid_s - 1]).normalized()
            out = V((q.x - axis.x, q.y - axis.y, 0)).normalized()
            clasp = self.box(f'Golfer_v3_{self.v}_CapClasp', q + out * .0013 * k, t, V((0, 0, 1)), out, .0062 * k, .0058 * k, .0013 * k)
            C.rigid(clasp, 'Head'); self.finish(clasp, self.mat('buckle', '#C9CCCF', .22, metal=1.0), weights=False)

        # Embroidered Banvy tour flag on the structured front panel.
        hit = cbvh.ray_cast(V((0, -.5, front_z + .032 * k)), V((0, 1, 0)), 1)
        if hit[0] is not None:
            q = hit[0] + V((0, -.0009, 0))
            flag = C.tube(f'Golfer_v3_{self.v}_CapFlag', [q - V((0, 0, .011 * k)), q + V((0, 0, .011 * k))], [(.0012 * k, .00045)] * 2, self.col, 6)
            C.rigid(flag, 'Head'); self.finish(flag, self.mat('emblem', P['polo'], .7), weights=False)
            pennant = C.tube(f'Golfer_v3_{self.v}_CapPennant', [q + V((.0005, -.0002, .011 * k)), q + V((.0115 * k, -.0004, .0075 * k))],
                             [(.0042 * k, .00045), (.00055, .00038)], self.col, 4)
            C.rigid(pennant, 'Head'); self.finish(pennant, self.mat('emblem flag', P['trim'], .7), weights=False)

    def lashes(self):
        """Refined curved upper lashes (on Lid_L/R) plus subtle delicate lower lashes (on LidLow_L/R)."""
        k = self.k; fem = self.v == 'female'
        objs = []
        dg = bpy.context.evaluated_depsgraph_get()
        for side, eye in (('L', self.G['eyes'][0]), ('R', self.G['eyes'][1])):
            c = sum((v.co for v in eye.data.vertices), V()) / len(eye.data.vertices)
            ebvh = BVHTree.FromObject(eye, dg)
            margin_up = []; margin_lo = []
            for i in range(49):
                x = c.x + (-.0165 + .033 * i / 48)
                prev = None; saw_eye = False
                for j in range(130):
                    z = c.z + .016 - j * .0002
                    o = V((x, c.y - .06, z)); d = V((0, 1, 0))
                    hb = self.bvh.ray_cast(o, d, .1); he = ebvh.ray_cast(o, d, .1)
                    on_eye = he[0] is not None and (hb[0] is None or he[3] < hb[3] - 1e-5)
                    if on_eye and not saw_eye:
                        if prev is not None:
                            margin_up.append(prev)
                        saw_eye = True
                    elif not on_eye and saw_eye:
                        if hb[0] is not None:
                            margin_lo.append(hb[0].copy())
                        break
                    prev = hb[0].copy() if hb[0] is not None else None
            outer = 1 if side == 'L' else -1
            up = V((0, 0, 1)); fwd = V((0, -1, 0))
            if len(margin_up) >= 6:
                n = 52 if fem else 32
                xs = [p.x for p in margin_up]; x0, x1 = min(xs), max(xs)
                for i in range(n):
                    u = (i + .5) / n
                    x = mix(x0, x1, u)
                    p = min(margin_up, key=lambda q: abs(q.x - x))
                    o = u if outer > 0 else 1 - u
                    jitter = .80 + .40 * ((i * 7919) % 13) / 12
                    L = (.0048 if fem else .0031) * (.45 + .55 * math.sin(math.pi * min(1.0, .1 + o * .8)) ** .6) * (1 + (.28 if fem else .08) * o) * jitter
                    lat = V((outer, 0, 0)) * (o - .45 + .12 * (((i * 104729) % 7) / 6 - .5)) * .6
                    d0 = (fwd * .84 + up * .32 + lat).normalized()
                    d1 = (fwd * .28 + up * .96 + lat * 1.2).normalized()
                    root = p + fwd * .0002 + up * .0001
                    pts = [root + d0 * L * t * .5 + d0.lerp(d1, t).normalized() * L * t * .5 for t in (0, .33, .66, 1.0)]
                    w0 = .00044 if fem else .00038
                    blade = C.tube(f'Golfer_v3_{self.v}_Lash', pts, [(w0, .00015), (w0 * .78, .00013), (w0 * .48, .00010), (.00006, .00004)],
                                   self.col, 4)
                    C.rigid(blade, 'Lid_' + side)
                    objs.append(blade)
            # Subtle sparse lower lashes for natural portrait definition.
            if len(margin_lo) >= 6:
                n_lo = 22 if fem else 12
                xs = [p.x for p in margin_lo]; x0, x1 = min(xs), max(xs)
                low_bone = 'LidLow_' + side if ('LidLow_' + side) in self.rig.data.bones else 'Head'
                for i in range(n_lo):
                    u = .12 + .80 * (i + .5) / n_lo
                    x = mix(x0, x1, u)
                    p = min(margin_lo, key=lambda q: abs(q.x - x))
                    o = u if outer > 0 else 1 - u
                    L = (.0022 if fem else .0015) * (.55 + .45 * math.sin(math.pi * o)) * (.82 + .36 * ((i * 5381) % 11) / 10)
                    lat = V((outer, 0, 0)) * (o - .45) * .45
                    d0 = (fwd * .86 - up * .34 + lat).normalized()
                    d1 = (fwd * .55 - up * .75 + lat).normalized()
                    root = p + fwd * .0002 - up * .0001
                    pts = [root + d0 * L * t * .5 + d0.lerp(d1, t).normalized() * L * t * .5 for t in (0, .5, 1.0)]
                    w0 = .00028 if fem else .00024
                    blade = C.tube(f'Golfer_v3_{self.v}_LashLo', pts, [(w0, .00010), (w0 * .65, .00008), (.00005, .00004)],
                                   self.col, 4)
                    C.rigid(blade, low_bone)
                    objs.append(blade)
        if not objs:
            return
        lashes = C.join(objs, f'Golfer_v3_{self.v}_Lashes')
        m = self.mat('lashes', '#1A1411' if fem else '#1D1712', .52)
        m.use_backface_culling = False
        self.finish(lashes, m, None, weights=False)

    def earrings(self):
        """Delicate petite gold huggie hoop earrings hugging her earlobes."""
        k = self.k
        for side, sgn in (('L', 1), ('R', -1)):
            ear = [c for c, f in zip(self.centre, self.fs) if f == FS['ear_' + side]]
            lobe = min(ear, key=lambda c: c[2])
            c_hoop = V(lobe) + V((sgn * .0005 * k, -.0018 * k, -.0018 * k))
            rad = .0050 * k
            ring = [c_hoop + V((0, -rad * math.cos(2 * math.pi * i / 16), rad * math.sin(2 * math.pi * i / 16))) for i in range(16)]
            e = C.tube(f'Golfer_v3_{self.v}_Earring_{side}', ring, [.00095 * k] * 16, self.col, 10, closed=True, caps=False)
            C.rigid(e, 'Head'); self.finish(e, self.mat('gold', '#D8B462', .22, metal=1.0), weights=False)

    # -- body skin and eyes -----------------------------------------------------------------------
    def shade(self, samples=24, strength=.82):
        """Bake occlusion into every part's vertices: folds, creases, and where one part meets another.

        The cloth is dense enough (well under a centimetre) to hold its folds' shading
        per vertex, so no garment needs its own unwrap and texture. The runtime
        multiplies it into the colour.
        """
        scene = bpy.context.scene
        parts = [ob for ob in self.parts if ob is not None and ob.type == 'MESH' and len(ob.data.vertices) and not ob.get('no_shade')]
        for ob in parts:
            me = ob.data
            attr = me.color_attributes.get(C.AO_ATTRIBUTE) or me.color_attributes.new(C.AO_ATTRIBUTE, 'FLOAT_COLOR', 'POINT')
            me.color_attributes.active_color = attr
            me.color_attributes.render_color_index = list(me.color_attributes).index(attr)
            ones = np.ones(len(me.vertices) * 4, dtype=np.float32); attr.data.foreach_set('color', ones)
        engine = scene.render.engine
        scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = samples
        if scene.world is None:
            scene.world = bpy.data.worlds.new('Golfer v3 | bake world')
        try:
            scene.world.light_settings.distance = .045
        except Exception as error:
            print('SHADE occlusion distance not set:', error)
        for ob in bpy.context.view_layer.objects:
            ob.select_set(False)
        done = 0; turned = []

        def mean_ao(ob):
            a = np.empty(len(ob.data.vertices) * 4, dtype=np.float32)
            ob.data.color_attributes[C.AO_ATTRIBUTE].data.foreach_get('color', a)
            return float(a.reshape(-1, 4)[:, 0].mean())

        for ob in parts:
            ob.select_set(True); bpy.context.view_layer.objects.active = ob
            try:
                bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
                done += 1
                # A part that comes out nearly black has its faces pointing inward (its rays
                # were cast into the body it wraps): turn it and bake again.
                if mean_ao(ob) < .38:
                    before = mean_ao(ob)
                    ob.data.flip_normals(); ob.data.update()
                    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
                    if mean_ao(ob) > before + .1:
                        turned.append(ob.name)
                    else:
                        ob.data.flip_normals(); ob.data.update()
                        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
            except Exception as error:
                print('SHADE skipped', ob.name, error)
            ob.select_set(False)
        if turned:
            print('SHADE turned', turned)
        scene.render.engine = engine
        lo = 1.0
        for ob in parts:
            me = ob.data; attr = me.color_attributes[C.AO_ATTRIBUTE]
            a = np.empty(len(me.vertices) * 4, dtype=np.float32); attr.data.foreach_get('color', a)
            a = a.reshape(-1, 4)
            ao = np.clip(a[:, 0], 0, 1)
            # One smoothing ring takes the sampling noise off; then ease the shade in.
            nb = C.neighbours(me)
            ao = np.array([(ao[i] * 2 + sum(ao[j] for j in nb[i])) / (2 + len(nb[i])) for i in range(len(ao))], dtype=np.float32)
            shade = 1 - strength * (1 - ao) ** 1.15
            lo = min(lo, float(shade.min()))
            a[:, 0] = shade; a[:, 1] = shade; a[:, 2] = shade; a[:, 3] = 1.0
            attr.data.foreach_set('color', a.ravel())
        print('SHADE', dict(parts=done, of=len(parts), darkest=round(lo, 3)))

    def scalp_mask(self):
        """Float attribute for the skin bake: 1 above the hairline, fading over 1.5 cm below it."""
        eye, centre = self.head_frame()
        me = self.me; k = self.k
        low = self.J['ears'].z - .12 * k
        face = {FS['mouth'], FS['chin'], FS['jaw'], FS['eyelid_L'], FS['eyelid_R'], FS['ear_L'], FS['ear_R']}
        skip = set()
        for p, f in zip(me.polygons, self.fs):
            if f in face:
                skip.update(p.vertices)
        head = [i for i, vv in enumerate(me.vertices) if vv.co.z > low and i not in skip and abs(vv.co.x) < .12 * k]
        v = np.zeros(len(me.vertices), dtype=np.float32)
        for i in head:
            c = me.vertices[i].co
            a = math.atan2(c.x - centre.x, -(c.y - centre.y))
            if abs(a) < math.pi * .38:
                continue                       # no fade on the forehead
            h = self.hairline_z(a, eye)
            v[i] = smooth_np((c.z - (h - .024 * k)) / (.024 * k))
        attr = me.attributes.get('scalp_mask') or me.attributes.new('scalp_mask', 'FLOAT', 'POINT')
        attr.data.foreach_set('value', v)
        print('SCALP', int((v > .05).sum()), 'vertices')

    def skin(self):
        P = self.P
        if self.v == 'male':
            self.scalp_mask()
        import skin_v3
        eye, centre = self.head_frame()
        k = self.k; J = self.J; fem = self.v == 'female'

        def hairline(Pn):
            """hairline_z for an array of points (their bearing round the head)."""
            a = np.arctan2(Pn[:, 0] - centre.x, -(Pn[:, 1] - centre.y)); u = np.abs(a) / np.pi
            front = eye.z + .062 * k
            side = J['ears'].z + (.004 if fem else .022) * k
            nape = J['ears'].z - (.075 if fem else .055) * k
            def ease(x):
                x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
            span = .5 if fem else .3
            return np.where(u < .5, front + (side - front) * ease(u / .5), side + (nape - side) * ease((u - .5) / span))

        self.skin_report = skin_v3.build(self.G, self.P, self.v, hairline)
        TX.bake_eyes(self.G, P, self.v)


def mix(a, b, t):
    return a + (b - a) * t


def smooth_np(x):
    x = min(1.0, max(0.0, float(x))); return x * x * (3 - 2 * x)


def dress(G, collection):
    import os, time
    O = Outfit(G, collection)
    clock = [time.time()]
    def lap(name):
        now = time.time(); print(f'OUTFIT {name} {now - clock[0]:.1f}s'); clock[0] = now
    only = set(filter(None, os.environ.get('GOLFER_PARTS', '').split(',')))
    want = lambda part: not only or part in only
    if want('polo'):
        O.polo(); lap('polo')
    # Tailored shorts for her, trousers for him: both follow each leg cleanly
    # through every swing (a pleated skirt needs cloth simulation to do that).
    # The shoes come first: the trousers' hems are draped onto them.
    if want('shoes'):
        O.shoes(); O.glove(); lap('shoes+glove')
        O.watch()
    if want('trousers'):
        O.trousers(shorts=O.v == 'female'); lap('trousers')
    if want('hair'):
        O.hair(); lap('hair')
    if want('headwear'):
        O.headwear(); lap('headwear')
    if want('lashes'):
        O.lashes(); lap('lashes')
    if want('mouth') or want('lashes'):
        import mouth_v3
        mouth_v3.build(O); lap('mouth')
    if O.v == 'female' and want('hair'):
        O.earrings()
    if not os.environ.get('GOLFER_NO_SHADE'):
        O.shade(samples=8 if os.environ.get('GOLFER_FAST') else 24); lap('shade')
    else:
        # Unshaded (a quick trial): the materials multiply by the attribute, so give every part white.
        for ob in O.parts:
            if ob is not None and ob.type == 'MESH' and not ob.get('no_shade'):
                me = ob.data
                attr = me.color_attributes.get(C.AO_ATTRIBUTE) or me.color_attributes.new(C.AO_ATTRIBUTE, 'FLOAT_COLOR', 'POINT')
                attr.data.foreach_set('color', np.ones(len(me.vertices) * 4, dtype=np.float32))
    if os.environ.get('GOLFER_FAST'):
        plain_materials(G)
    else:
        O.skin(); lap('skin bake')
    C.delete_body_faces(O.body, O.hide)
    G['outfit'] = O.parts
    G['design'] = __doc__.split('\n\n')[1].strip() if __doc__ else ''
    return {}
