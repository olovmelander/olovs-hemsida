/** Check compiled vectors and both renderers' boundary functions against the registered photo stations. */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readPack, inflateStream } from '../../course-pack/lib.mjs';
import { softened } from '../../../apps/golf/src/map/softened-ring.mjs';
import { smoothMownEdges } from '../../../apps/golf/src/engine/ring-smoothing.mjs';
import { assessFairwayEdges, fairwayEdgeAssessment, fairwayReference } from './fairway-edge.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));

export function checkExportedFairways(surfaces, frame, model, vectors, evidence, options = {}) {
  const report = { vertices: 0, maximumVertexErrorMetres: 0, representations: {}, errors: [] };
  const features = surfaces.features.filter(f => f.properties.kind === 'fairway');
  const projected = { detailed: [], light: [] };
  const detailed = smoothMownEdges({ holes: vectors.holes, preserveMappedBoundaries: vectors.infra?.preserveMappedBoundaries === true });
  const expectedHoles = new Set(features.map(f => f.properties.hole));
  for (const hole of model.holes) {
    const rings = features.filter(f => f.properties.hole === hole.n);
    const packed = vectors.holes.find(h => h.n === hole.n)?.fairway?.rings;
    expectedHoles.delete(hole.n);
    if (!Array.isArray(packed) || !Array.isArray(hole.fairway?.rings) || packed.length !== rings.length || hole.fairway.rings.length !== rings.length) {
      report.errors.push('Fairway piece count changed on hole ' + hole.n);
      continue;
    }
    const detailRings = detailed.holes.find(h => h.n === hole.n).fairway.rings;
    for (let i = 0; i < rings.length; i++) {
      const feature = rings[i], original = feature.geometry.coordinates[0].slice(0, -1), exported = packed[i];
      if (JSON.stringify(exported) !== JSON.stringify(hole.fairway.rings[i]) || original.length !== exported.length) {
        report.errors.push(feature.id + ' changed in model or pack');
        continue;
      }
      const toGround = ([x, z]) => [frame.easting + x, frame.northing - z];
      let maximum = 0;
      exported.forEach((point, index) => {
        const [e, n] = toGround(point);
        maximum = Math.max(maximum, Math.hypot(e - original[index][0], n - original[index][1]));
      });
      if (!Number.isFinite(maximum) || maximum > .001) report.errors.push(feature.id + ' differs from the trace in the pack');
      report.maximumVertexErrorMetres = Math.max(report.maximumVertexErrorMetres, maximum);
      report.vertices += exported.length;
      for (const [mode, ring] of [['detailed', detailRings[i]], ['light', softened(exported)]]) {
        const ground = ring.map(toGround);
        projected[mode].push({ ...feature, geometry: { type: 'Polygon', coordinates: [[...ground, ground[0]]] } });
      }
    }
  }
  if (expectedHoles.size || model.holes.length !== vectors.holes.length) report.errors.push('Model and pack routing differ');
  if (evidence) {
    for (const [mode, rings] of Object.entries(projected)) {
      const result = assessFairwayEdges({ ...surfaces, features: rings }, evidence, options);
      report.representations[mode] = { status: result.status, arcs: result.arcs, turfControls: result.turfControls };
      report.errors.push(...result.errors.map(e => mode + ': ' + e));
    }
  }
  report.status = report.errors.length ? 'failed' : report.representations.detailed?.status ?? 'unmeasured';
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values: v } = parseArgs({ options: { build: { type: 'string' }, surfaces: { type: 'string' },
    model: { type: 'string' }, pack: { type: 'string' }, evidence: { type: 'string' }, 'require-measured': { type: 'boolean' },
    check: { type: 'boolean' }, json: { type: 'boolean' } } });
  if (!v.build || !v.pack) throw Error('Supply --build <directory> and --pack <pack.bin>. Optionally override --surfaces and --model.');
  const mapping = path.join(v.build, 'mapping'), reference = fairwayReference(v.build, v.evidence);
  const evidence = fs.existsSync(reference.file) ? read(reference.file) : null;
  const vectors = JSON.parse(inflateStream(readPack(fs.readFileSync(v.pack)).sv));
  const result = checkExportedFairways(read(v.surfaces ?? path.join(mapping, 'playing-surfaces.geojson')), read(path.join(mapping, 'course-input.json')).frame,
    read(v.model ?? path.join(v.build, 'course-model.json')), vectors, evidence, { requireMeasured: v['require-measured'] });
  if (!evidence && (reference.registered || v['require-measured'])) {
    const coverage = fairwayEdgeAssessment(v.build, { surfacesPath: v.surfaces, evidencePath: v.evidence, requireMeasured: v['require-measured'] });
    result.errors.push(...coverage.errors);
    result.status = result.errors.length ? 'failed' : coverage.status;
  }
  if (v.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`Exported fairways ${result.status}. ${result.vertices} vertices, greatest pack displacement ${result.maximumVertexErrorMetres.toFixed(5)} m.`);
    for (const error of result.errors) console.log(error);
  }
  if (v.check && result.errors.length) process.exitCode = 1;
}
