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

const answerKinds = ['existing-channel', 'shadow', 'mapped-land', 'seasonal-limit'];
const answerKey = a => `${a.inputsSha256}:${a.easting}:${a.northing}`;

function supportedAnswer(record, component, answer) {
  if (!answerKinds.includes(answer?.interpretation) || !answer?.reason?.trim() || !Array.isArray(answer.photos)) return false;
  const windows = new Set((component.flights ?? []).filter(f => Number.isFinite(f.centreProbability)).flatMap(f => f.sourceIds));
  const sources = new Map(record.photos.filter(p => windows.has(p.id)).map(p => [p.sha256, p.capturedAt?.slice(0, 10)]));
  const dates = answer.photos.map(sha => sources.get(sha));
  return dates.every(Boolean) && new Set(dates).size >= 2;
}

export function updateSurveyAnswers(record, survey, updates) {
  if (!Array.isArray(updates) || !updates.length) throw new Error('Supply an array of dated near-play water interpretations');
  const answers = new Map((survey.answers ?? []).map(a => [answerKey(a), a]));
  const submitted = new Set();
  for (const a of updates) {
    const component = survey.components.find(c => c.easting === a.easting && c.northing === a.northing);
    if (!component || component.status !== 'needs-source-review' || a.inputsSha256 !== survey.inputsSha256)
      throw new Error('Near-play water answer does not match an unresolved component of the current measurement');
    if (!supportedAnswer(record, component, a))
      throw new Error('Near-play water answer requires a documented interpretation and photo windows covering this component on two distinct dates');
    if (submitted.has(answerKey(a))) throw new Error('Duplicate near-play water answer in the same submission');
    submitted.add(answerKey(a));
    answers.set(answerKey(a), { inputsSha256: a.inputsSha256, easting: a.easting, northing: a.northing,
      interpretation: a.interpretation, reason: a.reason.trim(), photos: [...new Set(a.photos)] });
  }
  return { ...survey, answers: [...answers.values()] };
}

// Keep dated interpretations under their original input identity, including those superseded by a new survey.
export function retainSurveyAnswers(survey, prior) {
  return prior?.answers?.length ? { ...survey, answers: prior.answers } : survey;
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
  const answers = survey.answers ?? [];
  const errors = [];
  for (const c of survey.components) {
    if (c.status === 'mapped-roof' && c.roofFraction >= .9) continue;
    const answer = answers.find(a => a.easting === c.easting && a.northing === c.northing && a.inputsSha256 === expectedHash);
    if (supportedAnswer(record, c, answer)) {
      if (['existing-channel', 'shadow', 'mapped-land'].includes(answer.interpretation)) continue;
      if (answer.interpretation === 'seasonal-limit') {
        errors.push(c.route + ' at E' + c.easting + ' N' + c.northing + ': seasonal source limit remains unresolved: ' + answer.reason);
        continue;
      }
    }
    errors.push(c.route + ' at E' + c.easting + ' N' + c.northing + ': ' + c.areaM2 + ' m² of persistent unassigned water signature; inspect the dated photos, add supported water to the ground or use --survey-answers to record a dated interpretation for this measurement');
  }
  return errors;
}
