/* Coverage in the same scene with and without one identified crown. A repeat with
   no intervention estimates the local temporal/noise floor for each pixel. */
import fs from 'node:fs';
import path from 'node:path';

import { PNG } from 'playwright-core/lib/utilsBundle';
const rgb = (a, i) => [a[i], a[i + 1], a[i + 2]];
const delta = (a, b, i) =>
  Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
function centralSpan(histogram, total) {
  if (!total) return 0;
  let low = -1, sum = 0;
  for (let i = 0; i < histogram.length; i++) {
    sum += histogram[i];
    if (low < 0 && sum >= total * .1) low = i;
    if (sum >= total * .9) return (i - low) / histogram.length;
  }
  return 0;
}

// Tjusta 13's two measured Scots pines, where the published ground stands them. Since 13 December 2026
// every tree beside play stands at its own laser position: the west pine is the 6 December baseline's own
// record (18.05 m), 3.2 m from where it was seated then; that baseline's east target was a wood's
// representative, and the measured pine it stood for is 3.2 m from it. The cameras and thresholds are unchanged.
export const TJUSTA_13_PINES = { west: [-297.27, 725.79], east: [-261.04, 735.65] };

// The measured hole 13 pines have separate needle pads around exposed upper wood.
// Measure the central 80% of stable pixels in the projected visible crown window.
// This also applies when the near pine extends beyond the left of the frame.
// The share of the crown window that must change when the needles are hidden. The east pine stands against
// a wood as dark as itself since 13 December 2026, when every tree beside play took its laser position and the
// wood behind it was drawn to its measured cover: hiding its needles changes 1.5 to 1.8% of the window from the
// original approach, where the 6 December baseline read 3.3% against a lighter backdrop. Owner's decision of
// 13 December 2026: the east pine is held to the share every other identified crown is held to (0.5%, beside at
// least 128 pixels, in render-cases.mjs). Its needles must still span the crown as before, and the west pine
// keeps 2%.
export const SHOT_PINE_SHARE = { west: .02, east: .005 };
export function shotPineSupport(view, row) {
  const side = view.endsWith('-west-pine') ? 'west' : 'east', where = TJUSTA_13_PINES[side];
  return Math.hypot(row?.tree?.x - where[0], row?.tree?.z - where[1]) <= .3 &&
    row.fraction >= SHOT_PINE_SHARE[side] && row.crownSpan?.horizontal >= .30 && row.crownSpan?.vertical >= .50;
}
export function crownCoverage(a, repeat, hidden, observation) {
  if (a.width !== hidden.width || a.height !== repeat.height || a.width !== repeat.width || a.height !== hidden.height)
    throw Error('camera sizes differ');
  let changed = 0,
    ambiguous = 0,
    x0 = a.width,
    x1 = -1,
    y0 = a.height,
    y1 = -1;
  const mask = new PNG({ width: a.width, height: a.height });
  for (let i = 0; i < a.data.length; i += 4) {
    const noise = delta(a.data, repeat.data, i),
      signal = delta(repeat.data, hidden.data, i);
    if (noise >= 12) ambiguous++;
    const hit = signal > Math.max(14, noise * 2 + 5);
    if (hit) {
      const x = (i / 4) % a.width,
        y = Math.floor(i / (4 * a.width));
      changed++;
      x0 = Math.min(x, x0);
      x1 = Math.max(x, x1);
      y0 = Math.min(y, y0);
      y1 = Math.max(y, y1);
    }
    mask.data.set(hit ? [255, 255, 255, 255] : [0, 0, 0, 255], i);
  }
  // The target's own screen position and top/half-height projections choose a crown-only
  // window. Its shadow on the ground is excluded. Count 3 by 3 interiors so isolated
  // anti-aliasing, wind and distant moving objects cannot act as an observed crown.
  const [mid, top] = [observation.pixels[1], observation.pixels[7]];
  const extent = Math.max(16, Math.abs(top.y - mid.y), ...observation.pixels.map((p) => Math.abs(p.x - top.x)));
  const cx = observation.pixels[4].x,
    cy = observation.pixels[4].y;
  const roi = [
    Math.max(1, Math.floor(cx - extent * 0.83)),
    Math.min(a.width - 2, Math.ceil(cx + extent * 0.83)),
    Math.max(1, Math.floor(cy - extent * 0.48)),
    Math.min(a.height - 2, Math.ceil(cy + extent * 0.48))
  ];
  let interior = 0;
  const shotPine = /^(recorded|current)-(west|east)-pine$/.test(observation.view);
  const columns = shotPine ? new Uint32Array(Math.max(0, roi[1] - roi[0] + 1)) : null;
  const rows = shotPine ? new Uint32Array(Math.max(0, roi[3] - roi[2] + 1)) : null;
  for (let y = roi[2]; y <= roi[3]; y++)
    for (let x = roi[0]; x <= roi[1]; x++) {
      let present = true;
      for (let v = -1; v <= 1 && present; v++)
        for (let u = -1; u <= 1; u++)
          if (!mask.data[((y + v) * a.width + x + u) * 4]) {
            present = false;
            break;
          }
      if (present) {
        interior++;
        if (shotPine) { columns[x - roi[0]]++; rows[y - roi[2]]++; }
      }
    }
  const pixels = (roi[1] - roi[0] + 1) * (roi[3] - roi[2] + 1);
  const crownSpan = shotPine ? { horizontal: centralSpan(columns, interior), vertical: centralSpan(rows, interior) } : null;
  return { changed, ambiguous, bounds: [x0, y0, x1, y1], roi, interior, pixels, fraction: interior / pixels,
    ...(shotPine ? { crownSpan } : {}), mask };
}
export function waterRuns(frame, windows) {
  // Over Tjusta 12's fairway the open water is lighter and bluer than either bank.
  return windows.map(([left, right, top, bottom]) => {
    if (![left, right, top, bottom].every(Number.isInteger) || left < 0 || top < 0 ||
        right < left || bottom < top || right >= frame.width || bottom >= frame.height)
      throw Error('water measurement falls outside its rendered frame');
    let wet = 0,
      run = 0,
      longestDry = 0;
    const dry = [];
    let dryFrom = left;
    for (let x = left; x <= right; x++) {
      let found = false;
      for (let y = top; y <= bottom; y++) {
        const [r, g, b] = rgb(frame.data, (y * frame.width + x) * 4);
        if (b > r + 15 && b > g + 3 && g > 80) {
          found = true;
          break;
        }
      }
      if (found) {
        wet++;
        if (run) dry.push([dryFrom, x - 1]);
        run = 0;
      } else {
        if (!run) dryFrom = x;
        run++;
        longestDry = Math.max(longestDry, run);
      }
    }
    if (run) dry.push([dryFrom, right]);
    return { window: [left, right, top, bottom], wet, columns: right - left + 1, longestDry, dry };
  });
}
export function dryMutation(image, left, right, top, bottom) {
  const copy = { ...image, data: Buffer.from(image.data) };
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) copy.data.set([66, 97, 48, 255], (y * image.width + x) * 4);
  return copy;
}
export function readCoverage(dir, { writeFiles = true } = {}) {
  const read = (name) => PNG.sync.read(fs.readFileSync(path.join(dir, name + '.png')));
  const record = JSON.parse(fs.readFileSync(path.join(dir, 'reproduction.json')));
  const results = {};
  for (const obs of record.observations.filter((o) => o.tree)) {
    const { view } = obs,
      result = crownCoverage(read(view), read(view + '-repeat'), read(view + '-without-crown'), obs);
    if (writeFiles) fs.writeFileSync(path.join(dir, view + '-mask.png'), PNG.sync.write(result.mask));
    const { mask, ...stats } = result;
    const hidden = read(view + '-without-crown');
    const mutation = crownCoverage(hidden, hidden, hidden, obs);
    results[view] = { ...stats, instances: obs.removed, tree: obs.tree, mutatedInterior: mutation.interior };
  }
  if (record.files['ditch-draped.png']) {
    // At the bend the former 31-column gap is open water on both dated flights.
    // Two separate strips on grass beside it constrain either side of the water.
    const windows = [
      [165, 536, 289, 309],
      [760, 974, 301, 325],
      [112, 142, 290, 305],
      [112, 142, 276, 283],
      [112, 142, 309, 316]
    ];
    for (const n of ['draped', 'undraped']) results['ditch-' + n] = waterRuns(read('ditch-' + n), windows);
  }
  if (record.files['dry-crossing-15.png']) {
    const crossing = record.observations.find(row => row.view === 'dry-crossing-15');
    if (crossing?.stations?.length !== 19 || crossing.stations.some((p, i, points) =>
        i > 0 && Math.hypot(p.x - points[i-1].x, p.y - points[i-1].y) < 3))
      throw Error('missing or overlapping dry crossing stations on hole 15');
    const windows = crossing.stations.map(({x, y}) => [x - 1, x + 1, y - 1, y + 1]);
    results.dryCrossing15 = waterRuns(read('dry-crossing-15'), windows);
  }
  if (record.files['bro-h17-island.png']) {
    const frame = read('bro-h17-island'),
      windows = [
        [50, 310, 385, 410],
        [950, 1180, 385, 410],
        [560, 720, 385, 410]
      ];
    results.island = waterRuns(frame, windows);
    results.islandGap = waterRuns(dryMutation(frame, 140, 170, 380, 415), windows);
  }
  if (writeFiles) fs.writeFileSync(path.join(dir, 'coverage.json'), JSON.stringify(results, null, 2) + '\n');
  return results;
}
if (process.argv[2] && process.argv[1]?.endsWith('course-render-coverage.mjs'))
  console.log(JSON.stringify(readCoverage(process.argv[2]), null, 2));
