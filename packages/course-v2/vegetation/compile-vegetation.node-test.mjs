import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createSyntheticAssetGraph } from '../synthetic-fixture.mjs';
import { readChunk } from '../chunk-node.mjs';
import { STAND_ALLOMETRY_FEATURE, decodeStandField } from '../stand-field.mjs';
import { VERIFIED_STAND } from './reviewed-canopy.mjs';
import { validateObjectRegistry } from '../object-registry.mjs';
import { createRaster } from './canopy-fields.mjs';
import { createGroundSampler } from './ground-sampler.mjs';
import {
  candidateKey,
  clipRasterToExtent,
  compileVegetation,
  markRecordExtents,
  mergeCourseGeometries,
  provisionalZone,
  readActivePublishedGround,
  readRawRaster,
  writeCompilation,
} from './compile-vegetation.mjs';

test('active ground selection follows the root instead of a retained manifest filename', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'active-ground-'));
  try {
    fs.mkdirSync(path.join(dir, 'courses/live'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'grounds/test-ground'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'courses/v2-index.json'), JSON.stringify({
      courses: [{ slug: 'live', groundId: 'test-ground', manifest: { url: 'courses/live/course-v2-live.json' } }],
    }));
    fs.writeFileSync(path.join(dir, 'courses/live/course-v2-live.json'), JSON.stringify({
      slug: 'live', groundId: 'test-ground', groundManifest: { url: 'grounds/test-ground/ground-v2-z-live.json' },
    }));
    fs.writeFileSync(path.join(dir, 'grounds/test-ground/ground-v2-a-stale.json'), JSON.stringify({
      groundId: 'test-ground', generation: 'stale',
    }));
    fs.writeFileSync(path.join(dir, 'grounds/test-ground/ground-v2-z-live.json'), JSON.stringify({
      groundId: 'test-ground', generation: 'active',
    }));
    const selected = readActivePublishedGround(dir, 'test-ground');
    assert.equal(selected.ground.generation, 'active');
    assert.equal(selected.courseManifest.slug, 'live');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* the synthetic ground: 256 x 256 m at E 650000, N 6640000..6640256 */
const graph = createSyntheticAssetGraph();
const groundUrl = graph.root.courses.find(course => course.slug === 'synthetic-main').groundUrl
  || [...graph.resources.keys()].find(url => /grounds\/synthetic-ground\/ground-v2-/.test(url));
const ground = JSON.parse(Buffer.from(graph.resources.get(groundUrl)).toString('utf8'));
const readAsset = async url => graph.resources.get(url);

/* all on the southern half, N 6640000..6640128, which is where the synthetic
   ground's two finest tiles are: a tree with no published tile under it gets
   no base height and therefore no record, by design */
const TREES = [
  { easting: 650030.5, northing: 6640100.5, height: 18, radius: 3.5 },
  { easting: 650070.5, northing: 6640030.5, height: 12, radius: 2.5 },
  { easting: 650180.5, northing: 6640060.5, height: 22, radius: 4 },
  { easting: 650210.5, northing: 6640110.5, height: 9, radius: 2 },
  { easting: 650120.5, northing: 6640090.5, height: 15, radius: 3 },
];

function canopy() {
  const width = 256;
  const height = 256;
  const raster = createRaster({ width, height, sampleSpacingMetres: 1, originEasting: 650000, originNorthing: 6640256, fill: 0 });
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const e = 650000 + column + 0.5;
      const n = 6640256 - row - 0.5;
      let best = 0;
      for (const tree of TREES) {
        const d2 = (e - tree.easting) ** 2 + (n - tree.northing) ** 2;
        const sigma2 = (tree.radius ** 2) / (2 * Math.log(5));
        best = Math.max(best, tree.height * Math.exp(-d2 / (2 * sigma2)));
      }
      raster.values[row * width + column] = best;
    }
  }
  return raster;
}

const CAMPAIGNS = {
  groundId: 'synthetic-ground',
  activeItemIds: ['24f001-650_66'],
  supersededItemIds: ['20f001-650_66'],
  seams: [{ id: 'seam-northing-6640064', axis: 'northing', value: 6640064, from: 650000, to: 650256, items: ['24f001-650_66', 'x'] }],
  terms: { attribution: 'Laserdata Nedladdning, skog, © Lantmäteriet, bearbetad, CC BY 4.0' },
  items: [
    { id: '24f001-650_66', role: 'active', projBbox: [650000, 6640000, 650256, 6640256], captureStart: '2024-06-01T00:00:00Z', captureEnd: '2024-06-03T00:00:00Z' },
    { id: '20f001-650_66', role: 'superseded', projBbox: [650000, 6640000, 650256, 6640256], captureStart: '2020-06-01T00:00:00Z', captureEnd: '2020-06-03T00:00:00Z' },
  ],
};

/* one hole line running north-south through the middle, and a green under tree 5 */
const GEOMETRY = {
  holes: [{ n: 1, line: [[650128, 6640010], [650128, 6640120]], green: { ring: [[650110, 6640100], [650130, 6640100], [650130, 6640080], [650110, 6640080]] }, fairway: { rings: [] }, tees: { pads: [] }, bunkers: [] }],
  water: [], streams: [], scenery: {}, infra: {},
};

test('the ground sampler reads base heights from the published terrain tiles', async () => {
  const sampler = await createGroundSampler(ground, readAsset);
  assert.equal(sampler.frameFingerprint, ground.frame.fingerprint);
  const inside = await sampler.sample(650064, 6640064);
  assert.equal(inside.nodata, false);
  assert.ok(inside.heightRH2000 >= 20 && inside.heightRH2000 <= 23, `height ${inside.heightRH2000} inside the tile's range`);
  assert.equal(inside.tileId, 'l0/0/0');
  assert.equal(inside.sha256, ground.tiles.find(tile => tile.id === 'l0/0/0').layers.terrain.sha256);
  assert.equal(await sampler.sample(640000, 6640064), null);
});

test('a two-course ground merges every migration model into one geometry', () => {
  const ring = [[0, 0], [4, 0], [4, 4]];
  const main = {
    holes: [{ number: 1, line: [[0, 0], [100, 0]], green: { ring } }],
    water: [{ ring }],
    streams: [{ line: [[0, 0], [10, 10]], w: 2 }],
    scenery: { greens: [ring], range: ring /* older single-ring shape */ },
    infra: { buildings: [{ ring }], power: { lines: [{ voltage: 130000, line: [[0, 0], [1, 1]] }] } },
  };
  const short = {
    holes: [{ number: 1, line: [[200, 0], [300, 0]], green: { ring } }],
    water: [{ ring }],
    scenery: { tees: [ring], range: [ring] /* migrated list-of-rings shape */ },
  };
  /* one model passes through untouched */
  assert.equal(mergeCourseGeometries([main]), main);
  const merged = mergeCourseGeometries([main, short]);
  assert.equal(merged.holes.length, 2, 'both courses zone the truth bands');
  assert.equal(merged.water.length, 2);
  assert.equal(merged.streams.length, 1);
  assert.equal(merged.scenery.greens.length, 1);
  assert.equal(merged.scenery.tees.length, 1);
  assert.deepEqual(merged.scenery.range, [ring, ring], 'both range shapes normalise to a list of rings');
  assert.equal(merged.infra.buildings.length, 1);
  assert.equal(merged.infra.power.lines.length, 1);
  /* the far course's hole line reaches the provisional zones */
  assert.equal(provisionalZone(250, 10, merged.holes).zone, 'A');
  assert.throws(() => mergeCourseGeometries([]), /at least one/);
});

test('provisional zoning and extent clipping', () => {
  assert.equal(provisionalZone(650128, 6640100, GEOMETRY.holes).zone, 'A');
  assert.equal(provisionalZone(650128 + 150, 6640100, GEOMETRY.holes).zone, 'B');
  assert.equal(provisionalZone(650128 + 400, 6640100, GEOMETRY.holes).zone, 'C');
  const raster = canopy();
  const { raster: clipped, clipped: count } = clipRasterToExtent(raster, [650000, 6640128, 650256, 6640256]);
  assert.equal(count, 256 * 128);
  assert.ok(Number.isNaN(clipped.values[255 * 256]));
  assert.ok(!Number.isNaN(clipped.values[0]));
});

test('end to end: rasters in, candidates, evidence, records and chunks out, with stable ids on a rebuild', async () => {
  const raster = canopy();
  const first = await compileVegetation({
    groundId: 'synthetic-ground',
    observedOn: '2026-09-02',
    campaigns: CAMPAIGNS,
    rasters: [{ campaignId: '24f001-650_66', raster }],
    geometry: GEOMETRY,
    ground,
    readAsset,
    approveAllIndividuals: true,
  });
  assert.equal(first.candidates.length, TREES.length, 'every planted tree is a candidate');
  const excluded = first.candidates.filter(candidate => candidate.representation === 'excluded');
  assert.equal(excluded.length, 1, 'the tree on the green is excluded');
  assert.equal(excluded[0].exclusionReason, 'green');
  assert.ok(first.candidates.every(candidate => candidate.key === candidateKey(candidate.campaignId, candidate)));
  assert.ok(first.candidates.every(candidate => ['A', 'B', 'C'].includes(candidate.truthZone)));
  assert.equal(first.records.length, 4);
  assert.ok(first.records.every(record => record.placementMethod === 'derived-lidar' && record.reviewStatus === 'approved'));
  assert.ok(first.records.every(record => record.horizontalAccuracyMetres >= 1.5 && record.verticalAccuracyMetres >= 1.5));
  assert.ok(first.records.every(record => record.heightRH2000 >= 20 && record.heightRH2000 <= 23), 'bases come from the published tiles');
  assert.ok(first.records.every(record => record.sourceId === 'laser-lm-skog-24f001-650-66'));
  assert.ok(first.records.every(record => record.capturedAt === '2024-06-03'));
  assert.equal(first.evidence.review.startsWith('HARNESS AUTO-APPROVAL'), true);
  assert.equal(first.evidence.attribution, CAMPAIGNS.terms.attribution);
  assert.equal(first.evidence.candidates.byRepresentation.excluded, 1);
  assert.equal(first.evidence.records.records, 4);
  assert.ok(first.compiled.chunks.length >= 1);
  for (const chunk of first.compiled.chunks) {
    const decoded = readChunk(chunk.bytes);
    assert.equal(decoded.header.kind, 'objects');
    assert.deepEqual(validateObjectRegistry(decoded.content, decoded.header), []);
  }
  assert.equal(first.diff.added.length, 4);

  /* the seam confidence term: the tree 3.5 m from the seam scores lower on boundaries than one 36 m away */
  const nearSeam = first.candidates.find(candidate => Math.abs(candidate.centroid.northing - 6640060.5) < 2);
  const farFromSeam = first.candidates.find(candidate => Math.abs(candidate.centroid.northing - 6640100.5) < 2);
  assert.ok(nearSeam.confidenceTerms.boundaries < farFromSeam.confidenceTerms.boundaries);

  /* rebuild with a 0.4 m shift: ids survive, nothing is added or missing */
  const shifted = createRaster({ ...raster, originEasting: raster.originEasting + 0.4 });
  const second = await compileVegetation({
    groundId: 'synthetic-ground',
    observedOn: '2026-09-02',
    campaigns: CAMPAIGNS,
    rasters: [{ campaignId: '24f001-650_66', raster: shifted }],
    geometry: GEOMETRY,
    ground,
    readAsset,
    previousRecords: first.records,
    approveAllIndividuals: true,
  });
  assert.deepEqual(second.records.map(record => record.id), first.records.map(record => record.id));
  assert.equal(second.identity.missing.length, 0);
  assert.equal(second.identity.added.length, 0);
  assert.equal(second.diff.removed.length, 0);

  /* no approvals means no records, and a superseded campaign is refused */
  const unreviewed = await compileVegetation({ groundId: 'synthetic-ground', observedOn: '2026-09-02', campaigns: CAMPAIGNS, rasters: [{ campaignId: '24f001-650_66', raster }], geometry: GEOMETRY, ground, readAsset });
  assert.equal(unreviewed.records.length, 0);
  assert.equal(unreviewed.candidates.length, TREES.length);
  await assert.rejects(compileVegetation({ groundId: 'synthetic-ground', observedOn: '2026-09-02', campaigns: CAMPAIGNS, rasters: [{ campaignId: '20f001-650_66', raster }], geometry: GEOMETRY, ground, readAsset }), /superseded/);

  /* an approvals file selects records by key */
  const approvals = first.candidates.filter(candidate => candidate.representation === 'individual').slice(0, 2).map(candidate => candidate.key);
  const partial = await compileVegetation({ groundId: 'synthetic-ground', observedOn: '2026-09-02', campaigns: CAMPAIGNS, rasters: [{ campaignId: '24f001-650_66', raster }], geometry: GEOMETRY, ground, readAsset, approvals });
  assert.equal(partial.records.length, 2);

  /* the output directory round-trips */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vegetation-'));
  writeCompilation(dir, first);
  const layers = JSON.parse(fs.readFileSync(path.join(dir, 'layers.json'), 'utf8'));
  for (const reference of Object.values(layers)) {
    assert.ok(fs.existsSync(path.join(dir, 'objects', `${reference.sha256}.bvch`)));
  }
  assert.ok(fs.existsSync(path.join(dir, 'candidates.json')));
  assert.ok(fs.existsSync(path.join(dir, 'stand-fields.json')));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('raw Float32 rasters with a sidecar read back with nodata as NaN', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'raster-'));
  const data = new Float32Array([1, -9999, 3, 4]);
  fs.writeFileSync(path.join(dir, 'chm.f32'), Buffer.from(data.buffer));
  fs.writeFileSync(path.join(dir, 'chm.json'), JSON.stringify({ width: 2, height: 2, sampleSpacingMetres: 1, originEasting: 1, originNorthing: 2, noData: -9999 }));
  const raster = readRawRaster(path.join(dir, 'chm.f32'), path.join(dir, 'chm.json'));
  assert.equal(raster.values[0], 1);
  assert.ok(Number.isNaN(raster.values[1]));
  fs.writeFileSync(path.join(dir, 'chm.json'), JSON.stringify({ width: 3, height: 2, sampleSpacingMetres: 1, originEasting: 1, originNorthing: 2 }));
  assert.throws(() => readRawRaster(path.join(dir, 'chm.f32'), path.join(dir, 'chm.json')), /sidecar declares/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('extra exclusion features a ground carries beyond its model exclude a maximum, and an approvals entry may promote a stand crown', async () => {
  /* an override ring over the 22 m tree: the ground's own record (a dated
     roof envelope, a clear-fell) that the migration model does not carry */
  const raster = canopy();
  const override = { kind: 'override', rings: [[[650172, 6640068], [650189, 6640068], [650189, 6640053], [650172, 6640053]]] };
  const withOverride = await compileVegetation({ groundId: 'synthetic-ground', observedOn: '2026-09-02', campaigns: CAMPAIGNS, rasters: [{ campaignId: '24f001-650_66', raster }], geometry: GEOMETRY, ground, readAsset, approveAllIndividuals: true, extraExclusionFeatures: [override] });
  const tall = withOverride.candidates.find(candidate => Math.abs(candidate.centroid.easting - 650180.5) < 2 && Math.abs(candidate.centroid.northing - 6640060.5) < 2);
  assert.equal(tall.representation, 'excluded');
  assert.equal(tall.exclusionReason, 'override');
  assert.equal(withOverride.records.length, 3);

  /* two crowns 6 m apart touch and go to the stand representation, each with
     a radius of its own; an independent record may promote one of them */
  const pairRaster = (gap, height2) => {
    const pair = createRaster({ width: 256, height: 256, sampleSpacingMetres: 1, originEasting: 650000, originNorthing: 6640256, fill: 0 });
    const PAIR = [{ easting: 650178.5, northing: 6640060.5, height: 12, radius: 3 }, { easting: 650178.5 + gap, northing: 6640060.5, height: height2, radius: 3 }];
    for (let row = 0; row < 256; row++) for (let column = 0; column < 256; column++) {
      const e = 650000 + column + 0.5, n = 6640256 - row - 0.5;
      let best = 0;
      for (const tree of PAIR) best = Math.max(best, tree.height * Math.exp(-((e - tree.easting) ** 2 + (n - tree.northing) ** 2) / (2 * (tree.radius ** 2) / (2 * Math.log(5)))));
      pair.values[row * 256 + column] = best;
    }
    return pair;
  };
  const compilePair = (raster, extra = {}) => compileVegetation({ groundId: 'synthetic-ground', observedOn: '2026-09-02', campaigns: CAMPAIGNS, rasters: [{ campaignId: '24f001-650_66', raster }], geometry: GEOMETRY, ground, readAsset, ...extra });
  const touching = pairRaster(6, 7);
  const unreviewed = await compilePair(touching);
  const stand = unreviewed.candidates.filter(candidate => candidate.representation === 'stand' && candidate.radiusMetres >= 1);
  assert.equal(stand.length, 2, `the touching pair is stand-represented: ${JSON.stringify(unreviewed.candidates.map(c => [c.representation, c.standReasons]))}`);
  assert.equal(unreviewed.records.length, 0);
  const promoted = await compilePair(touching, { approvals: [{ key: stand[0].key, promote: true }] });
  assert.equal(promoted.records.length, 1);
  assert.equal(promoted.records[0].objectHeightMetres, stand[0].heightMetres, 'a promoted record keeps the laser height');
  assert.equal(promoted.records[0].easting, Math.round(stand[0].centroid.easting * 1000) / 1000);
  const plain = await compilePair(touching, { approvals: [stand[0].key] });
  assert.equal(plain.records.length, 0, 'without promote a stand crown is never a record');
  /* a stand maximum whose cells all went to its neighbour has no radius, and no imagery can make it a record */
  const swallowed = await compilePair(pairRaster(5, 11));
  const noRadius = swallowed.candidates.find(candidate => candidate.representation === 'stand');
  assert.equal(noRadius.radiusMetres, 0);
  const refused = await compilePair(pairRaster(5, 11), { approvals: [{ key: noRadius.key, promote: true }] });
  assert.equal(refused.records.length, 0);
});

test('a dated individual rough tree retains its measured placement through reviewed compilation', async () => {
  const { compileReviewedVegetation } = await import('./compile-vegetation.mjs');
  const { isSurveyedIsolatedCrown, isSurveyedFairwayTree } = await import('../object-registry.mjs');
  const raster = canopy(), labels = new Int32Array(raster.values.length).fill(-1);
  raster.values.fill(0);
  const row = { id: 'tree-synthetic-ground-000101', easting: 650180.5, northing: 6640060.5,
    decision: 'add', source: 'detector', play: 'near', type: 'conifer', objectHeightMetres: 6, radiusMetres: 2 };
  const window = { id: row.id, width: 11, height: 11, west: 650175, north: 6640066, spacing: 1,
    seed: {easting: row.easting, northing: row.northing} };
  const cut = new Float32Array(121);
  for (let j = 4; j <= 6; j++) for (let i = 4; i <= 6; i++) {
    cut[j * 11 + i] = 6;
    raster.values[(raster.originNorthing - window.north + j) * raster.width + window.west - raster.originEasting + i] = 6;
  }
  window.floatWindowSha256 = createHash('sha256').update(Buffer.from(cut.buffer)).digest('hex');
  const photos = ['2021-04-18', '2025-06-14'].map(date => ({date, pixelsSha256: 'a'.repeat(64), fieldSha256: 'b'.repeat(64)}));
  const run = (observations, extra = [], play = row.play) => compileReviewedVegetation({ groundId: 'synthetic-ground', observedOn: '2026-11-08', campaigns: CAMPAIGNS,
    rows: [{...row, play, confirmedSingle: JSON.stringify(observations)}, ...extra], scope: [650128, 6640000, 650256, 6640128],
    residual: {raster, labels}, geometry: GEOMETRY, ground, readAsset, review: 'Photo and laser review' });
  const [record] = (await run({window, photos})).records;
  assert.ok(isSurveyedIsolatedCrown(record));
  assert.equal(isSurveyedFairwayTree(record), false);
  assert.ok(Math.abs(record.radiusMetres - Math.sqrt(9 / Math.PI)) < 0.001);
  const { confirmedSingleCandidate } = await import('./isolated-crowns.mjs');
  const reviewed = confirmedSingleCandidate({...row, objectHeightMetres: 5.8}, {window, photos}, raster);
  assert.equal(reviewed.objectHeightMetres, record.objectHeightMetres);
  assert.equal(reviewed.radiusMetres, record.radiusMetres);
  assert.deepEqual(reviewed.evidence.confirmedSingle, {window, photos});
  const [landmark] = (await run({window, photos}, [], 'woodland')).records;
  assert.ok(isSurveyedIsolatedCrown(landmark));
  assert.equal(landmark.play, 'woodland');
  await assert.rejects(run({window, photos: [photos[0]]}), /photographs/);
  await assert.rejects(run({window: {...window, floatWindowSha256: '0'.repeat(64)}, photos}), /digest/);
  await assert.rejects(run({window, photos}, [{...row, id: 'tree-synthetic-ground-000102'}]), /multiple individual records/);
});

test('reviewed fields carry a ground-wide radius fit from placed detector crowns', async () => {
  const { compileReviewedVegetation } = await import('./compile-vegetation.mjs');
  const raster = canopy(), labels = new Int32Array(raster.values.length).fill(VERIFIED_STAND);
  const rows = Array.from({ length: 30 }, (_, k) => {
    const height = 5 + k;
    return { id: 'tree-synthetic-ground-' + String(101 + k).padStart(6, '0'), decision: 'add', source: 'detector',
      type: 'unknown', play: 'woodland', easting: 650160.5 + k, northing: 6640060.5,
      objectHeightMetres: height, radiusMetres: 1 + 0.1 * Math.min(height, 18) };
  });
  rows.push({ ...rows[0], id: 'tree-synthetic-ground-000201', decision: 'hold', radiusMetres: 50 },
    { ...rows[1], id: 'tree-synthetic-ground-000202', source: 'sparse-laser-recovery', radiusMetres: 20 });
  const result = await compileReviewedVegetation({ groundId: 'synthetic-ground', observedOn: '2026-11-08', campaigns: CAMPAIGNS, rows,
    scope: [650128, 6640000, 650256, 6640128], residual: { raster, labels }, geometry: GEOMETRY, ground, readAsset, review: 'dated laser' });
  assert.equal(result.evidence.stands.crownFit.individuals, 30);
  const chunk = readChunk(result.stands.chunks.find(c => c.tileId === 'l0/1/0').bytes);
  assert.ok(chunk.header.requiredFeatures.includes(STAND_ALLOMETRY_FEATURE));
  const ajv = new Ajv2020({ strict: true });
  for (const name of ['common-v2', 'chunk-header-v2']) {
    ajv.addSchema(JSON.parse(fs.readFileSync(new URL('../schemas/' + name + '.schema.json', import.meta.url), 'utf8')));
  }
  const validate = ajv.getSchema('chunk-header-v2.schema.json');
  assert.equal(validate(chunk.header), true, ajv.errorsText(validate.errors));
  assert.equal(validate({ ...chunk.header, requiredFeatures: chunk.header.requiredFeatures.filter(f => f !== STAND_ALLOMETRY_FEATURE) }), false);
  assert.equal(validate({ ...chunk.header, standField: { ...chunk.header.standField, standRegistryVersion: 1 } }), false);
  const field = decodeStandField(chunk.payload, chunk.header.standField);
  assert.deepEqual(field.reviewedPlanting, { samplesPerCell: 16, allometry: { interceptMetres: 1, slope: 0.1, minimumRadius: 1.5, maximumRadius: 2.8 } });
});

test('the reviewed import publishes decided trees with their type and play zone, tops up only residual canopy and keeps tiles outside its scope', async () => {
  const { compileReviewedVegetation, parseCandidateCsv } = await import('./compile-vegetation.mjs');
  const { TREE_ATTRIBUTES_FEATURE } = await import('../object-registry.mjs');
  const csv = [
    'id,decision,play,easting,northing,heightRH2000,objectHeightMetres,radiusMetres,type,typeConfidence,source,reason',
    'tree-synthetic-ground-000101,add,near,650180.5,6640060.5,21,22,4,conifer,0.93,detector,',
    'tree-synthetic-ground-000102,adjust,woodland,650210.5,6640110.5,21,9,2,broadleaf,0.71,detector,',
    'tree-synthetic-ground-000103,add,woodland,650200.5,6640020.5,21,6,1.5,unknown,0.55,sparse-laser-recovery,',
    'tree-synthetic-ground-000104,hold,near,650150.5,6640050.5,21,7,2,conifer,0.8,detector,"on a mapped building, held"',
  ].join('\n') + '\n';
  const rows = parseCandidateCsv(csv);
  assert.equal(rows.length, 4);
  assert.equal(rows[3].reason, 'on a mapped building, held');
  const raster = canopy();
  const labels = new Int32Array(raster.values.length).fill(-1);
  for (let row = 0; row < raster.height; row++) for (let column = 0; column < raster.width; column++) {
    const e = 650000 + column + 0.5, n = 6640256 - row - 0.5;
    if (Math.hypot(e - 650180.5, n - 6640060.5) <= 3) labels[row * raster.width + column] = 1;
  }
  const result = await compileReviewedVegetation({
    groundId: 'synthetic-ground', observedOn: '2026-11-08', campaigns: CAMPAIGNS, rows,
    scope: [650128, 6640000, 650256, 6640128], residual: { raster, labels }, geometry: GEOMETRY, ground, readAsset,
    review: 'reviewed candidates (test)',
  });
  assert.deepEqual(result.records.map(record => record.id), ['tree-synthetic-ground-000101', 'tree-synthetic-ground-000102', 'tree-synthetic-ground-000103']);
  const [conifer, broadleaf, unknown] = result.records;
  assert.equal(conifer.subtype, 'conifer');
  assert.equal(conifer.play, 'near');
  assert.equal(conifer.typeConfidence, 0.93);
  assert.equal(broadleaf.subtype, 'broadleaf');
  assert.equal(unknown.subtype, null);
  assert.equal(unknown.confidence, 0.6);
  assert.equal(conifer.sourceId, 'laser-lm-skog-24f001-650-66');
  const scoped = result.compiled.chunks.find(chunk => chunk.tileId === 'l0/1/0');
  assert.ok(readChunk(scoped.bytes).header.requiredFeatures.includes(TREE_ATTRIBUTES_FEATURE));
  const kept = result.compiled.chunks.find(chunk => chunk.tileId === 'l0/0/0');
  const published = ground.tiles.find(tile => tile.id === 'l0/0/0').layers.objects;
  assert.equal(kept.reference.sha256, published.sha256, 'the tile outside the scope keeps its published chunk');
  assert.ok(result.stands.chunks.some(chunk => chunk.tileId === 'l0/1/0'));
  assert.ok(result.evidence.residualCanopy.claimedByCrownsSquareMetres > 0);
  assert.ok(result.evidence.residualCanopy.residualSquareMetres > 0);
  assert.equal(result.evidence.rows.byDecision.hold, 1);
  await assert.rejects(() => compileReviewedVegetation({
    groundId: 'synthetic-ground', observedOn: '2026-11-08', campaigns: CAMPAIGNS,
    rows: parseCandidateCsv(csv.replace('650180.5,6640060.5', '650020.5,6640060.5')),
    scope: [650128, 6640000, 650256, 6640128], residual: { raster, labels }, geometry: GEOMETRY, ground, readAsset, review: 'test',
  }), /outside the reviewed scope/);
  // The next detector generation can carry a photographed tree through a reviewed import.
  const { compileObjectChunks } = await import('./object-compiler.mjs');
  const surveyed = { ...conifer, sourceId: 'surveyed-fairway-laser-test', placementMethod: 'survey' };
  const surveyChunk = compileObjectChunks({ groundId: ground.groundId, tiles: ground.tiles, records: [surveyed] })
    .chunks.find(chunk => chunk.tileId === scoped.tileId);
  const surveyGround = { ...ground, tiles: ground.tiles.map(tile => tile.id === scoped.tileId
    ? { ...tile, layers: { ...tile.layers, objects: surveyChunk.reference } } : tile) };
  const retain = row => compileReviewedVegetation({
    groundId: ground.groundId, observedOn: '2026-11-08', campaigns: CAMPAIGNS, rows: [row],
    scope: [650128, 6640000, 650256, 6640128], residual: { raster, labels }, geometry: GEOMETRY,
    ground: surveyGround, readAsset: url => url === surveyChunk.reference.url ? surveyChunk.bytes : readAsset(url),
    review: 'reviewed candidates (test)',
  });
  const retainedRow = { ...rows[0], decision: 'retain', source: 'surveyed-baseline' };
  assert.deepEqual((await retain(retainedRow)).records, [surveyed]);
  await assert.rejects(() => retain({ ...retainedRow, easting: retainedRow.easting + 1 }), /differs from the baseline/);
  await assert.rejects(() => retain({ ...retainedRow, id: rows[1].id }), /differs from the baseline/);
  // A tree surveyed after the baseline was published comes from the review's own retained records.
  const later = (row, surveyedRecords) => compileReviewedVegetation({
    groundId: ground.groundId, observedOn: '2026-11-08', campaigns: CAMPAIGNS, rows: [row],
    scope: [650128, 6640000, 650256, 6640128], residual: { raster, labels }, geometry: GEOMETRY,
    ground, readAsset, review: 'reviewed candidates (test)', surveyedRecords,
  });
  await assert.rejects(() => later(retainedRow, []), /differs from the baseline/);
  assert.deepEqual((await later(retainedRow, [surveyed])).records, [surveyed]);
  await assert.rejects(() => later({ ...retainedRow, radiusMetres: retainedRow.radiusMetres + 1 }, [surveyed]), /differs from the baseline/);
  await assert.rejects(() => later(retainedRow, [conifer]), /must be a surveyed tree/);
  await assert.rejects(() => later(retainedRow, [{ ...surveyed, groundId: 'another-ground' }]), /must be a surveyed tree/);
  // The baseline's own surveyed record wins over a pinned one with the same identity.
  assert.deepEqual((await compileReviewedVegetation({
    groundId: ground.groundId, observedOn: '2026-11-08', campaigns: CAMPAIGNS, rows: [retainedRow],
    scope: [650128, 6640000, 650256, 6640128], residual: { raster, labels }, geometry: GEOMETRY,
    ground: surveyGround, readAsset: url => url === surveyChunk.reference.url ? surveyChunk.bytes : readAsset(url),
    review: 'reviewed candidates (test)', surveyedRecords: [{ ...surveyed, radiusMetres: surveyed.radiusMetres + 2 }],
  })).records, [surveyed]);
  /* an optional species column: a measured pine or spruce refines a conifer, and the chunk says so */
  const { TREE_SPECIES_FEATURE } = await import('../object-registry.mjs');
  const withSpecies = csv.split('\n').map((line, i) => (i === 0 ? `${line},species` : line ? `${line},${i === 1 ? 'pine' : ''}` : line)).join('\n');
  const measured = await compileReviewedVegetation({
    groundId: 'synthetic-ground', observedOn: '2026-11-08', campaigns: CAMPAIGNS, rows: parseCandidateCsv(withSpecies),
    scope: [650128, 6640000, 650256, 6640128], residual: { raster, labels }, geometry: GEOMETRY, ground, readAsset, review: 'reviewed candidates (test)',
  });
  assert.equal(measured.records[0].subtype, 'pine');
  assert.equal(measured.records[1].subtype, 'broadleaf');
  assert.ok(readChunk(measured.compiled.chunks.find(chunk => chunk.tileId === 'l0/1/0').bytes).header.requiredFeatures.includes(TREE_SPECIES_FEATURE));
  assert.ok(!readChunk(scoped.bytes).header.requiredFeatures.includes(TREE_SPECIES_FEATURE), 'no species column, no species feature');
  await assert.rejects(() => compileReviewedVegetation({
    groundId: 'synthetic-ground', observedOn: '2026-11-08', campaigns: CAMPAIGNS,
    rows: parseCandidateCsv(withSpecies.replace(',broadleaf,0.71,detector,', ',broadleaf,0.71,detector,').replace(/(tree-synthetic-ground-000102[^\n]*,)$/m, '$1spruce')),
    scope: [650128, 6640000, 650256, 6640128], residual: { raster, labels }, geometry: GEOMETRY, ground, readAsset, review: 'test',
  }), /species spruce on a broadleaf row/);
});

test('the crowns that became records are marked in one pass a campaign, cell for cell as a pass a record marked them', () => {
  /* the loop as it was until 27 November 2026: the reference the one pass has to agree with */
  const aPassARecord = (drafts, campaignFields) => {
    for (const draft of drafts) {
      const campaign = campaignFields.find(entry => entry.campaignId === draft.candidate.campaignId);
      if (!campaign) continue;
      const id = draft.candidate.crownId;
      for (let i = 0; i < campaign.extentLabels.length; i++) if (campaign.extentLabels[i] === id) campaign.individualExtents[i] = id;
    }
  };
  let seed = 20261127;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const campaign = (campaignId, cells, crowns) => ({ campaignId,
    extentLabels: Int32Array.from({ length: cells }, () => (random() < 0.35 ? -1 : Math.floor(random() * crowns))), individualExtents: new Int32Array(cells).fill(-1) });
  const fields = () => { seed = 7; return [campaign('21c038', 4000, 90), campaign('20c028', 2500, 40), campaign('21c038', 500, 90)]; };
  const draft = (campaignId, crownId) => ({ candidate: { campaignId, crownId } });
  const drafts = [...Array.from({ length: 30 }, (_, i) => draft('21c038', i * 3)), ...Array.from({ length: 12 }, (_, i) => draft('20c028', 39 - i)),
    draft('21c038', 500), draft('21c038', -1), draft('21c038', 2.5), draft('21c038', undefined), draft('19a001', 4), draft('20c028', 39)];
  const before = fields(), after = fields();
  aPassARecord(drafts, before);
  markRecordExtents(drafts, after);
  for (const [i, field] of before.entries()) assert.deepEqual(after[i].individualExtents, field.individualExtents, `campaign ${i}`);
  assert.ok(before[0].individualExtents.some(id => id >= 0) && before[1].individualExtents.some(id => id >= 0), 'the test marks cells');
  assert.ok(before[2].individualExtents.every(id => id === -1), 'a second field of the same campaign is left alone, as it was');
  assert.ok(after[0].individualExtents.every((id, cell) => id === -1 || id === after[0].extentLabels[cell]), 'a marked cell holds its own crown');
  assert.doesNotThrow(() => markRecordExtents([], after));
});
