import fs from 'node:fs';
import {
  prepareWindows,
  prepareRefined,
  refereeInputs,
  scoreWindows,
} from '../../../tools/tree-pipeline/benchmark.mjs';
import { confirmedFromPrepared } from '../../../tools/tree-pipeline/photo-fusion.mjs';
import { loadRaster, loadMosaic } from '../../../tools/tree-pipeline/panels.mjs';
import { crownPresence, loadPresenceEvidence } from '../../../tools/tree-pipeline/photo-presence.mjs';
import { fieldAt } from '../../../tools/tree-pipeline/relief.mjs';
import { playGeometry, buildingRings, buildingMask } from '../../../tools/tree-pipeline/geometry.mjs';
import { ctx, reference, prior, privateFile } from './inputs.mjs';
const params = prior.selected.parameters,
  boxes = JSON.parse(fs.readFileSync(privateFile('cpu-pretrained-crowns.json')));
const chm = loadRaster(ctx, 'chm-pitfree-050'),
  old = loadMosaic(ctx, ctx.leafOff.key),
  present = loadPresenceEvidence(ctx, prior.inputs);
const entries = prepareWindows(reference.windows.windows, chm, old),
  referee = refereeInputs(ctx, chm.grid);
const buildings = buildingRings(playGeometry(ctx).geometry),
  byMethod = new Map();
const ids = entries.map((e) => e.window.id);

// Cross-check the external classifier's selected thresholds against the actual
// benchmark, including its treatment of margins, ambiguity and displaced matches.
const measured = JSON.parse(fs.readFileSync(privateFile('geometry.json'))).rows;
for (const check of JSON.parse(fs.readFileSync(privateFile('score-checks.json')))) {
  const mask = Buffer.from(check.keep, 'hex');
  let index = 0;
  const kept = new Map(
    ids.map((id) => [
      id,
      measured[id][check.method].filter(() => {
        const position = index++;
        return (mask[position >> 3] & (1 << position % 8)) !== 0;
      }),
    ]),
  );
  const score = scoreWindows(reference, kept, ids);
  if (['tp', 'extra', 'missed'].some((key) => score[key] !== check[key])) {
    throw new Error('Production benchmark disagrees with ' + check.method + ', ' + check.rule);
  }
}
function save(key, id, preds) {
  if (!byMethod.has(key)) byMethod.set(key, new Map());
  byMethod.get(key).set(id, preds);
}
const rules = {};
for (const entry of entries) {
  const id = entry.window.id,
    b = entry.window.bbox,
    grid = entry.cropped.grid,
    roof = buildingMask(grid, buildings);
  const centres = boxes[id].map(([w, s, e, n, score]) => ({
    easting: (e + w) / 2,
    northing: (n + s) / 2,
    score,
    radius: (e - w + (n - s)) / 4,
  }));
  const prep = prepareRefined(entry, params, referee, [0.75]),
    cache = new Map();
  function evidence(p) {
    const key = [p.easting, p.northing, p.height, p.radius].join(',');
    if (cache.has(key)) return cache.get(key);
    const c = Math.floor((p.easting - grid.minEasting) / grid.sampleSpacingMetres),
      r = Math.floor((grid.maxNorthing - p.northing) / grid.sampleSpacingMetres);
    const k = fieldAt(present.field, p.easting, p.northing),
      e = p.easting + 0.8 * (k?.kx || 0) * p.height,
      n = p.northing + 0.8 * (k?.ky || 0) * p.height;
    const support = (margin) =>
      Math.max(
        0,
        ...centres
          .filter((b) => Math.hypot(b.easting - e, b.northing - n) <= margin + Math.min(4, b.radius))
          .map((b) => b.score),
      );
    const result = {
      roof: !!roof[r * grid.width + c],
      share: crownPresence(present, p, prior.selected.presence) ?? 1,
      support: support(1.5),
      near: support(3.5),
    };
    cache.set(key, result);
    return result;
  }
  for (const cap of [8, 12, 100])
    for (const [rule, score, sep, dip, match] of [
      ['strict', 0.45, 2.5, 1, 1.5],
      ['medium', 0.25, 2, 0.5, 2],
      ['loose', 0.12, 1.5, 0.25, 3],
      ['permissive', 0.05, 1, 0, 3.5],
    ]) {
      const key = rule + '-h' + cap;
      const fuse = {
        projectionFraction: 0.8,
        minimumScore: score,
        minimumSeparationMetres: sep,
        minimumDipMetres: dip,
        matchRadiusMetres: match,
        minimumApexReturns: 1,
      };
      const refine = {
        minimumDipMetres: 1,
        minimumSeparationMetres: 2.5,
        apex: { minimumReturns: 3 },
        photo: { campaigns: ['presence'], fraction: 0.75, minimumValley: 0.1 },
      };
      rules[key] = { cap, fuse, refine };
      const preds = confirmedFromPrepared(
        entry,
        params,
        { ...prep, suppressed: prep.suppressed.filter((t) => t.height <= cap) },
        refine,
        centres,
        present.field,
        fuse,
      )
        .filter(
          (p) =>
            p.easting >= b[0] - 4 && p.easting < b[2] + 4 && p.northing >= b[1] - 4 && p.northing < b[3] + 4,
        )
        .map((p) => ({ ...p, ...evidence(p) }));
      save(key, id, preds);
    }
  console.log(id, centres.length);
}
const rows = [];
for (const [key, method] of byMethod)
  for (const noRoof of [false, true])
    for (const share of [0, 0.1, 0.3, 0.5])
      for (const support of [0, 0.05, 0.15, 0.3, 0.5])
        for (const near of [false, true]) {
          const preds = new Map(
            [...method].map(([id, p]) => [
              id,
              p.filter(
                (c) => (!noRoof || !c.roof) && c.share >= share && (near ? c.near : c.support) >= support,
              ),
            ]),
          );
          const { tp, extra, missed, precision, recall, f1, windows, recallBy } = scoreWindows(
            reference,
            preds,
            ids,
          );
          rows.push({
            geometry: key,
            noRoof,
            share,
            support,
            near,
            tp,
            extra,
            missed,
            precision: tp / (tp + extra),
            recall: tp / (tp + missed),
            f1,
            windows: windows.map((x) => [x.window, x.tp, x.extra, x.missed]),
            recallBy,
          });
        }
const rank = (list, metric) => list.sort((a, b) => metric(b) - metric(a) || b.f1 - a.f1)[0] ?? null;
const summary = {
  ruleGrid: rules,
  evaluations: rows.length,
  pass: rows.filter((r) => r.precision >= 0.9 && r.recall >= 0.9).length,
  bestJoint: rank([...rows], (r) => Math.min(r.precision, r.recall)),
  bestAtPrecision90: rank(
    rows.filter((r) => r.precision >= 0.9),
    (r) => r.recall,
  ),
  bestAtRecall90: rank(
    rows.filter((r) => r.recall >= 0.9),
    (r) => r.precision,
  ),
  bestRecall: rank([...rows], (r) => r.recall),
};
fs.writeFileSync(privateFile('fused-summary.json'), JSON.stringify(summary, null, 2));
for (const [k, v] of Object.entries(summary).slice(1))
  console.log(
    k,
    typeof v === 'object' && v ? { tp: v.tp, extra: v.extra, missed: v.missed, geometry: v.geometry } : v,
  );
