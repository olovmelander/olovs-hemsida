import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { expect, it } from 'vitest';
import { woodlandTrees } from '../data/woodland-trees.mjs';
import * as before from '../data/woodland-before.mjs';
import { woodlandOptions } from './ghibli-trees.mjs';
import { preparedTintAllowed } from './prepared-ground-tint.mjs';
import { preparedWaterAllowed } from './prepared-water.mjs';
import { preparedVistaAllowed } from './prepared-vista.mjs';
import { preparedScatterAllowed } from './prepared-scatter.mjs';

const controls = { pineboughs: 'pineBoughs', birchveil: 'birchVeil', birchsprigs: 'birchSprigs', autumnstands: 'autumnStands' };
const original = '?' + Object.keys(controls).map(key => key + '=0').join('&');
const previous = woodlandTrees(false, woodlandOptions(original));
const current = woodlandTrees(false);

it('selects each study independently and keeps the prepared course on every comparison', () => {
  for (const [key, name] of Object.entries(controls)) {
    const query = '?' + key + '=0';
    const style = woodlandOptions(query);
    expect(style).toEqual({ ...woodlandOptions(), [name]: false });
    const { tiers, sprigs } = woodlandTrees(false, style);
    expect(tiers.tall).toBe(style.pineBoughs ? current.tiers.tall : before.pine);
    expect(tiers.björk).toBe(style.birchVeil ? current.tiers.björk : before.birch);
    expect(sprigs.björk).toBe(style.birchSprigs ? current.sprigs.björk : before.leaves);
  }
  for (const allowed of [preparedTintAllowed, preparedWaterAllowed, preparedVistaAllowed, preparedScatterAllowed])
    expect(allowed(original)).toBe(true);
  expect(woodlandOptions('?standtint=0').autumnStands).toBe(false);
});

it('retains the phone library, all seat measurements, coastal pine and companion species', () => {
  const phone = woodlandOptions('?q=hi&birchveil=1&autumnstands=1', true);
  expect(phone).toEqual({ pineBoughs: false, birchVeil: false, birchSprigs: false, autumnStands: false });
  expect(woodlandTrees(false, phone)).toEqual(previous);
  expect(previous.placementCrowns).toBe(current.placementCrowns);
  const coast = woodlandTrees(true);
  expect(coast.tiers.tall).toBe(woodlandTrees(true, phone).tiers.tall);
  expect(coast.tiers.tall).not.toBe(current.tiers.tall);
  expect(coast.sprigs.tall).toBe(woodlandTrees(true, phone).sprigs.tall);
  for (const key of ['gran', 'al', 'ek']) {
    expect(current.tiers[key]).toBe(previous.tiers[key]);
    expect(current.sprigs[key]).toBe(previous.sprigs[key]);
  }
});

it('ships the earlier meshes and leaf maps and keeps triangle counts by form and tier', () => {
  function verify({ file, sha256, bytes }) {
    const data = fs.readFileSync(new URL('../../public/models/trees/' + file, import.meta.url));
    expect(data.length).toBe(bytes);
    expect(createHash('sha256').update(data).digest('hex')).toBe(sha256);
  }
  for (const key of ['tall', 'björk']) {
    expect(current.tiers[key]).toHaveLength(previous.tiers[key].length);
    for (const [index, form] of previous.tiers[key].entries()) for (const tier of ['hero', 'full']) {
      verify(form[tier]);
      const mesh = current.tiers[key][index][tier];
      expect(mesh.tris).toBe(form[tier].tris);
      expect(mesh.file).not.toBe(form[tier].file);
    }
  }
  for (const key of ['atlas', 'normals', 'lowAtlas']) verify(before.leaves[key]);
});
