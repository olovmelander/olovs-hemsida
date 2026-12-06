import fs from 'node:fs';
import { safePath, readJson } from '../packages/course-workflow/io.mjs';
import { crossing } from '../apps/golf/src/map/map-hazard-geometry.mjs';

// Between consecutive corner or intersection heights the two polygons' horizontal
// overlap is linear, so its midpoint width integrates the slab exactly.
function edges(ring) {
  return ring.map((point, index) => [point, ring[(index + 1) % ring.length]]);
}
function intervals(edges, y) {
  const x = [];
  for (const [[ax, ay], [bx, by]] of edges) {
    if ((ay > y) !== (by > y)) x.push(ax + (y - ay) * (bx - ax) / (by - ay));
  }
  return x.sort((a, b) => a - b);
}

export function ringOverlapArea(a, b) {
  const ea = edges(a), eb = edges(b);
  const levels = new Set([...a, ...b].map(p => p[1]));
  for (const [from, to] of ea) {
    for (const [left, right] of eb) {
      const t = crossing(from, to, left, right);
      if (t > 0 && t < 1) levels.add(from[1] + t * (to[1] - from[1]));
    }
  }
  const sorted = [...levels].sort((a, b) => a - b);
  let area = 0;
  for (let k = 1; k < sorted.length; k++) {
    const height = sorted[k] - sorted[k - 1], mid = sorted[k - 1] + height / 2;
    const ax = intervals(ea, mid), bx = intervals(eb, mid);
    for (let i = 0; i + 1 < ax.length; i += 2) {
      for (let j = 0; j + 1 < bx.length; j += 2) {
        area += height * Math.max(0, Math.min(ax[i + 1], bx[j + 1]) - Math.max(ax[i], bx[j]));
      }
    }
  }
  return area;
}

export function surveyedRangeBedErrors(vectors, survey) {
  const control = survey.fieldOverlapControl;
  if (!control?.streamId || !['keep-bed-exposed', 'observed-mown'].includes(control.disposition)) {
    return [survey.feature + ': missing reach or mowing disposition in range edge survey'];
  }
  const stream = (vectors.streams ?? []).find(s => s.id === control.streamId);
  if (stream?.waterSurfaceStatus !== 'vegetated-channel' || !stream.contextOnly || !(stream.reviewedBanks?.length > 1)) {
    return [control.streamId + ': missing surveyed vegetated banks in the course pack'];
  }
  if (control.disposition === 'observed-mown') {
    return survey.observation?.trim() ? [] : [control.streamId + ': mown channel needs its source observation'];
  }
  const ranges = vectors.scenery?.range ?? [];
  if (!ranges.length) return [survey.feature + ': surveyed range field missing from the course pack'];
  const banks = stream.reviewedBanks;
  const bed = [...banks.map(pair => pair[0]), ...banks.map(pair => pair[1]).reverse()];
  const areas = ranges.map(ring => ringOverlapArea(bed, ring));
  return areas.flatMap((area, index) => area > 0.01
    ? [`${control.streamId}: range field ${index + 1} paints ${area.toFixed(2)} m² of its surveyed exposed bed`]
    : []);
}

export function groundRangeMowingSurveys(root, groundId, builds) {
  const sources = new Map();
  for (const build of new Set(builds.filter(Boolean))) {
    const file = build + '/mapping/layer-decisions.json';
    if (!fs.existsSync(safePath(root, file))) continue;
    const decisions = readJson(root, file);
    for (const feature of decisions.facilities ?? []) {
      if (!feature.mowingEdgeSurvey || sources.has(feature.mowingEdgeSurvey)) continue;
      const survey = readJson(root, feature.mowingEdgeSurvey);
      if (survey.ground !== groundId || survey.feature !== feature.id) {
        throw Error(feature.id + ': range mowing survey belongs to a different ground or field');
      }
      sources.set(feature.mowingEdgeSurvey, survey);
    }
  }
  return [...sources.values()];
}
