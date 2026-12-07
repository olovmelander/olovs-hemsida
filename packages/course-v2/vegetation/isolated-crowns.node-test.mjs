import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { measureIsolatedCrown, matchIsolatedCrowns, subtractIsolatedCrowns } from './isolated-crowns.mjs';

const survey = JSON.parse(fs.readFileSync('geo_data/course-v2/tjusta/acquisition/isolated-crown-survey.json'));
const rows = [
  { key: 'first', centroid: { easting: 669257.323, northing: 6611536.817 }, heightMetres: 15.154, radiusMetres: 4.146, representation: 'individual' },
  { key: 'second', centroid: { easting: 669271.551, northing: 6611545 }, heightMetres: 15.701, radiusMetres: 1.382, representation: 'stand' },
  { key: 'greenside', centroid: { easting: 669671, northing: 6611924 }, heightMetres: 5.705, radiusMetres: .564, representation: 'stand' },
].map(c => ({ ...c, campaignId: '21c038-66100_6675_25' }));

test('two separate dated crowns on hole one and the third green recover only the missing candidates', () => {
  const recovered = matchIsolatedCrowns(survey, 'tjusta', rows);
  assert.deepEqual([...recovered.keys()], ['second', 'greenside']);
  assert.equal(recovered.get('second').areaSquareMetres, 52.25);
  assert.ok(Math.abs(recovered.get('second').heightMetres - 15.697) < .001);
  assert.equal(recovered.get('greenside').areaSquareMetres, 8.5);
  assert(!recovered.get('second').contains(rows[0].centroid.easting, rows[0].centroid.northing));

  const raster = { width: 140, height: 100, originEasting: 669210, originNorthing: 6611570, sampleSpacingMetres: .5 };
  const make = () => ({ raster, individualExtents: new Int32Array(raster.width * raster.height).fill(-1) });
  const campaigns = [make(), make()];
  subtractIsolatedCrowns([...recovered.values()], campaigns);
  for (const { individualExtents } of campaigns) assert.equal(individualExtents.filter(n => n >= 0).length, 209);
  assert.deepEqual(matchIsolatedCrowns(null, 'bro-hof', []), new Map());
});

test('one candidate per crown, distinct dated photographs, correct height and semantic exclusions bind the recovery', () => {
  const first = survey.windows[0];
  const check = (windows, candidates) => matchIsolatedCrowns({ ...survey, windows }, 'tjusta', candidates);
  assert.throws(() => check([first], []), /found 0/);
  assert.throws(() => check([first], [rows[1], { ...rows[1], key: 'branch' }]), /found 2/);
  assert.throws(() => check([first, { ...first, id: 'again' }], rows), /same tree/);
  assert.throws(() => check([first], [{ ...rows[1], exclusionReason: 'fairway' }]), /excluded location/);
  assert.throws(() => check([first], [{ ...rows[1], heightMetres: 6 }]), /height differ/);
  assert.throws(() => check([{ ...first, photoEvidence: ['h01-2025','h01-2025'] }], rows), /dated imagery/);
  assert.throws(() => check([{ ...first, floatWindowSha256: '0'.repeat(64) }], rows), /digest/);
});

function plot(fn) {
  const width = 17, height = 17, bytes = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) bytes.writeFloatLE(fn(x - 8, y - 8), (y * width + x) * 4);
  return { id: 'canopy', west: 0, north: 17, width, height, spacing: 1, seed: { easting: 8.5, northing: 8.5 },
    heightsFloat32: bytes.toString('base64'), floatWindowSha256: createHash('sha256').update(bytes).digest('hex') };
}

test('connected crowns with separate upper lobes, neighbouring crowns, and unknown margins remain unresolved', () => {
  const touching = plot((x,y) => Math.abs(y) < 2 && Math.abs(x) <= 3 ? (Math.abs(x) >= 2 ? 11 : 4) : 0);
  assert.throws(() => measureIsolatedCrown(touching), /upper canopy/);
  const two = plot((x,y) => Math.abs(y) <= 1 && (Math.abs(x) <= 1 || x === 3) ? 10 : 0);
  assert.throws(() => measureIsolatedCrown(two), /another crown/);
  const gap = plot((x,y) => x >= 2 && x <= 3 && y === 0 ? NaN : Math.abs(x) <= 1 && Math.abs(y) <= 1 ? 10 : 0);
  assert.throws(() => measureIsolatedCrown(gap), /unmeasured gap/);
  const open = plot(() => 0);
  assert.throws(() => measureIsolatedCrown(open), /no measured canopy/);
});
