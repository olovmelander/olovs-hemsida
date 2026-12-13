#!/usr/bin/env node
/* THE ROUNDS, PLAYED HERE: a full round and offline tour on the phone map for every routing a change touches,
   against the built player on a local Worker, on this machine's own renderer.

   node tools/check-release-rounds.mjs [--base origin/main] [--slugs a,b] [--port <free>] [--software]

   GitHub's renderer has no GPU. A round takes it 9 to 15 minutes, and its slowness has failed rounds that pass
   on a real one (four on 13 December 2026, none of them a fault of the course). So GitHub plays one round on
   each changed ground (`github` in tools/course-field-evidence.mjs) and every round is played here first, at
   about two minutes each: this is the rehearsal's `rounds` step.

   It needs the built player (apps/golf/dist: `pnpm --filter @banvy/golf build`). The Worker and its database are
   this process's own, in a temporary folder, on development login, as tools/check-release-journeys.sh starts
   them on GitHub. The real GPU is asked for unless `--software` is given or BANVY_GPU is already set. */
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The rounds to play: the named ones, else every routing the change from `base` touches. */
export function roundsToPlay({ slugs = [], selection }) {
  return slugs.length ? [...new Set(slugs)] : [...selection.routings];
}

/** The Worker's own arguments: local, on development login, its database in `store`. */
export function workerArguments({ port, store, secret }) {
  const origin = `http://127.0.0.1:${port}`;
  return ['dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--persist-to', store,
    '--var', 'ALLOW_DEV_AUTH:true', '--var', `BETTER_AUTH_SECRET:${secret}`, '--var', `BETTER_AUTH_URL:${origin}`];
}

/* A free port of its own: another session's Worker on a fixed port would answer the health check and be played instead. */
const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.on('error', reject);
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});

async function main() {
  const argv = process.argv.slice(2);
  const flag = name => { const at = argv.indexOf('--' + name); return at >= 0 ? argv[at + 1] : undefined; };
  const port = Number(flag('port') ?? process.env.BANVY_TEST_PORT ?? await freePort()), origin = `http://127.0.0.1:${port}`;
  const git = (...args) => { const run = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }); if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr.trim()}`); return run.stdout.trim(); };
  if (!fs.existsSync(path.join(ROOT, 'apps/golf/dist/index.html'))) throw new Error('no built player: corepack pnpm --filter @banvy/golf build');
  const base = git('merge-base', 'HEAD', flag('base') ?? 'origin/main');
  const picked = spawnSync(process.execPath, ['tools/course-field-evidence.mjs', '--changed-from', base], { cwd: ROOT, encoding: 'utf8' });
  if (picked.status !== 0) throw new Error(picked.stderr.trim());
  const rounds = roundsToPlay({ slugs: (flag('slugs') ?? '').split(',').filter(Boolean), selection: JSON.parse(picked.stdout) });
  if (!rounds.length) { console.log(`no routing changed since ${base.slice(0, 8)}: no round to play`); return; }
  console.log(`rounds since ${base.slice(0, 8)}: ${rounds.join(', ')}`);

  const env = { ...process.env };
  if (!argv.includes('--software') && env.BANVY_GPU === undefined) env.BANVY_GPU = '1';
  const store = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-rounds-'));
  const worker = path.join(ROOT, 'apps/worker'), wrangler = path.join(worker, 'node_modules/wrangler/bin/wrangler.js');
  const migrated = spawnSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'banvy-db', '--local', '--persist-to', store], { cwd: worker, encoding: 'utf8' });
  if (migrated.status !== 0) throw new Error(`the local database did not migrate: ${(migrated.stderr || migrated.stdout).trim().split('\n').at(-1)}`);
  const log = fs.openSync(path.join(store, 'worker.log'), 'a');
  const served = spawn(process.execPath, [wrangler, ...workerArguments({ port, store, secret: randomBytes(32).toString('hex') })],
    { cwd: worker, stdio: ['ignore', log, log], detached: process.platform !== 'win32' });
  /* wrangler starts workerd as a child: the whole tree is stopped, or the port stays taken. */
  const stop = () => {
    if (served.exitCode !== null) return;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(served.pid), '/T', '/F'], { stdio: 'ignore' });
    else try { process.kill(-served.pid); } catch { /* already gone */ }
  };
  const failed = [];
  try {
    let ready = false;
    for (let attempt = 0; attempt < 90 && !ready && served.exitCode === null; attempt++) {
      ready = await fetch(`${origin}/api/health`).then(r => r.json()).then(h => h.ok === true && h.devAuth === true).catch(() => false);
      if (!ready) await new Promise(resolve => setTimeout(resolve, 1000));
    }
    if (!ready) throw new Error(`the local Worker did not become ready on ${origin}:\n${fs.readFileSync(path.join(store, 'worker.log'), 'utf8').split('\n').slice(-12).join('\n')}`);
    for (const slug of rounds) {
      const started = Date.now();
      const played = spawnSync(process.execPath, ['tools/check-map-field.mjs', '--url', `${origin}/`, '--slug', slug], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const lines = (played.stdout ?? '').split(/\r?\n/), passed = lines.filter(line => line.startsWith('ok ')).length;
      const faults = lines.filter(line => line.startsWith('FAIL'));
      const seconds = Math.round((Date.now() - started) / 1000);
      if (played.status === 0 && !faults.length) console.log(`ok   ${slug}: ${passed} checks in ${seconds} s`);
      else {
        failed.push(slug);
        console.log(`FAIL ${slug}: ${faults.length} failed of ${passed + faults.length} in ${seconds} s`);
        for (const line of faults) console.log('  ' + line);
        const last = (played.stderr ?? '').trim().split(/\r?\n/).filter(Boolean).slice(0, 6);
        for (const line of last) console.log('  ' + line);
      }
    }
  } finally {
    stop();
    fs.closeSync(log);
    try { fs.rmSync(store, { recursive: true, force: true }); } catch { /* Windows may still hold the database for a moment */ }
  }
  if (failed.length) { console.log(`rounds failed: ${failed.join(', ')}`); process.exitCode = 1; }
  else console.log(`every round passed (${rounds.length})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error.message); process.exitCode = 1; });
