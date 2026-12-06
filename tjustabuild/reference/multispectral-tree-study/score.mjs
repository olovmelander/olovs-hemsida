import fs from 'node:fs';
import path from 'node:path';
import { ctx, reference, prior, privateFile } from '../low-tree-study/inputs.mjs';
import { scoreWindows } from '../../../tools/tree-pipeline/benchmark.mjs';
import { loadRaster } from '../../../tools/tree-pipeline/panels.mjs';
import { loadPresenceEvidence } from '../../../tools/tree-pipeline/photo-presence.mjs';
import { photoTrunks } from '../../../tools/tree-pipeline/photo-fusion.mjs';

const directory = process.argv[2] || path.join(ctx.paths.cacheDir, 'multispectral-study');
const geometryFile = process.argv[3] || privateFile('geometry.json');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const crowns = read(path.join(directory, 'instances.json'));
const geometry = read(geometryFile).rows;
const windows = reference.windows.windows;
const ids = windows.map(w => w.id);
const primaryHoles = new Map(windows.map(w => [w.id, w.holes[0]]));
const chm = loadRaster(ctx, 'chm-pitfree-050');
const { field } = loadPresenceEvidence(ctx, prior.inputs);
const bases = new Map(windows.map(({ id }) => [
  id, geometry[id].typed.filter(p => p.features['summer_0.5_0.75_vegetatedShare'] >= 0.1)
]));
const configurations = [];

function score(config, predictions) {
  const { tp, extra, missed, windows: scored } = scoreWindows(reference, predictions, ids);
  const perWindow = scored.map(row => [row.window, row.tp, row.extra, row.missed]);
  return { config, tp, extra, missed, perWindow };
}

function photographicCentres(rule, centre, projectionFraction) {
  return new Map(ids.map(id => {
    const boxes = crowns[id][rule].map(p => {
      const east = centre === 'apex' ? p.easting : p.centroidE;
      const north = centre === 'apex' ? p.northing : p.centroidN;
      return { minE: east - p.radius, maxE: east + p.radius, minN: north - p.radius,
        maxN: north + p.radius, score: p.score };
    });
    const trunks = photoTrunks(boxes, chm, field, { projectionFraction });
    return [id, trunks.map(p => ({ ...p, radius: p.halfSize }))];
  }));
}

const distance = (a, b) => Math.hypot(a.easting - b.easting, a.northing - b.northing);

function supplement(photos, maxHeight, verifyRadius, addRadius) {
  return new Map(ids.map(id => {
    const base = bases.get(id), images = photos.get(id);
    const retained = base.filter(p => p.height > maxHeight || verifyRadius === null ||
      images.some(q => distance(p, q) <= verifyRadius));
    const extra = addRadius === null ? [] : images.filter(q => q.height >= 2.5 &&
      q.height <= maxHeight && !base.some(p => distance(p, q) < addRadius));
    return [id, [...retained, ...extra]];
  }));
}

const baseline = score('retrospective-typed-and-June', bases);
if (baseline.tp !== 289 || baseline.extra !== 52 || baseline.missed !== 50)
  throw new Error('Laser/photo baseline disagrees with the previously scored 22-window population.');

for (const rule of Object.keys(crowns[ids[0]])) {
  for (const centre of ['apex', 'centroid']) {
    for (const projection of [0, 0.8]) {
      const photos = photographicCentres(rule, centre, projection);
      const common = { rule, centre, projection };
      configurations.push(score({ ...common, method: 'photo' }, photos));
      for (const maxHeight of [8, 15, 100]) {
        for (const verifyRadius of [3.5, 5, null]) {
          for (const addRadius of [3.5, 5, null]) {
            if (verifyRadius === null && addRadius === null) continue;
            const config = { ...common, method: 'laser-plus-photo', maxHeight, verifyRadius, addRadius };
            configurations.push(score(config, supplement(photos, maxHeight, verifyRadius, addRadius)));
          }
        }
      }
    }
  }
}

function rates(row) {
  return { precision: row.tp / (row.tp + row.extra), recall: row.tp / (row.tp + row.missed) };
}

function best(rows) {
  const minimum = row => Math.min(...Object.values(rates(row)));
  return [...rows].sort((a, b) => minimum(b) - minimum(a) || b.tp - a.tp)[0] || null;
}

function totals(rows) {
  return rows.reduce((sum, [, tp, extra, missed]) => ({
    tp: sum.tp + tp, extra: sum.extra + extra, missed: sum.missed + missed
  }), { tp: 0, extra: 0, missed: 0 });
}

function geographicFolds() {
  const folds = [], withheld = [];
  for (const hole of new Set(primaryHoles.values())) {
    const training = configurations.map(full => ({
      full, ...totals(full.perWindow.filter(([id]) => primaryHoles.get(id) !== hole))
    }));
    const selected = best(training).full;
    const tests = selected.perWindow.filter(([id]) => primaryHoles.get(id) === hole);
    folds.push({ hole, config: selected.config, tests });
    withheld.push(...tests);
  }
  return { ...totals(withheld), folds };
}

const concise = row => {
  if (!row) return null;
  const { perWindow, ...result } = row;
  return { ...result, ...rates(row) };
};
const summary = {
  settings: configurations.length, passes: configurations.filter(row => {
    const { precision, recall } = rates(row);
    return precision >= 0.90 && recall >= 0.90;
  }).length,
  baseline: concise(baseline),
  publishedWatershedPhotoOnly: configurations
    .filter(row => row.config.rule === 'd10-t0.4' && row.config.method === 'photo').map(concise),
  best: concise(best(configurations)),
  bestAt90Precision: concise(best(configurations.filter(row => rates(row).precision >= 0.90))),
  bestAt90Recall: concise(best(configurations.filter(row => rates(row).recall >= 0.90))),
  bestPhoto: concise(best(configurations.filter(row => row.config.method === 'photo'))),
  geographicFolds: geographicFolds()
};
fs.writeFileSync(path.join(directory, 'all-scores.json'), JSON.stringify(configurations));
fs.writeFileSync(path.join(directory, 'scores.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({ settings: summary.settings, passes: summary.passes, best: summary.best,
  withheldByPrimaryHole: totals(summary.geographicFolds.folds.flatMap(f => f.tests)) }, null, 2));
