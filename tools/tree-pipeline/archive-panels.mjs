// Private visual evidence only. A plan selects dated three-channel products
// from Lantmäteriet STAC and previously studied windows on the same tile.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashObject, safePath } from '../../packages/course-workflow/io.mjs';
import { archiveRange } from './acquire.mjs';
import { archiveLayout, decodeTile, sha256, tilesForWindow } from './ortho-store.mjs';
import { Canvas } from './panels.mjs';
import { orthoPolicyProblems, safeOrthoUrl } from './source-policy.mjs';

export function checkArchiveItem(item, layout) {
  const { properties: p, assets: { data } } = item;
  const { originEasting: w, originNorthing: n, pixelMetres: step, width, height, tilesAcross, tilesDown } = layout;
  assert.ok(['rgb', 'cir'].includes(p.spektraltyp) && Number.isFinite(Date.parse(p.datetime)), 'Unknown product or acquisition date');
  assert.equal(p['proj:code'], 'EPSG:3006');
  assert.ok([width, height, layout.tileWidth, layout.tileLength].every(x => Number.isSafeInteger(x) && x > 0),
    'Invalid tile dimensions');
  assert.ok(Number.isFinite(step) && step > 0 && step === p.upplosning && step === layout.pixelScale[1],
    'Different native resolution');
  assert.deepEqual(layout.tiepoint.slice(0, 3), [0, 0, 0]);
  assert.deepEqual(p['proj:bbox'], [w, n - height * step, w + width * step, n]);
  assert.deepEqual(data['proj:shape'], [height, width]);
  assert.equal(layout.tileOffsets.length, tilesAcross * tilesDown);
  assert.equal(layout.tileByteCounts.length, tilesAcross * tilesDown);
}

export function archiveCrop(layout, tiles, box, metresPerPixel) {
  const [west, south, east, north] = box;
  const { pixelMetres, originEasting, originNorthing, width, height, tileWidth, tileLength, tilesAcross } = layout;
  assert.ok(layout.samplesPerPixel === 3 && west >= originEasting && north <= originNorthing &&
    east <= originEasting + width * pixelMetres && south >= originNorthing - height * pixelMetres,
  'Review window outside the archive item');
  const cols = (east - west) / metresPerPixel, rows = (north - south) / metresPerPixel;
  assert.ok([cols, rows].every(v => Number.isInteger(v) && v > 0 && v <= 4096), 'Invalid display dimensions');
  // Sample the centre of each display pixel. Nearest-neighbour magnification
  // preserves source values and does not add apparent photographic detail.
  const canvas = new Canvas(cols, rows);
  for (let y = 0; y < rows; y++) {
    const row = Math.floor((originNorthing - north + (y + 0.5) * metresPerPixel) / pixelMetres);
    for (let x = 0; x < cols; x++) {
      const col = Math.floor((west - originEasting + (x + 0.5) * metresPerPixel) / pixelMetres);
      const tile = tiles.get(Math.floor(row / tileLength) * tilesAcross + Math.floor(col / tileWidth));
      const offset = ((row % tileLength) * tileWidth + col % tileWidth) * 3;
      tile.copy(canvas.rgb, (y * cols + x) * 3, offset, offset + 3);
    }
  }
  return canvas;
}

export async function archivePanels(plan, directory, fetchRange) {
  const { groundId, sites, items, metresPerPixel } = plan;
  assert.ok(groundId && Array.isArray(items) && items.length && Object.keys(sites).length &&
    Number.isFinite(metresPerPixel) && metresPerPixel > 0, 'Missing sites, products or display scale');
  const checkKey = k => assert.match(k, /^[a-z0-9_-]+$/i);
  for (const [site, box] of Object.entries(sites)) {
    checkKey(site);
    assert.ok(Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) &&
      box[2] > box[0] && box[3] > box[1], 'Invalid site ' + site);
  }
  assert.deepEqual(orthoPolicyProblems(items), []);
  const ledger = { groundId, purpose: 'development', planSha256: hashObject(plan), metresPerPixel, sites, sources: [] };
  const names = new Set();
  const file = name => safePath(directory, name);
  if (fetchRange) {
    fs.mkdirSync(directory);
    fs.mkdirSync(file('tiles'));
    fs.mkdirSync(file('panels'));
  }
  const receipt = file('archive.json');
  const previous = fetchRange ? null : JSON.parse(fs.readFileSync(receipt));
  if (previous) assert.equal(previous.planSha256, ledger.planSha256, 'Changed archive plan');
  for (const item of items) {
    checkKey(item.id);
    const asset = item.assets.data, url = safeOrthoUrl(asset.href);
    const size = asset['file:size'];
    const source = { id: item.id, collection: item.collection, date: item.properties.datetime,
      kind: item.properties.spektraltyp, nativeMetres: item.properties.upplosning, tiles: {}, panels: {} };
    ledger.sources.push(source);
    async function read(key, offset, length) {
      const dest = file('tiles/' + item.id + '-' + key + '.bin');
      assert.ok([offset, length, size].every(Number.isSafeInteger) && length > 0 &&
        offset >= 0 && offset + length <= size, 'Invalid archive range');
      if (fetchRange) {
        const { buffer, total } = await fetchRange(url.href, offset, length);
        assert.equal(total, size);
        assert.equal(buffer.length, length);
        fs.writeFileSync(dest, buffer, { flag: 'wx' });
      }
      const bytes = fs.readFileSync(dest);
      assert.equal(bytes.length, length);
      source.tiles[key] = sha256(bytes);
      if (previous) assert.equal(source.tiles[key], previous.sources[ledger.sources.length - 1].tiles[key], 'Changed archive bytes');
      return bytes;
    }
    const layout = archiveLayout(await read('header', 0, 65536));
    checkArchiveItem(item, layout);
    const tiles = new Map();
    for (const [site, box] of Object.entries(sites)) {
      for (const i of tilesForWindow(layout, box)) if (!tiles.has(i)) {
        const bytes = await read(i, layout.tileOffsets[i], layout.tileByteCounts[i]);
        tiles.set(i, decodeTile(layout, bytes));
      }
      const name = [site, source.date.slice(0, 10), source.kind].join('-') + '.png';
      assert.ok(!names.has(name), 'Duplicate archive panel ' + name);
      names.add(name);
      const bytes = archiveCrop(layout, tiles, box, metresPerPixel).png();
      source.panels[name] = sha256(bytes);
      const dest = file('panels/' + name);
      if (fetchRange) fs.writeFileSync(dest, bytes, { flag: 'wx' });
      else assert.equal(sha256(fs.readFileSync(dest)), source.panels[name], 'Changed archive image');
    }
  }
  if (previous) assert.deepEqual(ledger, previous);
  else fs.writeFileSync(receipt, JSON.stringify(ledger, null, 2) + '\n', { flag: 'wx' });
  return ledger;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [source, directory, flag] = process.argv.slice(2);
  if (!source || !directory || (flag && flag !== '--fetch') || process.argv.length > 5)
    throw Error('Usage: archive-panels.mjs PLAN.json PRIVATE_DIRECTORY [--fetch]');
  const plan = JSON.parse(fs.readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
  const result = await archivePanels(plan, directory, flag ? archiveRange : null);
  console.log(result.groundId, result.sources.length, 'verified archive items for', Object.keys(result.sites).length, 'sites');
}
