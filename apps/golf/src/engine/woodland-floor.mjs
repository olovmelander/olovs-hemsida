/* THE WOOD'S FLOOR (17 December 2026, the Detaljerad 3D review's woodland phase, its second half).

   The review of 16 December: "the abrupt meeting of bark and smooth ground is where I lose the illusion", and
   "the rosette shape repeats at ground level". Two things, each on what is already planted:
   - `root` (?rootlight=0): where a trunk meets the ground. The bark ran at one tone into a lawn of one tone. A
     trunk's lowest half metre is mossy and earthy, raggedly, and shaded toward the ground; and the ground round a
     tree a golfer walks among (band A, not a wood's fill) takes a soft shade of dark earth and needle litter,
     deepest at the roots, as the ground under a tree is where the mower does not reach and the crown takes the
     rain. The shade is one instanced draw of small discs laid on the terrain's own slope, a hand over it, so the
     grass stands through; it fades before it is a few pixels wide, lies under the snow, and keeps off every mown
     or made surface.
   - `leaf` (?coverleaf=0): the undergrowth's shrub was one arrangement of thirty sprigs at every site. It is four:
     the same sprigs, the same sites and the same footprint, grouped as the modelled one, a lopsided one, a low
     wide one and a tall thin one, chosen by where the shrub stands.

   A phone keeps the earlier graph. Nothing is planted, moved or removed: the trees' and the shrubs' places are
   the prepared ones. */
import * as THREE from 'three/webgpu';
import { cameraPosition, float, mix, oneMinus, positionGeometry, positionWorld, smoothstep, texture, vec3 } from 'three/tsl';

export function woodlandFloorOptions(search, { phone = false } = {}) {
  if (phone) return null;
  const q = new URLSearchParams(search);
  const root = q.get('rootlight') !== '0', leaf = q.get('coverleaf') !== '0';
  return root || leaf ? { root, leaf } : null;
}

/* THE TRUNK'S FOOT. Metres up the template; a larger tree's foot is as much taller. */
export const TRUNK_FOOT = Object.freeze({
  /* moss and earth climb to here, raggedly by this share of it, and take at most this share of the bark */
  skirt: 0.55, ragged: 0.7, share: 0.6,
  /* the contact shade reaches this far up and takes this much at the ground */
  shade: 0.5, shadeDepth: 0.3,
  earth: Object.freeze([0.2, 0.17, 0.115]), moss: Object.freeze([0.135, 0.2, 0.08]),
});
export function trunkFoot({ metres, blotch, fine }) {
  const F = TRUNK_FOOT;
  const reach = float(F.skirt).mul(float(1).add(blotch.sub(0.5).mul(2 * F.ragged)).max(0.15));
  const skirt = oneMinus(smoothstep(reach.mul(0.2), reach, metres.add(fine.sub(0.5).mul(0.08))));
  return {
    share: skirt.mul(F.share),
    colour: mix(vec3(...F.earth), vec3(...F.moss), smoothstep(0.38, 0.62, blotch)),
    shade: mix(float(1 - F.shadeDepth), float(1), smoothstep(-0.03, F.shade, metres)),
  };
}

/* THE PATCH ROUND THE ROOTS. */
export const ROOT_PATCH = Object.freeze({
  segments: 12,
  /* its radius is the trunk's foot this many times over and this much more, between these (metres) */
  trunkRadii: 3.2, spread: 0.5, least: 0.75, most: 2.4,
  /* laid this far over the ground, and no steeper than this (the normal's least upward share) */
  lift: 0.02, leastUp: 0.82,
  /* it takes at most this share of the ground's light, less by `mottle` in its own fine grain, and is gone between
     these distances (metres) */
  strength: 0.54, mottle: 0.5, fade: Object.freeze([85, 150]),
  /* the ragged body: full inside `core` of the radius, gone by `rim`, moved by this share of the detail's blotch */
  core: 0.28, rim: 0.94, ragged: 0.6,
  /* near black: laid over the ground it darkens what is there, and leaves the grass its own green */
  earth: Object.freeze([0.03, 0.025, 0.017]), litter: Object.freeze([0.05, 0.035, 0.02]), moss: Object.freeze([0.02, 0.032, 0.014]),
  /* the detail texture's scale across the patch (one tap) */
  grain: 0.13,
});

/** How wide a trunk stands at its foot: the widest of its lowest vertices, in the template's metres. */
export function trunkFootRadius(position, { below = 0.35 } = {}) {
  let r = 0, low = Infinity;
  for (let i = 0; i < position.count; i++) low = Math.min(low, position.getY(i));
  for (let i = 0; i < position.count; i++) if (position.getY(i) - low < below) r = Math.max(r, Math.hypot(position.getX(i), position.getZ(i)));
  return r;
}
export const rootPatchRadius = trunkRadius =>
  Math.min(ROOT_PATCH.most, Math.max(ROOT_PATCH.least, trunkRadius * ROOT_PATCH.trunkRadii + ROOT_PATCH.spread));

/** The patches as instance matrices. `trees` is x, y, z, trunk radius a tree; `heightAt` the ground; `blocked`
 * says where no patch may lie (mown and made surfaces). A patch whose rim reaches such ground is drawn smaller, and
 * left out if it still does. Each lies on the ground's own slope, turned by where it stands. */
export function rootPatchInstances(trees, { heightAt, blocked = () => false }) {
  const P = ROOT_PATCH, n = trees.length / 4, out = new Float32Array(n * 16);
  let count = 0, shrunk = 0, left = 0;
  const reaches = (x, z, r) => { for (let a = 0; a < 8; a++) if (blocked(x + Math.cos(a * Math.PI / 4) * r, z + Math.sin(a * Math.PI / 4) * r)) return true; return false; };
  for (let k = 0; k < n; k++) {
    const x = trees[k * 4], z = trees[k * 4 + 2];
    let r = rootPatchRadius(trees[k * 4 + 3]);
    if (blocked(x, z)) { left++; continue; }
    if (reaches(x, z, r * 0.9)) { r = Math.max(0.45, r * 0.55); shrunk++; if (reaches(x, z, r * 0.9)) { shrunk--; left++; continue; } }
    const d = r * 0.6, y = heightAt(x, z);
    let nx = (heightAt(x - d, z) - heightAt(x + d, z)) / (2 * d), nz = (heightAt(x, z - d) - heightAt(x, z + d)) / (2 * d), ny = 1;
    let len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    if (ny < P.leastUp) { const s = Math.sqrt((1 - P.leastUp * P.leastUp) / Math.max(1e-9, nx * nx + nz * nz)); nx *= s; nz *= s; ny = P.leastUp; }
    /* a frame on the slope, turned about the normal by the tree's own place */
    const turn = (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453 % 1) * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
    let ax = ny, ay = -nx, az = 0; len = Math.hypot(ax, ay, az) || 1; ax /= len; ay /= len; az /= len;      /* n x z-axis, level across the slope */
    const bx = ay * nz - az * ny, by = az * nx - ax * nz, bz = ax * ny - ay * nx;                              /* a x n */
    const ux = ax * c + bx * s, uy = ay * c + by * s, uz = az * c + bz * s, vx = bx * c - ax * s, vy = by * c - ay * s, vz = bz * c - az * s;
    out.set([ux * r, uy * r, uz * r, 0, nx, ny, nz, 0, vx * r, vy * r, vz * r, 0, x + nx * P.lift, y + ny * P.lift, z + nz * P.lift, 1], count * 16);
    count++;
  }
  return { matrices: out.subarray(0, count * 16), count, shrunk, left };
}

/** A unit disc in the template's XZ plane: its radius is 1, its centre the tree. */
export function rootPatchGeometry() {
  const S = ROOT_PATCH.segments, position = [0, 0, 0], index = [];
  for (let i = 0; i < S; i++) { const a = i / S * Math.PI * 2; position.push(Math.cos(a), 0, Math.sin(a)); index.push(0, 1 + (i + 1) % S, 1 + i); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

/** The shade of earth and litter laid over the ground: unlit and near black, so it takes light away and adds no
 * colour of its own; no depth written. */
export function rootPatchMaterial(detail) {
  const P = ROOT_PATCH;
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const radial = positionGeometry.xz.length();
  const grain = texture(detail, positionWorld.xz.mul(P.grain));
  const body = oneMinus(smoothstep(P.core, P.rim, radial.add(grain.g.sub(0.5).mul(P.ragged)).add(grain.r.sub(0.5).mul(0.14))));
  const near = oneMinus(smoothstep(P.fade[0], P.fade[1], cameraPosition.sub(positionWorld).length()));
  material.colorNode = mix(mix(vec3(...P.earth), vec3(...P.litter), smoothstep(0.42, 0.66, grain.b)), vec3(...P.moss), smoothstep(0.6, 0.8, grain.g));
  material.opacityNode = body.mul(oneMinus(smoothstep(0.86, 1, radial))).mul(near).mul(P.strength)
    .mul(float(1).sub(grain.r.sub(0.5).mul(2 * P.mottle).max(0)));
  /* no polygon offset: one pulled the patch in front of the grass blades and of the trunk's own foot, as a haze.
     It lies `lift` over the ground, so the blades and the roots stand through it */
  return material;
}
export function rootPatchMesh(detail, placed) {
  const mesh = new THREE.InstancedMesh(rootPatchGeometry(), rootPatchMaterial(detail), placed.count);
  mesh.instanceMatrix.array.set(placed.matrices);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.name = 'root-patches'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
  return mesh;
}

/* THE SHRUB'S FORMS. The modelled shrub is thirty sprig cards of four corners each. A form keeps some of them and
   moves each about the shrub's own axis; none is larger than the modelled one's footprint by more than a fifth. */
export const SHRUB_FORMS = Object.freeze([
  Object.freeze({ name: 'modelled' }),
  /* one side thin: the sprigs toward `gap` are left out, the rest a little fuller */
  Object.freeze({ name: 'lopsided', gap: 2.1, gapWidth: 1.15, scale: [1.08, 1.06], swing: 0.3 }),
  /* a low wide mat */
  Object.freeze({ name: 'low', keep: 0.8, scale: [1.2, 0.6], swing: 0.45 }),
  /* a tall thin one of fewer sprigs */
  Object.freeze({ name: 'tall', keep: 0.62, scale: [0.72, 1.45], swing: 0.7 }),
]);
/* the modelled form at two sites in five, each other at one */
export const SHRUB_FORM_SHARES = Object.freeze([0.4, 0.2, 0.2, 0.2]);
const unit = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
export function shrubFormAt(x, z) {
  let u = unit(Math.round(x * 10) * 0.37 + 1.7, Math.round(z * 10) * 0.53 + 9.1), f = 0;
  while (f < SHRUB_FORM_SHARES.length - 1 && u >= SHRUB_FORM_SHARES[f]) u -= SHRUB_FORM_SHARES[f++];
  return f;
}
/** Each form as plain arrays, from the modelled shrub's. Form 0 is the modelled shrub's own arrays. */
export function shrubForms(shrub, corners = 4) {
  const sprigs = shrub.position.length / 3 / corners, per = shrub.index.length / sprigs;
  return SHRUB_FORMS.map((form, f) => {
    if (!f) return { name: form.name, position: shrub.position, normal: shrub.normal, uv: shrub.uv, index: shrub.index, sprigs };
    const position = [], normal = [], uv = [], index = [], [wide, tall] = form.scale;
    let kept = 0;
    for (let s = 0; s < sprigs; s++) {
      if (!keptSprig(shrub, form, f, s, corners)) continue;
      const turn = (unit(s * 3.1 + f, f * 7.7) - 0.5) * 2 * form.swing, c0 = Math.cos(turn), s0 = Math.sin(turn);
      for (let c = 0; c < corners; c++) {
        const i = (s * corners + c) * 3, x = shrub.position[i], y = shrub.position[i + 1], z = shrub.position[i + 2];
        position.push((x * c0 - z * s0) * wide, y * tall, (x * s0 + z * c0) * wide);
        /* a normal under a stretch: the inverse scale, made unit again */
        const nx = (shrub.normal[i] * c0 - shrub.normal[i + 2] * s0) / wide, ny = shrub.normal[i + 1] / tall, nz = (shrub.normal[i] * s0 + shrub.normal[i + 2] * c0) / wide, l = Math.hypot(nx, ny, nz) || 1;
        normal.push(nx / l, ny / l, nz / l);
        uv.push(shrub.uv[(s * corners + c) * 2], shrub.uv[(s * corners + c) * 2 + 1]);
      }
      /* the modelled sprig's own triangles, on the kept sprig's corners */
      for (let v = s * per; v < (s + 1) * per; v++) index.push(shrub.index[v] - s * corners + kept * corners);
      kept++;
    }
    return { name: form.name, position, normal, uv, index, sprigs: kept };
  });
}
/* whether a form keeps a sprig: not one toward its gap, and its own share of the rest */
function keptSprig(shrub, form, f, s, corners) {
  let cx = 0, cz = 0;
  for (let c = 0; c < corners; c++) { cx += shrub.position[(s * corners + c) * 3] / corners; cz += shrub.position[(s * corners + c) * 3 + 2] / corners; }
  if (form.gap !== undefined) { let d = Math.abs(Math.atan2(cz, cx) - form.gap) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d; if (d < form.gapWidth && Math.hypot(cx, cz) > 0.12) return false; }
  return form.keep === undefined || unit(s + f * 31.7, f * 5.3) <= form.keep;
}
export function shrubFormGeometries(shrub) {
  return shrubForms(shrub).map(form => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(form.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(form.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(form.uv, 2));
    g.setIndex(Array.from(form.index));
    return g;
  });
}
