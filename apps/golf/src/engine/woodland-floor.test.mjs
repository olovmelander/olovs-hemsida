import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROOT_PATCH, SHRUB_FORMS, SHRUB_FORM_SHARES, TRUNK_FOOT, rootPatchInstances, rootPatchRadius, shrubFormAt, shrubForms,
  trunkFootRadius, woodlandFloorOptions } from './woodland-floor.mjs';
import { preparedTintAllowed } from './prepared-ground-tint.mjs';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const shrub = JSON.parse(source('../data/woodland-shrub.json'));

describe("the wood's floor", () => {
  it('switches each part on its own and leaves the prepared tint valid', () => {
    expect(woodlandFloorOptions('')).toEqual({ root: true, leaf: true });
    expect(woodlandFloorOptions('?rootlight=0&coverleaf=0')).toBeNull();
    expect(woodlandFloorOptions('?rootlight=0')).toEqual({ root: false, leaf: true });
    expect(woodlandFloorOptions('?coverleaf=0')).toEqual({ root: true, leaf: false });
    for (const before of ['?rootlight=0', '?coverleaf=0', '?rootlight=0&coverleaf=0']) expect(preparedTintAllowed(before)).toBe(true);
  });

  it('leaves a phone its earlier graph, also at high quality', () => {
    expect(woodlandFloorOptions('?q=hi', { phone: true })).toBeNull();
  });

  it("keeps the trunk's foot a foot: under a metre, never all of the bark, a shade and not a black ring", () => {
    expect(TRUNK_FOOT.skirt * (1 + TRUNK_FOOT.ragged)).toBeLessThan(1);
    expect(TRUNK_FOOT.share).toBeLessThanOrEqual(0.7);
    expect(TRUNK_FOOT.shadeDepth).toBeLessThanOrEqual(0.35);
  });

  it("reads a trunk's foot off its lowest vertices", () => {
    const points = [[0.2, 0, 0], [0, 0.1, -0.3], [0.05, 2, 0], [0.9, 6, 0]];
    const position = { count: points.length, getX: i => points[i][0], getY: i => points[i][1], getZ: i => points[i][2] };
    expect(trunkFootRadius(position)).toBeCloseTo(0.3, 6);
  });

  it('sizes a patch by the trunk, between its least and most, and never as a second lawn', () => {
    expect(rootPatchRadius(0.02)).toBe(ROOT_PATCH.least);
    expect(rootPatchRadius(0.2)).toBeCloseTo(0.2 * ROOT_PATCH.trunkRadii + ROOT_PATCH.spread, 6);
    expect(rootPatchRadius(3)).toBe(ROOT_PATCH.most);
    expect(ROOT_PATCH.strength).toBeLessThanOrEqual(0.6);
    expect(ROOT_PATCH.rim).toBeLessThan(1);
    expect(ROOT_PATCH.fade[1]).toBeLessThanOrEqual(160);
  });

  it('lays each patch on the slope, smaller beside mown ground and not at all on it', () => {
    const slope = (x, z) => 10 + 0.2 * x;                       /* rises to the east */
    const trees = [0, 10, 0, 0.2, /* in the open */ 50, 20, 0, 0.2, /* a fairway 0.8 m east */ 100, 30, 0, 0.2 /* on a tee */];
    const blocked = (x, z) => (x > 50.8 && x < 60) || (x > 99 && x < 101);
    const { matrices, count, shrunk, left } = rootPatchInstances(trees, { heightAt: slope, blocked });
    expect([count, shrunk, left]).toEqual([2, 1, 1]);
    const column = (k, c) => [...matrices.subarray(k * 16 + c * 4, k * 16 + c * 4 + 3)];
    const length = v => Math.hypot(...v), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const normal = column(0, 1), r = rootPatchRadius(0.2);
    expect(length(normal)).toBeCloseTo(1, 6);
    expect(normal[0]).toBeLessThan(0);                           /* leans back down the slope */
    expect(normal[0] / normal[1]).toBeCloseTo(-0.2, 5);
    for (const c of [0, 2]) { expect(length(column(0, c))).toBeCloseTo(r, 5); expect(dot(column(0, c), normal)).toBeCloseTo(0, 5); }
    expect(dot(column(0, 0), column(0, 2))).toBeCloseTo(0, 5);
    expect(matrices[13]).toBeCloseTo(10 + normal[1] * ROOT_PATCH.lift, 5);
    expect(length(column(1, 0))).toBeCloseTo(r * 0.55, 5);       /* the one beside the fairway */
    /* a slope too steep for a decal is laid no steeper than the limit */
    const cliff = rootPatchInstances([0, 0, 0, 0.2], { heightAt: x => 3 * x });
    expect(cliff.matrices[5]).toBeCloseTo(ROOT_PATCH.leastUp, 6);
  });

  it('groups the same thirty sprigs four ways, none over the modelled budget or far past its footprint', () => {
    const forms = shrubForms(shrub), extent = f => { let r = 0, top = 0; for (let i = 0; i < f.position.length; i += 3) { r = Math.max(r, Math.hypot(f.position[i], f.position[i + 2])); top = Math.max(top, f.position[i + 1]); } return { r, top }; };
    expect(forms.map(f => f.name)).toEqual(SHRUB_FORMS.map(f => f.name));
    expect(forms[0].position).toBe(shrub.position);
    expect(forms[0].sprigs).toBe(30);
    const modelled = extent(forms[0]);
    for (const f of forms.slice(1)) {
      expect(f.sprigs).toBeGreaterThanOrEqual(14);
      expect(f.sprigs).toBeLessThanOrEqual(30);
      expect(f.position.length).toBe(f.sprigs * 12);
      expect(f.normal.length).toBe(f.position.length);
      expect(f.uv.length).toBe(f.sprigs * 8);
      expect(f.index.length).toBe(f.sprigs * 6);
      expect(Math.max(...f.index)).toBe(f.sprigs * 4 - 1);
      for (let i = 0; i < f.normal.length; i += 3) expect(Math.hypot(f.normal[i], f.normal[i + 1], f.normal[i + 2])).toBeCloseTo(1, 5);
      expect(extent(f).r).toBeLessThanOrEqual(modelled.r * 1.21);
    }
    expect(extent(forms[2]).top).toBeLessThan(modelled.top * 0.75);
    expect(extent(forms[3]).top).toBeGreaterThan(modelled.top * 1.2);
  });

  it("chooses a site's form from its place, the modelled one most often", () => {
    const counts = SHRUB_FORMS.map(() => 0);
    for (let i = 0; i < 4000; i++) counts[shrubFormAt(i * 5.2 + (i % 7) * 0.31, (i * 37 % 911) * 5.2 + (i % 5) * 0.17)]++;
    expect(SHRUB_FORM_SHARES.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    counts.forEach((n, f) => expect(Math.abs(n / 4000 - SHRUB_FORM_SHARES[f])).toBeLessThan(0.05));
    expect(shrubFormAt(12.34, -56.78)).toBe(shrubFormAt(12.34, -56.78));
  });

  it('is wired where the trees and the shrubs are drawn', () => {
    const main = source('../main.js');
    expect(main).toContain('const WOODLAND_FLOOR = woodlandFloorOptions(location.search, { phone: phoneDevice });');
    expect(main).toContain("trunkFoot({ metres: LOCAL_HEIGHT, blotch: grain.g, fine: grain.r })");
    expect(main).toMatch(/if \(WOODLAND_FLOOR\?\.root\) \{\s*const footRadius = trunkFootRadius\(hr\.trunk\.getAttribute\('position'\)\)/);
    expect(main).toContain('for (let j = 0; j < n; j++) if (zone[j] === 1)\n        ROOT_TREES.push(');
    expect(main).toContain('rootPatchInstances(ROOT_TREES, { heightAt: terrainH, blocked: mown })');
    expect(main).toContain('WINTER.cover.push(patches); patches.visible = !WINTER.snow;');
    expect(main).toContain("const shrubForms = WOODLAND_FLOOR?.leaf && shrubSprigs ? woodlandShrubFormGeometries() : null;");
    expect(main).toContain("else stats.bushes = place('bushes', bush, bushMat, B, true, SEAT_RIM.bush);");
  });
});
