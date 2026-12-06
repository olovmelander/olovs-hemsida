/* A stream interrupting play is a place to look, not evidence for a bridge.
   Use the projected source lines before layers are compiled, including covered
   channels. Keep a second inventory for crossings away from those lines. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));

const cross = (x, y, u, v) => x * v - y * u;
function intersection(a, b, c, d) {
  const x = b[0] - a[0], y = b[1] - a[1], u = d[0] - c[0], v = d[1] - c[1];
  const det = cross(x, y, u, v);
  if (Math.abs(det) < 1e-8) return null;
  const t = cross(c[0] - a[0], c[1] - a[1], u, v) / det;
  const s = cross(c[0] - a[0], c[1] - a[1], x, y) / det;
  return t >= 0 && t <= 1 && s >= 0 && s <= 1 ? [a[0] + t * x, a[1] + t * y] : null;
}

export function crossingCandidates({ box, context, routes, access = [] }) {
  const ways = context.features.filter(item => item.geometry.type === 'LineString');
  const channels = ways.filter(item => item.properties.tags?.waterway);
  const roads = ways.filter(item => item.properties.tags?.highway && !['platform', 'construction', 'proposed'].includes(item.properties.tags.highway));
  const candidates = [];
  for (const channel of channels) {
    for (const way of [...routes, ...roads, ...access]) {
      const points = [];
      const line = way.geometry.coordinates, stream = channel.geometry.coordinates;
      for (let i = 1; i < line.length; i++) for (let j = 1; j < stream.length; j++) {
        const at = intersection(line[i - 1], line[i], stream[j - 1], stream[j]);
        if (at && at[0] >= box[0] && at[0] <= box[2] && at[1] >= box[1] && at[1] <= box[3]
            && !points.some(p => Math.hypot(p[0] - at[0], p[1] - at[1]) < 0.1)) points.push(at);
      }
      for (const at of points) candidates.push({ channel: channel.id, way: way.id, at: at.map(n => Math.round(n * 10) / 10),
        ...(channel.properties.tags.tunnel ? { tunnel: channel.properties.tags.tunnel } : {}),
        ...(way.properties.tags?.bridge ? { bridgeTag: way.properties.tags.bridge } : {}) });
    }
  }
  return candidates;
}

export function crossingInputs(configPath, repoRoot = root) {
  const config = read(configPath), dir = path.dirname(configPath);
  const context = read(path.join(dir, 'context.geojson'));
  const routes = config.courses.flatMap(course => read(path.join(repoRoot, course.outDir, 'routes.geojson')).features);
  const decisions = read(path.join(dir, 'layer-decisions.json'));
  const access = read(path.join(repoRoot, config.osm)).features.filter(p => p.geometry.type === 'LineString'
    && p.properties.tags?.golf === 'cartpath');
  const reviewFile = path.join(dir, 'crossing-review.json');
  const review = fs.existsSync(reviewFile) ? read(reviewFile) : null;
  const acquisition = path.join(repoRoot, 'geo_data/course-v2', config.groundId, 'acquisition');
  const windows = fs.existsSync(acquisition) ? fs.readdirSync(acquisition).filter(f => /^orthophoto.*\.json$/i.test(f))
    .flatMap(file => read(path.join(acquisition, file)).windows ?? []) : [];
  return { candidates: crossingCandidates({ box: config.box, context, routes, access }), decisions, review, config, dir, windows };
}

export function groundCrossings(builds, repoRoot = root) {
  const dir = builds.filter(Boolean).map(b => path.join(b, 'mapping')).find(d =>
    fs.existsSync(path.join(repoRoot, d, 'trace-config.json')) && ['layer-decisions.json', 'crossing-review.json'].some(file => fs.existsSync(path.join(repoRoot, d, file))));
  if (!dir) return null;
  const inputs = crossingInputs(path.join(repoRoot, dir, 'trace-config.json'), repoRoot);
  return { inputs, report: { ...crossingReview(inputs), evidence: path.posix.join(dir.replaceAll('\\', '/'), 'crossing-review.json') } };
}

const statuses = new Set(['bridge', 'culvert', 'open-channel', 'no-structure', 'unresolved']);
const validPoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const why = text => typeof text === 'string' && text.trim().length >= 12;
const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

export function lineDistance(at, line) {
  let nearest = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(at[0] - a[0] - t * dx, at[1] - a[1] - t * dy));
  }
  return nearest;
}

export function crossingReview({ candidates, decisions, review, config, windows = [] }) {
  if (!review) return { ok: false, errors: ['missing crossing review and deck inventory'], candidates: candidates.length };
  const errors = [], checked = new Set(), ids = new Set(), inventory = review.inventory ?? [];
  if (review.schemaVersion !== 1 || review.groundId !== config.groundId) errors.push('crossing evidence belongs to another ground or version');
  const photos = review.imagery ?? [], xs = review.crossings ?? [];
  if (!why(review.inventorySource) || !date(review.reviewedOn)) errors.push('crossing inventory requires its source and review date');
  if (!photos.length || !photos.every(p => date(p.captured) && p.files?.length &&
    p.files.every(f => f.file && /^[a-f0-9]{64}$/.test(f.sha256)))) errors.push('crossing review needs dated photographic evidence with file digests');
  for (const p of photos) for (const f of p.files ?? []) {
    if (!windows.some(w => w.rasterFile === f.file && w.sha256 === f.sha256 && w.sources?.some(s => s.capturedAt?.slice(0, 10) === p.captured))) {
      errors.push(`${f.file}: date or photo digest does not match the acquired imagery`);
    }
  }
  const primary = photos.find(p => p.captured === config.imagery.captured);
  if (!primary || !config.imagery.rasters.every(file => primary.files?.some(f => f.file === path.basename(file))))
    errors.push('crossing review does not cover the current flight');
  for (const candidate of candidates) {
    const matches = xs.filter(x => x.channel === candidate.channel && x.way === candidate.way && validPoint(x.at) && gap(x.at, candidate.at) <= 1);
    const name = `${candidate.way} × ${candidate.channel} at ${candidate.at.join(',')}`;
    if (matches.length !== 1 || checked.has(matches[0])) { errors.push(`${name}: requires its own crossing disposition`); continue; }
    const row = matches[0];
    checked.add(row);
    if (!statuses.has(row.disposition) || !why(row.reason)) errors.push(`${name}: missing disposition or photographic observation`);
    if (row.disposition === 'unresolved') errors.push(`${name}: unresolved: ${row.reason}`);
    if (row.disposition === 'bridge') {
      const entry = inventory.find(b => b.id === row.bridgeId);
      if (!entry || !validPoint(entry.at) || gap(entry.at, row.at) > 25) errors.push(`${name}: missing associated deck near crossing (${row.bridgeId ?? 'no id'})`);
    } else if (row.bridgeId) errors.push(`${name}: ${row.disposition} unexpectedly declares a deck`);
  }
  for (const x of xs) if (!checked.has(x)) errors.push(`${x.way} × ${x.channel}: recorded crossing no longer matches the source lines`);
  for (const b of inventory) {
    if (!b.id || ids.has(b.id) || !validPoint(b.at) || !why(b.reason)) errors.push(`${b.id}: duplicate or incomplete deck inventory`);
    ids.add(b.id);
    const deck = decisions.bridges?.find(d => d.id === b.id);
    if (!deck) errors.push(`${b.id}: observed deck missing from layer decisions`);
    else if (!Array.isArray(deck.line) || !deck.line.every(validPoint) || !validPoint(b.at) || lineDistance(b.at, deck.line) > Math.max(2, deck.width)
        || !Number.isFinite(deck.width) || deck.width <= 0 || (b.width != null && deck.width !== b.width)
        || (b.style !== 'unknown' && deck.style !== b.style))
      errors.push(`${b.id}: observed position, width or material disagrees with layer decisions`);
  }
  for (const deck of decisions.bridges ?? []) if (!ids.has(deck.id)) errors.push(`${deck.id}: authored deck missing from photographed inventory`);
  return { ok: !errors.length, candidates: candidates.length, inventory: ids.size, dispositions: Object.fromEntries([...statuses].map(s => [s, xs.filter(x => x.disposition === s).length])), errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = process.argv[process.argv.indexOf('--config') + 1];
  try {
    if (!process.argv.includes('--config') || !config) throw new Error('use --config <trace-config.json>');
    const report = crossingReview(crossingInputs(config));
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
