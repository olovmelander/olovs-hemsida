import { describe, expect, it } from 'vitest';
import worker from '../apps/worker/src/index.mjs';
import { deployedCourseBase, unmarkedReleaseBase } from './deployed-course-base.mjs';

const publicHealth = { ok: true, devAuth: false };
const earlierDeployment = '2e62bce419487f2b2afa541a699066fdaaa6b024';

describe('the course comparison before Worker publication', () => {
  it('reads the bound revision from the uncached public Worker health response', async () => {
    const response = await worker.request('https://banvy.olovmelander.workers.dev/api/health', {}, {
      COURSE_RELEASE_SHA: earlierDeployment,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(deployedCourseBase(await response.json())).toBe(earlierDeployment);
  });

  it('uses the deployed revision, including after a rollback', () => {
    expect(deployedCourseBase({ ...publicHealth, courseReleaseSha: earlierDeployment })).toBe(earlierDeployment);
    expect(deployedCourseBase({ ...publicHealth, courseReleaseSha: unmarkedReleaseBase })).toBe(unmarkedReleaseBase);
  });

  it('compares an unmarked legacy Worker from its verified December deployment', () => {
    expect(deployedCourseBase(publicHealth)).toBe('949a9d64f6fee2e36e3f951163ff9efc0d1975b8');
  });

  it('rejects unsuccessful health, local development and a broken marker', () => {
    for (const health of [
      null, { ok: false, devAuth: false }, { ok: true }, { ok: true, devAuth: true },
      ...[null, '', 'HEAD^', '1af5db18', '0'.repeat(40)].map(courseReleaseSha => ({ ...publicHealth, courseReleaseSha })),
    ]) expect(() => deployedCourseBase(health)).toThrow();
  });
});
