import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The admitted Worker passed its public asset smoke in run 47709015261.
// Releases before the revision binding are compared cumulatively from this verified deployment.
export const unmarkedReleaseBase = '949a9d64f6fee2e36e3f951163ff9efc0d1975b8';
const fullCommit = /^[0-9a-f]{40}$/;

// The manual upload after the last admitted release had no SHA binding. Identify it
// by Cloudflare's immutable deployment and version before using the earlier comparison base.
const unboundDeployment = '4db85d99-1c56-4eaf-b942-ab7d76c29462';
const unboundVersion = '5aec8c78-bb6e-4d5c-9dae-bc9b559153e4';

function currentDeployment() {
  const worker = new URL('../apps/worker/', import.meta.url);
  const wrangler = fileURLToPath(new URL('node_modules/wrangler/bin/wrangler.js', worker));
  const json = execFileSync(process.execPath, [wrangler, 'deployments', 'status', '--name', 'banvy', '--json'], {
    cwd: worker, encoding: 'utf8', timeout: 30000, windowsHide: true,
  });
  return JSON.parse(json);
}

export function deployedCourseBase(health, readDeployment) {
  if (health?.ok !== true || health.devAuth !== false)
    throw new Error('Production Worker health must be verified before course admission');
  if (!Object.hasOwn(health, 'courseReleaseSha')) return unmarkedReleaseBase;
  if (health.courseReleaseSha === null) {
    const deployment = readDeployment?.();
    const versions = deployment?.versions;
    if (deployment?.id === unboundDeployment && Array.isArray(versions) && versions.length === 1 &&
      versions[0]?.version_id === unboundVersion && versions[0].percentage === 100) return unmarkedReleaseBase;
    throw new Error('Cannot identify the unbound production Worker as the verified Cloudflare deployment');
  }
  if (typeof health.courseReleaseSha !== 'string' || !fullCommit.test(health.courseReleaseSha) || /^0+$/.test(health.courseReleaseSha))
    throw new Error('The live Worker returned an invalid course release commit');
  return health.courseReleaseSha;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const response = await fetch('https://banvy.olovmelander.workers.dev/api/health', {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Unable to verify live Worker health: HTTP ' + response.status);
  const health = await response.json();
  const commit = deployedCourseBase(health, currentDeployment);
  if (health.courseReleaseSha === null)
    console.error(`Verified unbound Cloudflare deployment ${unboundDeployment}. Checking every change since admitted release ${commit}.`);
  else if (!Object.hasOwn(health, 'courseReleaseSha')) console.error('Unmarked Worker; using the last verified legacy course release.');
  console.log(commit);
}
