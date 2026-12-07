import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { courseSourceRevisions } from '../../tools/course-source-revision.mjs';
import { groundTintIdentity } from '../../apps/golf/src/engine/prepared-ground-tint.mjs';
import { preparedScatterIdentity } from '../../apps/golf/src/engine/prepared-scatter.mjs';
import { preparedVistaIdentity } from '../../apps/golf/src/engine/prepared-vista.mjs';
import { preparedWaterIdentity } from '../../apps/golf/src/engine/prepared-water.mjs';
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
    const inputs = { meta, groundSha256: ground, revision };
    const expected = { preparedWater: { identity: await preparedWaterIdentity(inputs) }, preparedTint: {}, preparedVista: {}, preparedScatter: {} };
    for (const [quality, lowQuality] of [['hi', false], ['lo', true]]) {
      const variant = { ...inputs, lowQuality };
      expected.preparedTint['painted-' + quality] = { identity: await groundTintIdentity({ ...variant, painted: true }) };
      expected.preparedVista['vista-' + quality] = { identity: await preparedVistaIdentity(variant) };
      expected.preparedScatter['scatter-' + quality] = { identity: await preparedScatterIdentity(variant) };
    }
    expect(await retainedPreparation({ ...meta, title: 'Updated' }, expected, ground, revision)).toEqual(expected);
    expect(await retainedPreparation(meta, expected, 'f'.repeat(64), revision)).toEqual({});
    const changedCover = { ...meta, landcover: { sha256: '0'.repeat(64) } };
    expect(await retainedPreparation(changedCover, expected, ground, revision)).toEqual({ preparedWater: expected.preparedWater });
    const unsupported = { preparedWaterUnsupported: { identity: expected.preparedWater.identity, revision } };
    expect(await retainedPreparation(meta, unsupported, ground, revision)).toEqual(unsupported);
    expect(await retainedPreparation(meta, unsupported, ground, 'another-revision')).toEqual({});
  }
});
