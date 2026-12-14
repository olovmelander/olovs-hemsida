#!/usr/bin/env node
/* The laser's ground returns (classes 2 and 9) over a box, and its highest return over every square metre, for
   tools/rock-trace.mjs: read from the ground's cached
   COPC items (the tree pipeline's cache) by the repository's own reader, and written as float32 triples (easting and
   northing from the box's south-west corner, height RH2000), with a JSON beside it. A run of its own, so the trace
   holds no point cloud in memory.

   node tools/rock-trace-laser.mjs '{"copcDir":..., "campaigns":..., "items":[...], "box":[w,s,e,n], "out":...}' */
import fs from 'node:fs';
import path from 'node:path';
import { openItem, readWindow } from '../packages/course-geo/copc-reader/copc-window.mjs';
import { localRangeFetch } from './tree-pipeline/canopy.mjs';

const { copcDir, campaigns: campaignsFile, items, box, out } = JSON.parse(process.argv[2]);
const campaigns = JSON.parse(fs.readFileSync(campaignsFile, 'utf8'));
const [w, s, e, n] = box;
const chunks = [];
let count = 0;
const read = [];
/* and the highest return over every square metre (noise left out: classes 7 and 18), so the trace can tell where a
   crown stands over the ground: rock under a crown is not seen from above (`laser-top.f32`, rows from the north) */
const TOP_CELL = 1;
const topCols = Math.ceil((e - w) / TOP_CELL), topRows = Math.ceil((n - s) / TOP_CELL);
const top = new Float32Array(topCols * topRows).fill(NaN);
for (const id of items) {
  const item = campaigns.items.find(entry => entry.id === id);
  if (!item) throw new Error(`${id}: not in ${campaignsFile}`);
  const [x0, y0, x1, y1] = item.projBbox;
  const sub = [Math.max(w, x0), Math.max(s, y0), Math.min(e, x1), Math.min(n, y1)];
  if (sub[0] >= sub[2] || sub[1] >= sub[3]) continue;
  const file = path.join(copcDir, path.basename(new URL(item.assets.data.href).pathname));
  if (!fs.existsSync(file) || fs.statSync(file).size !== item.assets.data.bytes) throw new Error(`${id}: the cached item ${file} is missing or not the pinned size`);
  const opened = await openItem({ url: item.assets.data.href, fetchImpl: localRangeFetch(file) });
  const { points } = await readWindow(opened, sub, { padMetres: 0 });
  const triples = new Float32Array(points.count * 3);
  let k = 0;
  for (let i = 0; i < points.count; i++) {
    const c = points.classification[i];
    if (c !== 7 && c !== 18) {
      const col = Math.floor((points.x[i] - w) / TOP_CELL), row = Math.floor((n - points.y[i]) / TOP_CELL);
      if (col >= 0 && col < topCols && row >= 0 && row < topRows) {
        const at = row * topCols + col;
        if (!(top[at] >= points.z[i])) top[at] = points.z[i];
      }
    }
    if (c !== 2 && c !== 9) continue;
    triples[k++] = points.x[i] - w; triples[k++] = points.y[i] - s; triples[k++] = points.z[i];
  }
  chunks.push(triples.subarray(0, k));
  count += k / 3;
  read.push({ id, sha256: item.assets.data.sha256, ground: k / 3 });
}
const all = new Float32Array(count * 3);
let at = 0;
for (const chunk of chunks) { all.set(chunk, at); at += chunk.length; }
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(all.buffer));
const topFile = path.join(path.dirname(out), 'laser-top.f32');
fs.writeFileSync(topFile, Buffer.from(top.buffer));
fs.writeFileSync(out + '.json', JSON.stringify({ box, originEasting: w, originNorthing: s, groundReturns: count, items: read,
  top: { file: topFile, cellMetres: TOP_CELL, cols: topCols, rows: topRows } }));
console.log(`laser ground: ${count} returns over ${(e - w) | 0} x ${(n - s) | 0} m from ${read.length} items`);
