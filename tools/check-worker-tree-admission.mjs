import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGround } from '../packages/course-workflow/audit.mjs';
import { verifyCandidateBytes } from '../packages/course-workflow/release.mjs';
import { visualPlayerEntry, groundTreeSet } from '../packages/course-workflow/visual-candidate.mjs';
import { hashObject, readJson, safePath, writeJson } from '../packages/course-workflow/io.mjs';
import { preservesPlacements, retainedPlacements, treeReleaseErrors } from '../packages/course-workflow/tree-admission.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKER = 'https://banvy.olovmelander.workers.dev/';
const STATE = 'course-placement-release.json';
const indexes = ['courses/v2-index.json', 'courses/index.json', 'models/map-land.json', 'models/map-buildings.json', 'models/map-trees.json'];
const sha = value => /^[a-f0-9]{64}$/.test(value);

async function generation([v2, player, land, buildings, trees], groundId, readAsset) {
  const routes = v2.courses.filter(c => c.groundId === groundId);
  if (!routes.length) return null;
  const routings = await Promise.all(routes.map(async c => {
    const p = visualPlayerEntry(player.courses.find(entry => entry.slug === c.slug));
    if (!sha(c.manifest?.sha256) || !sha(c.fallbackV1?.sha256) || !sha(p?.sha256)) throw Error(`${c.slug}: incomplete serving identity`);
    return { slug: c.slug, manifest: c.manifest.sha256, fallback: c.fallbackV1.sha256, pack: p.sha256,
      landcover: p.landcover ?? null, surroundings: p.surroundings ?? null, water: p.preparedWater ?? null, tint: p.preparedTint ?? null,
      scatter: p.preparedScatter ?? null, vista: p.preparedVista ?? null, treePlacement: await readAsset(`models/map-tree-placement/${c.slug}.json`) };
  }));
  routings.sort((a, b) => a.slug.localeCompare(b.slug));
  const facilities = await readAsset(`models/${groundId}/facilities-v1.json`);
  return hashObject({ routings, mapLand: land.grounds[groundId] ?? null, mapBuildings: buildings.grounds[groundId]?.sha256 ?? null,
    treeSet: groundTreeSet(trees, groundId), facilities: facilities?.asset ?? null });
}

/**
 * The comparison is against the currently served Worker, independent of which Git commit triggered a deploy.
 * releaseErrors is the ground's release evidence; only a test passes its own.
 */
export async function workerTreeAdmission(root, candidateRoot, readLive, releaseErrors = treeReleaseErrors) {
  const current = {};
  for (const dir of fs.readdirSync(safePath(root, 'course-workflows'), { withFileTypes: true }).filter(d => d.isDirectory())) {
    const file = `course-workflows/${dir.name}/trees.json`;
    if (!fs.existsSync(safePath(root, file))) continue;
    const retained = retainedPlacements(readJson(root, file));
    if (retained.length) current[dir.name] = retained;
  }
  const saved = await readLive(STATE);
  if (saved && (saved.version !== 1 || !saved.grounds || typeof saved.grounds !== 'object' || Array.isArray(saved.grounds))) throw Error('unreadable deployed placement decision record');
  const previous = saved?.grounds ?? {};
  const localAsset = file => fs.existsSync(safePath(root, `${candidateRoot}/${file}`)) ? readJson(root, `${candidateRoot}/${file}`) : null;
  const local = indexes.map(file => readJson(root, `${candidateRoot}/${file}`));
  const remote = await Promise.all(indexes.map(readLive));
  const newSite = remote.every(value => value === null);
  if ((!newSite && remote.some(value => value === null)) || (newSite && saved)) throw Error('the deployed course indexes are incomplete');
  const grounds = [], errors = [];
  for (const id of [...new Set([...Object.keys(previous), ...Object.keys(current)])].sort()) {
    if (!preservesPlacements(previous[id] ?? [], current[id] ?? [])) errors.push(`${id}: retain the previously deployed placement decision and benchmark pins`);
    const proposed = await generation(local, id, localAsset);
    const served = newSite ? null : await generation(remote, id, readLive);
    if (proposed === null || proposed === served) {
      grounds.push({ groundId: id, status: proposed === null ? 'absent' : 'unchanged-live-generation', served, proposed });
    } else {
      const problems = releaseErrors(root, id, candidateRoot);
      grounds.push({ groundId: id, status: problems.length ? 'blocked' : 'qualified', served, proposed });
      errors.push(...problems);
    }
  }
  if (!errors.length) {
    for (const { groundId } of grounds.filter(row => row.proposed)) {
      const workflow = readJson(root, `course-workflows/${groundId}/workflow.json`);
      verifyCandidateBytes(root, workflow, loadGround(root, groundId, candidateRoot), candidateRoot);
    }
  }
  return { ready: !errors.length, grounds, errors, state: { version: 1, grounds: current } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2), rootArg = args.indexOf('--public');
    const candidateRoot = rootArg < 0 ? 'apps/golf/dist' : args[rootArg + 1];
    const run = `${Date.now()}-${process.pid}`;
    const readLive = async file => {
      const url = new URL(file, WORKER);
      url.searchParams.set('course-admission', run);
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Banvy live course verifier' } });
      if (res.status === 404) return null;
      if (!res.ok) throw Error(`${file}: Worker returned ${res.status}`);
      return res.json();
    };
    const report = await workerTreeAdmission(ROOT, candidateRoot, readLive);
    console.log(JSON.stringify({ ready: report.ready, grounds: report.grounds, errors: report.errors }, null, 2));
    if (!report.ready) process.exitCode = 1;
    else if (args.includes('--record')) writeJson(ROOT, `${candidateRoot}/${STATE}`, report.state);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
