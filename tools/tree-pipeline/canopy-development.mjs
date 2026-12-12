// A development replay on complete, dated groups. The frozen qualification
// stays separate. Only the nominal reading contributes to the joint result.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { digest, safePath } from '../../packages/course-workflow/io.mjs';
import { loadPoints } from './verify.mjs';
import { insidePolygon } from './woodland.mjs';
import { CANOPY_LIMITS, measureWoodland, woodlandFailures, woodlandProof } from './woodland-proof.mjs';

const modes = ['map', 'detailed', 'detailedLow'];

// Find every tied nearest edge cell at the distance already measured on the
// 1 m grid. A trunk may be far from the rim, so don't use nearest trunk.
function nearestDrawnCells(i, distance, { width, height, drawnEdge }) {
  const x = i % width, y = Math.floor(i / width), squared = Math.round(distance ** 2);
  const cells = [];
  for (let dx = -Math.floor(distance); dx <= distance; dx++) {
    if (x + dx < 0 || x + dx >= width) continue;
    const dy = Math.sqrt(squared - dx * dx);
    if (!Number.isInteger(dy)) continue;
    for (const row of dy ? [y - dy, y + dy] : [y]) {
      const j = row * width + x + dx;
      if (row >= 0 && row < height && drawnEdge[j]) cells.push(j);
    }
  }
  return cells;
}

export function explainEdges({ grid, crowns, at }) {
  const { expectedEdge, drawnEdge, source, drawn, toPlayer, toSource, width, height, inset, edgeMetres } = grid;
  const owners = new Map();
  function ids(i) {
    if (!owners.has(i)) {
      const [e, n] = at(i);
      owners.set(i, crowns.filter(p => (p.easting - e) ** 2 + (p.northing - n) ** 2 <= p.radius ** 2).map(p => p.id));
    }
    return owners.get(i);
  }
  const sourceToPlayer = [], playerToSource = [];
  for (let y = inset; y < height - inset; y++) for (let x = inset; x < width - inset; x++) {
    const i = y * width + x;
    if (expectedEdge[i] && toPlayer && toPlayer[i] > edgeMetres) {
      const nearest = nearestDrawnCells(i, toPlayer[i], grid);
      sourceToPlayer.push({ en: at(i), metres: +toPlayer[i].toFixed(2), kind: drawn[i] ? 'overhang' : 'gap',
        crownIds: [...new Set(nearest.flatMap(ids))].sort() });
    }
    if (drawnEdge[i] && toSource && toSource[i] > edgeMetres) {
      playerToSource.push({ en: at(i), metres: +toSource[i].toFixed(2), kind: source[i] ? 'gap' : 'overhang',
        crownIds: [...ids(i)].sort() });
    }
  }
  const worstFirst = (a, b) => b.metres - a.metres;
  return { limitMetres: edgeMetres, missingSourceEdge: !toSource, missingPlayerEdge: !toPlayer,
    sourceToPlayer: sourceToPlayer.sort(worstFirst), playerToSource: playerToSource.sort(worstFirst) };
}

// Review only. A high return outside the submitted crown discs can be a
// branch of a neighbouring tree. It cannot establish a second stem.
export function inspectGapReturns({ meta, bytes }, requests) {
  const { count, recordBytes, originEasting, originNorthing, sha256 } = meta;
  if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(recordBytes) || recordBytes < 12 ||
      bytes.length !== count * recordBytes || ![originEasting, originNorthing].every(Number.isFinite) ||
      digest(bytes) !== sha256) throw Error('Invalid or changed laser point cache');
  const sites = [];
  for (const { area, draws, inspection } of requests) {
    const gaps = inspection.sourceToPlayer.filter(p => p.kind === 'gap');
    if (!gaps.length) continue;
    const summary = inspection.uncoveredLaser = {
      withinMetres: inspection.limitMetres, positiveReturns: 0, returnsAtLeast3mENH: [], highest: null
    };
    sites.push({ area, draws, gaps, summary });
  }
  // One pass over the shared cache for all groups, routings and player modes.
  if (!sites.length) return;
  for (let i = 0; i < bytes.length; i += recordBytes) {
    const h = bytes.readFloatLE(i + 8);
    if (!(h > 0) || !Number.isFinite(h)) continue;
    const e = originEasting + bytes.readFloatLE(i), n = originNorthing - bytes.readFloatLE(i + 4);
    for (const { area, draws, gaps, summary } of sites) {
      const [west, south, east, north] = area.bbox;
      if (e < west || e >= east || n < south || n >= north) continue;
      if (!gaps.some(({ en }) => (en[0] - e) ** 2 + (en[1] - n) ** 2 <= summary.withinMetres ** 2) ||
          !insidePolygon(e, n, area.rings) ||
          draws.some(p => (p.easting - e) ** 2 + (p.northing - n) ** 2 <= p.radius ** 2)) continue;
      summary.positiveReturns++;
      if (h >= 3) summary.returnsAtLeast3mENH.push([e, n, h].map(v => +v.toFixed(2)));
      if (!summary.highest || h > summary.highest.heightMetres) summary.highest = { en: [e, n], heightMetres: h };
    }
  }
  for (const { summary } of sites) if (summary.highest) {
    summary.highest.en = summary.highest.en.map(v => +v.toFixed(2));
    summary.highest.heightMetres = +summary.highest.heightMetres.toFixed(2);
  }
}

// Translate only the photo trace. Leave the survey, laser reference and
// submitted crowns fixed. An alternative outside the survey cannot be scored.
export function alignmentChecks(area, draws, registration) {
  const heights = registration?.sensitivityMetres ?? registration?.sensitivityHeightsMetres;
  if (!heights) return [];
  const plane = registration.planeMetres ?? registration.crownPlaneMetres;
  const [kx, ky] = registration.displacementPerMetre ?? [];
  if (!Array.isArray(heights) || ![plane, kx, ky, ...heights].every(Number.isFinite))
    throw Error(area.id + ': invalid photo alignment');
  const [west, south, east, north] = area.bbox;
  return heights.map(heightMetres => {
    const delta = plane - heightMetres;
    const rings = area.rings.map(ring => ring.map(([e, n]) => [e + kx * delta, n + ky * delta]));
    if (rings.some(ring => ring.some(([e, n]) => e <= west || e >= east || n <= south || n >= north)))
      return { heightMetres, unavailable: 'trace reaches the survey boundary' };
    const shifted = { ...area, rings };
    const m = measureWoodland(shifted, draws);
    const { sourceToPlayerP95Metres, playerToSourceP95Metres, meanAbsoluteCoverErrorPoints } = m.outline;
    return { heightMetres, failures: woodlandFailures(shifted, m),
      projectedCoverPercent: m.projectedCoverPercent, meanAbsoluteCoverErrorPoints,
      sourceToPlayerP95Metres, playerToSourceP95Metres, observedHeightMetres: m.height?.observed ?? null };
  });
}

// Do not award a stability result to an outline with no alternatives, or
// to an alternative that is clipped in even one of the player modes.
export function alignmentSummary(groups) {
  const stable = [], sensitive = [], incomplete = [], failedNominal = [];
  for (const { id, views, pass } of groups) {
    if (!pass) {
      failedNominal.push(id);
      continue;
    }
    const rows = modes.map(mode => views[mode].inspection.alignments);
    if (!rows[0].length || rows.some(row => row.some(a => a.unavailable) ||
        !isDeepStrictEqual(row.map(a => a.heightMetres), rows[0].map(a => a.heightMetres)))) {
      incomplete.push(id);
    } else if (rows.every(row => row.every(a => a.failures.length === 0))) stable.push(id);
    else sensitive.push(id);
  }
  return { stable, sensitive, incomplete, failedNominal };
}

// Keep each routing's results distinct, even if the same ground serves several courses.
export function groupOutlines(proof, course, features) {
  return features.map(id => {
    const rows = proof.findings.filter(f => f.course === course && f.feature === id);
    const views = Object.fromEntries(rows.map(f => [f.mode, f]));
    for (const mode of modes) {
      const m = views[mode]?.measured;
      if (rows.filter(f => f.mode === mode).length !== 1 || !m?.outline || !m.height || !m.sampledAreaM2)
        throw Error('Missing or duplicate complete outline or height: ' + course + ' ' + id + ' ' + mode);
    }
    return { id, views, pass: modes.every(mode => !views[mode].failures.length) };
  });
}

export function canopyDevelopment(root, groundId, setFile, publicRoot,
  { inspect = true, requireIndependentReading = false, laserRasters } = {}) {
  const bytes = fs.readFileSync(setFile), set = JSON.parse(bytes), setSha256 = digest(bytes);
  if (set.schemaVersion !== 1 || set.groundId !== groundId || set.purpose !== 'development' ||
      !Array.isArray(set.outlines) || !set.outlines.length)
    throw Error('Expected a non-empty canopy development set for ' + groundId);
  function pinned(entry) {
    const file = safePath(path.dirname(setFile), entry.source);
    const data = fs.readFileSync(file);
    if (digest(data) !== entry.sha256) throw Error('Canopy source changed: ' + entry.source);
    return { file, data: JSON.parse(data) };
  }
  if (requireIndependentReading && !set.independentReading) throw Error('Missing independent canopy reading');
  if (set.independentReading) pinned(set.independentReading);
  let groundSha256, courses;
  const seen = new Set(), routings = Object.create(null), requests = [];
  for (const entry of set.outlines) {
    const { file, data } = pinned(entry);
    if (data.purpose !== 'development' || !Array.isArray(entry.features) || !entry.features.length)
      throw Error('Expected selected development outlines in ' + entry.source);
    for (const id of entry.features) {
      if (seen.has(id)) throw Error('Duplicate development outline: ' + id);
      seen.add(id);
    }
    const registrations = new Map(data.patches.flatMap(p => p.features.map(f => [f.id, p.reading ?? data.registration])));
    const proof = woodlandProof(root, groundId, file, publicRoot, inspect ? input => {
      const { area, draws } = input;
      if (!entry.features.includes(area.id)) return;
      const inspection = { ...explainEdges(input), alignments: alignmentChecks(area, draws, registrations.get(area.id)) };
      if (laserRasters) requests.push({ area, draws, inspection });
      return inspection;
    } : undefined);
    const slugs = Object.keys(proof.landmarks).sort();
    groundSha256 ??= proof.ground;
    courses ??= slugs;
    if (!groundSha256 || proof.ground !== groundSha256 || proof.reviewSha256 !== entry.sha256 ||
        !slugs.length || !isDeepStrictEqual(courses, slugs))
      throw Error('Canopy source, staged ground or routings changed: ' + entry.source);
    for (const course of courses) {
      const groups = groupOutlines(proof, course, entry.features);
      const r = routings[course] ??= { setSha256, checked: 0, jointPass: 0, groups: [] };
      r.groups.push(...groups);
      r.checked += groups.length;
      r.jointPass += groups.filter(g => g.pass).length;
    }
  }
  const report = { groundId, groundSha256, purpose: 'development', limits: CANOPY_LIMITS, routings };
  if (inspect) for (const r of Object.values(routings)) r.alignmentSummary = alignmentSummary(r.groups);
  if (laserRasters) {
    const points = loadPoints({ paths: { rasters: laserRasters } });
    inspectGapReturns(points, requests);
    report.laserPointsSha256 = points.meta.sha256;
  }
  return report;
}
