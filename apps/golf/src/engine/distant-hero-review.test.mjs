import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { distantHeroReviewPixels, nearTreeShares, standFillBands, treeBandZone } from './distant-hero-review.mjs';
import { preparedTintAllowed } from './prepared-ground-tint.mjs';
import { preparedWaterAllowed } from './prepared-water.mjs';
import { preparedVistaAllowed } from './prepared-vista.mjs';
import { preparedScatterAllowed } from './prepared-scatter.mjs';
import { createTreeReplay } from '../../../../tools/tree-update-replay.mjs';

const { createReplay, stepReplay, treeFunctions } = createTreeReplay(THREE);
const MAIN = readFileSync(new URL('../main.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const source = treeFunctions(MAIN);
function fixture(threshold, detailHeight, coordinateSystem) {
  const mats = Array.from({ length: 4 }, () => new THREE.Matrix4().elements).flat();
  const input = { config: { fadeS: .3, cellMode: false, nominalHeight: 12, heroPx: 64, switchPx: 24,
    impostorPx: 8, hysteresis: .1, lodMode: 'zone', zoneTiers: [1, 1, 4, 4], distantHeroPx: threshold,
    dwell: 6, floors: [1, 1], floorReach: [500, 900], force: 0 }, detailHeight,
    cells: [{ min: [-10, 0, -10], max: [10, 24, 10], lists: [[0, 1, 2, 3]] }],
    mats: [mats], imp: [[0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1]],
    tint: [Array(16).fill(1)], tiers: [{ n: 4, treeH: [24, 24, 24, 24], treeCY: [12, 12, 12, 12], zone: [1, 2, 3, 0] }] };
  const replay = createReplay(input, source, coordinateSystem);
  let time = 0;
  const step = (px, count = 1, settings) => {
    for (let i = 0; i < count; i++) {
      time += 1 / 60;
      const z = 24 * detailHeight / (2 * Math.tan(48 * Math.PI / 360) * px);
      stepReplay(replay, { position: [0, 12, z], target: [0, 12, 0], time, settings });
      expect(replay.audit().ok).toBe(true);
      expect(replay.lod.tiers[0].t[2].count + replay.lod.tiers[0].t[3].count).toBe(0);
    }
    return Array.from(replay.lod.tiers[0].tierOf);
  };
  return { replay, step };
}

describe('distant Hero policy', () => {
  it('defaults ordinary course URLs to the measured 48 px policy', () => {
    for (const search of ['', '?bana=puttom&q=hi', '?bana=veckefjarden&q=lo&gl=1'])
      expect(distantHeroReviewPixels(search)).toBe(48);
  });
  it('retains the geographic opt-out and measured review overrides', () => {
    for (const search of ['?distanthero=0', '?distanthero=', '?distanthero=33', '?distanthero=NaN'])
      expect(distantHeroReviewPixels(search)).toBe(0);
    expect(distantHeroReviewPixels('?distanthero=1')).toBe(24);
    expect(distantHeroReviewPixels('?distanthero=24')).toBe(24);
    expect(distantHeroReviewPixels('?distanthero=16')).toBe(16);
    expect(distantHeroReviewPixels('?distanthero=32')).toBe(32);
    expect(distantHeroReviewPixels('?distanthero=48')).toBe(48);
  });
  it('keeps the independent prepared startup paths eligible during review', () => {
    for (const allowed of [preparedTintAllowed, preparedWaterAllowed, preparedVistaAllowed, preparedScatterAllowed]) {
      for (const value of ['0', '16', '24', '32', '48']) expect(allowed(`?bana=puttom&distanthero=${value}`)).toBe(true);
      for (const key of ['neartree', 'crownsun']) expect(allowed(`?bana=puttom&${key}=0`)).toBe(true);
      expect(allowed('?bana=tjusta&fillbands=before')).toBe(true);
    }
  });
  it('draws a wood\'s fill as the band\'s model inside the corridor, and every other tree by its place', () => {
    expect(standFillBands('?bana=tjusta')).toBe(true);
    expect(standFillBands('?bana=tjusta&fillbands=before')).toBe(false);
    /* a reviewed stand's representative: the corridor's becomes the band's, the others stay */
    expect([0, 1, 2, 3].map(zone => treeBandZone(zone, true, true))).toEqual([0, 2, 2, 3]);
    /* a measured tree, an older stand's tree, and the before */
    expect([0, 1, 2, 3].map(zone => treeBandZone(zone, false, true))).toEqual([0, 1, 2, 3]);
    expect([0, 1, 2, 3].map(zone => treeBandZone(zone, true, false))).toEqual([0, 1, 2, 3]);
    /* the renderer asks it for every tree, from the planner's own mark, and only where the bands are drawn */
    expect(MAIN).toContain('zone[j] = treeBandZone(courseZone(pos.x, pos.z), F[k] === 1, STAND_FILL_BANDS);');
    expect(MAIN).toContain('treeFill[t.species].push(t.canopyFill ? 1 : 0);');
    expect(MAIN).toContain('const STAND_FILL_BANDS = TREE_BANDS && standFillBands(location.search);');
  });
  /* WHAT STANDS NEAR THE EYE IS A MODEL (nearTreeShares): place sets the least a tree is drawn with, and nearness
     raises it -- beyond the corridor to the Full model once the tree is taller than its impostor's picture, anywhere
     to Hero once it fills the view -- with the pixel rule's hysteresis and dwell. Four trees in one cell, one in
     each zone (corridor, band, outer, off the map). The thresholds are shares of the view's height, so the steps
     below are heights as a 1080p screen would show them, and a 4K screen switches at the same distances. */
  const near = (config, detailHeight = 1080, backend = THREE.WebGPUCoordinateSystem) => {
    const mats = Array.from({ length: 4 }, () => new THREE.Matrix4().elements).flat();
    const input = { config: { fadeS: .3, cellMode: false, nominalHeight: 12, heroPx: 64, switchPx: 24,
      impostorPx: 8, hysteresis: .1, lodMode: 'zone', zoneTiers: [1, 2, 4, 4], distantHeroPx: 48,
      nearFull: 140 / 1080, nearHero: 420 / 1080, dwell: 6, floors: [1, 2], floorReach: [500, 900], force: 0, ...config }, detailHeight,
      cells: [{ min: [-10, 0, -10], max: [10, 24, 10], x0: -10, x1: 10, y0: 0, y1: 24, z0: -10, z1: 10, lists: [[0, 1, 2, 3]] }],
      mats: [mats], imp: [[0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1]],
      tint: [Array(16).fill(1)], tiers: [{ n: 4, treeH: [24, 24, 24, 24], treeCY: [12, 12, 12, 12], zone: [1, 2, 3, 0] }] };
    const replay = createReplay(input, source, backend);
    let time = 0;
    const step = (px, count = 1) => {
      for (let i = 0; i < count; i++) {
        time += 1 / 60;
        stepReplay(replay, { position: [0, 12, 24 * 1080 / (2 * Math.tan(48 * Math.PI / 360) * px)], target: [0, 12, 0], time });
        expect(replay.audit().ok).toBe(true);
        expect(replay.lod.tiers[0].t[3].count).toBe(0);
      }
      return Array.from(replay.lod.tiers[0].tierOf);
    };
    return { replay, step };
  };
  it('reads the near-tree thresholds, their before switch and the geographic opt-out', () => {
    expect(nearTreeShares('')).toEqual({ full: 0.13, hero: 0.39 });
    expect(nearTreeShares('?bana=angso&q=lo')).toEqual({ full: 0.13, hero: 0.39 });
    expect(nearTreeShares('?neartree=0')).toEqual({ full: 0, hero: 0 });
    expect(nearTreeShares('?distanthero=0')).toEqual({ full: 0, hero: 0 });
    /* 140 px and two fifths of the view on a 1080p screen */
    expect(Math.round(nearTreeShares('').full * 1080)).toBe(140);
    expect(Math.round(nearTreeShares('').hero * 1080)).toBe(421);
  });
  for (const backend of [THREE.WebGLCoordinateSystem, THREE.WebGPUCoordinateSystem]) for (const height of [1080, 2160]) {
    it(`draws what stands near the eye as a model, whatever its place (${backend}, ${height})`, () => {
      const { replay, step } = near({}, height, backend);
      /* from where a hole is seen, place alone decides */
      expect(step(100, 30)).toEqual([1, 2, 4, 4]);
      /* inside the band above the threshold nothing moves; past it, after the dwell, the outer trees are models */
      expect(step(150, 30)).toEqual([1, 2, 4, 4]);
      expect(step(160, 5)).toEqual([1, 2, 4, 4]);
      expect(step(160)).toEqual([1, 2, 2, 2]);
      expect(Array.from(replay.lod.tiers[0].outTier)).toEqual([0, 0, 4, 4]);
      /* and stay models until they are 10% under it */
      expect(step(130, 30)).toEqual([1, 2, 2, 2]);
      expect(step(120, 5)).toEqual([1, 2, 2, 2]);
      expect(step(120)).toEqual([1, 2, 4, 4]);
      /* a tree that fills the view is Hero: the band's from Full, an outer one straight from its impostor */
      expect(step(440, 30)).toEqual([1, 2, 2, 2]);
      expect(step(470, 6)).toEqual([1, 1, 1, 1]);
      expect(step(400, 30)).toEqual([1, 1, 1, 1]);
      expect(step(300, 6)).toEqual([1, 2, 2, 2]);
      expect(step(100, 6)).toEqual([1, 2, 4, 4]);
      /* a tree that comes into view near the eye is a model at once, at the threshold itself */
      const fresh = near({}, height, backend);
      expect(fresh.step(145)).toEqual([1, 2, 2, 2]);
      expect(near({}, height, backend).step(430)).toEqual([1, 1, 1, 1]);
    });
  }
  it('keeps place alone with the near rule off, with the geographic opt-out, and under a forced tier', () => {
    for (const config of [{ nearFull: 0, nearHero: 0 }, { distantHeroPx: 0 }]) {
      const { step } = near(config);
      for (const px of [160, 470, 900]) expect(step(px, 12)).toEqual([1, 2, 4, 4]);
    }
    expect(near({ force: 4 }).step(900, 12)).toEqual([4, 4, 4, 4]);
  });
  it('raises a near tree to the one model low quality draws', () => {
    const { replay, step } = near({ zoneTiers: [1, 1, 4, 4] });
    expect(step(100, 12)).toEqual([1, 1, 4, 4]);
    expect(step(160, 6)).toEqual([1, 1, 1, 1]);
    expect(replay.lod.tiers[0].t[2].count).toBe(0);
    expect(step(120, 6)).toEqual([1, 1, 4, 4]);
  });
  for (const backend of [THREE.WebGLCoordinateSystem, THREE.WebGPUCoordinateSystem]) for (const height of [450, 1080]) {
    it(`keeps explicit opt-out geographic detail at every distance (${backend}, ${height})`, () => {
      const { step } = fixture(distantHeroReviewPixels('?distanthero=0'), height, backend);
      for (const px of [40, 20, 8, 50]) expect(step(px, 30)).toEqual([1, 1, 4, 4]);
    });
    for (const threshold of [16, distantHeroReviewPixels('')]) {
      it(`retains near Hero, outer impostors, hysteresis, dwell and fades (${backend}, ${height}, ${threshold})`, () => {
        const { replay, step } = fixture(threshold, height, backend);
        expect(step(threshold * 1.3)).toEqual([1, 1, 4, 4]);
        expect(step(threshold * .95, 10)).toEqual([1, 1, 4, 4]);
        expect(step(threshold * .89, 5)).toEqual([1, 1, 4, 4]);
        expect(step(threshold * .89)).toEqual([4, 4, 4, 4]);
        expect(Array.from(replay.lod.tiers[0].outTier)).toEqual([1, 1, 0, 0]);
        expect(step(threshold * 1.05, 30)).toEqual([4, 4, 4, 4]);
        expect(Array.from(replay.lod.tiers[0].outTier)).toEqual([0, 0, 0, 0]);
        expect(step(threshold * 1.11, 5)).toEqual([4, 4, 4, 4]);
        expect(step(threshold * 1.11)).toEqual([1, 1, 4, 4]);
        expect(step(threshold * 1.11, 30)).toEqual([1, 1, 4, 4]);
        expect(Array.from(replay.lod.tiers[0].outTier)).toEqual([0, 0, 0, 0]);
        expect(replay.lod.stats.switches).toBe(4);
        expect(step(threshold * .5, 1, { force: 1 })).toEqual([1, 1, 1, 1]);
      });
    }
  }
});
