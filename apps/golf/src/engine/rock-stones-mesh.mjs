/* The traced stones in Detaljerad 3D (14 December 2026, owner: "Rock with boulders").

   One instanced mesh for each lump of rock-stones.mjs: every stone is its lump's unit box scaled to the stone's
   length, height and width, turned to its heading and stood with its foot on the seat stoneSeat finds, in the colour
   stoneColour gives it. Lätt 3D raises the same faces from the same functions in its houses' batch
   (map-houses.mjs raiseRockStones); rock-stones.test.mjs holds the two to each other. The stones cast and take
   shadows, and they are drawn on every ground whose pack carries them, whatever its vegetation policy: they are
   measured, or placed by rule inside a traced rock area, never scattered. `?rockstones=0` is the before. */
import * as THREE from 'three/webgpu';
import { ROCK_STONES, stoneColour, stoneLump, stoneOf, stoneSeat, stoneVariant } from './rock-stones.mjs';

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
    const mesh = new THREE.InstancedMesh(lumpGeometry(variant), material, list.length);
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
