import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scoreWindows } from '../../../tools/tree-pipeline/benchmark.mjs';
import { ctx, reference } from './inputs.mjs';

// Only the already-scored R2 plots are examined. Their independent marks never become placements.
const [cache, peakFile] = process.argv.slice(2);
if (!cache || !peakFile) throw Error('Expected the tree cache directory and the output of split-peaks.py');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const geometry = read(path.join(cache, 'low-tree-study/geometry.json')).rows;
const peaks = read(peakFile);
const locked = read(ctx.reviewFile('benchmark-r2.json')).results['r2-detector'].unseen;
const ids = reference.windows.windows.filter(w => w.role === 'unseen').map(w => w.id);
const base = new Map(ids.map(id => [id, geometry[id].typed.filter(p => p.features['summer_0.5_0.75_vegetatedShare'] >= 0.1)]));
const replay = scoreWindows(reference, base, ids);
assert.deepEqual(replay.pairs.map(row => row.ref).sort(), [...locked.matchedReferenceIds].sort());
for (const field of ['tp', 'extra', 'missed']) assert.equal(replay[field], locked[field]);
const matched = new Set(locked.matchedReferenceIds);
const distance = (a, b) => Math.hypot(a.easting - b.easting, a.northing - b.northing);
const radius = reference.windows.matchingRule.radiusMetres;

// Diagnostic upper bound. Even a perfect assignment to scored references cannot use a point twice.
// Ignore margin competitors and false positives here. The ordinary gate above keeps counting both.
function upperBound(refs, points) {
  const adjacent = refs.map(ref => points.flatMap((p, i) => distance(p, ref) <= radius ? [i] : []));
  const owners = new Map();
  function assign(ref, seen) {
    for (const point of adjacent[ref]) {
      if (seen.has(point)) continue;
      seen.add(point);
      if (!owners.has(point) || assign(owners.get(point), seen)) {
        owners.set(point, ref);
        return true;
      }
    }
    return false;
  }
  refs.forEach((_, i) => assign(i, new Set()));
  return owners.size;
}

const reasons = { neighbourTookPlacement: 0, proposedButDiscarded: 0, noEarlierProposal: 0 };
const ceiling = { originalPlacements: 0, allEarlierProposals: 0, includingNewLaserPeaks: 0 };
const missed = [];
for (const id of ids) {
  const refs = reference.crowns.filter(r => r.scored && r.window === id);
  const byPosition = new Map();
  for (const p of Object.values(geometry[id]).flat()) byPosition.set(p.easting + ',' + p.northing, p);
  const available = [...byPosition.values()];
  const fresh = peaks[id].map(([easting, northing]) => ({ easting, northing })).filter(p =>
    !byPosition.has(p.easting + ',' + p.northing) && base.get(id).every(q => distance(p, q) >= 1.6));
  ceiling.originalPlacements += upperBound(refs, base.get(id));
  ceiling.allEarlierProposals += upperBound(refs, available);
  ceiling.includingNewLaserPeaks += upperBound(refs, [...available, ...fresh]);
  for (const ref of refs.filter(r => !matched.has(r.id))) {
    const near = group => group.some(p => distance(p, ref) <= radius);
    const reason = near(base.get(id)) ? 'neighbourTookPlacement' : near(available) ? 'proposedButDiscarded' : 'noEarlierProposal';
    reasons[reason]++;
    missed.push({ reference: ref.id, window: id, stratum: ref.stratum, reason, newPeakWithinFourMetres: near(fresh) });
  }
}
assert.equal(missed.length, locked.missed);
console.log(JSON.stringify({ referenceLock: reference.lockSha256, matchingRadiusMetres: radius,
  scored: locked.tp + locked.missed, placedCorrectly: locked.tp, extra: locked.extra, reasons, ceiling, missed }, null, 2));
