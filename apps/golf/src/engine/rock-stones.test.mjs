import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { ROCK_STONES, stoneColour, stoneFaces, stoneLump, stoneOf, stoneSeat, stoneVariant } from './rock-stones.mjs';
import { rockStoneMeshes } from './rock-stones-mesh.mjs';
import { raiseRockStones } from '../map/map-houses.mjs';

/* a slope down toward +x and +z, so the seat is never the centre's */
const heightAt = (x, z) => 40 - 0.18 * x - 0.07 * z;
const stones = [[3, 4, 1.6, 0.9, 0.6, 0.4], [-12, 7, 2.4, 1.5, 1.1, 2.6], [30, -9, 0.6, 0.5, 0.3, -1.1], [8, 22, 1.1, 1.1, 0.5, Math.PI / 2]];

describe('the traced stones', () => {
  it('stand the same faces in both modes', () => {
    const map = raiseRockStones(stones.map(stoneOf), heightAt);
    const { meshes, stones: drawn } = rockStoneMeshes(stones, heightAt, new THREE.MeshStandardNodeMaterial());
    expect(drawn).toBe(stones.length);
    const byVariant = new Map(meshes.map(mesh => [Number(mesh.name.split('-').at(-1)), { mesh, next: 0 }]));
    let at = 0;
    for (const item of stones) {
      const stone = stoneOf(item);
      const entry = byVariant.get(stoneVariant(stone));
      const matrix = new THREE.Matrix4();
      entry.mesh.getMatrixAt(entry.next++, matrix);
      const positions = entry.mesh.geometry.getAttribute('position');
      const v = new THREE.Vector3();
      for (let k = 0; k < positions.count; k++, at += 12) {
        v.fromBufferAttribute(positions, k).applyMatrix4(matrix);
        /* the map's vertex: x, height above its ground, z, its ground */
        expect(map[at]).toBeCloseTo(v.x, 4);
        expect(map[at + 1] + map[at + 3]).toBeCloseTo(v.y, 4);
        expect(map[at + 2]).toBeCloseTo(v.z, 4);
      }
      const colour = new THREE.Color();
      entry.mesh.getColorAt(entry.next - 1, colour);
      expect(colour.getStyle(THREE.SRGBColorSpace)).toBe(new THREE.Color().setRGB(...stoneColour(stone), THREE.SRGBColorSpace).getStyle(THREE.SRGBColorSpace));
    }
    expect(at).toBe(map.length);
  });

  it('seat each stone on the lowest ground under its rim, a fifth of its height in the ground', () => {
    const stone = stoneOf(stones[0]);
    const seat = stoneSeat(stone, heightAt);
    expect(seat).toBeLessThan(heightAt(stone.x, stone.z));
    const faces = stoneFaces(stone, seat);
    const ys = faces.flatMap(f => f.corners.map(c => c[1]));
    expect(Math.min(...ys)).toBeCloseTo(-ROCK_STONES.sink * stone.height, 6);
    expect(Math.max(...ys)).toBeCloseTo(stone.height, 6);
  });

  it('turn the long axis by the heading, from +x toward +z', () => {
    const along = stoneOf([0, 0, 2, 0.5, 0.4, 0]), turned = stoneOf([0, 0, 2, 0.5, 0.4, Math.PI / 2]);
    const extent = (stone, i) => { const v = stoneFaces(stone, 0).flatMap(f => f.corners.map(c => c[i])); return Math.max(...v) - Math.min(...v); };
    expect(extent(along, 0)).toBeCloseTo(2, 4);
    expect(extent(along, 2)).toBeCloseTo(0.5, 4);
    expect(extent(turned, 2)).toBeCloseTo(2, 4);
    expect(extent(turned, 0)).toBeCloseTo(0.5, 4);
  });

  it('are closed lumps whose faces look outward', () => {
    for (let v = 0; v < ROCK_STONES.variants; v++) {
      const { positions, faces } = stoneLump(v);
      expect(faces).toHaveLength(80);
      const edges = new Map();
      for (const f of faces) for (let k = 0; k < 3; k++) { const key = `${f[k]}>${f[(k + 1) % 3]}`; edges.set(key, (edges.get(key) ?? 0) + 1); }
      for (const key of edges.keys()) expect(edges.has(key.split('>').reverse().join('>'))).toBe(true);
      const centre = [0, 0.4, 0];
      let outward = 0;
      for (const [a, b, c] of faces) {
        const [p, q, r] = [a, b, c].map(i => positions[i]);
        const u = q.map((x, i) => x - p[i]), w = r.map((x, i) => x - p[i]);
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const mid = [0, 1, 2].map(i => (p[i] + q[i] + r[i]) / 3 - centre[i]);
        if (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] > 0) outward++;
      }
      expect(outward / faces.length).toBeGreaterThan(0.95);
    }
  });

  /* 15 December: three multiplies an instanced mesh's colour by each instance's own, so the boulders' snow came out
     in their grey (about 0.3 linear) and they stood dark and bare on the snow; and the stones the ground cover
     scatters by rule, low lumps whose sides hold no snow, lay on it as dark ellipses (Ängsö and Tjusta in winter). */
  it('keep their snow white over each stone\'s own colour, and the scattered stones lie under the snow', () => {
    const read = file => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
    const mesh = read('./rock-stones-mesh.mjs'), main = read('../main.js');
    expect(mesh).toMatch(/varyingProperty\('vec3', 'vInstanceColor'\)/);
    expect(mesh).toMatch(/snowOnGround\(\{ colour: albedo\.mul\(tint\), \.\.\.snowCap \}\)\.div\(tint\)/);
    expect(main).toMatch(/createNordicGraniteMaterial\(DETAIL, \{ baseColor: 0xffffff, flatShading: true, instanceTint: true, foot: !!WORN_GROUND\?\.foot \}\)/);
    expect(main).toMatch(/name === 'bushes' \|\| name === 'stones'\) \{ WINTER\.cover\.push\(im\)/);
  });
});
