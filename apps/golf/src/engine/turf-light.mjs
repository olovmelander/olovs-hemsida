import { cameraPosition, cameraWorldMatrix, float, mix, normalize, oneMinus, positionWorld,
  saturate, smoothstep, vec3, vec4 } from 'three/tsl';
import { SURFACE } from './surface.js';
import { paintedDirect, paintedGrassSheen, paintedSnow } from './painted-world-lighting.mjs';

// Choose the graph once at boot. In particular a phone explicitly requesting
// high quality keeps its old graph too.
export function turfLightOptions(search, { low, phone, tour }) {
  if (low || phone || !tour) return null;
  const q = new URLSearchParams(search);
  const nap = q.get('nap') !== '0', wear = q.get('cutwear') !== '0', tufts = q.get('tuftblend') !== '0';
  const contact = q.get('spela') === '1' && !q.has('aterupplev') && q.get('liecontact') !== '0';
  return nap || wear || tufts || contact ? { nap, wear, tufts, contact } : null;
}

// The fringe and putting surface are rolled. Keep a much quieter response
// there than on laid grass. Hard surfaces, sand and unmanaged land get zero.
export const CUT_RESPONSE = Object.freeze({
  [SURFACE.FAIRWAY]: 1, [SURFACE.TEE]: .92, [SURFACE.SEMI]: .75,
  [SURFACE.GREEN]: .43, [SURFACE.FRINGE]: .55,
});

export function cutResponse(classes, weights) {
  const cut = classes.reduce((sum, id, i) => CUT_RESPONSE[id] ? sum.add(weights[i].mul(CUT_RESPONSE[id])) : sum, float(0));
  return cut.mul(oneMinus(paintedSnow));
}

// Both blade paths already fetch these exact two packed samples at the
// root. Recombine their unused B channels (metre-scale growth) with the
// smaller green clumps. Centre each on the packed texture's measured mean.
export function cutWear(share, near, far) {
  const patch = near.b.sub(.4705).mul(.13).add(far.b.sub(.4705).mul(.14))
    .add(near.g.sub(.513).mul(.17)).add(far.g.sub(.513).mul(.06));
  const stipple = near.r.sub(.5).mul(.20);
  const wear = patch.add(stipple).clamp(-.19, .19).mul(share);
  return vec3(1).add(vec3(1.18, .86, .51).mul(wear));
}

// The cool light on the backs of short blades. At grazing angles a pixel
// spans many stems. Broaden the lobe as it covers the last few centimetres.
function sheen(eye, sun, normal, unresolved, relief) {
  const grazing = oneMinus(saturate(eye.dot(normal)));
  const backlit = saturate(eye.dot(sun).negate());
  const lobe = mix(grazing.mul(grazing), grazing.mul(.82), unresolved);
  // The same signed exposure as applyGroundRelief. Cool sky reflection is
  // strongest on an open shoulder and falls away in a sheltered hollow.
  const sky = relief ? relief.mul(255).sub(128).div(127).mul(.7).add(1) : float(1);
  const strength = backlit.mul(.23).add(.22).add(paintedGrassSheen.mul(.12));
  return vec3(.84, .89, 1.84).mul(lobe.mul(strength).mul(sky)).sub(vec3(.24, .225, .13));
}

// Use the measured normal before grain or rake. The batch's geometry
// normals belong to the tile template. A resolved blade has its own normal
// and specular response, so only carry the diffuse sheen onto the blade.
export function cutLight(share, sun, terrainNormalView, footprint, lay, relief) {
  const eye = normalize(cameraPosition.sub(positionWorld));
  const normal = normalize(cameraWorldMatrix.mul(vec4(terrainNormalView, 0)).xyz);
  const face = lay ? normal.xz.add(lay.mul(.55)) : normal.xz;
  const shape = face.dot(sun.xz).mul(2.6).sub(normal.xz.dot(eye.xz).mul(.85)).clamp(-.29, .29);
  const broad = sheen(eye, sun, normal, smoothstep(.012, .075, footprint), relief);
  return vec3(1).add(broad.add(vec3(1.16, 1, .52).mul(shape)).mul(share.mul(paintedDirect)));
}

export function bladeLight(share, sun, toEye, relief) {
  const broad = sheen(normalize(toEye), sun, vec3(0, 1, 0), float(0), relief);
  return vec3(1).add(broad.mul(share.mul(paintedDirect)));
}

// Fan the outer blades of a tuft over the exposed rim. The vector is
// relative to the very centre used to pull the roots together, so even
// when the wind changes, the root, density and ring ownership stay fixed.
export function fanTuft(direction, lean, width, offset, pull, rough, distance, vigour) {
  const edge = rough.mul(pull).mul(oneMinus(smoothstep(5, 12, distance)));
  // Longer stems reach further. Let the short ones stand, or a continuous
  // curved ridge takes the place of each gap.
  const bend = direction.mul(lean).add(offset.mul(edge.mul(vigour.mul(2.7).add(.7))));
  const size = bend.length();
  return {
    facing: size.greaterThan(.0001).select(bend.div(size.max(.0001)), direction),
    lean: size.min(.85),
    width: width.mul(edge.mul(offset.length()).mul(.53).add(1)),
  };
}
