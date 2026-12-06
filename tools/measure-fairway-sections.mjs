#!/usr/bin/env node
// Compare native RH2000 and published terrain under independently observed fairway cuts.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { readChunk } from '../packages/course-v2/chunk-node.mjs';
import { decodeTerrainGrid } from '../packages/course-v2/terrain-grid.mjs';
import { PATCH_GRIDS, TILE_SEGMENTS } from '../apps/golf/src/map/map-lod.mjs';

const { values } = parseArgs({ options: {
  config: { type: 'string' }, controls: { type: 'string' }, feature: { type: 'string' },
  course: { type: 'string' }, 'raw-root': { type: 'string', default: '.' },
  public: { type: 'string', default: 'apps/golf/public' }, out: { type: 'string' },
} });
if (!values.config || !values.controls || !values.feature) {
  throw new Error('Supply --config <trace-config.json> --controls <fairway-edges.json> --feature <id>. Optional --course <routing>, --raw-root <checkout>, --public <public root>, --out <receipt>.');
}

function verifiedBytes(file, expected) {
  const bytes = fs.readFileSync(file);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== expected) throw new Error(`Digest mismatch on ${file}`);
  return bytes;
}

function readPublicRef(ref) {
  return verifiedBytes(path.join(values.public, ref.url), ref.sha256);
}

// The terrain-grid topology uses NW/SW/NE and NE/SW/SE. The native height grid
// is a continuous bilinear surface. Both interpolations share their vertices.
function heightAt(grid, easting, northing, stride, triangle) {
  const x = (easting - grid.west) / (grid.spacing * stride);
  const y = (grid.north - northing) / (grid.spacing * stride);
  const col = Math.min(Math.floor(x), (grid.width - 1) / stride - 1);
  const row = Math.min(Math.floor(y), (grid.height - 1) / stride - 1);
  const u = x - col, v = y - row;
  if (col < 0 || row < 0 || u > 1 || v > 1) throw new Error('Station outside terrain');
  const at = (dc, dr) => grid.samples[(row + dr) * stride * grid.width + (col + dc) * stride];
  const nw = at(0, 0), ne = at(1, 0), sw = at(0, 1), se = at(1, 1);
  if (![nw, ne, sw, se].every(Number.isFinite)) throw new Error('Missing terrain sample');
  if (triangle) return u + v <= 1
    ? nw + (ne - nw) * u + (sw - nw) * v
    : se + (sw - se) * (1 - u) + (ne - se) * (1 - v);
  return (nw * (1 - u) + ne * u) * (1 - v) + (sw * (1 - u) + se * u) * v;
}

const config = JSON.parse(fs.readFileSync(values.config));
const controls = JSON.parse(fs.readFileSync(values.controls));
const course = values.course || config.groundId;
const arcs = controls.arcs.filter(arc => arc.featureId === values.feature);
if (!arcs.length) throw new Error(`No source stations for ${values.feature}`);
const index = JSON.parse(fs.readFileSync(path.join(values.public, 'courses/v2-index.json')));
const entry = index.courses.find(item => item.slug === course);
if (!entry) throw new Error(`Unknown routing ${course}`);
const layout = JSON.parse(readPublicRef(entry.manifest));
const ground = JSON.parse(readPublicRef(layout.groundManifest));
const terrain = config.terrain;
const raw = verifiedBytes(path.resolve(values['raw-root'], terrain.path), terrain.sha256);
if (raw.length !== 4 * terrain.side ** 2) throw new Error('Unexpected raw raster dimensions');
const native = { samples: new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4),
  width: terrain.side, height: terrain.side, spacing: 1, west: terrain.firstEasting, north: terrain.firstNorthing };
const tiles = new Map(), chunks = {};
function terrainAt(easting, northing) {
  const tile = ground.tiles.find(t => t.lod === 0 && t.bounds.minEasting <= easting && easting < t.bounds.maxEasting &&
    t.bounds.minNorthing < northing && northing <= t.bounds.maxNorthing);
  if (!tile) throw new Error(`No L0 terrain at ${easting}, ${northing}`);
  if (!tiles.has(tile.id)) {
    const ref = tile.layers.terrain;
    const { header, payload } = readChunk(readPublicRef(ref));
    const { width, height, sampleSpacingMetres } = header.grid;
    if (sampleSpacingMetres !== 1 || width !== TILE_SEGMENTS + 1 || height !== width) throw new Error('Expected square L0 1 m terrain');
    tiles.set(tile.id, { samples: decodeTerrainGrid(payload, header.grid), width, height,
      spacing: sampleSpacingMetres, west: tile.bounds.minEasting, north: tile.bounds.maxNorthing });
    chunks[tile.id] = ref.sha256;
  }
  return tiles.get(tile.id);
}

const round = value => Number(value.toFixed(5));
const lightSpacings = PATCH_GRIDS.map(segments => TILE_SEGMENTS / segments).sort((a, b) => a - b);
const meshSpacings = [1, ...lightSpacings];
const sections = [];
for (const arc of arcs) {
  if (!['north', 'south', 'west', 'east'].includes(arc.side)) throw new Error(`Unknown cut orientation ${arc.side}`);
  const meridian = arc.side === 'north' || arc.side === 'south';
  for (const { station, cut } of arc.stations) {
    const samples = [];
    for (let offset = -8; offset <= 8; offset += 0.5) {
      const easting = meridian ? station : cut + offset;
      const northing = meridian ? cut + offset : station;
      const published = terrainAt(easting, northing);
      samples.push([offset, round(heightAt(native, easting, northing, 1, false)),
        ...meshSpacings.map(step => round(heightAt(published, easting, northing, step, true)))]);
    }
    const heights = samples.map(sample => sample[1]);
    sections.push({ arc: arc.id, easting: meridian ? station : cut, northing: meridian ? cut : station,
      offsetAxis: meridian ? 'north' : 'east', minRH2000: Math.min(...heights), maxRH2000: Math.max(...heights),
      maxHalfMetreChange: round(Math.max(...heights.slice(1).map((height, i) => Math.abs(height - heights[i])))),
      maxAbsoluteMeshMinusNative: meshSpacings.map((_, i) => round(Math.max(...samples.map(s => Math.abs(s[2+i] - s[1]))))),
      samples });
  }
}
const report = { schemaVersion: 1, ground: config.groundId, course, featureId: values.feature,
  crs: 'EPSG:3006 / RH2000 metres', sourceId: controls.sourceId, orthoCaptured: controls.captured,
  controlSha256: createHash('sha256').update(fs.readFileSync(values.controls)).digest('hex'),
  nativeSha256: terrain.sha256, groundManifest: layout.groundManifest, chunks,
  sampleIntervalMetres: 0.5, extentMetresFromCut: [-8, 8], meshSpacingsMetres: meshSpacings,
  method: 'Native 1 m bilinear height versus terrain triangles in the published L0 tile. Detailed uses 1 m, light has a variable 2/4/8/16 m patch grid on this tile. Camera-dependent selection, shading and vertical exaggeration are outside this geometry check.',
  sampleColumns: ['offsetMetres', 'nativeRH2000', ...meshSpacings.map(s => `mesh${s}mRH2000`)], sections };
const json = JSON.stringify(report, null, 2).replace(/\[\n\s+([-\d.]+(?:,\n\s+[-\d.]+)+)\n\s*\]/g, (_, cells) => '[' + cells.replace(/,\n\s+/g, ', ') + ']') + '\n';
if (values.out) fs.writeFileSync(values.out, json);
else process.stdout.write(json);
