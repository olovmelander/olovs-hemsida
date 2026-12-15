import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { journeysName, passedJourneys } from './release-journeys-evidence.mjs';

const tree = '1ed18d0dc021a8e9d8e396a7534fe3dc9597261a', base = 'd6097d859d7ff9029937a2dc492c4b28aec39245';
const name = journeysName(tree, base), repo = 1058022322;
const artifact = (run, extra = {}) => ({ name, expired: false, created_at: '2026-12-15T20:55:00Z',
  workflow_run: { id: run, repository_id: repo, head_repository_id: repo }, ...extra });
const pullRequestRun = { event: 'pull_request', path: '.github/workflows/cloudflare.yml', repository: { id: repo }, html_url: 'https://github.com/x/y/actions/runs/7' };

describe('the release journeys a pull request passed on the files main deploys', () => {
  it('are named for the tested tree and the commit the courses were chosen against, in full', () => {
    expect(name).toBe(`release-journeys-${tree}-${base}`);
    expect(() => journeysName(tree.slice(0, 8), base)).toThrow(/full tree/);
  });

  it('skip main\'s journeys only when a pull request run of this workflow, in this repository, kept them', () => {
    expect(passedJourneys({ name, artifacts: [artifact(7)], runOf: () => pullRequestRun })).toMatchObject({ run: 7 });
    expect(passedJourneys({ name, artifacts: [], runOf: () => pullRequestRun }).run).toBeNull();
    expect(passedJourneys({ name, artifacts: [artifact(7, { expired: true })], runOf: () => pullRequestRun }).run).toBeNull();
    expect(passedJourneys({ name, artifacts: [artifact(7, { name: journeysName(tree, tree) })], runOf: () => pullRequestRun }).run, 'another base').toBeNull();
    const fork = artifact(7); fork.workflow_run.head_repository_id = 99;
    expect(passedJourneys({ name, artifacts: [fork], runOf: () => pullRequestRun }).run, 'a fork\'s run').toBeNull();
    for (const run of [{ ...pullRequestRun, event: 'push' }, { ...pullRequestRun, path: '.github/workflows/other.yml' }, null])
      expect(passedJourneys({ name, artifacts: [artifact(7)], runOf: () => run }).run).toBeNull();
    const runs = { 7: { ...pullRequestRun, event: 'push' }, 8: pullRequestRun };
    expect(passedJourneys({ name, artifacts: [artifact(7), artifact(8, { created_at: '2026-12-14T00:00:00Z' })], runOf: id => runs[id] }).run, 'the next one kept').toBe(8);
  });

  it('are kept by a pull request after its journeys pass, looked for on main, and never stop the checks on the live site', () => {
    const flow = readFileSync(new URL('../.github/workflows/cloudflare.yml', import.meta.url), 'utf8');
    const steps = flow.split(/\n(?=      - )/);
    const step = title => steps.find(s => s.includes(`name: ${title}`)) ?? '';
    const at = title => steps.indexOf(step(title));
    expect(flow).toMatch(/permissions:\n  contents: read\n(?:  #.*\n)?  actions: read\n/);
    expect(step('Choose the courses this change touches')).toContain('bash tools/field-course-selection.sh');
    const find = step('Find the pull request\'s passed journeys on these exact files');
    expect(find).toContain("if: github.event_name != 'pull_request'");
    expect(find).toContain('release-journeys-evidence.mjs --find "release-journeys-${{ steps.change.outputs.tree }}-${{ steps.change.outputs.base }}"');
    expect(step('Test real browser journeys against local D1 and the release assets')).toContain("if: steps.passed.outputs.run == ''");
    const keep = step('Keep the passed journeys for the merge');
    expect(keep).toContain("if: github.event_name == 'pull_request'");
    expect(keep).toContain('name: release-journeys-${{ steps.change.outputs.tree }}-${{ steps.change.outputs.base }}');
    expect(at('Choose the courses this change touches')).toBeLessThan(at('Find the pull request\'s passed journeys on these exact files'));
    expect(at('Find the pull request\'s passed journeys on these exact files')).toBeLessThan(at('Test real browser journeys against local D1 and the release assets'));
    expect(at('Test real browser journeys against local D1 and the release assets')).toBeLessThan(at('Keep the passed journeys for the merge'));
    const live = step('Check changed courses on the deployed Worker');
    expect(live).toContain("if: github.event_name != 'pull_request'");
    expect(live).not.toContain('steps.passed');
    expect(live).toContain('$RUNNER_TEMP/field-courses.json');
  });
});
