/* Depth inside a crown: the approved crowns' flat vertex colours darken toward
   their heart and under their skirt, by their own leaves, and keep the colour
   they had where they are open -- on every approved crown, both drawn tiers. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { loadGhibliTrees } from './ghibli-trees.mjs';
import { bakeCrownDepth, bakeCrownSun, crownOpenness, crownSunFit, CROWN_DEPTH, CROWN_SUN } from './crown-depth.mjs';

const root = new URL('../../public/models/trees/', import.meta.url);
const assetFetch = url => Promise.resolve(new Response(fs.readFileSync(new URL(String(url).split('/models/trees/')[1], root))));

describe('baked crown depth', () => {
  beforeEach(() => vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture()));
  afterEach(() => vi.restoreAllMocks());

  for (const courseSlug of [null, 'visby']) for (const tier of ['hero', 'full']) {
    it(`darkens the heart of every ${courseSlug ?? 'standard'} ${tier} crown and keeps its open quarter`, async () => {
      const flat = await loadGhibliTrees({ baseUrl: '/', fetchImpl: assetFetch, courseSlug, tier, crownDepth: false });
      const deep = await loadGhibliTrees({ baseUrl: '/', fetchImpl: assetFetch, courseSlug, tier });
      for (let s = 0; s < flat.species.length; s++) {
        const a = flat.species[s].mesh.crown, b = deep.species[s].mesh.crown, key = flat.species[s].key;
        /* the same crown, only its colours changed, and each vertex by one factor on all three channels */
        expect(b.attributes.position.array).toEqual(a.attributes.position.array);
        const ca = a.attributes.color.array, cb = b.attributes.color.array, n = ca.length / 3;
        const factor = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          factor[i] = cb[i * 3 + 1] / ca[i * 3 + 1];
          expect(cb[i * 3] / ca[i * 3]).toBeCloseTo(factor[i], 5);
          expect(cb[i * 3 + 2] / ca[i * 3 + 2]).toBeCloseTo(factor[i], 5);
        }
        const open = factor.filter(f => f > 1 - 1e-6).length / n;
        const mean = factor.reduce((x, y) => x + y, 0) / n;
        expect(Math.max(...factor), key).toBeLessThanOrEqual(1 + 1e-6);
        expect(Math.min(...factor), key).toBeGreaterThanOrEqual(CROWN_DEPTH.floor - 1e-6);
        expect(open, key).toBeGreaterThanOrEqual(CROWN_DEPTH.openShare - 0.01);
        expect(mean, key).toBeGreaterThan(0.72);
        expect(mean, key).toBeLessThan(0.9);
        /* nearer the crown's axis is darker than toward its rim */
        const pos = a.attributes.position.array;
        let cx = 0, cz = 0;
        for (let i = 0; i < n; i++) { cx += pos[i * 3]; cz += pos[i * 3 + 2]; }
        cx /= n; cz /= n;
        const radius = Array.from({ length: n }, (_, i) => Math.hypot(pos[i * 3] - cx, pos[i * 3 + 2] - cz));
        const median = [...radius].sort((x, y) => x - y)[n >> 1];
        const side = inner => { let sum = 0, count = 0; for (let i = 0; i < n; i++) if ((radius[i] < median) === inner) { sum += factor[i]; count++; } return sum / count; };
        expect(side(true), key).toBeLessThan(side(false) - 0.04);
      }
    }, 60000);
  }

  it('is the same crown on every visit, and a crown with nothing around its vertices stays as it was', () => {
    const cards = () => {
      /* a ball of 400 small cards, 5 m across, and one far card on its own */
      const positions = [], rng = (() => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();
      for (let c = 0; c < 400; c++) {
        const u = rng() * 2 - 1, t = rng() * Math.PI * 2, r = 2.5 * Math.cbrt(rng());
        const p = [r * Math.sqrt(1 - u * u) * Math.cos(t), 3 + r * u, r * Math.sqrt(1 - u * u) * Math.sin(t)];
        positions.push(...p, p[0] + 0.5, p[1], p[2], p[0], p[1] + 0.5, p[2]);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(positions.length).fill(0.97), 3));
      return geometry;
    };
    const a = cards(), b = cards();
    const fa = bakeCrownDepth(a), fb = bakeCrownDepth(b);
    expect(Array.from(fa)).toEqual(Array.from(fb));
    /* the ball's centre is its least open part, its surface its most */
    const open = crownOpenness(cards()), pos = a.attributes.position.array;
    const depth = i => Math.hypot(pos[i * 3], pos[i * 3 + 1] - 3, pos[i * 3 + 2]);
    let core = 0, nc = 0, shell = 0, ns = 0;
    for (let i = 0; i < open.length; i++) { if (depth(i) < 1) { core += open[i]; nc++; } else if (depth(i) > 2.2) { shell += open[i]; ns++; } }
    expect(core / nc).toBeLessThan(shell / ns);
    expect(Math.min(...fa)).toBeCloseTo(CROWN_DEPTH.floor, 5);
  });

  /* THE SUN THROUGH A CROWN (CROWN_SUN): each vertex's fit of the light reaching it from every side, along its own
     normal. Read toward a sun, the side of a crown that faces it stands in more light than the side that does not,
     and its top in more than its underside -- on a ball of cards, and on every realistic crown the player draws. */
  it('fits the sun through a ball of cards: the side toward the sun is the lit one', () => {
    const positions = [], normals = [], rng = (() => { let x = 11; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();
    for (let c = 0; c < 600; c++) {
      const u = rng() * 2 - 1, t = rng() * Math.PI * 2, r = 2.5 * Math.cbrt(rng());
      const p = [r * Math.sqrt(1 - u * u) * Math.cos(t), 3 + r * u, r * Math.sqrt(1 - u * u) * Math.sin(t)];
      positions.push(...p, p[0] + 0.5, p[1], p[2], p[0], p[1] + 0.5, p[2]);
      /* a canopy normal: outward from the ball's centre, as the modelled crowns carry */
      const l = Math.hypot(p[0], p[1] - 3, p[2]) || 1;
      for (let k = 0; k < 3; k++) normals.push(p[0] / l, (p[1] - 3) / l, p[2] / l);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    const fit = crownSunFit(geometry), n = fit.length / 3;
    expect(Array.from(crownSunFit(geometry))).toEqual(Array.from(fit));
    /* [a, up, out]: the mean, what the sun's height adds, and what its reach along the normal's level heading adds */
    const toward = (i, sun) => {
      const hl = Math.hypot(normals[i * 3], normals[i * 3 + 2]) || 1;
      return fit[i * 3] + fit[i * 3 + 1] * sun[1] + fit[i * 3 + 2] * (normals[i * 3] * sun[0] + normals[i * 3 + 2] * sun[2]) / hl;
    };
    for (const sun of [[1, 0, 0], [0, 1, 0], [-0.6, 0.64, 0.48]]) {
      let lit = 0, nl = 0, shaded = 0, ns = 0;
      for (let i = 0; i < n; i++) {
        expect(fit[i * 3 + 2]).toBeGreaterThanOrEqual(0);
        const side = positions[i * 3] * sun[0] + (positions[i * 3 + 1] - 3) * sun[1] + positions[i * 3 + 2] * sun[2];
        if (side > 1.2) { lit += toward(i, sun); nl++; } else if (side < -1.2) { shaded += toward(i, sun); ns++; }
      }
      expect(lit / nl).toBeGreaterThan(CROWN_SUN.edges[1]);
      expect(shaded / ns).toBeLessThan(lit / nl - 0.3);
    }
  });

  it('gives every realistic crown its fit in the buffer its UVs have, and leaves the UVs as they were', async () => {
    for (const courseSlug of [null, 'visby']) for (const tier of ['hero', 'full']) {
      const plain = await loadGhibliTrees({ baseUrl: '/', fetchImpl: assetFetch, courseSlug, tier, treeset: 'v2', treeArt: true, crownSun: false });
      const sunned = await loadGhibliTrees({ baseUrl: '/', fetchImpl: assetFetch, courseSlug, tier, treeset: 'v2', treeArt: true });
      for (let s = 0; s < plain.species.length; s++) for (let v = 0; v < plain.species[s].variants.length; v++) {
        const a = plain.species[s].variants[v].mesh.crown, b = sunned.species[s].variants[v].mesh.crown, label = `${plain.species[s].key} ${v} ${tier}`;
        expect(a.attributes.aCrownSun, label).toBeUndefined();
        const fit = b.attributes.aCrownSun, uv = b.attributes.uv, n = b.attributes.position.count;
        /* one vertex buffer for both: an instanced crown has none to spare under the temporal AA */
        expect(fit.isInterleavedBufferAttribute && uv.isInterleavedBufferAttribute && fit.data === uv.data, label).toBe(true);
        expect(fit.count, label).toBe(n);
        expect(fit.itemSize, label).toBe(3);
        let lit = 0, nl = 0, under = 0, nu = 0, top = -Infinity, base = Infinity;
        const pos = b.attributes.position;
        for (let i = 0; i < n; i++) { top = Math.max(top, pos.getY(i)); base = Math.min(base, pos.getY(i)); }
        for (let i = 0; i < n; i++) {
          expect(uv.getX(i), label).toBeCloseTo(a.attributes.uv.getX(i), 6);
          expect(uv.getY(i), label).toBeCloseTo(a.attributes.uv.getY(i), 6);
          expect(Number.isFinite(fit.getX(i)) && Number.isFinite(fit.getY(i)) && fit.getZ(i) >= 0, label).toBe(true);
          /* under the sun overhead the crown's top third stands in more of it than its bottom third */
          const up = fit.getX(i) + fit.getY(i);
          const t = (pos.getY(i) - base) / (top - base);
          if (t > 2 / 3) { lit += up; nl++; } else if (t < 1 / 3) { under += up; nu++; }
        }
        expect(lit / nl, label).toBeGreaterThan(under / nu + 0.08);
        const mean = b.userData.crownSun;
        expect(mean.length === 3 && mean.every(Number.isFinite) && mean[2] >= 0, label).toBe(true);
      }
    }
  }, 120000);
});
