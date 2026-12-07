import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** GitHub checks the synthetic merge. Main can have advanced since the PR payload was created. */
export function comparisonBase(root, eventName, event) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  if (eventName === 'pull_request') {
    const parents = git('show', '-s', '--format=%P', 'HEAD').split(' ');
    if (parents.length !== 2 || parents[1] !== event.pull_request?.head?.sha) {
      throw new Error('Expected the checked-out two-parent PR merge with the event head as its second parent');
    }
    return parents[0];
  }
  const recorded = eventName === 'merge_group' ? event.merge_group?.base_sha : event.before;
  if (recorded && !/^0+$/.test(recorded)) {
    if (!/^[a-f0-9]{40}$/.test(recorded)) throw new Error('Expected a full comparison commit SHA');
    return recorded;
  }
  if (eventName === 'merge_group') throw new Error('Merge group has no comparison base');
  return git('rev-parse', '--verify', 'HEAD^1');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  console.log(comparisonBase(process.cwd(), process.env.GITHUB_EVENT_NAME, event));
}
