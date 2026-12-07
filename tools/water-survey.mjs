/* Ground-wide water evidence outside the body-centred shore windows. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const hash = data => createHash('sha256').update(data).digest('hex');
const toolRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const normalRing = r => r.map(p => p.map(n => Math.round(n * 100) / 100));

export function discoveryInputs(root, groundId, record, { frames, streams }) {
  const layouts = read(path.join(root, 'course-workflows', groundId, 'ground.json')).routings;
  const routes = [], roofs = [], ponds = [], toEN = p => frames.toEN(...p);
  for (const { slug, build } of layouts) {
    const model = read(path.join(root, build, 'course-model.json'));
    for (const hole of model.holes ?? []) if (hole.line?.length > 1)
      routes.push({ id: slug + '-h' + String(hole.n).padStart(2, '0'), line: normalRing(hole.line.map(toEN)) });
    for (const roof of model.infra?.buildings ?? []) if (roof.ring?.length >= 3)
      roofs.push({ ring: normalRing(roof.ring.map(toEN)), islands: (roof.holes ?? []).map(r => normalRing(r.map(toEN))) });
    const context = path.join(root, build, 'mapping/context.geojson');
    if (!fs.existsSync(context)) continue;
    for (const feature of read(context).features) {
      if (!feature.properties?.tags?.building || feature.properties.tags.building === 'no') continue;
      const { type, coordinates } = feature.geometry;
      const parts = type === 'Polygon' ? [coordinates] : type === 'MultiPolygon' ? coordinates : [];
      for (const [ring, ...holes] of parts) roofs.push({ ring: normalRing(ring), islands: holes.map(normalRing) });
    }
  }
  for (const body of [...record.bodies, ...record.untraced]) {
    if (body.status === 'merged') continue;
    const main = body.ring ? body : body.seed;
    for (const part of [main, ...(body.parts ?? [])]) if (part?.ring?.length >= 3)
      ponds.push({ id: body.id, ring: part.ring, islands: part.islands ?? [] });
  }
  const photos = record.photos.map(p => [p.id, p.year, p.capturedAt, p.sha256]);
  const sourcePhotos = [];
  const intake = path.join(root, 'geo_data/course-v2', groundId, 'acquisition');
  for (const name of fs.readdirSync(intake).filter(n => /^orthophoto-.*\.json$/.test(n)).sort()) {
    for (const window of read(path.join(intake, name)).windows ?? []) if (window.bands?.[3] === 'NIR')
      sourcePhotos.push([window.id, window.sha256, window.sources?.map(s => s.capturedAt).filter(Boolean).sort().at(-1) ?? null]);
  }
  const algorithm = ['packages/course-geo/mapping/trace-water.py', 'packages/course-geo/mapping/water_discovery.py'].map(f => hash(fs.readFileSync(path.join(toolRoot, f))));
  const layout = read(path.join(root, 'apps/golf/public/courses/v2-index.json')).courses.find(c => c.groundId === groundId);
  const manifest = read(path.join(root, 'apps/golf/public', layout.manifest.url));
  const ground = read(path.join(root, 'apps/golf/public', manifest.groundManifest.url));
  const terrain = { frame: ground.frame, tiles: ground.tiles.map(t => [t.id, t.layers?.terrain?.sha256]) };
  const inputsSha256 = hash(JSON.stringify({ groundId, terrain, algorithm, sourcePhotos, photos, calibration: record.calibration, routes, roofs, ponds, streams }));
  return { inputsSha256, sourcePhotos, routes, roofs, ponds, streams };
}

export function discoveryProblems(groundId, record, survey, expectedHash) {
  const rerun = 'node tools/water-trace.mjs --ground ' + groundId + ' --discover';
  if (!survey) return ['no near-play survey outside the existing water-body windows; ' + rerun];
  if (survey.schemaVersion !== 1 || survey.inputsSha256 !== expectedHash)
    return ['near-play water survey is stale for the active ground, photos, routes or water boundaries; ' + rerun];
  if (!Array.isArray(survey.components))
    return ['near-play water survey has no component inventory; ' + rerun];
  if (!(survey.years?.length >= 2 && survey.corridorM2 > 0 && survey.measuredM2 === survey.corridorM2))
    return ['near-play water survey has insufficient dated photo coverage (' + survey.measuredM2 + '/' + survey.corridorM2 + ' m²); obtain two calibrated flights and rerun the full water trace'];
  const sources = new Map(record.photos.map(p => [p.sha256, p.capturedAt?.slice(0, 10)]));
  const answers = record.decisions?.nearPlayWater ?? [];
  const errors = [];
  for (const c of survey.components) {
    if (c.status === 'mapped-roof' && c.roofFraction >= .9) continue;
    const answer = answers.find(a => a.easting === c.easting && a.northing === c.northing && a.inputsSha256 === expectedHash);
    const dates = new Set((answer?.photos ?? []).map(sha => sources.get(sha)).filter(Boolean));
    if (answer?.reason?.trim() && dates.size >= 2) {
      if (['existing-channel', 'shadow', 'mapped-land'].includes(answer.interpretation)) continue;
      if (answer.interpretation === 'seasonal-limit') {
        errors.push(c.route + ' at E' + c.easting + ' N' + c.northing + ': seasonal source limit remains unresolved: ' + answer.reason);
        continue;
      }
    }
    errors.push(c.route + ' at E' + c.easting + ' N' + c.northing + ': ' + c.areaM2 + ' m² of persistent unassigned water signature; inspect the dated photos, add supported water to the ground or record a source-bound interpretation in water-decisions.json');
  }
  return errors;
}
