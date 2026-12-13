import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { NEEDS_MAPPING, PIXI } from '../toolchain/mapping-environment.mjs';

import { registerBanguide, transformPixelToEpsg3006, projectPixelAnnotations } from './register-banguide.mjs';
import { checkExportedFairways } from './fairway-edge-export.mjs';
import { assessGreenEdges, greenEdgeAssessment } from './green-edge.mjs';
import { assessFairwayEdges, fairwayEdgeAssessment } from './fairway-edge.mjs';
import { compileGridCourse, assertNoEpsg3006Leakage, landuseIslandErrors } from './compile-grid-course.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-mapping-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('register-banguide recovers similarity/affine transforms, rejects RANSAC outliers, and reports LOO residuals', () => {
  // Ground-truth transform: scale 2.0 m/px, slight rotation, image y-down to EPSG:3006 north-up
  const a = 1.9696, b = 0.3473, tx = 648500, ty = 6599500;
  const gt = (u, v) => [a * u + b * v + tx, b * u - a * v + ty];
  const pixels = [[100, 100], [400, 120], [450, 420], [120, 460], [280, 260], [310, 390]];
  const controls = pixels.map(([u, v], i) => ({
    id: `cp-${i + 1}`,
    pixel: [u, v],
    epsg3006: gt(u, v),
  }));
  // Inject one gross outlier (+180 m off)
  controls.push({ id: 'outlier', pixel: [200, 200], epsg3006: [gt(200, 200)[0] + 180, gt(200, 200)[1] - 90] });

  const sim = registerBanguide(controls, { model: 'similarity', ransacThresholdMetres: 5 });
  assert.equal(sim.diagnostics.inlierCount, 6);
  assert.equal(sim.diagnostics.outlierCount, 1);
  assert(sim.diagnostics.leaveOneOutRmseMetres < 0.01);
  assert.equal(sim.controlPoints.find(p => p.id === 'outlier').inlier, false);

  const predicted = transformPixelToEpsg3006(sim.transform, [250, 300]);
  const expected = gt(250, 300);
  assert(Math.hypot(predicted[0] - expected[0], predicted[1] - expected[1]) < 0.01);

  const aff = registerBanguide(controls, { model: 'affine', ransacThresholdMetres: 5 });
  assert.equal(aff.diagnostics.inlierCount, 6);
  assert(aff.diagnostics.leaveOneOutRmseMetres < 0.01);

  const projected = projectPixelAnnotations(sim.transform, [
    { id: 'h16-route', kind: 'hole', hole: 16, points: [[150, 150], [220, 240]] },
  ]);
  assert.equal(projected.provenance, 'registered-banguide-corroboration-not-survey');
  assert.equal(projected.features[0].geometry.type, 'LineString');
});

test('assist-surface-segmentation.py extracts bunker with grass island innerRing and water/green polygons', { skip: NEEDS_MAPPING }, t => {
  const pixiExe = PIXI;
  const manifest = path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml');
  const dir = tempDir(t);
  const rgbiPath = path.join(dir, 'synthetic.tif');
  const seedsPath = path.join(dir, 'seeds.json');
  const outPath = path.join(dir, 'candidates.geojson');
  const reviewDir = path.join(dir, 'cache', 'seg-review');

  // Create a 120x120 0.5m RGBI raster (60m x 60m) with:
  // - Background medium rough (R=55, G=110, B=50, NIR=195)
  // - Bright white marble bunker (10m..28m x 10m..28m) with a 4m x 4m grass island inside!
  // - Dark water pond (36m..54m x 36m..54m)
  const makeRaster = `
import numpy as np, rasterio
from rasterio.transform import from_bounds
arr = np.zeros((4, 120, 120), dtype=np.uint8)
arr[0] = 55; arr[1] = 110; arr[2] = 50; arr[3] = 195
# Bright low-NDVI white marble bunker at rows 20..56, cols 20..56 (18m x 18m)
arr[0, 20:56, 20:56] = 235; arr[1, 20:56, 20:56] = 232; arr[2, 20:56, 20:56] = 225; arr[3, 20:56, 20:56] = 210
# Green grass island inside bunker at rows 32..44, cols 32..44 (6m x 6m = 36 m2)
arr[0, 32:44, 32:44] = 55; arr[1, 32:44, 32:44] = 125; arr[2, 32:44, 32:44] = 50; arr[3, 32:44, 32:44] = 205
# Dark water pond at rows 72..108, cols 72..108
arr[0, 72:108, 72:108] = 25; arr[1, 72:108, 72:108] = 55; arr[2, 72:108, 72:108] = 80; arr[3, 72:108, 72:108] = 15
with rasterio.open(${JSON.stringify(rgbiPath)}, 'w', driver='GTiff', dtype='uint8', count=4, width=120, height=120,
                   crs='EPSG:3006', transform=from_bounds(649000, 6598500, 649060, 6598560, 120, 120),
                   photometric='RGB', alpha='NO') as dst:
    dst.write(arr)
`;
  const mk = spawnSync(pixiExe, ['run', '--manifest-path', manifest, '-e', 'mapping', '--frozen', 'python', '-c', makeRaster], { encoding: 'utf8' });
  assert.equal(mk.status, 0, mk.stderr);

  fs.writeFileSync(seedsPath, JSON.stringify({
    seeds: [
      // Bunker ring point (off-center so it lands on sand, not on the central grass island)
      { id: 'bunker-1', kind: 'bunker', hole: 1, epsg3006: [649013, 6598547], searchRadiusM: 25, minIslandAreaM2: 4 },
      { id: 'pond-1', kind: 'water', epsg3006: [649045, 6598515], searchRadiusM: 25 },
    ],
  }));

  const run = spawnSync(pixiExe, [
    'run', '--manifest-path', manifest, '-e', 'mapping', '--frozen', 'python',
    path.join(ROOT, 'packages/course-geo/mapping/assist-surface-segmentation.py'),
    '--rgbi', rgbiPath, '--seeds', seedsPath, '--out', outPath, '--review-dir', reviewDir,
  ], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);

  const fc = JSON.parse(fs.readFileSync(outPath, 'utf8'));
  assert.equal(fc.features.length, 2);
  const bunker = fc.features.find(f => f.id === 'bunker-1');
  assert.equal(bunker.properties.islandCount, 1);
  assert.equal(bunker.geometry.coordinates.length, 2); // outerRing + 1 grass island innerRing!
  assert.equal(fs.existsSync(path.join(reviewDir, 'bunker-1.png')), true);
});

test('compileGridCourse compiles 9-hole course with innerRings, bulkheads, waste_sand, sibling scenery, and EPSG:3006 leakage guard', () => {
  const frame = { easting: 649094.5, northing: 6598568.5, latitude: 59.498973, longitude: 17.633749 };
  const E = dx => frame.easting + dx;
  const N = dz => frame.northing - dz;
  const rect = (x0, z0, x1, z1) => [[E(x0), N(z0)], [E(x1), N(z0)], [E(x1), N(z1)], [E(x0), N(z1)], [E(x0), N(z0)]];

  const holes = Array.from({ length: 9 }, (_, i) => ({
    number: i + 1,
    par: i % 3 === 0 ? 3 : i % 3 === 1 ? 4 : 5,
    index: i * 2 + 1,
    lengths: { back: 150 + i * 30, club: 130 + i * 25 },
  }));
  const card = {
    par: { front: 36, total: 36 },
    tees: [
      { id: 'back', name: 'Back', total: holes.reduce((s, h) => s + h.lengths.back, 0) },
      { id: 'club', name: 'Club', total: holes.reduce((s, h) => s + h.lengths.club, 0) },
    ],
    holes,
  };
  const guideNotes = {
    schemaVersion: 1,
    holes: holes.map(h => ({ n: h.number, name: `Hole ${h.number}`, note: `Synthetic unit test hole ${h.number} description for validation.`, basis: 'unit-test' })),
  };
  const routesGeoJson = {
    type: 'FeatureCollection',
    crs: { type: 'name', properties: { name: 'EPSG:3006' } },
    features: holes.map(h => ({
      type: 'Feature', id: `r${h.number}`, properties: { hole: h.number },
      geometry: { type: 'LineString', coordinates: [[E(-100 + h.number * 10), N(-50)], [E(-100 + h.number * 10), N(100)]] },
    })),
  };
  const surfaceFeatures = [];
  for (const h of holes) {
    const x = -100 + h.number * 10;
    surfaceFeatures.push(
      { type: 'Feature', id: `g${h.number}`, properties: { kind: 'green', hole: h.number }, geometry: { type: 'Polygon', coordinates: [rect(x - 6, 90, x + 6, 110)] } },
      { type: 'Feature', id: `t${h.number}`, properties: { kind: 'tee', hole: h.number }, geometry: { type: 'Polygon', coordinates: [rect(x - 4, -55, x + 4, -45)] } },
      { type: 'Feature', id: `f${h.number}`, properties: { kind: 'fairway', hole: h.number }, geometry: { type: 'Polygon', coordinates: [rect(x - 8, -20, x + 8, 80)] } },
    );
  }
  // Hole 1 bunker WITH grass island innerRing + tight green apron
  surfaceFeatures.push(
    {
      type: 'Feature', id: 'b1-island', properties: { kind: 'bunker', hole: 1 },
      geometry: { type: 'Polygon', coordinates: [rect(-82, 88, -68, 102), rect(-77, 93, -73, 97)] },
    },
    {
      type: 'Feature', id: 'apron-1', properties: { kind: 'mown_approach', hole: 1 },
      geometry: { type: 'Polygon', coordinates: [rect(-98, 82, -82, 92)] },
    },
  );
  const surfacesGeoJson = { type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'EPSG:3006' } }, features: surfaceFeatures };
  const siblingSurfacesGeoJson = {
    type: 'FeatureCollection',
    crs: { type: 'name', properties: { name: 'EPSG:3006' } },
    features: [
      { type: 'Feature', id: 'castle-g1', properties: { kind: 'green', course: 'bro-hof-castle' }, geometry: { type: 'Polygon', coordinates: [rect(120, 20, 140, 40)] } },
      { type: 'Feature', id: 'castle-ws1', properties: { kind: 'waste_sand', course: 'bro-hof-castle' }, geometry: { type: 'Polygon', coordinates: [rect(110, -10, 150, 10), rect(125, -4, 135, 4)] } },
    ],
  };
  const infrastructureGeoJson = {
    type: 'FeatureCollection',
    crs: { type: 'name', properties: { name: 'EPSG:3006' } },
    features: [
      { type: 'Feature', id: 'bh-17', properties: { kind: 'bulkhead', material: 'timber', waterId: 'pond-17' }, geometry: { type: 'LineString', coordinates: [[E(20), N(20)], [E(40), N(20)]] } },
      { type: 'Feature', id: 'br-17', properties: { kind: 'bridge', style: 'timber_footbridge', width: 2.5 }, geometry: { type: 'LineString', coordinates: [[E(40), N(20)], [E(55), N(20)]] } },
    ],
  };

  const side = 513;
  const fineTerrain = { float32: new Float32Array(side * side).fill(12.5), side, spacing: 1, x0: -256, z0: -256, sha256: 'a'.repeat(64) };
  const { model, heightfields, card: outCard, siblingCount } = compileGridCourse({
    groundId: 'bro-hof', slug: 'bro-hof-stadium', frame, card, guideNotes,
    routesGeoJson, surfacesGeoJson, siblingSurfacesGeoJson, infrastructureGeoJson, fineTerrain,
  });

  assert.equal(model.holes.length, 9);
  assert.equal(model.holes[0].bunkers[0].innerRings.length, 1);
  assert.equal(model.infra.bulkheads.length, 1);
  assert.equal(model.infra.bridges.length, 1);
  assert.equal(model.drawRecordVersion, 1);
  assert.equal(siblingCount, 2);
  assert.equal(model.scenery.greens.length, 1);
  assert.equal(model.scenery.mappedFeatures.some(f => f.kind === 'waste_sand' && f.rings.length === 2), true);
  assert.equal(outCard.holes.length, 9);
  assert.equal(heightfields.hf0.dx, 4);

  // Leakage guard must throw if a raw EPSG:3006 coordinate sneaks in
  const leaked = structuredClone(model);
  leaked.holes[0].line[0] = [649100, 6598500];
  assert.throws(() => assertNoEpsg3006Leakage(leaked), /EPSG:3006 coordinate leakage/);
});

test('turf_tracing snaps a rough ring to the photo edge, finds a raised tee deck and keeps a waste area whole', { skip: NEEDS_MAPPING }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turf-tracing-'));
  const pixiExe = PIXI;
  const manifest = path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml');
  const script = `
import sys, json, math
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'packages/course-geo/mapping'))})
import numpy as np, rasterio, turf_tracing as tt
from rasterio.transform import from_origin
from shapely.geometry import Point, Polygon
rng = np.random.default_rng(3)
R = 0.25; W = 480
yy, xx = np.mgrid[0:W, 0:W]
e = 649000 + (xx + .5) * R; n = 6598500 + W * R - (yy + .5) * R
img = np.stack([np.full((W, W), v, np.float32) for v in (75, 96, 80, 134)])
disc = np.hypot(e - 649040, n - 6598560) < 12
for k, v in enumerate((108, 121, 102, 144)): img[k][disc] = v
waste = (np.abs(n - 6598530) < 8) & (np.abs(e - 649060) < 50) & ~(np.hypot(e - 649060, n - 6598530) < 4)
for k, v in enumerate((165, 153, 140, 106)): img[k][waste] = v
img += rng.normal(0, 2.0, img.shape)
path = ${JSON.stringify(path.join(dir, 'p.tif'))}
with rasterio.open(path, 'w', driver='GTiff', dtype='uint8', count=4, width=W, height=W, crs='EPSG:3006', transform=from_origin(649000, 6598500 + W * R, R, R)) as d:
    d.write(np.clip(img, 0, 255).astype(np.uint8))
im = tt.Imagery([path])
start = Point(649041.2, 6598559.0).buffer(13.2)
ring, st = tt.refine_ring(im, start, 3.0, res=R)
true = Point(649040, 6598560).buffer(12)
iou = ring.intersection(true).area / ring.union(true).area
sand = tt.extract_sand(im, [649000, 6598500, 649120, 6598620], 'waste_sand')
z = np.full((200, 200), 10.0, np.float32) + (np.arange(200)[None] * 0.06).astype(np.float32)
yy, xx = np.mgrid[0:200, 0:200]
deck = (np.abs(yy - 100) < 6) & (np.abs(xx - 90) < 9)
z[deck] = 16.4
pads = tt.tee_platforms(z, 649000.5, 6598699.5, [649020, 6598520, 649180, 6598680])
print(json.dumps(dict(iou=iou, d=st['dPrime'], wastes=len(sand), islands=[len(s.interiors) for s in sand], wasteArea=sand[0].area if sand else 0,
                      pads=[round(p['area']) for p in pads], at=[[round(p['polygon'].centroid.x), round(p['polygon'].centroid.y)] for p in pads])))
`;
  try {
    const run = spawnSync(pixiExe, ['run', '--manifest-path', manifest, '-e', 'mapping', '--frozen', 'python', '-c', script], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const out = JSON.parse(run.stdout.trim().split('\n').at(-1));
    assert.ok(out.iou > 0.955, `refined green overlaps the true disc ${out.iou}`);
    assert.ok(out.d > 4);
    assert.equal(out.wastes, 1);
    assert.deepEqual(out.islands, [1]);
    assert.ok(Math.abs(out.wasteArea - (1600 - Math.PI * 16)) < 90, `waste area ${out.wasteArea}`);
    assert.equal(out.pads.length, 1);
    assert.ok(out.at[0].every((v, i) => Math.abs(v - [649091, 6598600][i]) <= 2), JSON.stringify(out.at));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('turf_tracing reads a ground\'s own sand bands: tan sand is no bunker by the default rule and one by its measured bands', { skip: NEEDS_MAPPING }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sand-bands-'));
  const script = `
import sys, json
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'packages/course-geo/mapping'))})
import numpy as np, rasterio, turf_tracing as tt
from rasterio.transform import from_origin
rng = np.random.default_rng(5)
R = 0.16; W = 500
yy, xx = np.mgrid[0:W, 0:W]
e = 649000 + (xx + .5) * R; n = 6598500 + W * R - (yy + .5) * R
img = np.stack([np.full((W, W), v, np.float32) for v in (92, 108, 88, 140)])
tan = np.hypot(e - 649040, n - 6598540) < 4
for k, v in enumerate((172, 155, 148, 112)): img[k][tan] = v
img += rng.normal(0, 1.5, img.shape)
path = ${JSON.stringify(path.join(dir, 't.tif'))}
with rasterio.open(path, 'w', driver='GTiff', dtype='uint8', count=4, width=W, height=W, crs='EPSG:3006', transform=from_origin(649000, 6598500 + W * R, R, R)) as d:
    d.write(np.clip(img, 0, 255).astype(np.uint8))
im = tt.Imagery([path])
box = [649000, 6598500, 649080, 6598580]
tjusta = dict(core=dict(brightness=[128, 215], ndviBelow=-0.12, warmth=[12, 36]), grow=dict(brightness=[112, 230], ndviBelow=-0.04, warmth=[6, 45]))
found = tt.extract_sand(im, box, 'bunker', tjusta)
a = np.linspace(-1, 1, 9)
br, nd_, w = np.meshgrid(np.linspace(100, 255, 9), a, np.linspace(-30, 40, 9))
legacy_core = (br > 188) & (nd_ < 0.02) & (w > 2) & (w < 20)
legacy_grow = (br > 158) & (nd_ < 0.06)
spec = tt.sand_spec('bunker')
print(json.dumps(dict(default=len(tt.extract_sand(im, box, 'bunker')), measured=len(found), area=found[0].area if found else 0,
                      sameCore=bool((spec['core'](br, nd_, w) == legacy_core).all()), sameGrow=bool((spec['grow'](br, nd_, w) == legacy_grow).all()))))
`;
  try {
    const run = spawnSync(PIXI, ['run', '--manifest-path', path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python', '-c', script], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const out = JSON.parse(run.stdout.trim().split('\n').at(-1));
    assert.equal(out.default, 0, 'Bro Hof\'s white-sand rule does not take tan sand');
    assert.equal(out.measured, 1, 'the measured bands do');
    assert.ok(Math.abs(out.area - Math.PI * 16) < 8, `bunker area ${out.area}`);
    assert.ok(out.sameCore && out.sameGrow, 'the default bands are the thresholds the tracer always had');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('turf_tracing writes no ring that touches itself, and leaves every other ring as it was', { skip: NEEDS_MAPPING }, () => {
  const script = `
import sys, json
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'packages/course-geo/mapping'))})
import turf_tracing as tt
from shapely.geometry import Polygon
# Two lobes that meet at one vertex: a fairway pinched between two trees.
pinch = Polygon([(0, 0), (10, 0), (10, 10), (20, 10), (20, 20), (10, 20), (10, 10), (0, 10)])
plain = Polygon([(0, 0), (10.004, 0), (10, 0.001), (10, 10), (0, 10)])
rings = tt.clean_rings(pinch)
verts = [tuple(p) for p in rings[0][:-1]]
print(json.dumps(dict(before=tt._revisits(tt.round_coords(pinch)), after=len(set(verts)) != len(verts), area=Polygon(rings[0]).area,
                      plain=tt.clean_rings(plain) == tt.round_coords(plain), plainPoints=len(tt.round_coords(plain)[0]))))
`;
  const run = spawnSync(PIXI, ['run', '--manifest-path', path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python', '-c', script], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout.trim().split('\n').at(-1));
  assert.equal(out.before, true, 'the pinched ring revisits its vertex');
  assert.equal(out.after, false, 'the written ring does not');
  assert.ok(Math.abs(out.area - 200) < 3, `both lobes kept: ${out.area} m2`);
  assert.equal(out.plain, true, 'a ring without a pinch is written as round_coords writes it');
  assert.equal(out.plainPoints, 5, 'two vertices that round to one are written once');
});

test('the tracer teaches a fairway model from the holes\' lines, and keeps what several flights agree on', { skip: NEEDS_MAPPING }, () => {
  const script = `
import sys, json, importlib.util
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'packages/course-geo/mapping'))})
import numpy as np
from shapely.geometry import LineString, Point
spec = importlib.util.spec_from_file_location('tcs', ${JSON.stringify(path.join(ROOT, 'packages/course-geo/mapping/trace-course-surfaces.py'))})
tcs = importlib.util.module_from_spec(spec); spec.loader.exec_module(tcs)
holes = [(1, 4, LineString([(0, 0), (0, 300)])), (2, 3, LineString([(200, 0), (200, 150)])), (3, 5, LineString([(400, 0), (400, 450)]))]
fairway, rough = tcs.line_labels(holes, skip=[3])
inside = lambda g, x, y: bool(g.contains(Point(x, y)))
a = np.zeros((3, 2, 2), np.float32); b = np.zeros((3, 2, 2), np.float32)
a[:, 0, 0] = [0.1, 0.8, 0.1]; b[:, 0, 0] = [0.1, 0.8, 0.1]    # both say fairway
a[:, 0, 1] = [0.0, 0.9, 0.1]; b[:, 0, 1] = [0.0, 0.1, 0.9]    # they disagree
a[:, 1, 0] = [0.1, 0.8, 0.1]                                   # the second flight saw no turf
p = tcs.flights_agree([a, b])
print(json.dumps(dict(
  core=[inside(fairway, 0, 150), inside(fairway, 6, 150), inside(fairway, 9, 150), inside(fairway, 0, 90), inside(fairway, 0, 262)],
  par3=inside(fairway, 200, 75), skipped=inside(fairway, 400, 200), area=fairway.area,
  rough=[inside(rough, 40, 150), inside(rough, 20, 150), inside(rough, 60, 150), inside(rough, 240, 75), inside(rough, 430, 200)],
  agree=float(p[1, 0, 0]), split=[float(p[1, 0, 1]), float(p[2, 0, 1])], unseen=float(p[:, 1, 0].sum()), sums=float(p[:, 0, 0].sum()))))
`;
  const run = spawnSync(PIXI, ['run', '--manifest-path', path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python', '-c', script], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout.trim().split('\n').at(-1));
  assert.deepEqual(out.core, [true, true, false, false, false], 'fairway is the 7 m either side of the line, from 100 m off the tee to 45 m short of the green');
  assert.equal(out.par3, false, 'a par 3 has no fairway to teach from');
  assert.equal(out.skipped, false, 'a skipped hole teaches nothing');
  assert.ok(Math.abs(out.area - (155 * 14 + Math.PI * 49)) < 12, `one strip: ${out.area} m2`);
  assert.deepEqual(out.rough, [true, false, false, true, true], 'rough is 26-55 m from every line, a skipped hole\'s too');
  assert.ok(out.agree > 0.79 && Math.abs(out.sums - 1) < 1e-5, 'where the flights agree their verdict stands');
  assert.ok(out.split[0] < 0.5 && out.split[1] < 0.6, `where they disagree nothing is fairway: ${out.split}`);
  assert.equal(out.unseen, 0, 'no turf in one flight, no verdict');
});

test('a settled turf model gives two samples of the same ground the same verdict, and the fixed steps stay as they were', { skip: NEEDS_MAPPING }, () => {
  // Tjusta, November 2026: fairway against rough taught from hole lines never settled in the fixed 900 steps (the
  // fairway share of the ground swung between 0.61 and 0.92), so a hole line moved 2 m redrew the fairways. The
  // long tail of a texture term is what does it: on this ground the fixed steps at 900 and at 1,000 call 9% of it
  // differently.
  const script = `
import sys, json
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'packages/course-geo/mapping'))})
import numpy as np
import turf_tracing as tt
def draw(seed, n=6000):
    r = np.random.default_rng(seed)
    def cls(mean, sd, m):
        z = r.normal(mean, sd, (m, 3))
        heavy = np.exp(r.normal(0, 2.0, (m, 3))) * (1 + 0.2 * z[:, 1:2])       # local variance has a long tail
        return np.concatenate([z[:, :1] + 0.05 * r.normal(0, 1, (m, 3)), z[:, 1:2] + 0.1 * r.normal(0, 1, (m, 1)), z[:, 2:3], heavy], 1)
    return [cls([4, 2, 0], 0.6, n // 2), cls([0, 0.3, 0.2], 1, n), cls([0, -0.3, -0.2], 1.2, n)]   # fairway and rough overlap
test = np.concatenate(draw(99)).T.reshape(8, 1, -1)
call = lambda m: m.predict(test).argmax(0).ravel()
a, b = tt.TurfModel().fit(draw(1), settled=True), tt.TurfModel().fit(draw(2), settled=True)
again = tt.TurfModel().fit(draw(1), iterations=10, settled=True)
c, d = tt.TurfModel().fit(draw(1)), tt.TurfModel().fit(draw(1))
print(json.dumps(dict(pair=float((call(a) != call(b)).mean()), accuracy=[a.accuracy, b.accuracy], steps=float(np.abs(a.w - again.w).max()),
                      same=bool(np.array_equal(c.w, d.w)), moved=float(np.abs(a.w - c.w).max()))))
`;
  const run = spawnSync(PIXI, ['run', '--manifest-path', path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python', '-c', script], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout.trim().split('\n').at(-1));
  assert.ok(out.pair < 0.05, `two samples disagree on ${out.pair} of the ground`);
  for (const k of [0, 1, 2]) assert.ok(Math.abs(out.accuracy[0][k] - out.accuracy[1][k]) < 0.03, `class ${k}: ${out.accuracy[0][k]} and ${out.accuracy[1][k]}`);
  assert.ok(out.accuracy[0][0] > 0.95, 'the green stands apart either way');
  assert.equal(out.steps, 0, 'a settled fit does not depend on a step count');
  assert.equal(out.same, true, 'the fixed steps are deterministic');
  assert.ok(out.moved > 0, 'and are a different fit, which every ground traced before keeps');
});

test('the fairway of a hole is split from the semi-rough round it, snapped to its mown edge, and cut as a mower turns', { skip: NEEDS_MAPPING }, () => {
  // Tjusta's 7th (6 December 2026): on a spring or drought photo mown semi-rough is mown grass, which the turf model
  // calls fairway, so the fairway came out with the semi-rough round it and its edge wandered between the two. Short
  // turf greens up later than the longer cut beside it, and the semi-rough is swirled where the fairway is even. The
  // split reads blurred pixels and lies a little inside the mown edge; the snap puts it on the edge.
  const script = `
import sys, json, math
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'packages/course-geo/mapping'))})
import numpy as np
from scipy import ndimage as nd
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
import turf_tracing as tt
res = 0.4
class Photo:
    # a 300 x 120 m hole: a fairway 30 m wide down its line, striped, a semi-rough rim 7 m wide, greener, and rough
    def __init__(self, seed, rim=7.0):
        self.seed, self.rim = seed, rim
    def read(self, e0, n0, e1, n1, r):
        w, h = int(round((e1 - e0) / r)), int(round((n1 - n0) / r))
        x = e0 + (np.arange(w) + 0.5) * r
        y = n1 - (np.arange(h) + 0.5) * r
        X, Y = np.meshgrid(x, y)
        off = np.abs(Y - 60)
        g = np.random.default_rng(self.seed)
        fair, semi = off <= 15, (off > 15) & (off <= 15 + self.rim)
        img = np.empty((4, h, w), np.float32)
        for k, (f, s_, o) in enumerate(zip((90, 110, 70, 150), (70, 100, 60, 190), (150, 140, 110, 120))):
            img[k] = np.where(fair, f + 8 * np.sin(2 * math.pi * X / 8.0), np.where(semi, s_, o)) + g.normal(0, 6, (h, w))
        return np.clip(img, 0, 255).astype(np.uint8), tt.from_origin(e0, n1, r, r), np.ones((h, w), bool)
line = LineString([(20, 60), (280, 60)])
mown = box(10, 60 - 22, 290, 60 + 22)
polys, stats = tt.split_semi_rough([Photo(1), Photo(2)], [mown], line, Polygon())
fairway = unary_union(polys)
snapped, snap_stats = tt.snap_fairway(Photo(5), tt.largest(fairway), 8.0)
narrow = box(10, 45, 290, 75)
kept, kept_stats = tt.split_semi_rough([Photo(3, rim=0), Photo(4, rim=0)], [narrow], line, Polygon())
bitten = box(0, 0, 60, 30).difference(box(28, 27, 32, 30.5))
frayed = Polygon([(0, 0)] + [(i * 2.0, -0.8 * (i % 2)) for i in range(1, 30)] + [(60, 0), (60, 30), (0, 30)])
a, b = tt.mower_smooth(bitten, 3.0), tt.mower_smooth(frayed, 3.0)
print(json.dumps(dict(snapped=[snapped.area, bool(snapped.contains(Point(150, 74))), bool(snapped.contains(Point(150, 77))), 'kept' in snap_stats],
  status=stats['status'], area=fairway.area, inside=bool(fairway.contains(Point(150, 72))), rim=bool(fairway.contains(Point(150, 79))),
  share=stats['fairwayShareOfMown'], kept=kept_stats['status'] == 'kept' or abs(unary_union(kept).area / narrow.area - 1) < 0.08,
  bite=[a.area / bitten.area, bool(a.contains(Point(30, 28.5))), bool(a.contains(Point(10, 29.4))), bool(a.contains(Point(10, 30.6)))],
  fray=[b.area / frayed.area, float(b.exterior.length)])))
`;
  const run = spawnSync(PIXI, ['run', '--manifest-path', path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python', '-c', script], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout.trim().split('\n').at(-1));
  assert.equal(out.status, 'split');
  assert.ok(out.area / (280 * 30) > 0.8 && out.area / (280 * 30) < 1.05, `the split is the 30 m strip, a little inside its edge: ${out.area} m2`);
  assert.ok(Math.abs(out.snapped[0] / (280 * 30) - 1) < 0.04, `snapped, the fairway is the 30 m strip: ${out.snapped[0]} m2`);
  assert.deepEqual(out.snapped.slice(1), [true, false, false], 'the snap puts the edge on the strip edge: 1 m inside it, 2 m out');
  assert.deepEqual([out.inside, out.rim], [true, false], 'the semi-rough rim is left out, the fairway edge kept');
  assert.equal(out.kept, true, 'mown ground with no semi-rough round it stays whole');
  assert.ok(Math.abs(out.bite[0] - 1) < 0.01, `the area is kept: ${out.bite[0]}`);
  assert.deepEqual(out.bite.slice(1), [true, true, false], 'the bite is mown over, and the straight edge stays where it was');
  assert.ok(Math.abs(out.fray[0] - 1) < 0.01 && out.fray[1] < 180 && out.fray[1] > 160, `a frayed edge comes out straight, its corners turned as a mower turns: ${out.fray}`);
});

test('compileGridCourse keeps reviewed tee marks on their platform, far boxes, and only the policies a course asks for', () => {
  const frame = { easting: 649094.5, northing: 6598568.5, latitude: 59.498973, longitude: 17.633749 };
  const E = dx => frame.easting + dx;
  const N = dz => frame.northing - dz;
  const rect = (x0, z0, x1, z1) => [[E(x0), N(z0)], [E(x1), N(z0)], [E(x1), N(z1)], [E(x0), N(z1)], [E(x0), N(z0)]];
  const crs = { type: 'name', properties: { name: 'EPSG:3006' } };
  const holes = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, par: i % 3 === 0 ? 3 : i % 3 === 1 ? 4 : 5, index: i * 2 + 1, lengths: { club: 130 + i * 25 } }));
  const card = { par: { front: 36, total: 36 }, tees: [{ id: 'club', name: 'Club', total: holes.reduce((s, h) => s + h.lengths.club, 0) }], holes };
  const at = h => -100 + h.number * 10;
  const build = (mark, placement, bayProperties = { bayPitch: 3 }, extraFacilities = []) => compileGridCourse({
    groundId: 'g', slug: 'g-one', frame, card,
    guideNotes: { schemaVersion: 1, holes: holes.map(h => ({ n: h.number, name: `Hole ${h.number}`, note: 'Synthetic unit test hole description.', basis: 'unit-test' })) },
    routesGeoJson: { type: 'FeatureCollection', crs, features: holes.map(h => ({ type: 'Feature', id: `r${h.number}`, properties: { hole: h.number }, geometry: { type: 'LineString', coordinates: [[E(at(h)), N(-50)], [E(at(h)), N(100)]] } })) },
    surfacesGeoJson: { type: 'FeatureCollection', crs, features: holes.flatMap(h => [
      { type: 'Feature', id: `g${h.number}`, properties: { kind: 'green', hole: h.number }, geometry: { type: 'Polygon', coordinates: [rect(at(h) - 4, 90, at(h) + 4, 110)] } },
      { type: 'Feature', id: `t${h.number}`, properties: { kind: 'tee', hole: h.number, teeIds: ['club'], teeMarks: { club: [E(at(h) + mark), N(-48)] } }, geometry: { type: 'Polygon', coordinates: [rect(at(h) - 4, -55, at(h) + 4, -45)] } },
    ]) },
    facilitiesGeoJson: { type: 'FeatureCollection', crs, features: [{ type: 'Feature', id: 'rf', properties: { kind: 'range_fairway' }, geometry: { type: 'Polygon', coordinates: [rect(20, 20, 60, 40)] } },
      { type: 'Feature', id: 'bays', properties: { kind: 'range_bay_line', ...bayProperties }, geometry: { type: 'LineString', coordinates: [[E(20), N(10)], [E(30), N(10)], [E(32), N(10)]] } }, ...extraFacilities] },
    contextGeoJson: { type: 'FeatureCollection', crs, features: [
      { type: 'Feature', id: 'tagged-drain', properties: { tags: { waterway: 'drain', width: '4.4' } },
        geometry: { type: 'LineString', coordinates: [[E(45), N(20)], [E(55), N(20)]] } },
      { type: 'Feature', id: 'copse', properties: { tags: { landuse: 'forest' } }, geometry: {
        type: 'MultiPolygon', coordinates: [[rect(15, 15, 50, 50), rect(20, 20, 30, 30)], [rect(70, 50, 75, 55)]],
      } },
      { type: 'Feature', id: 'field', properties: { tags: { landuse: 'farmland' } },
        geometry: { type: 'Polygon', coordinates: [rect(0, 0, 60, 60), rect(20, 20, 35, 40)] } },
      { type: 'Feature', id: 'b1', properties: { tags: { building: 'semidetached_house', 'building:levels': '2' } }, geometry: { type: 'Polygon', coordinates: [rect(70, 70, 80, 80)] } },
      { type: 'Feature', id: 'p1', properties: { tags: { amenity: 'parking' } }, geometry: { type: 'Polygon', coordinates: [rect(90, 70, 110, 80)] } },
      { type: 'Feature', id: 's1', properties: { tags: { highway: 'service' } }, geometry: { type: 'LineString', coordinates: [[E(0), N(120)], [E(40), N(120)]] } },
    ] },
    farBuildings: [[1500, -900, 12, 6, 0.4, 2, 9.6]], placement,
    fineTerrain: { float32: new Float32Array(513 * 513).fill(12.5), side: 513, spacing: 1, x0: -256, z0: -256, sha256: 'a'.repeat(64) },
  });
  const { model } = build(1.5, { objectPlacement: null, vegetationPlacement: null, terrainPlacement: null });
  assert.deepEqual(model.holes[2].tees.marks[0].c, [at(holes[2]) + 1.5, -48]);
  assert.equal(model.holes[2].tees.marks[0].sourcePadId, 't3');
  assert.equal(model.holes[2].tees.markerLayout, 'separate-reviewed-colours');
  assert.equal('teeMarks' in model.holes[2].tees.pads[0], false);
  assert.equal('objectPlacement' in model.infra, false);
  assert.equal('wayfindingPlacement' in model.infra, false);
  const signedGround = build(1.5, { objectPlacement: null, wayfindingPlacement: 'mapped-only' }).model;
  assert.equal(signedGround.infra.wayfindingPlacement, 'mapped-only');
  assert.equal('objectPlacement' in signedGround.infra, false);
  assert.throws(() => build(1.5, { wayfindingPlacement: 'guess' }), /wayfindingPlacement/);
  assert.equal(model.infra.bridgePlacement, 'mapped-only');
  assert.deepEqual(model.infra.farB, [[1500, -900, 12, 6, 0.4, 2, 9.6]]);
  assert.deepEqual([model.infra.buildings[0].kind, model.infra.buildings[0].h], ['semidetached_house', 6.8]);
  assert.equal('cars' in model.infra.parking[0], false);
  assert.equal(model.infra.tracks[0].kind, 'service');
  assert.equal(model.streams.find(stream => stream.id === 'tagged-drain').w, 4.4, 'both stream renderers take a full width in metres');
  assert.deepEqual(model.infra.landuse.find(area => area.id === 'copse-p0').innerRings, model.vegetation.forest[0].innerRings);
  assert.ok(Array.isArray(model.vegetation.forest[1]));
  assert.deepEqual(model.infra.landuse.find(area => area.id === 'field').innerRings,
    [[[20, 20], [35, 20], [35, 40], [20, 40]]]);
  const context = { features: [{ id: 'field', properties: { tags: { landuse: 'farmland' } },
    geometry: { type: 'Polygon', coordinates: [rect(0, 0, 60, 60), rect(20, 20, 35, 40)] } }] };
  assert.deepEqual(landuseIslandErrors(context, frame, model.infra.landuse), []);
  const wood = { features: [{ ...context.features[0], id: 'wood', properties: { tags: { natural: 'wood' } } }] };
  const compiledField = model.infra.landuse.find(area => area.id === 'field');
  assert.match(landuseIslandErrors(wood, frame, [], { wood: [compiledField.ring] })[0], /wood:.*island/);
  assert.deepEqual(landuseIslandErrors(wood, frame, [], { wood: [compiledField] }), []);

  assert.match(landuseIslandErrors(context, frame, [{ id: 'field', ring: model.infra.landuse[0].ring }])[0], /field:.*island/);
  assert.equal(model.scenery.fairways.length, 1);
  // a range's bay line becomes its bays, one every pitch along the line and across its bends, and is no mapped feature
  assert.deepEqual(model.scenery.rangeFacilities.bays.map(([x]) => x), [20, 23, 26, 29, 32]);
  assert.equal(model.scenery.rangeFacilities.bayPitch, 3);
  const target = { type: 'Feature', id: 'target', properties: { kind: 'practice_green' },
    geometry: { type: 'Polygon', coordinates: [rect(70, 40, 85, 55), rect(73, 43, 76, 46)] } };
  const makeFlag = (x, z) => ({ type: 'Feature', id: 'target-flag', properties: { kind: 'practice_flag',
    parentFacilityId: 'target', sourceId: 'dated-source' }, geometry: { type: 'Point', coordinates: [E(x), N(z)] } });
  const practice = extra => build(1.5, {}, {}, extra).model.scenery.mappedFeatures.find(f => f.id === 'target');
  assert.deepEqual(practice([makeFlag(80, 50), target]).practiceFlag, { id: 'target-flag', c: [80, 50], sourceId: 'dated-source' });
  assert.equal(practice([target]).practiceFlag, undefined);
  for (const flags of [[makeFlag(90, 50)], [makeFlag(75, 45)], [makeFlag(80, 50), makeFlag(81, 50)]])
    assert.throws(() => practice([target, ...flags]), /one photographed target/);
  assert.equal('matFootprint' in model.scenery.rangeFacilities, false);
  const matFootprint = { matAlong: 1.8, matAcross: 1.4, pavingAcross: 2, terminalMargin: 0, pavingLift: 0.02, backingHeight: 0, survey: 'reference/range.json' };
  const stations = { placement: 'mat-centres', centreEvidence: 'individual surveyed stations', dividers: false };
  assert.equal('matFootprint' in build(1.5, {}, stations).model.scenery.rangeFacilities, false);
  assert.deepEqual(build(1.5, {}, { ...stations, matFootprint }).model.scenery.rangeFacilities.matFootprint, matFootprint);
  assert.throws(() => build(1.5, {}, { bayPitch: 3, matFootprint }), /matFootprint requires individual mat centres/);
  for (const [field, value] of [['matAlong', 0], ['matAcross', '1'], ['pavingAcross', 1], ['terminalMargin', -1],
    ['pavingLift', null], ['backingHeight', undefined], ['survey', '']]) {
    assert.throws(() => build(1.5, {}, { ...stations, matFootprint: { ...matFootprint, [field]: value } }), /bays: matFootprint/);
  }
  assert.ok(!model.scenery.mappedFeatures.some(f => f.kind === 'range_bay_line'));
  assert.throws(() => build(9, {}), /reviewed mark lies outside its platform/);
  assert.equal(build(1.5, {}).model.infra.objectPlacement, 'mapped-only');
});

test('dated fairway references reject the original bows and retain their neighbouring cuts', () => {
  const snapshot = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/course-geo/mapping/fixtures/fairway-edge-baseline.json')));
  const baseline = ground => {
    const evidence = JSON.parse(fs.readFileSync(path.join(ROOT, ground + 'build/mapping/fairway-edges.json')));
    const rings = snapshot.clippedPolygons[ground];
    const features = Object.entries(rings).map(([id, ring]) => ({ id, properties: { kind: 'fairway', hole: Number(id.split('-').at(-2)) },
      geometry: { type: 'Polygon', coordinates: [ring] } }));
    const surfaces = { crs: { properties: { name: 'EPSG:3006' } }, provenance: { imagery: evidence.sourceId, imagerySha256: evidence.sources }, features };
    return { surfaces, evidence: { ...evidence, uncertain: [], turfControls: [], arcs: evidence.arcs.filter(a => rings[a.featureId]) } };
  };
  const tjusta = baseline('tjusta');
  const original = assessFairwayEdges(tjusta.surfaces, tjusta.evidence);
  const arc = id => original.arcs.find(a => a.id === id);
  for (const id of ['1-north-bow', '7-east-bow', '14-north-bow', '11-west-blind']) assert.equal(arc(id).status, 'failed');
  for (const id of ['1-adjacent-north', '7-adjacent-east', '14-adjacent-north']) assert.equal(arc(id).status, 'passed');
  assert.equal(arc('11-adjacent-west').status, 'passed');
  const held = tjusta.surfaces.features.find(f => f.id === 'tjusta-fairway-11-2');
  held.geometry.coordinates = [snapshot.unguidedHoldout[held.id]];
  const unguided = assessFairwayEdges(tjusta.surfaces, tjusta.evidence);
  assert.equal(unguided.arcs.find(a => a.id === '11-west-blind').status, 'failed');
  assert.equal(unguided.arcs.find(a => a.id === '11-adjacent-west').status, 'passed');
  assert.ok(arc('7-east-bow').longestAdjacentFailureMetres >= 20);
  assert.ok(arc('7-east-bow').samples.every(s => s.axisErrorMetres < -10));
  const stadium = baseline('brohof');
  const before = assessFairwayEdges(stadium.surfaces, stadium.evidence);
  assert.equal(before.arcs.find(a => a.id === '1-east-open').status, 'passed');
  assert.equal(before.arcs.find(a => a.id === '4-north-blind').status, 'failed');
  // Transfer the size of Tjusta 7's inward bite to the clean Stadium edge. This mutation is synthetic.
  const clean = stadium.surfaces.features.find(f => f.id === 'stadium-fairway-01-1');
  for (const p of clean.geometry.coordinates[0]) {
    const notch = Math.max(0, 1 - Math.abs(p[1] - 6598325) / 18);
    p[0] -= 14 * notch;
  }
  assert.equal(assessFairwayEdges(stadium.surfaces, stadium.evidence).arcs.find(a => a.id === '1-east-open').status, 'failed');
  stadium.surfaces.provenance.imagerySha256 = {};
  assert.match(assessFairwayEdges(stadium.surfaces, stadium.evidence).errors[0], /imagery changed/);
});

test('fairway turf controls preserve the approach and exclude a confirmed collar in the drawn polygons', () => {
  const read = file => JSON.parse(fs.readFileSync(path.join(ROOT, file)));
  const surfaces = read('tjustabuild/mapping/playing-surfaces.geojson'), evidence = read('tjustabuild/mapping/fairway-edges.json');
  const historic = read('packages/course-geo/mapping/fixtures/green-surround-controls.json').clippedPolygons;
  const before = structuredClone(surfaces);
  for (const f of before.features) if (historic[f.id]) f.geometry.coordinates = [historic[f.id]];
  const wrapped = assessFairwayEdges(before, evidence);
  assert.equal(wrapped.turfControls.filter(c => c.role === 'calibration' && c.insideClearanceMetres > 0 && c.outsideClearanceMetres < 0).length, 3);

  const corrected = assessFairwayEdges(surfaces, evidence);
  const southernCut = result => result.arcs.find(a => a.id === '11-2-southern-approach-cut');
  // The November fixture ends before the westernmost station. Its two remaining
  // sections followed the outside of the darker mown belt, beside the rock.
  assert.deepEqual(southernCut(wrapped).samples.map(s => s.axisErrorMetres), [null, 15.621, 16.81]);
  assert.equal(southernCut(corrected).status, 'passed');
  const firstCut = result => result.turfControls.find(c => c.id === '11-2-june-short-turf-and-first-cut');
  assert.equal(firstCut(wrapped).status, 'failed');
  assert.equal(firstCut(corrected).status, 'passed');
  assert.equal(corrected.turfControls.filter(c => c.status === 'passed').length, evidence.turfControls.length);

  const stadium = read('brohofbuild/mapping/playing-surfaces.geojson');
  const control = read('brohofbuild/mapping/fairway-edges.json');
  const arc = control.arcs.find(a => a.id === '1-east-open');
  const { station, cut } = arc.stations[2];
  control.turfControls = [{ id: 'stadium-open-east', featureId: arc.featureId, tile: arc.tile,
    inside: [cut - 5, station], outside: [cut + 5, station], observation: 'Five metres either side of the dated open east cut.' }];
  assert.equal(assessFairwayEdges(stadium, control).turfControls[0].status, 'passed');
  // Simulate a second component including the non-fairway side while the actual playing edge stays correct.
  const extra = structuredClone(stadium.features.find(f => f.id === arc.featureId));
  extra.id += '-injected'; extra.geometry.coordinates = [[[cut + 3, station - 2], [cut + 7, station - 2],
    [cut + 7, station + 2], [cut + 3, station + 2], [cut + 3, station - 2]]];
  stadium.features.push(extra);
  assert.match(assessFairwayEdges(stadium, control).errors.join(' '), /stadium-open-east paints observed non-fairway turf/);
});

test('fairway evidence distinguishes a missing registered set, unsupported layouts and unreadable pieces', t => {
  const empty = tempDir(t);
  assert.equal(fairwayEdgeAssessment(empty).status, 'unmeasured');
  fs.mkdirSync(path.join(empty, 'mapping'));
  const strict = { requireMeasured: true };
  assert.equal(fairwayEdgeAssessment(empty, strict).status, 'failed');
  const collection = JSON.parse(fs.readFileSync(path.join(ROOT, 'tjustabuild/mapping/playing-surfaces.geojson')));
  const surfacesPath = path.join(empty, 'mapping/playing-surfaces.geojson');
  fs.writeFileSync(surfacesPath, JSON.stringify(collection));
  assert.match(fairwayEdgeAssessment(empty, strict).errors.join(' '), /traced fairway pieces lack independent dated measurements/);
  const canonical = path.join(empty, 'mapping/fairway-edges.json');
  fs.copyFileSync(path.join(ROOT, 'tjustabuild/mapping/fairway-edges.json'), canonical);
  assert.equal(fairwayEdgeAssessment(empty, strict).status, 'sampled');
  const limited = JSON.parse(fs.readFileSync(canonical));
  const left = 'tjusta-fairway-09-2', right = 'tjusta-fairway-15-1';
  limited.uncertain = limited.uncertain.filter(note => note.featureId !== left);
  assert.ok(limited.arcs.some(arc => arc.featureId === right), 'the nearby uphill landing has a measured cut');
  limited.arcs = limited.arcs.filter(arc => arc.featureId !== right);
  limited.uncertain.find(note => note.featureId === right).sources = ['absent-flight'];
  fs.writeFileSync(canonical, JSON.stringify(limited));
  const incomplete = fairwayEdgeAssessment(empty, strict);
  assert.equal(incomplete.status, 'failed');
  assert.deepEqual(incomplete.features.filter(f => f.coverage === 'missing').map(f => f.id).sort(), [left, right]);
  fs.rmSync(canonical);
  fs.writeFileSync(surfacesPath, JSON.stringify({ ...collection, features: [] }));
  assert.equal(fairwayEdgeAssessment(empty, strict).status, 'failed');
  fs.writeFileSync(surfacesPath, JSON.stringify({ ...collection, features: collection.features.filter(f => f.properties.kind === 'green') }));
  assert.equal(fairwayEdgeAssessment(empty, strict).status, 'no-fairways');
  fs.writeFileSync(path.join(empty, 'mapping/trace-config.json'), JSON.stringify({ courses: [
    { outDir: path.basename(empty) + '/mapping', fairwayEdgeEvidence: 'missing.json' }] }));
  fs.copyFileSync(path.join(ROOT, 'tjustabuild/mapping/fairway-edges.json'), canonical);
  assert.equal(fairwayEdgeAssessment(empty).status, 'failed');
  const current = fairwayEdgeAssessment(path.join(ROOT, 'tjustabuild'));
  assert.ok(current.features.find(f => f.id === 'tjusta-fairway-08-1'));
  const currentSurfaces = JSON.parse(fs.readFileSync(path.join(ROOT, 'tjustabuild/mapping/playing-surfaces.geojson')));
  const droneRetirement = 'tjusta-fairway-15-2';
  assert.ok(current.retirements.some(r => r.featureId === droneRetirement));
  assert.ok(current.features.find(f => f.id === 'tjusta-fairway-15-1' && f.coverage === 'measured'));
  assert.ok(current.features.find(f => f.id === 'tjusta-fairway-07-3' && f.coverage === 'measured'));
  const unsigned = structuredClone(currentSurfaces);
  unsigned.provenance.retiredFairways = unsigned.provenance.retiredFairways.filter(r => r.featureId !== droneRetirement);
  assert.match(assessFairwayEdges(unsigned, JSON.parse(fs.readFileSync(canonical)), strict).errors.join(' '),
    /Incomplete disposition for tjusta-fairway-15-2/);
  const fairways = currentSurfaces.features.filter(f => f.properties.kind === 'fairway');
  assert.equal(current.features.length, fairways.length);
  const fairwayHoles = new Set(fairways.map(f => f.properties.hole));
  assert.deepEqual(new Set(current.holes.map(h => h.hole)), fairwayHoles);
  // A hole whose complete fairway was retired must retain its source decision.
  const greens = currentSurfaces.features.filter(f => f.properties.kind === 'green');
  for (const { properties: { hole } } of greens) {
    const prefix = 'tjusta-fairway-' + String(hole).padStart(2, '0') + '-';
    assert.ok(fairwayHoles.has(hole) || current.retirements.some(r => r.featureId.startsWith(prefix)), 'undocumented hole ' + hole);
  }
});

test('the continuous photo fit protects exclusions and rejects unsupported reviewed edges', { skip: NEEDS_MAPPING }, () => {
  const run = spawnSync(PIXI, ['run', '--manifest-path', path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen',
    'python', path.join(ROOT, 'packages/course-geo/mapping/fairway_edge_fit_test.py')], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
});

test('a stale emitted vector fails the vertex check even when it has the right shape and count', () => {
  const ring = [[0, 0], [10, 0], [8, 8], [0, 0]];
  const feature = { id: 'fairway', properties: { kind: 'fairway', hole: 1 }, geometry: { type: 'Polygon', coordinates: [ring] } };
  const local = ring.slice(0, -1).map(([e, n]) => [e, -n]);
  const model = { holes: [{ n: 1, fairway: { rings: [local] } }], infra: { preserveMappedBoundaries: true } };
  const frame = { easting: 0, northing: 0 };
  const current = checkExportedFairways({ features: [feature] }, frame, model, model, null);
  assert.equal(current.vertices, 3);
  assert.equal(current.maximumVertexErrorMetres, 0);
  assert.deepEqual(current.errors, []);
  const stale = structuredClone(model);
  stale.holes[0].fairway.rings[0][1][0] += 2;
  assert.match(checkExportedFairways({ features: [feature] }, frame, model, stale, null).errors[0], /changed in model or pack/);
});

test('native putting/collar stations reject the archived 427 m2 green and pass each current representation', t => {
  const historical = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/course-geo/mapping/fixtures/tjusta-historical-outer-collar.json')));
  const dir = path.join(ROOT, 'tjustabuild/mapping');
  const surfaces = JSON.parse(fs.readFileSync(path.join(dir, 'playing-surfaces.geojson')));
  const evidence = JSON.parse(fs.readFileSync(path.join(dir, 'green-edges.json')));
  const before = { ...surfaces, features: surfaces.features.map(f => f.id === historical.feature.id ? historical.feature : f) };
  const failed = assessGreenEdges(before, evidence);
  const archivedRing = historical.feature.geometry.coordinates[0];
  const [e0, n0] = archivedRing[0];
  const twiceArea = archivedRing.slice(1).reduce((sum, [e, n], i) => sum
    + (archivedRing[i][0] - e0) * (n - n0) - (archivedRing[i][1] - n0) * (e - e0), 0);
  assert.equal(Math.round(Math.abs(twiceArea) * 500000) / 1e6, historical.areaSquareMetres);
  assert.equal(historical.areaSquareMetres, 427.41565);
  const oldSurfaces = path.join(tempDir(t), 'outer-collar.geojson');
  fs.writeFileSync(oldSurfaces, JSON.stringify(before));
  const cli = spawnSync(process.execPath, ['packages/course-geo/mapping/green-edge.mjs', '--build', 'tjustabuild',
    '--surfaces', oldSurfaces, '--check', '--json'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(cli.status, 1, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).errors.length, 3);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.samples.filter(s => !s.ok).length, 3);
  assert.ok(failed.samples.filter(s => !s.ok).every(s => s.coordinate < s.collar), JSON.stringify(failed.samples));
  for (const [build, slug, count, unmeasured] of [['tjustabuild', 'tjusta', 42, 4], ['brohofbuild', 'bro-hof-stadium', 4, 17]]) {
    const report = greenEdgeAssessment(path.join(ROOT, build), { pack: path.join(ROOT, 'apps/golf/public/courses', slug, 'pack.bin') });
    assert.equal(report.status, 'sampled', report.errors.join('\n'));
    for (const mode of ['trace', 'model', 'light', 'detailed']) assert.equal(report.samples.filter(s => s.mode === mode && s.ok).length, count);
    assert.equal(report.unmeasured.length, unmeasured);
  }
  assert.equal(greenEdgeAssessment(path.join(ROOT, 'brohofcastlebuild')).status, 'unmeasured');
  assert.equal(assessGreenEdges(surfaces, { ...evidence, sha256: '0'.repeat(64) }).status, 'failed');
  const staleTile = { tile: 'mid-e-2025.tif', captured: evidence.captured, sha256: '0'.repeat(64) };
  assert.equal(assessGreenEdges(surfaces, { ...evidence, additionalTiles: [staleTile] }).status, 'failed');
  const elsewhere = { ...evidence, arcs: evidence.arcs.map(a => ({ ...a, tile: 'unverified.tif' })) };
  assert.equal(assessGreenEdges(surfaces, elsewhere).status, 'failed');
  const model = JSON.parse(fs.readFileSync(path.join(ROOT,'tjustabuild/course-model.json')));
  const frame = JSON.parse(fs.readFileSync(path.join(dir,'course-input.json'))).frame;
  const vectors = structuredClone(model);
  const oldLocal = historical.feature.geometry.coordinates[0].slice(0,-1).map(([e,n]) => [e - frame.easting, frame.northing - n]);
  vectors.holes.find(h => h.n === 3).green.ring = oldLocal;
  const exportedRed = assessGreenEdges(surfaces, evidence, { model, vectors, frame });
  assert.equal(exportedRed.status, 'failed');
  assert.deepEqual(new Set(exportedRed.samples.filter(s => !s.ok).map(s => s.mode)), new Set(['light','detailed']));
  assert.ok(exportedRed.samples.filter(s => ['model','trace'].includes(s.mode)).every(s => s.ok));
});


test('unrestricted green fits miss seven frozen stations and the corrected joins preserve the adjacent exterior', () => {
  const read = file => JSON.parse(fs.readFileSync(path.join(ROOT, file)));
  const surfaces = read('tjustabuild/mapping/playing-surfaces.geojson');
  const evidence = read('tjustabuild/mapping/green-edges.json');
  const receipt = read('geo_data/course-v2/tjusta/acquisition/putting-collar-arcs.json');
  const decisions = read('tjustabuild/mapping/decisions.json').holes;
  for (const arc of receipt.arcs) {
    const feature = surfaces.features.find(f => f.id === arc.feature);
    const reviewed = decisions[feature.properties.hole].green.reviewedArc;
    const current = feature.geometry.coordinates[0].slice(0,-1);
    const first = current.findIndex(p => p[0] === arc.joins[0][0] && p[1] === arc.joins[0][1]);
    assert.ok(first >= 0, arc.id);
    const ordered = [...current.slice(first), ...current.slice(0, first)];
    assert.deepEqual(ordered.slice(0, reviewed.points.length), reviewed.points);
    const old = [...arc.priorArc, ...ordered.slice(reviewed.points.length)];
    feature.geometry.coordinates = [[...old, old[0]]];
  }
  const original = assessGreenEdges(surfaces, evidence);
  assert.deepEqual(original.samples.filter(s => !s.ok).map(s => s.hole), [7,7,7,10,10,10,15]);
  assert.deepEqual(evidence.additionalSurvey.sourceLimitedPairs.map(a => a.featureId), ['tjusta-green-02', 'tjusta-green-16']);
});

test('the original three collar overlaps fail the photographic turf controls while a measured Stadium edge passes', () => {
  const read = file => JSON.parse(fs.readFileSync(path.join(ROOT, file)));
  const historic = read('packages/course-geo/mapping/fixtures/green-surround-controls.json');
  const { evidence } = historic;
  const surfaces = { type: 'FeatureCollection', crs: { type: 'name', properties: { name: evidence.crs } },
    provenance: { imagery: evidence.sourceId, imagerySha256: evidence.sources },
    features: Object.entries(historic.clippedPolygons).map(([id, ring]) => ({ id, properties: { kind: 'fairway', hole: Number(id.split('-')[2]) },
      geometry: { type: 'Polygon', coordinates: [ring] } })) };
  const report = assessFairwayEdges(surfaces, evidence);
  assert.equal(report.turfControls.length, 3);
  for (const control of report.turfControls) {
    assert.ok(control.insideClearanceMetres > 0);
    assert.ok(control.outsideClearanceMetres < 0);
    assert.equal(control.status, 'failed');
  }
  const stadium = read('brohofbuild/mapping/playing-surfaces.geojson'), reference = read('brohofbuild/mapping/fairway-edges.json');
  const arc = reference.arcs.find(a => a.id === '1-east-open'), { station, cut } = arc.stations[2];
  const point = { id: 'stadium-open-east', featureId: arc.featureId, tile: arc.tile, inside: [cut - 5, station],
    outside: [cut + 5, station], observation: 'Five metres either side of the dated open east cut.' };
  for (const control of [point, { ...point, outside: undefined }, { ...point, inside: undefined }]) {
    assert.equal(assessFairwayEdges(stadium, { ...reference, turfControls: [control] }).turfControls[0].status, 'passed');
  }
});
