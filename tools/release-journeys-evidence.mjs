/* Whether a pull request's run already played the release journeys on the files main is about to deploy
   (cloudflare.yml). The journeys are 40-55 minutes of browser tests on GitHub's software renderer, and a merge
   that changes no file after its pull request's run played them twice on the same files (15 December 2026: the
   pull request's run for Veckefjärden tested tree 1ed18d0d, and so did the deploy of its merge, b4469007).

   A pull request's run that passed them keeps a small artifact named for what decided them: the tree of the merge
   it tested and the commit its changed courses were chosen against (`journeysName`). Main's run looks the name up
   (`--find NAME`) and skips the journeys when a pull request's run of this workflow, in this repository, kept it.
   The same tree is the same build and the same journeys, and the same base is the same courses played in full. If
   main moved after that run, or the courses were chosen against another commit, the name differs and the journeys
   run. The checks of the changed courses on the live site after the deploy always run. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKFLOW = '.github/workflows/cloudflare.yml';
const SHA = /^[0-9a-f]{40}$/;

/** The artifact's name for a tested tree and the commit its courses were chosen against. */
export function journeysName(tree, base) {
  if (!SHA.test(tree) || !SHA.test(base)) throw Error(`journeysName: a full tree and base commit, not ${tree} and ${base}`);
  return `release-journeys-${tree}-${base}`;
}

/** The pull request run whose kept artifact proves the journeys passed, or null and why not. */
export function passedJourneys({ name, artifacts, runOf }) {
  const kept = artifacts.filter(a => a.name === name && !a.expired);
  if (!kept.length) return { run: null, why: 'no pull request run kept passed journeys for these files and this base' };
  for (const artifact of kept.toSorted((a, b) => String(b.created_at).localeCompare(String(a.created_at)))) {
    const { id, repository_id: repo, head_repository_id: head } = artifact.workflow_run ?? {};
    if (!id || repo !== head) continue; // a fork's run uploads artifacts too, from a workflow it may have changed
    const run = runOf(id);
    if (run?.event === 'pull_request' && run.path === WORKFLOW && run.repository?.id === repo) return { run: id, url: run.html_url, why: null };
  }
  return { run: null, why: 'the artifacts of this name were not kept by a pull request run of cloudflare.yml in this repository' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--find'), name = process.argv[at + 1];
  if (at < 0 || !/^release-journeys-[0-9a-f]{40}-[0-9a-f]{40}$/.test(name ?? '')) throw Error('usage: release-journeys-evidence.mjs --find release-journeys-<tree>-<base>');
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw Error('release-journeys-evidence.mjs runs in GitHub Actions, with GITHUB_REPOSITORY and GH_TOKEN');
  const api = route => JSON.parse(execFileSync('gh', ['api', route], { encoding: 'utf8' }));
  let found;
  try {
    const { artifacts } = api(`repos/${repo}/actions/artifacts?name=${name}&per_page=100`);
    found = passedJourneys({ name, artifacts, runOf: id => api(`repos/${repo}/actions/runs/${id}`) });
  } catch (error) {
    found = { run: null, why: `the lookup failed (${error.message.split('\n')[0]}), so the journeys run` };
  }
  if (found.run) {
    console.log(`The pull request's run ${found.url} passed the release journeys on these exact files: they are not played again.`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `run=${found.run}\n`);
  } else {
    console.log(`The release journeys run: ${found.why}.`);
  }
}
