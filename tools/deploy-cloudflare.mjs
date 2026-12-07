import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Dispatch the existing release on remote main and propagate its final exit status.
export function deployCloudflare(run = execFileSync) {
  const response = run('gh', [
    'api', '--method', 'POST', 'repos/{owner}/{repo}/actions/workflows/cloudflare.yml/dispatches',
    '-H', 'X-GitHub-Api-Version: 2026-03-10', '-f', 'ref=main',
  ], { encoding: 'utf8' });
  const { workflow_run_id: id } = JSON.parse(response);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('GitHub did not identify the dispatched release run');
  run('gh', ['run', 'watch', String(id), '--exit-status'], { stdio: 'inherit' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    deployCloudflare();
  } catch (error) {
    console.error(error.message);
    process.exitCode = error.status || 1;
  }
}
