/** The edge of the putting surface at a dated pair of independently identified turf samples. */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { inRing } from '../../../apps/golf/src/engine/geom.js';
import { coordinateAt } from './fairway-edge.mjs';
import { readPack, inflateStream } from '../../course-pack/lib.mjs';
import { smoothMownEdges } from '../../../apps/golf/src/engine/ring-smoothing.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = value => Math.round(value * 1000) / 1000;
const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value);
const digest = value => /^[0-9a-f]{64}$/.test(value);

export function assessGreenEdges(surfaces, evidence, exported = null) {
  const report = { status: 'failed', samples: [], limits: [], unmeasured: [], errors: [] };
  try {
    if (surfaces.crs?.properties?.name !== 'EPSG:3006' || evidence.crs !== 'EPSG:3006' || evidence.schemaVersion !== 1
      || !evidence.arcs?.length || !Array.isArray(evidence.limits) || !date(evidence.captured)
      || !evidence.sourceId || surfaces.provenance?.imagery !== evidence.sourceId
      || !digest(evidence.sha256) || surfaces.provenance.imagerySha256?.[evidence.tile] !== evidence.sha256)
      throw Error('Missing or changed dated green edge evidence');
    const tiles = new Set([evidence.tile]);
    for (const tile of evidence.additionalTiles ?? []) {
      if (tiles.has(tile.tile) || tile.captured !== evidence.captured || !digest(tile.sha256)
        || surfaces.provenance.imagerySha256?.[tile.tile] !== tile.sha256)
        throw Error('Missing, duplicate or changed tracing tile ' + tile.tile);
      tiles.add(tile.tile);
    }
    const greens = surfaces.features.filter(f => f.properties.kind === 'green');
    const byId = new Map(greens.map(f => [f.id, f]));
    if (byId.size !== greens.length) throw Error('Duplicate green identity');
    const seen = new Set(), measured = new Set();
    let detailed;
    if (exported) detailed = smoothMownEdges({ holes: exported.vectors.holes,
      preserveMappedBoundaries: exported.vectors.infra?.preserveMappedBoundaries === true }).holes;
    for (const arc of evidence.arcs) {
      const f = byId.get(arc.featureId);
      if (!f || !arc.id || !tiles.has(arc.tile ?? evidence.tile) || seen.has(arc.id) || !arc.stations?.length || !['north', 'south', 'west', 'east'].includes(arc.side))
        throw Error('Invalid green arc or missing feature ' + arc.featureId);
      seen.add(arc.id);
      measured.add(f.id);
      const ring = f.geometry.coordinates[0];
      if (f.geometry.type !== 'Polygon' || f.geometry.coordinates.length !== 1 || ring.length < 4
        || !ring.every(p => p.length === 2 && p.every(Number.isFinite)) || !ring[0].every((v, i) => v === ring.at(-1)[i]))
        throw Error('Invalid traced green ' + f.id);
      const rings = { trace: ring };
      if (exported) {
        const { frame, model, vectors } = exported;
        for (const [mode, holes] of Object.entries({ model: model.holes, light: vectors.holes, detailed })) {
          const holesForNumber = holes.filter(h => h.n === f.properties.hole);
          if (holesForNumber.length !== 1 || !holesForNumber[0].green?.ring)
            throw Error(mode + ' missing or duplicate green ' + f.id);
          // The map draws the packed green polygon directly. Detailed play applies smoothMownEdges.
          const world = holesForNumber[0].green.ring.map(([x, z]) => [frame.easting + x, frame.northing - z]);
          if (world.length < 3 || !world.every(p => p.every(Number.isFinite))) throw Error(mode + ' invalid green ' + f.id);
          rings[mode] = [...world, world[0]];
        }
      }
      const stations = new Set();
      const direction = ['north', 'east'].includes(arc.side) ? 1 : -1;
      for (const { station, collar, putting } of arc.stations) {
        if (![station, collar, putting].every(Number.isFinite) || (collar - putting) * direction <= 0 || stations.has(station))
          throw Error('Invalid photographed putting/collar pair on ' + arc.id);
        stations.add(station);
        const eastWest = arc.side === 'east' || arc.side === 'west';
        const inside = eastWest ? [putting, station] : [station, putting];
        const outside = eastWest ? [collar, station] : [station, collar];
        for (const [mode, boundary] of Object.entries(rings)) {
          const value = coordinateAt(boundary, station, arc.side);
          const ok = value !== null && (value - putting) * direction > 0 && (collar - value) * direction > 0
            && inRing(inside[0], inside[1], boundary) && !inRing(outside[0], outside[1], boundary);
          report.samples.push({ featureId: f.id, hole: f.properties.hole, arc: arc.id, tile: arc.tile ?? evidence.tile, mode, station, putting, collar,
            coordinate: value === null ? null : round(value), ok });
          if (!ok) report.errors.push(`${mode} ${f.id} ${arc.side} at ${station}: ${value === null ? 'no crossing' : round(value)} outside open putting/collar bracket ${putting} to ${collar}`);
        }
      }
    }
    for (const limit of evidence.limits) {
      if (!byId.has(limit.featureId) || !limit.arc || !limit.reason || !limit.next) throw Error('Invalid green source limit ' + limit.featureId);
    }
    report.limits = evidence.limits;
    report.unmeasured = greens.filter(f => !measured.has(f.id)).map(f => f.id);
  } catch (error) {
    report.errors.push(error.message);
  }
  report.status = report.errors.length ? 'failed' : 'sampled';
  return report;
}

export function greenEdgeAssessment(buildDir, { pack, surfacesPath } = {}) {
  const empty = { samples: [], limits: [], unmeasured: [], errors: [] };
  try {
    const build = path.resolve(buildDir), mapping = path.join(build, 'mapping'), root = path.dirname(build);
    const inputPath = path.join(mapping, 'course-input.json');
    let configPath = path.join(mapping, 'trace-config.json');
    if (!fs.existsSync(configPath) && fs.existsSync(inputPath)) {
      const sibling = read(inputPath).siblingSurfaces;
      if (sibling) configPath = path.join(path.dirname(path.resolve(mapping, sibling)), 'trace-config.json');
    }
    const route = fs.existsSync(configPath) && read(configPath).courses?.find(c => path.resolve(root, c.outDir) === mapping);
    if (!route?.greenEdgeEvidence) {
      if (fs.existsSync(path.join(mapping, 'green-edges.json'))) throw Error('Green edge survey is present but unregistered for ' + build);
      return { ...empty, status: 'unmeasured' };
    }
    const evidence = read(path.resolve(root, route.greenEdgeEvidence));
    if (!evidence.comparison || evidence.comparison.captured === evidence.captured) throw Error('Green edge comparison needs a separately dated photograph');
    for (const flight of [evidence, ...(evidence.additionalTiles ?? []), evidence.comparison]) {
      const ledger = read(path.resolve(root, flight.acquisition));
      const tile = ledger.windows?.find(w => w.rasterFile === flight.tile);
      if (!date(flight.captured) || !digest(flight.sha256) || tile?.sha256 !== flight.sha256
        || !tile.sources?.some(s => s.capturedAt?.startsWith(flight.captured)))
        throw Error('Green edge evidence does not match the acquisition record for ' + flight.tile);
      const [west, south, east, north] = tile.boundsEpsg3006;
      for (const arc of evidence.arcs.filter(a => flight === evidence.comparison || (a.tile ?? evidence.tile) === flight.tile)) {
        const eastWest = ['east', 'west'].includes(arc.side);
        for (const { station, collar, putting } of arc.stations) for (const cross of [collar, putting]) {
          const [e, n] = eastWest ? [cross, station] : [station, cross];
          if (e < west || e > east || n < south || n > north) throw Error(arc.id + ' outside ' + flight.tile);
        }
      }
    }
    const surfaces = read(surfacesPath ?? path.join(mapping, 'playing-surfaces.geojson'));
    const exported = pack && { frame: read(inputPath).frame, model: read(path.join(build, 'course-model.json')),
      vectors: JSON.parse(inflateStream(readPack(fs.readFileSync(pack)).sv)) };
    return assessGreenEdges(surfaces, evidence, exported);
  } catch (error) {
    return { ...empty, status: 'failed', errors: [error.message] };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { build: { type: 'string' }, pack: { type: 'string' },
    surfaces: { type: 'string' }, check: { type: 'boolean' }, json: { type: 'boolean' } } });
  if (!values.build) throw Error('Supply --build <directory>, optionally --pack <pack.bin> and --surfaces <GeoJSON>.');
  const result = greenEdgeAssessment(values.build, { pack: values.pack, surfacesPath: values.surfaces });
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`Green edges ${result.status}. ${result.samples.length} station/representation results.`);
    if (result.status === 'sampled') console.log(`${result.unmeasured.length} greens without measured stations.`);
    for (const message of result.errors) console.log(message);
    for (const limit of result.limits) console.log(`${limit.featureId} ${limit.arc}: ${limit.reason} ${limit.next}`);
  }
  if (values.check && result.status === 'failed') process.exitCode = 1;
}
