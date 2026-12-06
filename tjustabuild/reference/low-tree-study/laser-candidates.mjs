// Retrospective calibration over the 22 already-scored windows.
import fs from 'node:fs';
import { matchOneToOne } from '../../../packages/course-v2/vegetation/tree-detect-v2.mjs';
import {
  prepareWindows,
  prepareRefined,
  refereeInputs,
  typedPredictions,
  refinedFromPrepared,
} from '../../../tools/tree-pipeline/benchmark.mjs';
import { loadRaster, loadMosaic } from '../../../tools/tree-pipeline/panels.mjs';
import { loadPresenceEvidence } from '../../../tools/tree-pipeline/photo-presence.mjs';
import { fieldAt } from '../../../tools/tree-pipeline/relief.mjs';
import { photoDisc } from '../../../tools/tree-pipeline/crown-evidence.mjs';
import { playGeometry, buildingRings, buildingMask } from '../../../tools/tree-pipeline/geometry.mjs';
import { ctx, reference, prior, privateFile } from './inputs.mjs';
const params = prior.selected.parameters;
const chm = loadRaster(ctx, 'chm-pitfree-050'),
  old = loadMosaic(ctx, ctx.leafOff.key),
  present = loadPresenceEvidence(ctx, prior.inputs);
const entries = prepareWindows(reference.windows.windows, chm, old),
  referee = refereeInputs(ctx, chm.grid);
const buildings = buildingRings(playGeometry(ctx).geometry);
const rows = {};
const config = {};
for (const entry of entries) {
  const id = entry.window.id,
    b = entry.window.bbox,
    grid = entry.cropped.grid,
    roof = buildingMask(grid, buildings);
  const prepared = prepareRefined(entry, params, referee, [0.75]);
  const variants = { typed: typedPredictions(entry, params) };
  for (const heightCap of [8, 12, 100])
    for (const [name, dip, sep, returns, valley] of [
      ['strict', 1, 2.5, 3, 0.1],
      ['standard', 0.75, 2, 2, 0.05],
      ['loose', 0.25, 1.5, 1, 0],
      ['dense', 0.5, 2, 2, 0.1],
    ]) {
      const key = name + '-h' + heightCap;
      const refine = {
        minimumDipMetres: dip,
        minimumSeparationMetres: sep,
        apex: { minimumReturns: returns },
        photo: { campaigns: ['presence'], fraction: 0.75, minimumValley: valley },
      };
      config[key] = { heightCap, refine };
      variants[key] = refinedFromPrepared(
        entry,
        params,
        { ...prepared, suppressed: prepared.suppressed.filter((t) => t.height <= heightCap) },
        refine,
      );
    }
  for (const [name, window, area] of [
    ['compact', 2, 0.25],
    ['fine', 1.5, 0.25],
    ['mid', 2.5, 0.5],
  ]) {
    const adjusted = structuredClone(params);
    Object.assign(adjusted.broadleaf, {
      windowBaseMetres: window,
      windowSlope: 0.025,
      windowMinimumMetres: window,
      windowMaximumMetres: window + 0.6,
      smoothingSigmaMetres: 0.4,
    });
    adjusted.shared.minimumCrownAreaSquareMetres = area;
    config[name] = { typed: adjusted };
    variants[name] = typedPredictions(entry, adjusted);
  }
  const cache = new Map();
  function measure(p) {
    const cacheKey = [p.easting, p.northing, p.height, p.radius].join(',');
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const c = Math.floor((p.easting - grid.minEasting) / grid.sampleSpacingMetres),
      r = Math.floor((grid.maxNorthing - p.northing) / grid.sampleSpacingMetres);
    const k = fieldAt(present.field, p.easting, p.northing);
    const f = { roof: roof[r * grid.width + c], height: p.height, radius: p.radius };
    for (const [d, scale] of [
      [0.5, 0.75],
      [1, 0.75],
      [1, 1.5],
      [0.5, 1.5],
    ]) {
      const radius = Math.max(1, Math.min(7, p.radius * scale)),
        e = p.easting + d * (k?.kx || 0) * p.height,
        n = p.northing + d * (k?.ky || 0) * p.height;
      const disc = photoDisc(present.mosaic, e, n, radius, { vegetated: 0.08 });
      for (const field of ['vegetatedShare', 'contrastP75', 'contrastP90', 'brightness', 'darkShare', 'nirTexture']) {
        f[['summer', d, scale, field].join('_')] = disc?.[field] ?? null;
      }
    }
    cache.set(cacheKey, f);
    return f;
  }
  rows[id] = {};
  for (const [name, preds] of Object.entries(variants)) {
    const inside = preds.filter(
      (p) => p.easting >= b[0] - 4 && p.easting < b[2] + 4 && p.northing >= b[1] - 4 && p.northing < b[3] + 4,
    );
    rows[id][name] = inside.map((p) => ({ ...p, features: measure(p) }));
  }
  console.log(id, rows[id].typed.length, prepared.suppressed.length);
}
fs.writeFileSync(privateFile('geometry.json'), JSON.stringify({ config, rows }));
const docs = {};
for (const [id, methods] of Object.entries(rows)) {
  const w = reference.windows.windows.find((w) => w.id === id),
    refs = reference.crowns.filter((c) => c.window === id);
  const boxes = reference.ambiguity
    .filter((b) => b.window === id)
    .map((b) => {
      const x = b.ring.map((v) => v[0]),
        y = b.ring.map((v) => v[1]);
      return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
    });
  const inside = (p, b) => p.easting >= b[0] && p.easting < b[2] && p.northing >= b[1] && p.northing < b[3];
  docs[id] = { hole: w.holes[0], scored: refs.map((r) => r.scored), methods: {} };
  for (const [name, preds] of Object.entries(methods)) {
    const edges = [];
    for (const [i, r] of refs.entries())
      for (const [j, p] of preds.entries()) {
        const d = Math.hypot(r.easting - p.easting, r.northing - p.northing);
        if (d <= 4) edges.push([i, j, d]);
      }
    edges.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
    const insideScore = preds.map((p) => inside(p, w.bbox) && !boxes.some((b) => inside(p, b)));
    const matched = new Map(
      matchOneToOne(refs, preds).matches.map((m) => [m.pi, refs[m.ri].scored ? 1 : null]),
    );
    docs[id].methods[name] = {
      edges: edges.map(([i, j]) => [i, j]),
      inside: insideScore,
      labels: preds.map((p, j) => (matched.has(j) ? matched.get(j) : insideScore[j] ? 0 : null)),
    };
  }
}
fs.writeFileSync(privateFile('labels.json'), JSON.stringify(docs));
