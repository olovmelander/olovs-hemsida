/* Advisory review only. The ground's published routing and population are
   read-only. The sole output is a per-ground record of possible changes. */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import reviewCatalog from '../../geo_data/course-v2/review-source-catalog.json' with { type: 'json' };
import { verifyChunkAsset } from '../../packages/course-v2/chunk-node.mjs';
import { publishedPopulation } from './published-population.mjs';
import { lineDistance } from './geometry.mjs';
import { reviewObservations, summerEnd } from './sentinel-scenes.mjs';
import { SENTINEL_COLLECTION, SENTINEL_CATALOG, SENTINEL_REVIEW } from './source-policy.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sentinelLicence = reviewCatalog.products.find(p => p.id === 'copernicus-sentinel-2-l2a').licence;
const RULE = Object.freeze({
  baselineNdvi: 0.7, baselineSwir: 0.15, ndviFall: 0.12, swirRise: 0.07,
  minimumRepeatedPixels: 3, cellMetres: 10, nearPlayMetres: 90, routingMarginMetres: 300,
});
const ONE_DATE = 1, REPEATED = 2, TIMING_UNRESOLVED = 3;

export function latestPhoto(root, groundId) {
  const dir = path.join(root, 'geo_data/course-v2', groundId);
  const dates = [];
  const add = (value, file) => {
    const date = value?.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) dates.push({ date, file: path.relative(root, file).split(path.sep).join('/') });
  };
  const manifest = path.join(dir, 'source-manifest.json');
  if (fs.existsSync(manifest)) {
    for (const source of read(manifest).sources) {
      if (source.productId === 'lantmateriet-ortofoto') add(source.capturedAt, manifest);
    }
  }
  const acquisition = path.join(dir, 'acquisition');
  if (fs.existsSync(acquisition)) {
    for (const name of fs.readdirSync(acquisition).filter(n => /^orthophoto.*\.json$/.test(n)).sort()) {
      const file = path.join(acquisition, name);
      for (const window of read(file).windows || []) {
        for (const source of window.sources || []) {
          if (source.collection?.startsWith('orto-')) add(source.capturedAt, file);
        }
      }
    }
  }
  const trees = path.join(root, 'course-workflows', groundId, 'trees.json');
  if (fs.existsSync(trees)) for (const c of read(trees).orthophotos?.campaigns || [])
    if (c.collection?.startsWith('orto-')) add(c.date, trees);
  return dates.sort((a,b) => b.date.localeCompare(a.date))[0];
}

function point(scene, i) {
  if (scene.scl[i] !== 4 && scene.scl[i] !== 5) return null;
  const red = scene.red[i], nir = scene.nir[i], swir = scene.swir[i];
  if (!(red + nir > 0) || !Number.isFinite(swir)) return null;
  return { ndvi: (nir - red) / (nir + red), swir };
}
const forest = p => p && p.ndvi > RULE.baselineNdvi && p.swir < RULE.baselineSwir;
const changed = (a, b) => b && a.ndvi - b.ndvi > RULE.ndviFall && b.swir - a.swir > RULE.swirRise;

export function detectReviewCells({ before, anchor, after }) {
  if (after.length !== 2 || !(before.date <= anchor.date && anchor.date < after[0].date && after[0].date < after[1].date))
    throw new Error('Review observations must have distinct, ordered later dates');
  const cells = new Uint8Array(before.scl.length);
  const comparable = new Uint8Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const baseline = point(before, i), atPhoto = point(anchor, i), later = after.map(s => point(s, i));
    if (baseline && atPhoto && later.every(Boolean)) comparable[i] = 1;
    if (!forest(baseline)) continue;
    const hits = later.filter(p => changed(baseline, p));
    if (!hits.length) continue;
    if (hits.length === 2 && forest(atPhoto) && later.every(p => changed(atPhoto, p))) cells[i] = REPEATED;
    else if (hits.length === 2) cells[i] = TIMING_UNRESOLVED;
    else cells[i] = ONE_DATE;
  }
  return { cells, comparable };
}

function cellIndex(grid, e, n) {
  const x = Math.floor((e-grid.west)/10), y = Math.floor((grid.north-n)/10);
  return x>=0 && x<grid.width && y>=0 && y<grid.height ? y*grid.width+x : -1;
}

export function reviewPatches(grid, cells, holes, population, comparable) {
  const stands = new Uint32Array(cells.length), trees = new Uint32Array(cells.length);
  for (const [list, counts] of [[population.standTrees,stands],[population.records,trees]])
    for (const p of list) {
      const i = cellIndex(grid,p.easting,p.northing);
      if (i>=0) counts[i]++;
    }
  const visited = new Uint8Array(cells.length), patches = [];
  for (let start=0; start<cells.length; start++) {
    const label = cells[start];
    // Clip before clustering. A field and a clearing can have the same summer
    // spectrum. A tree at the field edge must not turn the field into woodland.
    if (!label || !stands[start] || visited[start]) continue;
    const pixels = [start];
    visited[start] = 1;
    let standTrees = 0, individuals = 0;
    for (let j=0; j<pixels.length; j++) {
      const i = pixels[j], x = i%grid.width, y = Math.floor(i/grid.width);
      standTrees += stands[i];
      individuals += trees[i];
      for (let row=Math.max(0,y-1); row<=Math.min(grid.height-1,y+1); row++)
        for (let col=Math.max(0,x-1); col<=Math.min(grid.width-1,x+1); col++) {
          const k = row*grid.width+col;
          if (!visited[k] && stands[k] && cells[k] === label) { visited[k] = 1; pixels.push(k); }
        }
    }
    pixels.sort((a,b) => a-b);
    const spans = [], beside = new Map();
    for (const i of pixels) {
      const y = Math.floor(i/grid.width), x = i%grid.width;
      const prev = spans.at(-1);
      if (prev && prev[0] === y && prev[2] === x-1) prev[2] = x;
      else spans.push([y,x,x]);
      const e = grid.west+(x+0.5)*10, n = grid.north-(y+0.5)*10;
      let nearest, distance = Infinity;
      for (const h of holes) {
        const d = lineDistance(e,n,h.line);
        if (d < distance) { nearest = h.id; distance = d; }
      }
      if (distance <= RULE.nearPlayMetres) beside.set(nearest, (beside.get(nearest) || 0)+100);
    }
    const size = pixels.length;
    const status = label === TIMING_UNRESOLVED ? 'timing-unresolved' : label === ONE_DATE ? 'one-date' :
      size < RULE.minimumRepeatedPixels ? 'small' : 'repeated';
    patches.push({ status, areaM2: size*100, besidePlayM2: [...beside.values()].reduce((a,b)=>a+b,0),
      nearestHolesM2: Object.fromEntries(beside), standTrees, individuals, spans });
  }
  const occupiedCells = stands.reduce((sum, count) => sum + Number(count > 0), 0);
  const comparedCells = comparable.reduce((sum, usable, i) => sum + Number(usable && stands[i] > 0), 0);
  patches.sort((a,b) => b.besidePlayM2-a.besidePlayM2 || b.areaM2-a.areaM2);
  return { patches, occupiedCells, comparedCells };
}

function publishedArea(publicDir, courses) {
  const holes = [];
  for (const [slug, course] of courses) {
    const routing = verifyChunkAsset(course.routing,fs.readFileSync(path.join(publicDir,course.routing.url)));
    for (const h of routing.content.holes) if (h.line?.length >= 2) holes.push({ id: `${slug}/${h.number}`, line: h.line });
  }
  if (!holes.length) throw new Error('No published hole lines for this ground');
  const points = holes.flatMap(h => h.line), east = points.map(p=>p[0]), northings = points.map(p=>p[1]);
  const margin = RULE.routingMarginMetres, west = 10*Math.floor((Math.min(...east)-margin)/10);
  const north = 10*Math.ceil((Math.max(...northings)+margin)/10);
  return { holes, grid: { west, north, width: Math.ceil((Math.max(...east)+margin-west)/10),
    height: Math.ceil((north-Math.min(...northings)+margin)/10) } };
}

export async function woodlandChangeReview(root, groundId, options = {}) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(groundId)) throw new Error('Invalid ground ID');
  const publicDir = path.resolve(root,options['population-root'] || 'apps/golf/public');
  const dir = path.resolve(root,options['review-dir'] || `geo_data/course-v2/${groundId}/vegetation`);
  const file = path.join(dir,'sentinel-woodland-review.json');
  const through = summerEnd(new Date().toISOString().slice(0,10));
  const photo = latestPhoto(root, groundId);
  if (!photo) return 'Review unavailable. A dated Lantmäteriet photo is needed for this ground.';
  let courses;
  try {
    const index = read(path.join(publicDir,'courses/v2-index.json'));
    courses = index.courses.filter(c => c.groundId === groundId).map(c => [c.slug, read(path.join(publicDir,c.manifest.url))]);
    if (!courses.length) return 'Review unavailable. This ground has no published routing yet.';
  }
  catch (e) { return `Review unavailable. ${e.message}`; }
  const identities = courses.map(([slug, course]) => [slug, course.routing.sha256, course.groundManifest.sha256]);
  let report = fs.existsSync(file) && read(file);
  const key = { version: 1, method: 'occupied-woodland-cells', groundId, photo, through, identities, grid: report?.inputs?.grid, rule: RULE };
  if (options.fetch || JSON.stringify(report?.inputs) !== JSON.stringify(key)) {
    let observations, population, holes, grid;
    try {
      ({ grid, holes } = publishedArea(publicDir, courses));
      key.grid = grid;
      population = publishedPopulation({ groundId, paths: { publicDir } });
      observations = await reviewObservations(grid, photo.date, through);
    } catch (e) {
      return `Review unavailable for ${groundId} through ${through}. ${e.message}.${report ? ' The previous dated report is retained.' : ''}`;
    }
    const { cells, comparable } = detectReviewCells(observations);
    const { patches, occupiedCells, comparedCells } = reviewPatches(grid,cells,holes,population,comparable);
    const pin = s => ({ id: s.id, date: s.date, epsg: s.epsg, clearFraction: s.clearFraction });
    const scenes = { before: pin(observations.before), onOrAfterPhoto: pin(observations.anchor), after: observations.after.map(pin) };
    const years = [...new Set([scenes.before,scenes.onOrAfterPhoto,...scenes.after].map(s=>s.date.slice(0,4)))].sort();
    report = { inputs: key, purpose: SENTINEL_REVIEW, collection: SENTINEL_COLLECTION, catalog: SENTINEL_CATALOG,
      attribution: sentinelLicence.attribution.replace('<years>', years.join(', ')), scenes,
      coverage: { occupiedCells, comparedCells },
      scope: 'EPSG:3006 routing envelope plus 300 m. Count 10 m changed cells containing a published woodland representative. This conservative footprint can omit gaps in sparse stands. Beside play is within 90 m of a routed hole line, estimated at cell centres. Stand and individual counts are from the published population before player surface exclusions.',
      footprint: 'spans are inclusive [row,first column,last column] of alert pixels from the northwest grid corner, for locating a review.',
      patches };
    fs.mkdirSync(dir,{ recursive:true });
    const tmp = file + '.' + randomUUID() + '.tmp';
    try {
      // Keep even long, irregular footprints readable as one row per patch.
      const head = JSON.stringify({ ...report, patches: [] },null,2).replace(/"patches": \[\]\s*}$/, '"patches": [');
      fs.writeFileSync(tmp, head+'\n'+patches.map(p=>'    '+JSON.stringify(p)).join(',\n')+'\n  ]\n}\n');
      fs.renameSync(tmp,file);
    } finally { fs.rmSync(tmp,{force:true}); }
  }
  const repeated = report.patches.filter(p => p.status === 'repeated');
  const hectares = k => (repeated.reduce((s,p)=>s+p[k],0)/10000).toFixed(2);
  const { occupiedCells, comparedCells } = report.coverage;
  const first = repeated.find(p => p.besidePlayM2 > 0);
  const nearest = first && Object.entries(first.nearestHolesM2).sort((a,b) => b[1] - a[1])[0][0];
  return `${groundId}: ${comparedCells}/${occupiedCells} woodland cells compared on all dates. `
    + `${repeated.length} repeated alerts, ${hectares('areaM2')} ha including ${hectares('besidePlayM2')} ha beside play. `
    + (nearest ? `First fairway to review: ${nearest}. ` : '')
    + `${report.patches.length-repeated.length} smaller, single-date or timing-unresolved flags. ${path.relative(root,file)}`;
}
