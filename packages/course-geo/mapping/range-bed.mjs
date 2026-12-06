import fs from 'node:fs';
import path from 'node:path';
import { safePath, readJson } from '../../course-workflow/io.mjs';
import { crossing } from '../../../apps/golf/src/map/map-hazard-geometry.mjs';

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

export function surveyedRangeBedErrors(vectors, surveys = []) {
  const exposed = (vectors.streams ?? []).filter(stream => stream.waterSurfaceStatus === 'vegetated-channel' ||
    stream.observation?.type === 'vegetated-channel');
  const ranges = vectors.scenery?.range ?? [], errors = [], controls = new Map();
  for (const survey of surveys) {
    const control = survey.fieldOverlapControl;
    if (!control?.streamId || !['keep-bed-exposed', 'observed-mown'].includes(control.disposition)) {
      errors.push(survey.feature + ': missing reach or mowing disposition in range edge survey');
      continue;
    }
    if (!exposed.some(stream => stream.id === control.streamId)) {
      errors.push(control.streamId + ': missing surveyed vegetated banks in the course pack');
    }
    if (controls.has(control.streamId)) errors.push(control.streamId + ': conflicting field mowing surveys');
    if (!ranges.length) errors.push(survey.feature + ': surveyed range field missing from the course pack');
    controls.set(control.streamId, { ...control, sourcePath: survey.sourcePath ?? survey.feature });
  }
  for (const stream of exposed) {
    if (!stream.contextOnly || !(stream.reviewedBanks?.length > 1)) {
      errors.push(stream.id + ': surveyed vegetated channel is missing its bank geometry or dry-surface disposition');
      continue;
    }
    const control = controls.get(stream.id);
    if (control?.disposition === 'observed-mown') {
      if (!control.source?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(control.captured ?? '') || !control.observation?.trim()) {
        errors.push(stream.id + ': mown channel needs its own dated source and observation');
      }
      continue;
    }
    const banks = stream.reviewedBanks;
    const bed = [...banks.map(pair => pair[0]), ...banks.map(pair => pair[1]).reverse()];
    const source = control?.sourcePath ?? stream.observation?.evidence ?? 'reviewed-stream-banks.geojson';
    ranges.forEach((range, index) => {
      const area = ringOverlapArea(bed, range);
      if (area > 0.01) errors.push(stream.id + ': range field ' + (index + 1) + ' paints ' + area.toFixed(2) + ' m² of its surveyed exposed bed (source ' + source + ')');
    });
  }
  return errors;
}

export function rangeMowingSurveys(root, groundId, decisionFiles) {
  const sources = new Map();
  for (const file of new Set(decisionFiles)) {
    if (!fs.existsSync(file)) continue;
    const decisions = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const feature of decisions.facilities ?? []) {
      if (!feature.mowingEdgeSurvey || sources.has(feature.mowingEdgeSurvey)) continue;
      const survey = readJson(root, feature.mowingEdgeSurvey);
      if (survey.ground !== groundId || survey.feature !== feature.id) {
        throw Error(feature.id + ': range mowing survey belongs to a different ground or field');
      }
      sources.set(feature.mowingEdgeSurvey, { ...survey, sourcePath: feature.mowingEdgeSurvey });
    }
  }
  return [...sources.values()];
}

export function groundRangeMowingSurveys(root, groundId, builds) {
  return rangeMowingSurveys(root, groundId, builds.filter(Boolean).map(build =>
    safePath(root, path.posix.join(build, 'mapping/layer-decisions.json'))));
}
