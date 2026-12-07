import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { courseCheckIdentity } from './course-field-evidence.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const bootDir = 'output/gpu-pass/boot-receipts';
const rehearsalDir = 'output/course-rehearsal';
const receiptRetryPause = new Int32Array(new SharedArrayBuffer(4));

export function writeExecution(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
    const deadline = Date.now() + 1000;
    for (;;) {
      try {
        fs.renameSync(temp, file);
        return;
      } catch (error) {
        // Windows readers can briefly hold the destination without sharing delete/rename.
        if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || Date.now() >= deadline) throw error;
        Atomics.wait(receiptRetryPause, 0, 0, 50);
      }
    }
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}

/** Match the player that actually served the boots, including changes confined to a prepared sidecar or stylesheet. */
export async function gpuBootIdentity(readText, slugs) {
  const cached = new Map();
  const get = file => {
    if (!cached.has(file)) cached.set(file, Promise.resolve(readText(file)));
    return cached.get(file);
  };
  const { entry, routes } = await courseCheckIdentity(get, slugs);
  const html = await get('index.html');
  const styles = [...html.matchAll(/<link\b[^>]*\bhref="([^"]+\.css)"[^>]*>/gi)].map(m => m[1]);
  const player = Object.fromEntries(await Promise.all([entry, ...styles].map(async file => [file, hash(await get(file))])));
  const records = JSON.parse(await get('courses/index.json')).courses;
  for (const slug of slugs) routes[slug].player = hash(JSON.stringify(records.find(c => c.slug === slug)));
  return { player, routes };
}

export function bootReceiptPath(root, started) {
  return path.join(root, bootDir, new Date(started).toISOString().replace(/[:.]/g, '-') + '-' + randomUUID() + '.json');
}

export function bootRowProblem(row, quality, backend) {
  if (!row?.ok || row.errors?.length || row.bootError) return row?.bootError || row?.errors?.[0] || 'boot failed';
  if (row.actualSlug !== row.slug || row.active !== backend || row.quality !== quality || row.qualityLocked !== true)
    return 'the renderer reported a different course, quality or backend';
  if (!(row.frames >= 30) || !(row.bootSeconds >= 0) || !Array.isArray(row.errors)) return 'no completed clean 30-frame observation';
  if (!row.adapter?.name || row.adapter.fallback === true || /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i.test(row.adapter.name))
    return 'the actual hardware adapter was unavailable or software';
  if (!Number.isInteger(row.vertexOutputs?.max) || row.vertexOutputs.max > 15) return 'vertex output limit was not verified';
  return null;
}

function receipts(dir, nested = false) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(x => nested ? x.isDirectory() : x.isFile() && x.name.endsWith('.json'))
    .map(x => nested ? path.join(dir, x.name, 'receipt.json') : path.join(dir, x.name))
    .filter(file => fs.existsSync(file)).sort().reverse().map(file => ({ file, data: read(file) }));
}

export function assessBoots({ root, slugs, identity, revisions, reports, legacy = [], tool }) {
  const rows = [];
  for (const slug of slugs) for (const quality of ['hi', 'lo']) for (const backend of ['webgpu', 'webgl2']) {
    const feature = [slug, quality, backend].join('/');
    const run = 'BANVY_GPU=1 node tools/gpu-pass.mjs --only ' + slugs.join(',') + ' --base-ref HEAD --steps boot-hi,boot-lo';
    const current = reports.find(({ data }) => data.quality === quality && data.courses?.includes(slug) && data.backends?.includes(backend));
    const observed = current?.data;
    let problem;
    const old = !observed && legacy.find(report => report.quality === quality && report.data.rows?.some(row => row.slug === slug && row.backend === backend));
    if (!observed) problem = old ? 'legacy boot report has no served player or candidate identity' : 'no candidate-bound boot';
    else if (observed.status !== 'complete') problem = 'boot run ' + observed.status + (observed.error ? ': ' + observed.error : '');
    else if (observed.gpu !== true || observed.schema !== 1 || observed.tool !== tool) problem = 'unbound, software or outdated diagnostic';
    else if (!isDeepStrictEqual(observed.candidate?.player, identity.player) ||
      !isDeepStrictEqual(observed.candidate?.routes?.[slug], identity.routes[slug]) || identity.routes[slug]?.revision !== revisions[slug]) problem = 'boot covered another player or course candidate';
    else {
      const actual = observed.rows.filter(row => row.slug === slug && row.backend === backend);
      problem = actual.length === 1 ? bootRowProblem(actual[0], quality, backend) : 'missing or duplicated boot result';
    }
    rows.push({ about: 'GPU boots', feature, level: problem ? 'broken' : 'ok', text: feature + ': ' + (problem || '30 clean frames on the requested hardware backend'),
      evidence: current || old ? path.relative(root, (current || old).file) : bootDir, ...(problem ? { run } : {}) });
  }
  return rows;
}

export async function localBootIdentity(root, slugs, builtOnly = false) {
  // The executable comes from dist. The published course inputs and current source revisions must also match it.
  const readText = file => {
    const rel = file.replace(/^(?:\.\/|\/)+/, '');
    const compiled = builtOnly || rel === 'index.html' || rel === 'course-startup-build.json' || rel.startsWith('assets/');
    return fs.promises.readFile(path.join(root, compiled ? 'apps/golf/dist' : 'apps/golf/public', rel), 'utf8');
  };
  return gpuBootIdentity(readText, slugs);
}

export async function gpuReferenceFindings(root, slugs, revisions) {
  try {
    const legacy = ['hi', 'lo'].flatMap(quality => {
      const file = path.join(root, 'output/gpu-pass', 'boot-' + quality + '.json');
      if (!fs.existsSync(file)) return [];
      const data = read(file);
      return data.candidate ? [] : [{ file, quality, data }];
    });
    return assessBoots({ root, slugs, revisions, identity: await localBootIdentity(root, slugs),
      reports: receipts(path.join(root, bootDir)), legacy, tool: hash(fs.readFileSync(path.join(root, 'tools/check-gpu-clean-boot.mjs'))) });
  } catch (error) {
    return [{ about: 'GPU boots', level: 'broken', text: 'Cannot verify GPU boot evidence: ' + error.message,
      run: 'corepack pnpm --filter @banvy/golf build', evidence: bootDir }];
  }
}

export function assessRehearsal({ root, ground, commit, tree, dirty, required, reports, identity }) {
  const run = 'node tools/course-rehearsal.mjs --ground ' + ground + ' --ref ' + commit + ' --base origin/main';
  const current = reports.find(({ data }) => data.commit === commit && (!data.ground || data.ground === ground));
  const data = current?.data;
  let issue;
  if (dirty) issue = 'the working candidate differs from the committed checkout';
  else if (!data) issue = 'no clean rehearsal for commit ' + commit.slice(0, 12);
  else if (data.schema !== 1 || data.tree !== tree || !/^[0-9a-f]{40,64}$/.test(data.base ?? '') || data.base === data.commit) issue = 'wrong checkout tree or missing integration base distinct from the tested commit';
  else if (data.status !== 'passed') issue = (data.status === 'failed' ? 'failed at ' + data.failedStep : 'incomplete at ' + (data.activeStep ?? 'checkout')) + (data.reason ? ': ' + data.reason : '');
  else if (!['started', 'finished'].every(key => data.checkout?.[key]?.commit === commit && data.checkout[key].tree === tree))
    issue = 'missing or mismatched observed checkout commit and tree at the start or end of the rehearsal';
  else {
    const dir = path.dirname(current.file);
    const missing = required.filter(id => !data.steps?.some(step => step.id === id && step.ok === true));
    if (missing.length) issue = 'missing successful rehearsal steps: ' + missing.join(', ');
    else if (!data.built || !isDeepStrictEqual(data.built.player, identity?.player) ||
      Object.entries(identity?.routes ?? {}).some(([slug, current]) => !isDeepStrictEqual(data.built.routes?.[slug], current)))
      issue = 'the clean checkout built a different player or course candidate';
    else for (const step of data.steps) {
      const log = path.join(dir, path.basename(step.log));
      if (!fs.existsSync(log) || hash(fs.readFileSync(log)) !== step.sha256) { issue = 'missing or changed rehearsal log for ' + step.id; break; }
    }
  }
  const failed = data?.steps?.find(step => !step.ok && step.id === data.failedStep);
  const evidence = current && failed ? path.join(path.dirname(current.file), path.basename(failed.log)) : current?.file;
  return { about: 'clean rehearsal', level: issue ? 'broken' : 'ok', evidence: evidence ? path.relative(root, evidence) : rehearsalDir,
    text: issue || 'All rehearsal steps passed in a clean checkout of ' + commit.slice(0, 12), ...(issue ? { run } : {}) };
}

export async function rehearsalReferenceFinding(root, ground, required, slugs) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  try {
    const commit = git('rev-parse', 'HEAD'), dirty = git('diff', '--name-only', 'HEAD');
    const reports = receipts(path.join(root, rehearsalDir), true);
    // Keep an actual admission failure visible even before the working checkout has a usable player build.
    let identity;
    if (reports.find(r => r.data.commit === commit && (!r.data.ground || r.data.ground === ground))?.data.status === 'passed')
      identity = await localBootIdentity(root, slugs);
    return assessRehearsal({ root, ground, commit, tree: git('rev-parse', 'HEAD^{tree}'), dirty, required, reports, identity });
  } catch (error) {
    return { about: 'clean rehearsal', level: 'broken', evidence: rehearsalDir, text: 'Cannot verify the clean rehearsal: ' + error.message,
      run: 'node tools/course-rehearsal.mjs --ground ' + ground + ' --ref HEAD --base origin/main' };
  }
}
