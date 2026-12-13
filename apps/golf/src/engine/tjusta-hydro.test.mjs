import fs from 'node:fs';
import { deflateSync } from 'node:zlib';
import { applyVistaCover } from '../../../../tools/apply-vista-cover.mjs';
import { describe, expect, it } from 'vitest';
import { makeLocalProjector } from '../../../../packages/course-geo/mapping/compile-grid-course.mjs';
import { applyReviewedStreams } from '../../../../packages/course-geo/mapping/reviewed-streams.mjs';
import { buildStreamWater, readSurveyedChannel } from './stream-water.mjs';
import { atSurveyedWaterLevel, visitSurveyedWater } from './surveyed-vista-water.mjs';

const read = p => JSON.parse(fs.readFileSync(new URL('../../../../tjustabuild/' + p, import.meta.url)));
const local = makeLocalProjector(read('mapping/course-input.json').frame);
const reviews = read('mapping/reviewed-stream-banks.geojson').features;
const wayIds = new Set(reviews.map(r => r.properties.sourceWayId));
const ways = read('mapping/context.geojson').features.filter(f => wayIds.has(f.id))
  .map(f => ({ id: f.id, kind: f.properties.tags.waterway, w: 1, line: f.geometry.coordinates.map(local) }));
const streams = applyReviewedStreams(ways, reviews, local);
const observed = streams.find(s => s.id === 'wet-reach-12-13');

describe('observed stream reaches', () => {
  it('keeps the grassed and vegetated eighth crossing out of the water mesh and retains the downstream reach', () => {
    const source = 'w293867826';
    const reaches = streams.filter(stream => stream.sourceWayId === source);
    const [upstream, path, bed, downstream] = reaches;
    expect(upstream.id).toBe(source);
    expect(path.waterSurfaceStatus).toBe('no-distinct-open-water');
    expect(bed.waterSurfaceStatus).toBe('vegetated-channel');
    expect(bed.reviewedBanks).toHaveLength(17);
    expect(buildStreamWater([path, bed], () => 10).runs).toBe(0);
    const ring = [...bed.reviewedBanks.map(pair => pair[0]), ...bed.reviewedBanks.map(pair => pair[1]).reverse()];
    expect(read('course-model.json').vegetation.wetland).toContainEqual(ring);
    expect(reaches.slice(4).map(s => s.id)).toEqual(['fifteenth-west-bank', 'fifteenth-west-grassed-tip']);
    expect(reaches.at(-1).line.at(-1)).toEqual(ways.find(stream => stream.id === source).line.at(-1));
    expect(downstream.id).toBe('w293867826-from-142');
    expect(downstream.w).toBe(1);
  });
  it('draws the exposed southern core separately from the farm crossing and the bed seen behind hole 2', () => {
    const source = 'w33918522';
    const old = ways.find(stream => stream.id === source);
    expect(old.w).toBe(1);
    const reaches = streams.filter(stream => stream.sourceWayId === source);
    expect(reaches.map(stream => stream.id)).toEqual([
      source, 'northern-field-crossing', 'northern-field-channel', 'northern-field-exposed-core', 'northern-field-road-verge',
    ]);
    const [upstream, crossing, bed, core, road] = reaches;
    expect(upstream.line[0]).toEqual(old.line[0]);
    expect(upstream.w).toBe(old.w);
    expect(crossing.waterSurfaceStatus).toBe('no-distinct-open-water');
    expect(road.waterSurfaceStatus).toBe('no-distinct-open-water');
    expect(bed.waterSurfaceStatus).toBe('vegetated-channel');
    expect(bed.reviewedBanks).toHaveLength(305);
    const wetland = [...bed.reviewedBanks.map(pair => pair[0]), ...bed.reviewedBanks.map(pair => pair[1]).reverse()];
    expect(read('course-model.json').vegetation.wetland).toContainEqual(wetland);
    expect(buildStreamWater([crossing, bed, road], () => 10).positions).toHaveLength(0);
    expect(core.observation.type).toBe('observed-open-water');
    expect(core.reviewedBanks).toHaveLength(91);
    const water = buildStreamWater([core], () => 10);
    expect(water.runs).toBe(1);
    expect(water.positions.length / 3).toBe(273);
    expect(water.metres).toBeCloseTo(180.08, 1);
  });
  it('rejects the original folded H5 banks and keeps the photographed bend between its two neighbours', () => {
    const records = structuredClone(reviews);
    const pairs = records.find(f => f.id === 'fifth-approach-channel').geometry.coordinates;
    expect(pairs.slice(3, 9)).toEqual([
      [[669506.78, 6611188.64], [669505.33, 6611190.07]],
      [[669508.77, 6611190.5], [669505.58, 6611190.5]],
      [[669508.81, 6611191.7], [669506.24, 6611191.7]],
      [[669509.93, 6611192.9], [669506.86, 6611192.9]],
      [[669510.06, 6611194.1], [669507.22, 6611194.1]],
      [[669510.23, 6611195.38], [669507.48, 6611195.3]],
    ]);
    pairs.splice(4, 4,
      [[669508.16, 6611190.09], [669506.26, 6611191.95]],
      [[669509.39, 6611191.41], [669507.18, 6611193.25]],
      [[669510.07, 6611192.08], [669507.25, 6611192.89]],
      [[669509.92, 6611193.37], [669506.99, 6611193.28]]);
    expect(() => applyReviewedStreams(ways, records, local)).toThrow(/Crossed reviewed banks in fifth-approach-channel/);
    expect(observed.reviewedBanks).toHaveLength(344);
  });
  it('keeps the photographed beds on five and the range as damp ground, and the head by the third tee dry', () => {
    const model = read('course-model.json');
    for (const [id, sections] of [['fifth-approach-channel', 49], ['range-boundary-channel', 143]]) {
      const channel = streams.find(s => s.id === id);
      expect(channel.reviewedBanks, id).toHaveLength(sections);
      expect(channel.waterSurfaceStatus).toBe('vegetated-channel');
      const ring = [...channel.reviewedBanks.map(pair => pair[0]), ...channel.reviewedBanks.map(pair => pair[1]).reverse()];
      expect(model.vegetation.wetland).toContainEqual(ring);
      expect(buildStreamWater([channel], () => 10).runs, id).toBe(0);
    }
    const boundary = streams.filter(s => s.sourceWayId === 'w49482240');
    expect(boundary.map(s => s.id)).toEqual(['tee-three-boundary']);
    expect(buildStreamWater(boundary, () => 10).runs).toBe(0);
    expect(streams.find(s => s.id === 'fifth-northern-crossing').contextOnly).toBe(true);
  });
  it('retains the rest of each source way and preserves the mapped bridge side of the seventh', () => {
    expect(streams.filter(s => s.sourceWayId === 'w34627498')).toHaveLength(3);
    const seventh = streams.filter(s => s.sourceWayId === 'w293867846');
    expect(seventh[0].contextOnly).toBe(true);
    expect(seventh.map(s => s.id)).toEqual([
      'dry-crossing-15', 'fifteenth-east-grassed-lip', 'fifteenth-east-bank', 'w293867846-from-31.2',
    ]);
    expect(seventh.at(-1).contextOnly).toBeFalsy();
    expect(seventh.at(-1).line.at(-1)).toEqual(ways.find(w => w.id === 'w293867846').line.at(-1));
    expect(streams.find(s => s.sourceWayId === 'w293875994-1').waterSurfaceStatus).toBe('no-distinct-open-water');
    const changed = structuredClone(ways);
    changed.find(s => s.id === 'w34627498').line[0][0] += .2;
    expect(() => applyReviewedStreams(changed, reviews, local)).toThrow(/stale/);
  });
  it('places every strip edge on the observed bank and keeps excluded water and missing ground dry', () => {
    const mesh = buildStreamWater([observed], () => 10);
    expect(mesh.runs).toBe(1);
    expect(mesh.metres).toBeGreaterThan(680);
    for (let k = 0; k < observed.reviewedBanks.length; k++) {
      const [a, b] = observed.reviewedBanks[k], i = 9 * k;
      expect([mesh.positions[i], mesh.positions[i + 2], mesh.positions[i + 6], mesh.positions[i + 8]])
        .toEqual([a[0], a[1], b[0], b[1]].map(v => expect.closeTo(v, 3)));
    }
    const pairs = observed.reviewedBanks.slice(0, 3);
    expect(readSurveyedChannel(pairs, () => NaN).every(s => !s.wet)).toBe(true);
    expect(readSurveyedChannel(pairs, () => 10, {}, () => true).every(s => !s.wet)).toBe(true);
  });
});

describe('surveyed vista lakes', () => {
  it('retains the official levels and all seven islands outside the played core', () => {
    const bodies = read('surroundings.json').water;
    expect(bodies.map(w => [w.surveyedBreak.sourceItem, w.surveyedBreak.sourceFid, w.level, w.innerRings.length]))
      .toEqual([['660_66', 32, 2.52, 5], ['661_66', 116, 24.08, 2]]);
    for (const body of bodies) {
      expect(body.ring.every(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) > 2048)).toBe(true);
      expect(body.surveyedBreak.sha256).toMatch(/^[a-f0-9]{64}$/);
    }
  });
  it('visits just the signed footprint, excludes islands, and conditions wet cells on their level', () => {
    const grid = { x0: 0, z0: 0, width: 7, height: 7, spacing: 1 };
    const f = { level: 2, ring: [[1, 1], [6, 1], [6, 6], [1, 6]],
      innerRings: [[[2, 2], [4, 2], [4, 4], [2, 4]]] };
    const cells = new Map();
    visitSurveyedWater(f, grid, (i, wet) => cells.set(i, wet));
    expect(cells.size).toBe(0);
    visitSurveyedWater({ ...f, surveyedBreak: { sourceFid: 3 } }, grid, (i, wet) => cells.set(i, wet));
    expect(cells.size).toBe(25);
    expect([...cells.values()].filter(Boolean)).toHaveLength(21);
    expect(cells.get(2*7 + 2)).toBe(false);
    expect(atSurveyedWaterLevel(2.49, 2)).toBe(true);
    expect(atSurveyedWaterLevel(2.51, 2)).toBe(false);
    expect(atSurveyedWaterLevel(NaN, 2)).toBe(false);
  });
});

describe('surveyed dry shore land cover', () => {
  it('uses the pinned sheet footprint and preserves open and canopy subtypes', () => {
    const grid = { x0: 0, z0: 0, spacing: 10, width: 5, height: 2 };
    const cells = Uint8Array.from([1, 1, 4, 5, 6, 2, 1, 3, 5, 4]);
    const sheet = { x0: 10, z0: 0, cell: 10, nx: 3, nz: 2, enc: 'zlib+b64',
      b64: deflateSync(Buffer.from([3, 2, 3, 0, 6, 4])).toString('base64') };
    applyVistaCover(cells, grid, [sheet]);
    expect([...cells]).toEqual([1, 3, 4, 5, 6, 2, 1, 6, 4, 4]);
    expect(() => applyVistaCover(cells, grid, [{ ...sheet, nz: 3 }])).toThrow(/Truncated/);
  });
  it('covers the full displayed ground and identifies the two independent NMD sources', () => {
    const data = read('mapping/vista-landcover.json');
    expect(data.halfMetres).toBeGreaterThanOrEqual(8192);
    expect(data.sheets.map(s => s.name)).toEqual(['Fysingen', 'Halmsjön']);
    for (const sheet of data.sheets) expect(sheet.sha256).toMatch(/^[a-f0-9]{64}$/);
  });
});
