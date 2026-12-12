// A field observation can clarify an identity. Never change a benchmark,
// candidate, or placement from the returned file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, hashObject, safePath } from '../../packages/course-workflow/io.mjs';
import { sweref99TmToLatLon, latLonToSweref99Tm } from '../../packages/course-geo/chmv2/projection.mjs';
import { verifyOrthoCache } from './acquire.mjs';
import { loadGroundConfig } from './config.mjs';
import { loadNativeMosaic, renderLayer } from './panels.mjs';
import { orthoPolicyProblems } from './source-policy.mjs';

const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const text = s => typeof s === 'string' && s.trim().length > 0;
const key = s => typeof s === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(s);
const requireThat = (ok, message) => { if (!ok) throw Error(message); };

export function fieldPlan(input) {
  const { groundId, groundSha256, courseName, sites } = input;
  requireThat(key(groundId) && sha(groundSha256) && text(courseName) && Array.isArray(sites) && sites.length, 'Invalid field plan');
  const ids = new Set();
  const plan = { groundId, groundSha256, courseName, sites: sites.map(site => {
    const { id, course, hole, centreEN, title, note, views, captureDate } = site;
    requireThat(key(id) && !ids.has(id) && key(course) && Number.isSafeInteger(hole) && hole > 0 &&
      text(title) && text(note) && validDate(captureDate), 'Invalid or duplicate field site ' + id);
    ids.add(id);
    requireThat(Array.isArray(centreEN) && centreEN.length === 2 && centreEN.every(Number.isFinite), 'Invalid site coordinates');
    const gps = sweref99TmToLatLon(...centreEN);
    requireThat(latLonToSweref99Tm(...gps).every((v, i) => Math.abs(v - centreEN[i]) < 0.1), 'Invalid EPSG:3006 centre');
    requireThat(Array.isArray(views) && views.length === 2 && views[0].spanMetres > views[1].spanMetres &&
      views.every(v => text(v.file) && sha(v.sha256) && Number.isFinite(v.spanMetres) && v.spanMetres > 0),
    'Supply a wider and a closer locator for ' + id);
    return { id, course, hole, centreEN, gps: gps.map(v => +v.toFixed(6)), title, note, captureDate,
      views: views.map(({ file, spanMetres, sha256 }) => ({ file, spanMetres, sha256 })) };
  }) };
  return { ...plan, planSha256: hashObject(plan) };
}

export function fieldCard(input, root) {
  const plan = fieldPlan(input);
  for (const site of plan.sites) for (const view of site.views) {
    const bytes = fs.readFileSync(safePath(root, view.file));
    requireThat(digest(bytes) === view.sha256 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
      'Changed or invalid PNG locator ' + view.file);
    view.src = 'data:image/png;base64,' + bytes.toString('base64');
  }
  const template = fs.readFileSync(new URL('./field-review.html', import.meta.url), 'utf8');
  return template.replace('FIELD_PLAN_JSON', () => JSON.stringify(plan).replaceAll('<', '\\u003c'));
}

export function checkFieldNotes(input, notes, photoDir) {
  const plan = fieldPlan(input);
  requireThat(notes.kind === 'tree-field-notes' && notes.schemaVersion === 1 &&
    notes.planSha256 === plan.planSha256 && notes.groundSha256 === plan.groundSha256 &&
    notes.groundId === plan.groundId, 'Notes belong to another plan or build');
  requireThat(Array.isArray(notes.sites) && notes.sites.length === plan.sites.length, 'Missing or extra sites');
  const seen = new Set();
  const results = plan.sites.map(({ id, hole, course }) => {
    const row = notes.sites.find(s => s.id === id);
    requireThat(row && row.hole === hole && row.course === course, 'Missing or mismatched field site ' + id);
    const { date, observer, visibility, visibleBases, directionA, directionB, comment, photos } = row;
    requireThat([date, observer, directionA, directionB, comment].every(v => typeof v === 'string') &&
      (!date || validDate(date)) && ['', 'clear', 'partial', 'hidden'].includes(visibility) && Array.isArray(photos),
    'Invalid observation for ' + id);
    requireThat(visibleBases === null || (['clear', 'partial'].includes(visibility) &&
      Number.isSafeInteger(visibleBases) && visibleBases >= 0), 'Invalid or hidden base count for ' + id);
    for (const photo of photos) {
      requireThat(text(photo.name) && !/[\\/:]/.test(photo.name) && !['.', '..'].includes(photo.name) &&
        Number.isSafeInteger(photo.bytes) && photo.bytes > 0 && sha(photo.sha256) &&
        !seen.has(photo.sha256), 'Invalid or repeated photo for ' + id);
      seen.add(photo.sha256);
      if (photoDir) {
        const bytes = fs.readFileSync(safePath(photoDir, photo.name));
        requireThat(bytes.length === photo.bytes && digest(bytes) === photo.sha256, 'Photo changed for ' + id);
      }
    }
    const twoDirections = text(directionA) && text(directionB) &&
      directionA.trim().toLowerCase() !== directionB.trim().toLowerCase();
    const status = !visibility ? 'pending' : visibility !== 'clear' ? 'obscured' :
      date && visibleBases !== null && twoDirections ? 'review' : 'incomplete';
    return { id, course, hole, status, visibleBases, photographs: photos.length };
  });
  return { groundId: plan.groundId, groundSha256: plan.groundSha256, planSha256: plan.planSha256,
    photosChecked: photoDir ? seen.size : 0, advisory: true, sites: results };
}

// Derive the north-up locators from an existing, verified RGBI campaign.
// Do not pass proposed tree IDs, model positions or expected counts to the observer.
export function locateSites(request, routes, raw, target) {
  const { groundId, courseName, sites, campaignKey } = request;
  requireThat(key(groundId) && routes.groundId === groundId && sha(routes.groundSha256), 'Mismatched routing report');
  const ctx = loadGroundConfig(process.cwd(), groundId, { raw });
  const campaign = ctx.ortho(campaignKey);
  requireThat(campaign && !orthoPolicyProblems([campaign]).length, 'Unknown or unsupported campaign');
  const checked = verifyOrthoCache(ctx, [campaign]);
  requireThat(checked.ok, checked.problems.join('\n'));
  const input = { groundId, groundSha256: routes.groundSha256, courseName, sites: [] };
  const locators = new Map();
  for (const { id, course, hole, centreEN, title, note } of sites) {
    requireThat(key(id) && key(course) && routes.routings[course]?.holes?.some(h => h.number === hole),
      'Unknown site, course or hole ' + id);
    requireThat(centreEN?.length === 2 && centreEN.every(Number.isFinite), 'Invalid site coordinates');
    const [x, y] = centreEN;
    const window = span => [x - span / 2, y - span * 5 / 16, x + span / 2, y + span * 5 / 16];
    const mosaic = loadNativeMosaic(ctx, campaignKey, window(164));
    requireThat(mosaic.valid.every(Boolean), 'Incomplete locator imagery for ' + id);
    const views = [160, 40].map(spanMetres => {
      const file = 'locator/' + id + '-' + spanMetres + '.png';
      const png = renderLayer({ kind: 'rgb', bbox: window(spanMetres), metresPerPixel: spanMetres / 960, mosaic }).png();
      locators.set(file, png);
      return { file, spanMetres, sha256: digest(png) };
    });
    input.sites.push({ id, course, hole, title, centreEN, note, captureDate: campaign.date, views });
  }
  fieldPlan(input);
  fs.mkdirSync(target);
  fs.mkdirSync(safePath(target, 'locator'));
  for (const [file, bytes] of locators) fs.writeFileSync(safePath(target, file), bytes, { flag: 'wx' });
  fs.writeFileSync(path.join(target, 'sites.json'), JSON.stringify(input, null, 1) + '\n', { flag: 'wx' });
  fs.writeFileSync(path.join(target, 'field.html'), fieldCard(input, target), { flag: 'wx' });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, source, target, extra, destination] = process.argv.slice(2);
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (action === 'locate' && process.argv.length === 7) {
    locateSites(read(source), read(target), extra, destination);
  } else if (action === 'prepare' && process.argv.length === 5) {
    fs.writeFileSync(target, fieldCard(read(source), path.dirname(source)), { flag: 'wx' });
  } else if (action === 'check' && [5, 6].includes(process.argv.length)) {
    console.log(JSON.stringify(checkFieldNotes(read(source), read(target), extra), null, 2));
  } else throw Error('Usage: field-review.mjs locate REQUEST.json ROUTES.json RAW_CACHE NEW_DIR | prepare SITES.json NEW.html | check SITES.json NOTES.json [PHOTO_DIRECTORY]');
}
