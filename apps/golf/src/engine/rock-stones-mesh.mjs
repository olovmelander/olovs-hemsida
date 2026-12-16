/* The traced stones in Detaljerad 3D (14 December 2026, owner: "Rock with boulders").

   One instanced mesh for each lump of rock-stones.mjs: every stone is its lump's unit box scaled to the stone's
   length, height and width, turned to its heading and stood with its foot on the seat stoneSeat finds, in the colour
   stoneColour gives it. Lätt 3D raises the same faces from the same functions in its houses' batch
   (map-houses.mjs raiseRockStones); rock-stones.test.mjs holds the two to each other. The stones cast and take
   shadows, and they are drawn on every ground whose pack carries them, whatever its vegetation policy: they are
   measured, or placed by rule inside a traced rock area, never scattered. `?rockstones=0` is the before. */
import * as THREE from 'three/webgpu';
import { attribute, color, float, mix, normalView, normalWorld, oneMinus, positionGeometry, positionView, positionWorld, smoothstep, texture, varying, varyingProperty, vec2, vec3 } from 'three/tsl';
import { ROCK_STONES, stoneColour, stoneLump, stoneOf, stoneSeat, stoneVariant } from './rock-stones.mjs';
import { paintedWet } from './painted-world-lighting.mjs';
import { snowOnGround } from './snow.mjs';
import { stoneFoot } from './worn-ground.mjs';

function rockReliefNormal(height) {
  const dx = positionView.dFdx(), dy = positionView.dFdy();
  const r1 = dy.cross(normalView), r2 = normalView.cross(dx);
  const det = dx.dot(r1);
  const grad = r1.mul(height.dFdx()).add(r2.mul(height.dFdy())).mul(det.sign());
  return normalView.mul(det.abs().max(1e-12)).sub(grad).normalize();
}

/** Shared weathered Nordic granite material for traced boulders and scattered stones:
 *  multi-scale granite mineral grain, micro-normal relief, moss/lichen on upper faces,
 *  earthy ground-contact base shading, wet storm darkening, and winter snow caps.
 *  `instanceTint`: the meshes carry each stone's own colour as their instance colour (rockStoneMeshes), which three
 *  multiplies into whatever the material makes, its snow included.
 *  `foot` (worn-ground.mjs, ?stonefoot=0): the foot in metres up from the stone's seat, from each instance's own
 *  height (`aStoneHeight`, which rockStoneMeshes sets): earth and moss climb it raggedly, and it stays wetter. */
export function createNordicGraniteMaterial(detail, { baseColor = 0xffffff, flatShading = true, instanceTint = false, foot = false } = {}) {
  const material = new THREE.MeshStandardNodeMaterial({
    color: new THREE.Color(baseColor), roughness: 0.90, metalness: 0, flatShading,
  });
  material.name = flatShading ? 'nordic-granite-boulder' : 'nordic-granite-stone';
  if (!detail) return material;
  const wp = positionWorld;
  /* Blend xz + vertical y coordinates so steep boulder sides never stretch texture bands */
  const uvCoarse = vec2(wp.x.add(wp.y.mul(0.55)), wp.z.sub(wp.y.mul(0.45))).mul(0.28);
  const uvFine = vec2(wp.x.mul(0.8).sub(wp.z.mul(0.6)).add(wp.y.mul(0.7)),
    wp.x.mul(0.6).add(wp.z.mul(0.8)).sub(wp.y.mul(0.5))).mul(1.15);
  const coarse = texture(detail, uvCoarse);
  const fine = texture(detail, uvFine);
  /* Nordic granite mineral variation: charcoal crevices, warm feldspar, pale quartz flecks */
  const mottle = coarse.g.sub(0.5).mul(0.32).add(fine.r.sub(0.5).mul(0.22));
  const mineral = mix(vec3(0.76, 0.75, 0.72), vec3(1.12, 1.10, 1.06), coarse.b.mul(0.6).add(fine.g.mul(0.4)));
  let albedo = color(baseColor).mul(mineral).mul(float(1).add(mottle));
  /* Subtle pale Nordic lichen & mossy olive tint on rain-catching upward surfaces */
  const upFace = smoothstep(0.52, 0.88, normalWorld.y);
  const lichenPatch = smoothstep(0.46, 0.72, coarse.b.mul(0.65).add(fine.g.mul(0.35))).mul(upFace);
  const mossPatch = smoothstep(0.58, 0.82, coarse.g).mul(upFace).mul(oneMinus(lichenPatch.mul(0.5)));
  albedo = mix(albedo, vec3(0.56, 0.59, 0.50), lichenPatch.mul(0.26));
  albedo = mix(albedo, vec3(0.24, 0.34, 0.17), mossPatch.mul(0.32));
  const tint = instanceTint ? varyingProperty('vec3', 'vInstanceColor').max(0.04) : null;
  if (foot) {
    /* the foot in metres: three applies the instance matrix before the fragment reads a position, so the height
       up the lump is its template's, times the stone's own */
    const base = stoneFoot({ metres: varying(positionGeometry.y.mul(attribute('aStoneHeight', 'float'))), blotch: coarse.g, fine: fine.r });
    /* the earth in its own colour, whatever grey three multiplies the stone by */
    albedo = mix(albedo, tint ? base.colour.div(tint) : base.colour, base.share).mul(base.shade);
    albedo = albedo.mul(float(1).sub(paintedWet.mul(0.18).mul(base.wet)));
  } else {
    /* Ground-contact earthy AO near the base where the stone sits in soil & grass */
    const footAO = mix(float(0.62), float(1.0), smoothstep(-0.08, 0.32, positionGeometry.y));
    albedo = albedo.mul(footAO);
    /* Wet storm/mist darkening */
    albedo = albedo.mul(float(1).sub(paintedWet.mul(0.18)));
  }
  /* Winter snow cap on upward rock tops. Three multiplies an instanced mesh's colour by each instance's own
     (NodeMaterial setupDiffuseColor), so a traced stone's snow came out in its grey: about 0.3 linear, and every
     boulder stood dark and bare on the snow (Ängsö's first look and Tjusta's winter, 15 December). The snow is laid
     over the stone in its own colour and divided by it again, so after three's multiplication the stone keeps its
     grey and its cap is the ground's snow. */
  const snowCap = { normal: normalWorld, turf: float(0), blotch: coarse.b.sub(0.5), fine: fine.r.sub(0.5) };
  if (tint) {
    albedo = snowOnGround({ colour: albedo.mul(tint), ...snowCap }).div(tint);
  } else albedo = snowOnGround({ colour: albedo, ...snowCap });
  material.colorNode = albedo;
  material.roughnessNode = float(0.90).add(fine.r.sub(0.5).mul(0.14)).sub(paintedWet.mul(0.22)).clamp(0.58, 0.98);
  const footprint = wp.xz.fwidth().length();
  const near = oneMinus(smoothstep(0.05, 0.35, footprint));
  const rockHeight = coarse.g.mul(0.012).add(fine.r.mul(0.0055)).mul(near);
  material.normalNode = rockReliefNormal(rockHeight);
  return material;
}

/** A lump as a geometry: its faces apart, so each keeps its own flat normal, as weathered granite's facets do. */
export function lumpGeometry(variant) {
  const { positions, faces } = stoneLump(variant);
  const out = new Float32Array(faces.length * 9);
  faces.forEach((face, f) => face.forEach((corner, k) => out.set(positions[corner], f * 9 + k * 3)));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A stone's instance matrix. rock-stones.mjs turns the long axis from +x toward +z; three's turn about +y runs
 * from +x toward -z, so the stone turns by minus its heading. */
export function stoneMatrix(stone, seat, target = new THREE.Matrix4()) {
  return target.compose(new THREE.Vector3(stone.x, seat, stone.z), new THREE.Quaternion().setFromAxisAngle(UP, -stone.heading),
    new THREE.Vector3(stone.length, stone.height, stone.width));
}

/** The pack's stones as instanced meshes, one for each lump they use, seated on `heightAt`. */
export function rockStoneMeshes(packStones, heightAt, material) {
  const byVariant = Array.from({ length: ROCK_STONES.variants }, () => []);
  let unseated = 0;
  for (const item of packStones ?? []) {
    const stone = stoneOf(item);
    const seat = stoneSeat(stone, heightAt);
    if (!Number.isFinite(seat)) { unseated++; continue; }
    byVariant[stoneVariant(stone)].push({ stone, seat });
  }
  const meshes = [];
  const colour = new THREE.Color(), matrix = new THREE.Matrix4();
  byVariant.forEach((list, variant) => {
    if (!list.length) return;
    const geometry = lumpGeometry(variant);
    /* each stone's height, for its foot in metres (createNordicGraniteMaterial `foot`) */
    geometry.setAttribute('aStoneHeight', new THREE.InstancedBufferAttribute(Float32Array.from(list, ({ stone }) => stone.height), 1));
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach(({ stone, seat }, k) => {
      mesh.setMatrixAt(k, stoneMatrix(stone, seat, matrix));
      mesh.setColorAt(k, colour.setRGB(...stoneColour(stone), THREE.SRGBColorSpace));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `rock-stones-${variant}`;
    meshes.push(mesh);
  });
  return { meshes, stones: meshes.reduce((n, mesh) => n + mesh.count, 0), unseated };
}
