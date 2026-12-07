/** Measure the final projected polygon at independently chosen, dated photo stations (metres). */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { polySD } from '../../../geobuild/lib.mjs';
import { validateOrthoRing } from '../../../geobuild/mapping/apply-ortho-review.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = value => Math.round(value * 1000) / 1000;
const quantile = (values, fraction) => {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * fraction;
  return round(sorted[Math.floor(position)] + (sorted[Math.ceil(position)] - sorted[Math.floor(position)]) * (position % 1));
};

export function coordinateAt(ring, station, side) {
  const along = ['north', 'south'].includes(side) ? 0 : 1;
  const cross = 1 - along;
  const crossings = [];
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if (station < Math.min(a[along], b[along]) || station > Math.max(a[along], b[along])) continue;
    if (a[along] === b[along]) crossings.push(a[cross], b[cross]);
    else crossings.push(a[cross] + (b[cross] - a[cross]) * (station - a[along]) / (b[along] - a[along]));
  }
  if (!crossings.length) return null;
  return ['north', 'east'].includes(side) ? Math.max(...crossings) : Math.min(...crossings);
}

function measure(arc, ring) {
  const { stations, side, limitMetres } = arc;
  const sign = ['north', 'east'].includes(side) ? 1 : -1;
  const samples = [], normalErrors = [];
  let length = 0, longest = 0, current = 0;
  let previousBad = false;
  stations.forEach(({ station, cut }, i) => {
    const previous = stations[Math.max(0, i - 1)], next = stations[Math.min(stations.length - 1, i + 1)];
    const slope = stations.length === 1 ? 0 : (next.cut - previous.cut) / (next.station - previous.station);
    const coordinate = coordinateAt(ring, station, side);
    const alongAxis = coordinate === null ? null : sign * (coordinate - cut);
    const normal = alongAxis === null ? null : alongAxis / Math.hypot(1, slope);
    const outside = alongAxis === null || Math.abs(alongAxis) > limitMetres;
    // Freeze the original audit's sided station limits. Project onto the observed tangent for comparable normal statistics.
    const delta = i ? Math.hypot(station - stations[i - 1].station, cut - stations[i - 1].cut) : 0;
    length += delta;
    current = outside && previousBad ? current + delta : 0;
    longest = Math.max(longest, current);
    previousBad = outside;
    if (normal !== null) normalErrors.push(Math.abs(normal));
    samples.push({ station, cut, coordinate: coordinate === null ? null : round(coordinate),
      axisErrorMetres: alongAxis === null ? null : round(alongAxis), normalErrorMetres: normal === null ? null : round(normal), outside });
  });
  return { id: arc.id, featureId: arc.featureId, role: arc.role, side, limitMetres,
    status: samples.some(s => s.outside) ? 'failed' : 'passed', sampledArcMetres: round(length),
    longestAdjacentFailureMetres: round(longest), medianAbsoluteNormalMetres: normalErrors.length ? quantile(normalErrors, .5) : null,
    p95AbsoluteNormalMetres: normalErrors.length ? quantile(normalErrors, .95) : null, samples };
}

function checkArc(arc, sources) {
  if (!arc || !arc.id || !arc.featureId || !['north', 'south', 'east', 'west'].includes(arc.side)
    || !['single-transect', 'median-of-five-transects'].includes(arc.method ?? 'single-transect')
    || !['calibration', 'preserve', 'held-out'].includes(arc.role) || !sources[arc.tile]
    || !Number.isFinite(arc.limitMetres) || arc.limitMetres <= 0 || !Array.isArray(arc.stations) || !arc.stations.length)
    throw Error('Invalid fairway reference arc ' + (arc?.id ?? '(unnamed)'));
  const direction = Math.sign(arc.stations.at(-1).station - arc.stations[0].station);
  for (let i = 0; i < arc.stations.length; i++) {
    const { station, cut, bracket } = arc.stations[i];
    if (!Array.isArray(bracket) || bracket.length !== 2 || ![station, cut, ...bracket].every(Number.isFinite)
      || bracket[0] >= bracket[1] || cut < bracket[0] || cut > bracket[1]
      || (i && (station - arc.stations[i - 1].station) * direction <= 0)) throw Error('Invalid photo station in ' + arc.id);
  }
}

/** Pure check for mapping, doctor and production. Positive signed distance means outside the surveyed cut. */
export function assessFairwayEdges(surfaces, evidence, { requireMeasured = false } = {}) {
  const errors = [], arcs = [], features = [], retirements = [], turfControls = [];
  let coverageProblem;
  try {
    if (surfaces.crs?.properties?.name !== 'EPSG:3006' || evidence.crs !== 'EPSG:3006' || evidence.schemaVersion !== 1
      || !Array.isArray(evidence.arcs) || !Array.isArray(evidence.uncertain) || (!evidence.arcs.length && !evidence.uncertain.length)
      || !Object.keys(evidence.sources ?? {}).length || !evidence.sourceId || !/^\d{4}-\d{2}-\d{2}$/.test(evidence.captured))
      throw Error('Missing projected surfaces or dated fairway edge evidence');
    if (surfaces.provenance?.imagery !== evidence.sourceId) throw Error('Fairway reference flight differs from trace imagery');
    for (const [file, hash] of Object.entries(evidence.sources)) {
      if (!/^[\da-f]{64}$/.test(hash) || surfaces.provenance?.imagerySha256?.[file] !== hash)
        throw Error('Fairway reference imagery changed or is missing: ' + file);
    }
    const datedFlights = new Set([evidence.sourceId]);
    for (const flight of [evidence.comparison, ...(evidence.otherComparisons ?? [])]) {
      if (flight?.sourceId && /^\d{4}-\d{2}-\d{2}$/.test(flight.captured) && /^[a-f0-9]{64}$/.test(flight.sha256))
        datedFlights.add(flight.sourceId);
    }
    const rings = new Map();
    for (const f of surfaces.features.filter(f => f.properties.kind === 'fairway')) {
      const ring = f.geometry?.coordinates?.[0];
      if (!f.id || rings.has(f.id) || f.geometry.type !== 'Polygon' || !Array.isArray(ring) || ring.length < 4
        || !ring.every(p => p.length >= 2 && p.every(Number.isFinite)) || !ring[0].every((v, i) => v === ring.at(-1)[i]))
        throw Error('Invalid or duplicate fairway polygon ' + f.id);
      if (f.geometry.coordinates.length !== 1) throw Error('Unexpected fairway interior in ' + f.id);
      validateOrthoRing(ring.map(([e, n]) => [e - ring[0][0], ring[0][1] - n]), f.id);
      rings.set(f.id, ring);
      features.push({ id: f.id, hole: f.properties.hole, status: 'unmeasured', sampledArcMetres: 0 });
    }
    const ids = new Set();
    for (const arc of evidence.arcs) {
      checkArc(arc, evidence.sources);
      if (ids.has(arc.id) || !rings.has(arc.featureId)) throw Error('Duplicate arc or missing feature for ' + arc.id);
      ids.add(arc.id);
      const measured = measure(arc, rings.get(arc.featureId));
      arcs.push(measured);
      if (measured.status === 'failed') errors.push(arc.featureId + ' / ' + arc.id + ' outside ' + arc.limitMetres + ' m at '
        + measured.samples.filter(s => s.outside).map(s => s.station).join(', '));
    }
    for (const control of evidence.turfControls ?? []) {
      const { id, featureId, tile, inside, outside, observation } = control;
      const ring = rings.get(featureId);
      const points = [inside, outside].filter(p => p != null);
      if (!id || ids.has(id) || !ring || !evidence.sources[tile] || !observation?.trim() || !points.length
        || !points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
        throw Error('Invalid fairway turf control ' + id);
      ids.add(id);
      // The approach must survive in this ring. No playing fairway may paint the surveyed collar.
      const insideClearance = inside ? -polySD(...inside, ring) : null;
      const outsideClearance = outside ? Math.min(...Array.from(rings.values(), other => polySD(...outside, other))) : null;
      const passed = [insideClearance, outsideClearance].every(d => d === null || d > 0);
      turfControls.push({ id, featureId, tile, role: control.role, inside, outside, observation, status: passed ? 'passed' : 'failed',
        insideClearanceMetres: inside ? round(insideClearance) : null, outsideClearanceMetres: outside ? round(outsideClearance) : null });
      if (inside && insideClearance <= 0) errors.push(featureId + ' / ' + id + ' misses observed fairway turf');
      if (outside && outsideClearance <= 0) errors.push(featureId + ' / ' + id + ' paints observed non-fairway turf');
    }
    const retired = new Set();
    for (const decision of surfaces.provenance.retiredFairways ?? []) {
      if (!decision.featureId || !/^[\da-f]{64}$/.test(decision.seedSha256) || !decision.reason || !decision.reviewer
        || !Array.isArray(decision.sources) || !decision.sources.length || rings.has(decision.featureId) || retired.has(decision.featureId))
        throw Error('Invalid retired fairway decision ' + decision.featureId);
      retired.add(decision.featureId);
      retirements.push(decision);
    }
    for (const entry of evidence.uncertain) {
      if ((!rings.has(entry.featureId) && !(entry.disposition === 'retire-as-playing-fairway' && retired.has(entry.featureId))) || !entry.reason?.trim() || !entry.next?.trim()) throw Error('Incomplete disposition for ' + entry.featureId);
    }
    for (const feature of features) {
      const measured = arcs.filter(a => a.featureId === feature.id);
      const uncertain = evidence.uncertain.filter(note => note.featureId === feature.id);
      const sourceLimit = uncertain.some(note => note.finding === 'uncertain' && Array.isArray(note.sources) &&
        note.sources.length > 0 && note.sources.every(id => datedFlights.has(id)));
      feature.coverage = measured.length ? 'measured' : sourceLimit ? 'source-limited' : 'missing';
      feature.sampledArcMetres = round(measured.reduce((sum, arc) => sum + arc.sampledArcMetres, 0));
      const wrongTurf = turfControls.some(c => c.featureId === feature.id && c.status === 'failed');
      feature.status = wrongTurf || measured.some(a => a.status === 'failed') ? 'failed' : uncertain.length ? 'uncertain' : measured.length ? 'sampled' : 'unmeasured';
      if (uncertain.length) feature.uncertain = uncertain;
    }
    const missing = features.filter(f => f.coverage === 'missing');
    if (requireMeasured && missing.length) {
      coverageProblem = 'Missing fairway reference arcs or dated source limitations: ' + missing.map(f => f.id).join(', ');
      errors.push(coverageProblem);
    }
  } catch (error) {
    errors.push(error.message);
  }
  const holes = [...new Set(features.map(f => f.hole))].map(hole => ({ hole,
    sampledArcMetres: round(features.filter(f => f.hole === hole).reduce((sum, f) => sum + f.sampledArcMetres, 0)) }));
  return { status: errors.length ? 'failed' : arcs.length ? 'sampled' : 'source-limited', features, arcs, holes, retirements, turfControls, errors,
    ...(coverageProblem ? { coverageProblem } : {}) };
}

export function fairwayReference(buildDir, override) {
  if (override) return { file: override, registered: true };
  const mapping = path.join(buildDir, 'mapping');
  let config = path.join(mapping, 'trace-config.json');
  if (!fs.existsSync(config) && fs.existsSync(path.join(mapping, 'course-input.json'))) {
    const sibling = read(path.join(mapping, 'course-input.json')).siblingSurfaces;
    if (sibling) config = path.join(path.dirname(path.resolve(mapping, sibling)), 'trace-config.json');
  }
  const configured = fs.existsSync(config) && read(config).courses?.find(c =>
    c.outDir && path.basename(path.dirname(c.outDir)) === path.basename(path.resolve(buildDir)))?.fairwayEdgeEvidence;
  return configured ? { file: path.resolve(path.dirname(path.resolve(buildDir)), configured), registered: true }
    : { file: path.join(mapping, 'fairway-edges.json'), registered: false };
}

/** Allow draft inspection without a survey. A traced routing must pass its dated survey at review. */
export function fairwayEdgeAssessment(buildDir, options = {}) {
  try {
    const mapping = path.join(buildDir, 'mapping');
    const reference = fairwayReference(buildDir, options.evidencePath);
    if (!reference.registered && !fs.existsSync(reference.file)) {
      const empty = { features: [], arcs: [], holes: [], errors: [] };
      if (!options.requireMeasured) return { ...empty, status: 'unmeasured' };
      const surfaces = read(options.surfacesPath ?? path.join(mapping, 'playing-surfaces.geojson'));
      if (surfaces.type !== 'FeatureCollection' || surfaces.crs?.properties?.name !== 'EPSG:3006'
        || !Array.isArray(surfaces.features) || !surfaces.features.every(f => f?.properties?.kind && f.geometry?.type === 'Polygon')
        || !surfaces.features.some(f => f.properties.kind === 'green' && f.geometry.coordinates?.[0]?.length >= 4))
        throw Error('A projected playing-surface collection with a green is required to establish fairway coverage');
      const pieces = surfaces.features.filter(f => f.properties.kind === 'fairway');
      if (pieces.length) {
        const coverageProblem = `${pieces.length} traced fairway pieces lack independent dated measurements at ${reference.file}`;
        return { ...empty, status: 'failed', coverageProblem, errors: [coverageProblem],
          features: pieces.map(f => ({ id: f.id, hole: f.properties.hole, status: 'unmeasured', coverage: 'missing' })) };
      }
      return { ...empty, status: 'no-fairways' };
    }
    return assessFairwayEdges(read(options.surfacesPath ?? path.join(mapping, 'playing-surfaces.geojson')), read(reference.file), options);
  } catch (error) {
    return { status: 'failed', features: [], arcs: [], holes: [], errors: [error.message] };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { build: { type: 'string' }, surfaces: { type: 'string' },
    evidence: { type: 'string' }, check: { type: 'boolean' }, 'require-measured': { type: 'boolean' }, json: { type: 'boolean' } } });
  if (!values.build && !(values.surfaces && values.evidence)) throw Error('Supply --build <directory> or --surfaces <GeoJSON> --evidence <JSON>');
  const report = fairwayEdgeAssessment(values.build ?? '.', { surfacesPath: values.surfaces, evidencePath: values.evidence, requireMeasured: values['require-measured'] });
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`Fairway edges ${report.status}. ${report.arcs.length} dated arcs across ${report.features.length} fairway pieces.`);
    for (const message of report.errors) console.log(message);
    const uncertain = report.features.filter(f => f.status === 'uncertain');
    for (const feature of uncertain) for (const note of feature.uncertain) console.log(feature.id + ': ' + note.reason + ' ' + note.next);
  }
  if (values.check && report.status === 'failed') process.exitCode = 1;
}
