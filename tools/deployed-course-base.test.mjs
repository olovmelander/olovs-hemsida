import { readFileSync } from 'node:fs';
import { deployCloudflare } from './deploy-cloudflare.mjs';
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

  it('recovers the cumulative admission base only for the identified unbound deployment at full traffic', () => {
    const health = { ...publicHealth, courseReleaseSha: null };
    const version = { version_id: '5aec8c78-bb6e-4d5c-9dae-bc9b559153e4', percentage: 100 };
    const deployment = { id: '4db85d99-1c56-4eaf-b942-ab7d76c29462', versions: [version] };
    expect(deployedCourseBase(health, () => deployment)).toBe(unmarkedReleaseBase);
    for (const other of [null, { ...deployment, id: 'another-deployment' }, { ...deployment, versions: [] },
      { ...deployment, versions: [{ ...version, version_id: 'another-version' }] },
      { ...deployment, versions: [{ ...version, percentage: 50 }] },
      { ...deployment, versions: [version, version] }]) {
      expect(() => deployedCourseBase(health, () => other)).toThrow('Cannot identify');
    }
    const unavailable = () => { throw new Error('Cloudflare status unavailable'); };
    expect(() => deployedCourseBase(health, unavailable)).toThrow('status unavailable');
    expect(deployedCourseBase({ ...publicHealth, courseReleaseSha: earlierDeployment }, unavailable)).toBe(earlierDeployment);
  });

  it('rejects unsuccessful health, local development and a broken marker', () => {
    for (const health of [
      null, { ok: false, devAuth: false }, { ok: true }, { ok: true, devAuth: true },
      ...[null, '', 'HEAD^', '1af5db18', '0'.repeat(40)].map(courseReleaseSha => ({ ...publicHealth, courseReleaseSha })),
    ]) expect(() => deployedCourseBase(health)).toThrow();
  });
});

describe('manual production deployment', () => {
  it('sends both package commands through the admitted remote main workflow and waits for that exact run', () => {
    const scripts = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')).scripts;
    expect(scripts('../package.json')['deploy:cloudflare']).toBe('pnpm --filter @banvy/worker run deploy');
    expect(scripts('../apps/worker/package.json').deploy).toBe('node ../../tools/deploy-cloudflare.mjs');
    const flow = readFileSync(new URL('../.github/workflows/cloudflare.yml', import.meta.url), 'utf8');
    expect(flow).toContain("if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'");
    expect(flow).toContain('wrangler deploy --var "COURSE_RELEASE_SHA:$GITHUB_SHA"');
    const calls = [];
    deployCloudflare((command, args) => {
      expect(command).toBe('gh');
      calls.push(args);
      return JSON.stringify({ workflow_run_id: 47719436067 });
    });
    expect(calls[0]).toContain('repos/{owner}/{repo}/actions/workflows/cloudflare.yml/dispatches');
    expect(calls[0]).toContain('ref=main');
    expect(calls[1]).toEqual(['run', 'watch', '47719436067', '--exit-status']);
    expect(calls).toHaveLength(2);
  });

  it('propagates a rejected release and never watches an unrelated run', () => {
    expect(() => deployCloudflare(() => '{}')).toThrow('did not identify');
    expect(() => deployCloudflare((_, args) => {
      if (args[0] === 'run') throw new Error('release gate failed');
      return '{"workflow_run_id":47719436067}';
    })).toThrow('release gate failed');
  });
});
