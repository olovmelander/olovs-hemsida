import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parkingSurface } from './road-surface.mjs';
import { CAR_ROOFS, surveyedParkingSpots } from './surveyed-parking.mjs';
import { HOUSE_FLOATS, raiseParkedCars } from '../map/map-houses.mjs';

const main = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const start = main.indexOf('  const lots =', main.indexOf('const PARKING_RENDER_PROOFS'));
const source = main.slice(start, main.indexOf('  const posts = [];', start));
const ring = [[0, 0], [20, 0], [20, 20], [0, 20]];
const lots = [
  { id: 'paved', ring, surface: 'asphalt', prov: 'dated-orthophoto-trace' },
  { id: 'gravel', ring, surface: 'unpaved' },
  { id: 'authored', ring, surface: 'asphalt' },
];

function renderParking() {
  const stats = {}, proofs = [];
  const run = new Function('M', 'facilityArchitecture', 'stats', 'PARKING_RENDER_PROOFS', 'parkingSurface', source);
  run({ infra: { parking: lots } }, { replacedParkingIndices: new Set([2]) }, stats, proofs, parkingSurface);
  return { stats, proofs };
}

describe('v2 parking ownership', () => {
  it('uses only the dated vehicles in a surveyed lot in Detailed and in the map frame', () => {
    const observedCars = [
      { id: 'one', c: [5, 6], axisBearingDegrees: 0, roof: 'light' },
      { id: 'two', c: [12, 14], axisBearingDegrees: 90, roof: 'red' },
    ];
    const start = main.indexOf('  const posts = [];', main.indexOf('const PARKING_RENDER_PROOFS'));
    const loop = main.slice(start, main.indexOf('  if (posts.length)', start));
    const detailed = new Function('lots','carSpots','terrainH','surveyedParkingSpots',
      loop + ';return {carSpots, posts};')([{observedCars}], [], () => 3, surveyedParkingSpots);
    expect(detailed.posts).toHaveLength(0);
    expect(detailed.carSpots.map(({ id, x, z, roof }) => [id, x, z, roof]))
      .toEqual([['one',5,6,'light'],['two',12,14,'red']]);
    const map = surveyedParkingSpots({observedCars}, ([x,z]) => [-z,x]);
    expect(map.map(({id,c,roof}) => [id,c,roof])).toEqual([['one',[-6,5],'light'],['two',[-14,12],'red']]);
    expect(Math.sin(map[0].yaw)).toBeCloseTo(1);
    expect(Math.cos(map[1].yaw)).toBeCloseTo(1);
    const faces = raiseParkedCars(map, () => 3);
    const points = Array.from({length: faces.length / HOUSE_FLOATS}, (_, i) => faces.slice(i*HOUSE_FLOATS,(i+1)*HOUSE_FLOATS));
    expect(points).toHaveLength(120);
    expect(points.every(p => p[3] === 3 && p.every(Number.isFinite))).toBe(true);
    expect(points.some(p => p[5] > .99 && p[1] > 1.4 && Math.round(p[7] * 255) === (CAR_ROOFS.red >> 16))).toBe(true);
    expect(surveyedParkingSpots({})).toEqual([]);
  });
  it('keeps observed paving classifications on the terrain', () => {
    const result = renderParking();
    expect(result.proofs).toEqual(lots.slice(0, 2).map(lot => ({
      id: lot.id, surface: parkingSurface(lot), renderer: 'terrain',
    })));
  });

  it('retains authored replacements as the sole owner of their parking footprint', () => {
    const result = renderParking();
    expect(result.stats.sourceParkingBatchIndices).toEqual([0, 1]);
    expect(result.stats.sourceParkingBatchIds).toEqual(['paved', 'gravel']);
  });
});
