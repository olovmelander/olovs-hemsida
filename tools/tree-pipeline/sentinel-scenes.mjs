/* Summer observations for the post-photo review. All four bands are sampled at
   the same 10 m course cell centres, including the native 20 m SWIR and SCL. */
import { openCog, httpRange } from '../../packages/course-geo/cog/cog-reader.mjs';
import { latLonToSweref99Tm, sweref99TmToLatLon } from '../../packages/course-geo/chmv2/projection.mjs';
import { SENTINEL_CATALOG, SENTINEL_COLLECTION, SENTINEL_REVIEW, sentinelBandUrl } from './source-policy.mjs';

const anonymousFetch = (url, options) => fetch(url, { ...options, redirect: 'error' });

async function catalogJson(url) {
  const res = await anonymousFetch(url, { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`Earth Search returned HTTP ${res.status}`);
  return res.json();
}

export function summerEnd(today) {
  const year = Number(today.slice(0, 4));
  if (today < `${year}-06-01`) return `${year - 1}-08-31`;
  return today < `${year}-08-31` ? today : `${year}-08-31`;
}

async function summerItems(year, bbox, through) {
  const start = `${year}-06-01`, end = [through, `${year}-08-31`].sort()[0];
  if (start > end) return [];
  let url = new URL(SENTINEL_CATALOG + '/search');
  url.search = new URLSearchParams({ collections: SENTINEL_COLLECTION, bbox: bbox.join(','),
    datetime: `${start}T00:00:00Z/${end}T23:59:59Z`, limit: '100',
    fields: 'id,collection,properties.datetime,properties.eo:cloud_cover,properties.proj:epsg' });
  const result = [], seen = new Set();
  while (url) {
    if (url.origin + url.pathname !== SENTINEL_CATALOG + '/search' || seen.has(url.href))
      throw new Error('Invalid Earth Search continuation');
    seen.add(url.href);
    const page = await catalogJson(url);
    for (const item of page.features) {
      if (item.collection === SENTINEL_COLLECTION) result.push({ id: item.id, date: item.properties.datetime.slice(0, 10),
        cloud: item.properties['eo:cloud_cover'], epsg: item.properties['proj:epsg'] });
    }
    const next = page.links.find(l => l.rel === 'next');
    url = next ? new URL(next.href) : null;
  }
  return result;
}

// SWEREF 99 TM uses UTM 33N parameters. In a neighbouring UTM zone the
// projection has the same scale and false origin and a different central meridian.
export function gridPointInTile(e, n, epsg) {
  if (epsg === 32633) return [e, n];
  const zone = epsg - 32600;
  if (!Number.isInteger(zone) || zone < 1 || zone > 60) throw new Error(`Unsupported Sentinel tile CRS ${epsg}`);
  const [lat, lon] = sweref99TmToLatLon(e, n);
  return latLonToSweref99Tm(lat, lon + (33 - zone) * 6);
}

async function sampleBand(item, key, grid, coords) {
  const url = sentinelBandUrl(item, key, SENTINEL_REVIEW);
  const band = await openCog(httpRange(url, { fetchImpl: anonymousFetch, timeoutMs: 20000, retries: 1 }));
  const epsg = item.properties['proj:epsg'];
  if (band.epsg !== epsg) throw new Error(`Band projection disagrees with ${item.id}`);
  const values = new Float32Array(grid.width * grid.height);
  const raster = item.assets[key]['raster:bands'][0];
  const scale = key === 'scl' ? 1 : raster.scale;
  const applied = item.properties['earthsearch:boa_offset_applied'];
  if (key !== 'scl' && (scale !== 0.0001 || typeof applied !== 'boolean' || (!applied && !Number.isFinite(raster.offset))))
    throw new Error(`Unknown reflectance scaling on ${item.id}`);
  const offset = key === 'scl' || applied ? 0 : raster.offset;
  for (let i = 0; i < values.length; i++) {
    const [col, row] = band.pixelOf(coords[2*i], coords[2*i+1]);
    const raw = await band.sample(col, row);
    values[i] = raw > 0 ? raw * scale + offset : NaN;
  }
  return values;
}

export async function reviewObservations(grid, photoDate, through) {
  const { west, north, width, height } = grid;
  const corners = [[west,north],[west+width*10,north],[west,north-height*10],[west+width*10,north-height*10]]
    .map(([e,n]) => sweref99TmToLatLon(e,n));
  const lats = corners.map(p => p[0]), lons = corners.map(p => p[1]);
  const bbox = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  const coordsByCrs = new Map(), years = new Map(), inspected = new Map();
  async function items(year) {
    if (!years.has(year)) years.set(year, await summerItems(year, bbox, through));
    return years.get(year);
  }
  async function inspect(candidate) {
    if (inspected.has(candidate.id)) return inspected.get(candidate.id);
    const item = await catalogJson(`${SENTINEL_CATALOG}/collections/${SENTINEL_COLLECTION}/items/${encodeURIComponent(candidate.id)}`);
    if (item.id !== candidate.id || item.properties.datetime.slice(0,10) !== candidate.date) throw new Error('Sentinel scene identity changed');
    const epsg = item.properties['proj:epsg'];
    if (!coordsByCrs.has(epsg)) {
      const coords = new Float64Array(2 * width * height);
      for (let i = 0; i < width * height; i++)
        coords.set(gridPointInTile(west + (i % width + 0.5)*10, north - (Math.floor(i / width) + 0.5)*10, epsg), 2*i);
      coordsByCrs.set(epsg, coords);
    }
    const coords = coordsByCrs.get(epsg);
    const scl = await sampleBand(item, 'scl', grid, coords);
    const clear = scl.reduce((sum, s) => sum + Number(s === 4 || s === 5 || s === 6), 0);
    // Water counts as visible for choosing a scene at a coastal course. Only
    // land classes 4 and 5 enter the change calculation.
    let result = null;
    if (clear >= scl.length * 0.85) {
      const [red, nir, swir] = await Promise.all(['red','nir','swir16'].map(k => sampleBand(item,k,grid,coords)));
      result = { id: item.id, date: candidate.date, epsg, clearFraction: +(clear/scl.length).toFixed(4), scl, red, nir, swir };
    }
    inspected.set(candidate.id, result);
    return result;
  }
  async function pick(year, eligible, ascending, excluded = new Set()) {
    const candidates = (await items(year)).filter(s => eligible(s.date) && !excluded.has(s.date));
    candidates.sort((a,b) => (ascending ? 1 : -1)*a.date.localeCompare(b.date) ||
      Number(b.epsg === 32633) - Number(a.epsg === 32633) || a.cloud-b.cloud || a.id.localeCompare(b.id));
    for (const candidate of candidates) {
      const result = await inspect(candidate);
      if (result) return result;
    }
    return null;
  }
  const py = Number(photoDate.slice(0,4)), lastYear = Number(through.slice(0,4));
  if (photoDate >= through) throw new Error('Waiting for summer observations after the latest photo');
  const before = await pick(py, d => d <= photoDate, false) || await pick(py - 1, () => true, false);
  if (!before) throw new Error('No clear summer baseline on or before the latest photo');
  const anchor = before.date === photoDate ? before : await pick(py, d => d >= photoDate, true) ||
    (py < lastYear && await pick(py + 1, () => true, true));
  if (!anchor) throw new Error('No clear summer observation on or after the photo to establish timing');
  const after = [];
  for (let year = lastYear; year >= Number(anchor.date.slice(0,4)) && after.length < 2; year--) {
    while (after.length < 2) {
      const scene = await pick(year, d => d > anchor.date, false, new Set(after.map(s => s.date)));
      if (!scene) break;
      after.push(scene);
    }
  }
  if (after.length < 2) throw new Error('Waiting for two clear summer observations on distinct later dates');
  return { before, anchor, after: after.reverse() };
}
