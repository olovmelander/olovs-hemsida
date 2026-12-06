import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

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
