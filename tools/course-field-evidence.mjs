import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LIVE_COURSE_URL = 'https://banvy.olovmelander.workers.dev/';
export const FIELD_EVIDENCE_DIR = path.join(ROOT, 'output/course-checks');
const sha = value => createHash('sha256').update(value).digest('hex');
const toolFor = { field: 'check-map-field.mjs', live: 'check-live-course.mjs' };
const readLocal = dir => async file => fs.promises.readFile(path.join(dir, file), 'utf8');

/** Match what the browser could load, including the phone app and its separately baked map assets. */
export async function courseCheckIdentity(read, slugs) {
  const [html, catalog, v2, startup, land, clubs] = await Promise.all(['index.html', 'courses/index.json', 'courses/v2-index.json',
    'course-startup-build.json', 'models/map-land.json', 'models/map-buildings.json'].map(read));
  const entry = html.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+\.js)"[^>]*>/)?.[1];
  if (!entry || !/\/assets\/[^/]+-[\w-]+\.js$/.test(entry)) throw new Error('the served HTML has no versioned app entry');
  const packs = JSON.parse(catalog).courses, layouts = JSON.parse(v2).courses, { revisions } = JSON.parse(startup);
  const maps = JSON.parse(land).grounds, buildings = JSON.parse(clubs).grounds;
  const routes = {};
  for (const slug of slugs) {
    const layout = layouts.find(c => c.slug === slug), pack = packs.find(c => c.slug === slug);
    if (!layout?.manifest?.sha256 || !pack?.sha256 || !revisions[slug] || !maps[layout.groundId]) throw new Error(`missing served course identity for ${slug}`);
    routes[slug] = { ground: layout.groundId, course: layout.manifest.sha256, pack: pack.sha256, revision: revisions[slug],
      mapLand: sha(JSON.stringify(maps[layout.groundId])), mapBuildings: buildings[layout.groundId]?.sha256 ?? null };
  }
  return { entry, routes };
}

/** Each invocation owns a separate file. An interrupted or still-running newer check stays visible. */
export async function beginCourseCheck({ dir, kind, url, slugs, control = null }) {
  if (!dir) return null;
  const base = new URL(url);
  const read = async file => {
    const response = await fetch(new URL(file, base), { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return response.text();
  };
  const started = Date.now(), id = randomUUID();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${kind}-${started}-${slugs.map(encodeURIComponent).join('+')}-${id}.json`);
  const record = { version: 1, kind, started, base: base.href, slugs, control, status: 'running', tool: sha(fs.readFileSync(path.join(ROOT, 'tools', toolFor[kind]))) };
  const save = () => {
    fs.writeFileSync(file + '.tmp', JSON.stringify(record, null, 2) + '\n');
    fs.renameSync(file + '.tmp', file);
  };
  save();
  const target = control ? [...slugs, control] : slugs;
  try { record.candidate = await courseCheckIdentity(read, target); save(); }
  catch (error) { record.status = 'failed'; record.failures = [error.message]; save(); throw error; }
  const interrupted = error => {
    record.status = 'failed'; record.failures = [String(error.message ?? error).split('\n')[0]]; record.finished = Date.now(); save();
  };
  process.once('uncaughtExceptionMonitor', interrupted);
  return { async finish(failures) {
    const problems = [...failures];
    if (sha(fs.readFileSync(path.join(ROOT, 'tools', toolFor[kind]))) !== record.tool) problems.push('the diagnostic changed during the check');
    try {
      if (!isDeepStrictEqual(record.candidate, await courseCheckIdentity(read, target))) problems.push('served candidate changed during the check');
    } catch (error) { problems.push(error.message); }
    record.status = problems.length ? 'failed' : 'passed';
    record.failures = problems;
    record.finished = Date.now();
    save();
    process.off('uncaughtExceptionMonitor', interrupted);
    if (problems.length && !failures.length) throw new Error(problems.join('; '));
  } };
}

export async function publicCheckFinding({ root = ROOT, dir = FIELD_EVIDENCE_DIR, kind, slugs, url = LIVE_COURSE_URL, groundId, revisions }) {
  const about = kind, run = kind === 'field'
    ? `node tools/check-map-field.mjs --url ${url} --slug ${slugs[0]} --evidence-dir "${dir}"`
    : `node tools/check-live-course.mjs --base ${url} --ground ${groundId} --evidence-dir "${dir}"`;
  const common = { about, run, routing: slugs.join(', ') };
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.startsWith(kind + '-') && f.endsWith('.json')).sort().reverse() : [];
  for (const name of files) {
    const evidence = path.join(dir, name);
    let receipt;
    try { receipt = JSON.parse(fs.readFileSync(evidence, 'utf8')); }
    catch {
      if (name.includes('-' + slugs.map(encodeURIComponent).join('+') + '-')) return { ...common, level: 'broken', evidence, text: 'unreadable public check record' };
      continue;
    }
    if (receipt.base !== new URL(url).href || !isDeepStrictEqual(receipt.slugs, slugs)) continue;
    if (receipt.version !== 1 || receipt.kind !== kind || receipt.tool !== sha(fs.readFileSync(path.join(root, 'tools', toolFor[kind])))) return { ...common, level: 'todo', evidence, text: 'stale public check; diagnostic changed' };
    if (!receipt.candidate || receipt.status !== 'passed' || !Array.isArray(receipt.failures) || receipt.failures.length) return { ...common, level: 'broken', evidence, text: `${receipt.status} public check: ${receipt.failures?.join('; ') || 'no completed successful measurement'}` };
    if (kind === 'live' && (!receipt.control || slugs.includes(receipt.control))) return { ...common, level: 'broken', evidence, text: 'public smoke is missing an unaffected control routing' };
    let current;
    try { current = await courseCheckIdentity(readLocal(path.join(root, 'apps/golf/dist')), receipt.control ? [...slugs, receipt.control] : slugs); }
    catch (error) { return { ...common, level: 'todo', evidence, text: `cannot match the public evidence against the local player build: ${error.message}`, run: 'corepack pnpm --filter @banvy/golf build' }; }
    if (!isDeepStrictEqual(current, receipt.candidate) || slugs.some(slug => current.routes[slug].revision !== revisions[slug]))
      return { ...common, level: 'todo', evidence, text: 'public check covered a different build or course' };
    return { ...common, level: 'ok', evidence, text: `passed on ${receipt.base} for ${slugs.join(', ')}` };
  }
  return { ...common, level: 'todo', text: `no candidate-bound ${kind} result on ${url}` };
}

/**
 * A ground's map pictures as a phone is served them. The shores' `rules` stamp names the rule text the bake
 * followed and no player reads it: an edit to any rule file restamps every ground, and a ground whose pictures
 * and lakes came out byte for byte as they were has not changed. Counted as changed, nine such grounds asked
 * for thirteen tours on 13 December 2026, more than the release job's 75 minutes hold.
 */
const landServed = land => {
  if (!land?.shores) return land;
  const { rules, ...shores } = land.shores;
  return { ...land, shores };
};

/* GitHub's renderer has no GPU. A round takes it 9 to 15 minutes, and on 13 December 2026 its slowness failed
   four rounds that pass on a real one. It plays one round on each changed ground, on this many at most. */
export const GITHUB_ROUNDS = 3;

/**
 * Exercise changed published grounds and a separate control. Shared phone changes replay both observed failures.
 * `routings` is every round, played on this machine before a pull request (tools/check-release-rounds.mjs).
 * `github` is the rounds GitHub plays: the first routing of each changed ground, or Tjusta alone when only
 * shared map code changed.
 */
export function fieldCheckRoutings(before, after, sharedMapChanged = false) {
  const selected = new Set(), compare = (a, b) => !isDeepStrictEqual(a, b);
  for (const route of after.layouts) {
    const slug = route.slug, ground = route.groundId;
    if (compare(before.layouts.find(c => c.slug === slug)?.manifest, route.manifest)
      || compare(before.packs.find(c => c.slug === slug)?.sha256, after.packs.find(c => c.slug === slug)?.sha256)
      || compare(landServed(before.land[ground]), landServed(after.land[ground])) || compare(before.clubs[ground], after.clubs[ground]))
      selected.add(ground);
  }
  const affected = after.layouts.filter(c => selected.has(c.groundId) || sharedMapChanged && ['tjusta', 'bro-hof-stadium'].includes(c.slug));
  if (!affected.length) return { routings: [], grounds: [], control: null, github: [] };
  const grounds = [...new Set(affected.map(c => c.groundId))];
  const control = ['veckefjarden', 'bro-hof-stadium', 'tjusta', ...after.layouts.map(c => c.slug)].find(slug => after.layouts.some(c => c.slug === slug && !grounds.includes(c.groundId)));
  const changed = [...selected].map(ground => after.layouts.find(c => c.groundId === ground).slug);
  const github = (changed.length ? changed : [affected.find(c => c.slug === 'tjusta')?.slug ?? affected[0].slug]).slice(0, GITHUB_ROUNDS);
  return { routings: [...new Set([...affected.map(c => c.slug), ...(control ? [control] : [])])], grounds, control: control ?? null, github };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.argv[process.argv.indexOf('--changed-from') + 1];
  if (!process.argv.includes('--changed-from') || !/^[0-9a-f]{7,64}$/.test(base)) throw Error('usage: course-field-evidence.mjs --changed-from <commit>');
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  const snapshot = read => ({ layouts: read('courses/v2-index.json').courses, packs: read('courses/index.json').courses,
    land: read('models/map-land.json').grounds, clubs: read('models/map-buildings.json').grounds });
  const pub = 'apps/golf/public/';
  const before = snapshot(file => JSON.parse(git('show', base + ':' + pub + file)));
  const after = snapshot(file => JSON.parse(fs.readFileSync(path.join(ROOT, pub, file))));
  const paths = git('diff', '--name-only', base, 'HEAD').split(/\r?\n/);
  const shared = paths.some(p => p === 'tools/check-map-field.mjs' || p.startsWith('apps/golf/src/map/') && !/\.test\./.test(p));
  console.log(JSON.stringify(fieldCheckRoutings(before, after, shared)));
}
