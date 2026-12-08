// Replay Tjusta's already-used r2 plots against a staged course. The laser mask
// connected to the readers' group/edge marks is a development proxy for a traced
// outline. Only the original windows contribute to the scores.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { checkGroundQuality } from '../check-course-quality.mjs';
import { loadReference, scoreWindows } from './benchmark.mjs';
import { loadGroundConfig } from './config.mjs';
import { loadRaster } from './panels.mjs';
import { insidePolygon, WOODS_AS_CANOPY } from './woodland.mjs';
import { CANOPY_LIMITS, canopyEdgeDistances, woodlandProof } from './woodland-proof.mjs';
import { canopyCells } from './woods-rule.mjs';

// Six 4 m matching distances supply the default context. Check stability with
// other margins from the command line without moving the scored windows.
const [stage, output, context = '24', sourceStage = stage] = process.argv.slice(2);
if (!stage) throw Error('Usage: node tools/tree-pipeline/tjusta-canopy-development.mjs STAGED_DIRECTORY [OUTPUT_JSON] [CONTEXT_METRES] [FROZEN_SOURCE_DIRECTORY]');
const inset = Number(context);
if (!Number.isInteger(inset) || inset < 4 || inset > 96) throw Error('Context must be 4 to 96 whole metres');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const groundId = 'tjusta', repoRoot = process.cwd(), publicRoot = path.resolve(stage, 'public');
const config = loadGroundConfig(repoRoot, groundId);
const reference = loadReference(config, 'r2');
const laser = loadRaster({ paths: { rasters: path.join(sourceStage, 'rasters') } }, 'chm-pitfree-050');
const cells = canopyCells(laser.grid, laser.values, 3);
const grid = read(path.join(sourceStage, 'masks/woods-grid.json'));
const wood = fs.readFileSync(path.join(sourceStage, 'masks/woods-wood.bin'));
if (wood.length !== grid.W * grid.H) throw Error('Wood mask dimensions do not match its grid');
const uncertainBytes = fs.readFileSync(path.join(sourceStage, 'review/uncertain-ground-r2.json'));
const uncertain = JSON.parse(uncertainBytes).patches.flatMap(
  ({ bbox, features }) => features.map(f => ({ bbox, rings: f.geometry.coordinates })));
const windows = reference.windows.windows;
const treePlots = windows.map(({ id, bbox }) => ({ id, includeCrowns: true,
  bbox: bbox.map((value, i) => value + (i < 2 ? -inset : inset)) }));
const { summary } = checkGroundQuality({ groundId, repoRoot, publicRoot, treePlots });
const course = summary.courses.find(c => c.slug === groundId);
const round = n => Math.round(n * 1000) / 1000;
const p95 = values => values.length ? values.sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1] : null;

function sourceFor(window, bbox) {
  const [west, south, east, north] = bbox;
  const width = east - west, height = north - south;
  if (!Number.isInteger(width) || !Number.isInteger(height)) throw Error(window.id + ': non-integral plot dimensions');
  const relevant = uncertain.filter(({ bbox: [w, s, e, n] }) => w < east && e > west && s < north && n > south);
  const uncertainAt = (e, n) => relevant.some(area => insidePolygon(e, n, area.rings));
  const mask = new Uint8Array(width * height), connected = new Uint8Array(mask.length), tops = new Float32Array(mask.length);
  const excluded = new Uint8Array(mask.length);
  const at = (e, n) => {
    const x = Math.floor(e - west), y = Math.floor(north - n);
    return x >= 0 && x < width && y >= 0 && y < height ? y * width + x : -1;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const e = west + x + 0.5, n = north - y - 0.5, i = y * width + x;
    if (uncertainAt(e, n)) {
      excluded[i] = 1;
      continue;
    }
    const lx = Math.floor(e - cells.E0), ly = Math.floor(cells.N0 - n);
    if (lx >= 0 && lx < cells.W && ly >= 0 && ly < cells.H) {
      const k = ly * cells.W + lx;
      tops[i] = cells.top[k];
      connected[i] = Number(cells.can[k] * 2 >= cells.samplesPerCell);
    }
    const wx = Math.floor(e - grid.E0), wy = Math.floor(grid.N0 - n);
    if (wx >= 0 && wx < grid.W && wy >= 0 && wy < grid.H) mask[i] = wood[wy * grid.W + wx];
  }
  const ruleWood = mask.slice();
  const marks = reference.crowns.filter(c => c.window === window.id);
  const stack = [];
  function visit(i) {
    if (i < 0 || !connected[i]) return;
    connected[i] = 0;
    mask[i] = 1;
    stack.push(i);
  }
  for (const c of marks) if (c.stratum !== 'isolated') visit(at(c.easting, c.northing));
  while (stack.length) {
    const i = stack.pop(), x = i % width, y = Math.floor(i / width);
    for (let yy = Math.max(0, y - 1); yy < Math.min(height, y + 2); yy++)
      for (let xx = Math.max(0, x - 1); xx < Math.min(width, x + 2); xx++) visit(yy * width + xx);
  }
  // Exact run-length rectangles let the release scorer apply the same mask to
  // leftover trees and to matching priority. Preserve all frozen ambiguity boxes.
  const standCores = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!mask[y * width + x]) continue;
    const w = west + x, n = north - y;
    while (x + 1 < width && mask[y * width + x + 1]) x++;
    const e = west + x + 1;
    standCores.push({ window: window.id, rings: [[[w,n], [e,n], [e,n-1], [w,n-1], [w,n]]] });
  }
  const scoredMark = c => c.scored && !uncertainAt(c.easting, c.northing) &&
    !standCores.some(area => insidePolygon(c.easting, c.northing, area.rings));
  const localReference = {
    ...reference,
    windows: { ...reference.windows, matchingRule: { ...reference.windows.matchingRule, pairing: 'most-pairs', woods: WOODS_AS_CANOPY } },
    crowns: marks.map(c => ({ ...c, scored: scoredMark(c) })),
    ambiguity: [...reference.ambiguity, ...relevant.map(a => ({ window: window.id, rings: a.rings }))],
    standCores,
  };
  return { width, height, west, north, mask, ruleWood, tops, excluded, localReference };
}

function measure(source, trees) {
  const { width, height, west, north, mask, ruleWood, tops, excluded } = source;
  const drawn = new Uint8Array(mask.length), drawnHeights = [], laserHeights = [];
  for (const tree of trees) {
    const cx = tree.easting - west - 0.5, cy = north - tree.northing - 0.5, radius = tree.radius;
    const disc = [];
    let touches = false, inPlot = false;
    for (let y = Math.max(0, Math.ceil(cy - radius)); y <= Math.min(height - 1, Math.floor(cy + radius)); y++) {
      for (let x = Math.max(0, Math.ceil(cx - radius)); x <= Math.min(width - 1, Math.floor(cx + radius)); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > radius ** 2) continue;
        const i = y * width + x;
        disc.push(i);
        if (!mask[i]) continue;
        touches = true;
        if (x >= inset && x < width - inset && y >= inset && y < height - inset) inPlot = true;
      }
    }
    if (touches) for (const i of disc) drawn[i] = 1;
    if (inPlot) drawnHeights.push(tree.height);
  }
  const blocks = new Map();
  let area = 0, missedM2 = 0, missedInRuleWoodM2 = 0, excessM2 = 0;
  let excludedUncertainM2 = 0;
  for (let y = inset; y < height - inset; y++) for (let x = inset; x < width - inset; x++) {
    const i = y * width + x;
    if (excluded[i]) {
      excludedUncertainM2++;
      continue;
    }
    area += mask[i];
    if (mask[i] && !drawn[i]) {
      missedM2++;
      missedInRuleWoodM2 += ruleWood[i];
    }
    if (drawn[i] && !mask[i]) excessM2++;
    if (mask[i] && tops[i] >= 3) laserHeights.push(tops[i]);
    const key = Math.floor((y - inset) / 20) + ',' + Math.floor((x - inset) / 20);
    const block = blocks.get(key) ?? { area: 0, difference: 0 };
    block.area++;
    block.difference += drawn[i] - mask[i];
    blocks.set(key, block);
  }
  if (area < 25) return null;
  const cover = [...blocks.values()].reduce((s, b) => s + 100 * Math.abs(b.difference) / b.area, 0) / blocks.size;
  const edge = canopyEdgeDistances(mask, drawn, width, height, { inset, minimumGladeM2: 50, excluded });
  const expected = p95(laserHeights), observed = p95(drawnHeights);
  const failures = [];
  if (cover > CANOPY_LIMITS.coverErrorPoints) failures.push('cover');
  if ([edge.sourceToPlayerP95Metres, edge.playerToSourceP95Metres].some(d => d === null || d > CANOPY_LIMITS.edgeMetres)) failures.push('edge');
  if (expected === null || observed === null || Math.abs(expected - observed) > Math.max(CANOPY_LIMITS.heightMetres, CANOPY_LIMITS.heightFraction * expected)) failures.push('height');
  return { areaM2: area, excludedUncertainM2, missedM2, missedInRuleWoodM2, excessM2, coverErrorPoints: round(cover),
    ...edge, expectedHeight: expected, drawnHeight: observed, failures };
}

const modes = ['map', 'detailed', 'detailedLow'];
function totals(rows) {
  const sum = key => rows.reduce((total, row) => total + row[key], 0);
  const tp = sum('tp'), extra = sum('extra'), missed = sum('missed');
  return { tp, extra, missed, precision: tp + extra ? round(tp / (tp + extra)) : null,
    recall: tp + missed ? round(tp / (tp + missed)) : null };
}
const plots = windows.map((window, i) => {
  const source = sourceFor(window, treePlots[i].bbox), r = source.localReference;
  const isolated = { ...r, crowns: r.crowns.map(c => ({ ...c, scored: c.scored && c.stratum === 'isolated' })) };
  const views = Object.fromEntries(modes.map(mode => {
    const trees = course.drawProof.trees.plots[window.id][mode];
    const predictions = new Map([[window.id, trees]]);
    const score = ref => {
      const { tp, extra, missed } = scoreWindows(ref, predictions, [window.id], { individualsOnly: true });
      return { tp, extra, missed };
    };
    return [mode, { freeStanding: score(isolated), allOutside: score(r), canopy: measure(source, trees) }];
  }));
  return { window: window.id, role: window.role, views };
});
const canopy = plots.filter(p => p.views.map.canopy);
const jointPass = canopy.filter(p => modes.every(mode => p.views[mode].canopy?.failures.length === 0)).length;
const scores = Object.fromEntries(modes.map(mode => [mode, {
  freeStanding: totals(plots.map(p => p.views[mode].freeStanding)),
  allOutside: totals(plots.map(p => p.views[mode].allOutside)),
}]));
const rootEntry = read(path.join(publicRoot, 'courses/v2-index.json')).courses.find(c => c.slug === groundId);
const ground = read(path.join(publicRoot, rootEntry.manifest.url)).groundManifest;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sources = { groundSha256: ground.sha256, referenceLockSha256: reference.lockSha256,
  laserSha256: sha(Buffer.from(laser.values.buffer, laser.values.byteOffset, laser.values.byteLength)),
  woodsSha256: sha(wood), uncertainGroundSha256: sha(uncertainBytes) };
if (sources.laserSha256 !== laser.sidecar.sha256) throw Error('Laser raster differs from its sidecar');
// The dated, complete outlines form their own development set. Score every
// selected group in each player, including the ones that failed a prior build.
const setBytes = fs.readFileSync(config.reviewFile('canopy-development-set.json'));
const set = JSON.parse(setBytes);
if (sha(fs.readFileSync(config.reviewFile(set.independentReading.source))) !== set.independentReading.sha256) {
  throw Error('Independent canopy source reading changed');
}
const completeGroups = [];
for (const entry of set.outlines) {
  const proof = woodlandProof(repoRoot, groundId, config.reviewFile(entry.source), publicRoot);
  if (proof.ground !== ground.sha256 || proof.reviewSha256 !== entry.sha256) throw Error('Canopy source or staged ground changed: ' + entry.source);
  for (const id of entry.features) {
    if (completeGroups.some(group => group.id === id)) throw Error('Duplicate development outline: ' + id);
    const views = Object.fromEntries(proof.findings.filter(f => f.feature === id).map(f => [f.mode, f]));
    for (const mode of modes) {
      if (!views[mode]?.measured.outline || !views[mode].measured.height) throw Error('Missing complete outline or height: ' + id + ' ' + mode);
    }
    completeGroups.push({ id, views, pass: modes.every(mode => !views[mode].failures.length) });
  }
}
const completeCanopy = { setSha256: sha(setBytes), checked: completeGroups.length,
  jointPass: completeGroups.filter(group => group.pass).length, groups: completeGroups };
const result = { groundId, round: 'r2', contextMetres: inset, sources, scores, canopyPlots: canopy.length, jointPass, plots, completeCanopy };
if (output) fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ scores, jointPass, canopyPlots: canopy.length,
  completeCanopy: { jointPass: completeCanopy.jointPass, checked: completeCanopy.checked } }, null, 2));
