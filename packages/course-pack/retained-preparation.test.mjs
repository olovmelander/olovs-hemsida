import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { courseSourceRevisions } from '../../tools/course-source-revision.mjs';
import { retainedPreparation } from './retained-preparation.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = file => JSON.parse(readFileSync(new URL('../../apps/golf/public/' + file, import.meta.url)));
const player = read('courses/index.json').courses;
const graph = read('courses/v2-index.json').courses;

it('preserves both Bro Hof routes on a label edit and drops every obsolete product on a ground-only rebuild', async () => {
  for (const slug of ['bro-hof-stadium', 'bro-hof-castle']) {
    const meta = player.find(c => c.slug === slug);
    const ground = read(graph.find(c => c.slug === slug).manifest.url).groundManifest.sha256;
    const revision = courseSourceRevisions(root, [slug])[slug];
    const expected = Object.fromEntries(Object.entries(meta).filter(([key]) => key.startsWith('prepared')));
    expect(Object.keys(expected).length).toBeGreaterThanOrEqual(4);
    expect(await retainedPreparation({ ...meta, title: 'Updated' }, meta, ground, revision)).toEqual(expected);
    expect(await retainedPreparation(meta, meta, 'f'.repeat(64), revision)).toEqual({});
  }
});
