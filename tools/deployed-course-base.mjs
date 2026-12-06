import { pathToFileURL } from 'node:url';

// The admitted Worker passed its public asset smoke in run 47709015261.
// Releases before the revision binding are compared cumulatively from this verified deployment.
export const unmarkedReleaseBase = '949a9d64f6fee2e36e3f951163ff9efc0d1975b8';
const fullCommit = /^[0-9a-f]{40}$/;

export function deployedCourseBase(health) {
  if (health?.ok !== true || health.devAuth !== false)
    throw new Error('Production Worker health must be verified before course admission');
  if (!Object.hasOwn(health, 'courseReleaseSha')) return unmarkedReleaseBase;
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
  const commit = deployedCourseBase(health);
  if (!Object.hasOwn(health, 'courseReleaseSha')) console.error('Unmarked Worker; using the last verified legacy course release.');
  console.log(commit);
}
