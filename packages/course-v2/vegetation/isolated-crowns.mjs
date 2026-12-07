/* A photograph can identify a missing tree without resolving its crown dimensions.
   Measure those from the connected laser canopy and require measured open ground
   around it. The course's ordinary detector still supplies an eligible location.
   Coordinates and raster rows are EPSG:3006, with north at the first row. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export function measureSurveyCrowns(window) {
  const { id, width, height, spacing, west, north, seed, heightsFloat32 } = window;
  const require = (condition, message) => assert(condition, id + ': ' + message);
  require(typeof id === 'string' && id.length, 'missing observation ID');
  require([width, height].every(n => Number.isInteger(n) && n > 0) &&
    Number.isFinite(spacing) && spacing > 0 && spacing <= 1 &&
    [west, north, seed?.easting, seed?.northing].every(Number.isFinite), 'invalid laser window');
  const bytes = Buffer.from(heightsFloat32, 'base64');
  require(bytes.length === width * height * 4, 'laser window size differs');
  require(createHash('sha256').update(bytes).digest('hex') === window.floatWindowSha256, 'laser window digest differs');
  const cell = (e, n) => {
    const x = Math.floor((e - west) / spacing), y = Math.floor((north - n) / spacing);
    return x >= 0 && x < width && y >= 0 && y < height ? y * width + x : -1;
  };
  const at = i => bytes.readFloatLE(i * 4);
  const canopy = i => at(i) >= 2;
  const start = cell(seed.easting, seed.northing);
  require(start >= 0 && canopy(start), 'the photographed position has no measured canopy');
  const queue = [start], included = new Set(queue);
  const collar = Math.ceil(2 / spacing);
  const visit = (i, reach, accept) => {
    const col = i % width, row = Math.floor(i / width);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (!dx && !dy || reach > 1 && Math.hypot(dx, dy) * spacing > 2) continue;
      const x = col + dx, y = row + dy;
      require(x >= 0 && y >= 0 && x < width && y < height, 'crown or its open margin extends beyond the survey window');
      accept(y * width + x);
    }
  };
  for (let i = 0; i < queue.length; i++) visit(queue[i], 1, k => {
    if (!included.has(k) && canopy(k)) { included.add(k); queue.push(k); }
  });
  let maximum = 0;
  for (const i of queue) {
    maximum = Math.max(maximum, at(i));
    visit(i, collar, k => {
      if (included.has(k)) return;
      if (Number.isNaN(at(k))) {
        // A single missed return between four measured open cells cannot join two crowns.
        const x = k % width, y = Math.floor(k / width);
        require(x > 0 && x + 1 < width && y > 0 && y + 1 < height &&
          [k - 1, k + 1, k - width, k + width].every(j => at(j) < 2), 'unmeasured gap in the open margin');
      } else require(at(k) < 2, 'open margin contains another crown');
    });
  }
  const describe = (name, cells, peak) => {
    const area = cells.size * spacing ** 2, radius = Math.sqrt(area / Math.PI);
    require(peak >= 3 && radius >= 1, 'insufficient measured height or crown area');
    require(window.leafType == null || ['broadleaf', 'conifer'].includes(window.leafType), 'unknown measured leaf type');
    return { id: name, leafType: window.leafType ?? null, heightMetres: peak, areaSquareMetres: area, radiusMetres: radius,
      contains: (e, n) => cells.has(cell(e, n)), bounds: [west, north - height * spacing, west + width * spacing, north] };
  };
  if (window.members) {
    // A guide supplies the count; two high points alone can belong to one tree.
    // Upper canopies must disconnect at least 0.4 m below the shorter summit.
    const members = window.members;
    require(Array.isArray(members) && members.length >= 2 && members.every(p => typeof p.id === 'string' && p.id.length) &&
      new Set(members.map(p => p.id)).size === members.length, 'invalid crown group');
    const seeds = members.map(p => cell(p.easting, p.northing));
    for (const k of seeds) {
      require(included.has(k), 'member outside the connected canopy');
      visit(k, 1, j => require(!(at(j) > at(k)), 'member is not a local laser maximum'));
    }
    const distance = (a, b) => Math.hypot(a % width - b % width, Math.floor(a / width) - Math.floor(b / width));
    for (let a = 0; a < seeds.length; a++) for (let b = a + 1; b < seeds.length; b++) {
      const left = seeds[a], right = seeds[b];
      require(distance(left, right) * spacing >= 2, 'indistinct member centres');
      const floor = Math.min(at(left), at(right)) - .4, connected = new Set([left]), pending = [left];
      for (let i = 0; i < pending.length; i++) visit(pending[i], 1, k => {
        if (included.has(k) && !connected.has(k) && at(k) >= floor) { connected.add(k); pending.push(k); }
      });
      require(!connected.has(right), 'no measured saddle separating the member peaks');
    }
    // Allocate the shared lower canopy once, to the nearest corroborated peak.
    const parts = seeds.map(() => new Set());
    for (const k of queue) {
      let owner = 0;
      for (let j = 1; j < seeds.length; j++) if (distance(k, seeds[j]) < distance(k, seeds[owner])) owner = j;
      parts[owner].add(k);
    }
    return parts.map((part, i) => describe(members[i].id, part, at(seeds[i])));
  }
  // Two substantial upper crowns can touch lower down. A photograph of the group
  // cannot establish which one owns the single machine candidate in that case.
  const upper = new Set(queue.filter(k => at(k) >= maximum * .65));
  let summits = 0;
  while (upper.size) {
    const first = upper.values().next().value, lobe = [first];
    upper.delete(first);
    let peak = at(first);
    for (let i = 0; i < lobe.length; i++) visit(lobe[i], 1, k => {
      if (upper.delete(k)) { lobe.push(k); peak = Math.max(peak, at(k)); }
    });
    if (lobe.length * spacing ** 2 >= 1 && peak >= maximum * .8) summits++;
  }
  require(summits === 1, 'upper canopy does not resolve to one crown');
  return [describe(id, included, maximum)];
}

export function measureIsolatedCrown(window) {
  assert(!window.members, 'group requires individual crown measurements');
  return measureSurveyCrowns(window)[0];
}

// Reproduce a photo-confirmed rough tree from the same laser cells the
// reviewed compiler already consumes. The review CSV carries only the pins.
export function measuredRoughSingle(row, observation, raster) {
  const { window, photos } = observation;
  assert(row.source === 'detector' && row.id === window.id &&
    window.seed.easting === row.easting && window.seed.northing === row.northing, 'isolated review belongs to a different tree');
  assert(Array.isArray(photos) && photos.length >= 2 && photos.every((p, i) =>
    /^\d{4}-\d{2}-\d{2}$/.test(p.date) && (!i || photos[i - 1].date < p.date) &&
    [p.pixelsSha256, p.fieldSha256].every(hash => /^[a-f0-9]{64}$/.test(hash))), 'dated crown photographs required');
  const { west, north, width, height, spacing } = window;
  const x = (west - raster.originEasting) / spacing, y = (raster.originNorthing - north) / spacing;
  assert(spacing === raster.sampleSpacingMetres && [x, y, width, height].every(Number.isSafeInteger) &&
    x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= raster.width && y + height <= raster.height,
    'reviewed crown falls outside the measured laser raster');
  const cut = new Float32Array(width * height);
  for (let j = 0; j < height; j++) {
    const start = (y + j) * raster.width + x;
    cut.set(raster.values.subarray(start, start + width), j * width);
  }
  const crown = measureIsolatedCrown({ ...window, heightsFloat32: Buffer.from(cut.buffer).toString('base64') });
  assert(Math.abs(crown.heightMetres - row.objectHeightMetres) <= 1.5, 'detector and reviewed height differ');
  return crown;
}

export function confirmedSingleCandidate(row, observation, raster) {
  const crown = measuredRoughSingle(row, observation, raster);
  return {
    ...row,
    objectHeightMetres: Math.round(crown.heightMetres * 1000) / 1000,
    radiusMetres: Math.round(crown.radiusMetres * 1000) / 1000,
    evidence: { ...row.evidence, confirmedSingle: observation },
  };
}

export function matchIsolatedCrowns(survey, groundId, candidates) {
  const matches = new Map();
  if (!survey) return matches;
  assert(survey.schemaVersion === 1 && survey.groundId === groundId && Array.isArray(survey.windows) && survey.windows.length,
    'invalid isolated crown survey');
  const ids = new Set();
  for (const window of survey.windows) {
    assert(!ids.has(window.id), 'duplicate crown observation ' + window.id);
    ids.add(window.id);
    const photos = (window.photoEvidence ?? []).map(key => survey.photos?.[key]);
    assert(photos.every(p => /^\d{4}-\d{2}-\d{2}$/.test(p?.captured) && /^[a-f0-9]{64}$/.test(p?.windowSha256)) &&
      new Set(photos.map(p => p.captured)).size >= 2, window.id + ': corroborating dated imagery missing');
    const crowns = measureSurveyCrowns(window);
    const guide = survey.groundEvidence?.[window.groundEvidence];
    if (window.members || window.playingSurface) {
      assert(guide?.treeCount === crowns.length && /^[a-f0-9]{64}$/.test(guide.frameSha256) && guide.url &&
        guide.surface === (window.playingSurface ?? 'rough') && (!window.playingSurface || window.playingSurface === 'fairway'),
        window.id + ': corroborating on-course surface and count required');
    }
    for (const crown of crowns) {
      const inside = candidates.filter(c => crown.contains(c.centroid.easting, c.centroid.northing) ||
        (c.apex && crown.contains(c.apex.easting, c.apex.northing)));
      assert(inside.length === 1, crown.id + ': expected one distinct laser candidate, found ' + inside.length);
      const candidate = inside[0];
      const surfaceMatches = window.playingSurface
        ? candidate.exclusionReason === window.playingSurface && candidate.representation === 'excluded'
        : !candidate.exclusionReason && candidate.representation !== 'excluded';
      assert(crown.contains(candidate.centroid.easting, candidate.centroid.northing) &&
        candidate.campaignId === window.campaignId && candidate.radiusMetres > 0 && !candidate.touchesRasterEdge &&
        surfaceMatches, crown.id + ': unmatched campaign, extent or excluded location');
      assert(Math.abs(candidate.heightMetres - crown.heightMetres) <= 1.5, crown.id + ': candidate and measured crown height differ');
      assert(!matches.has(candidate.key), crown.id + ': two observations claim the same tree');
      matches.set(candidate.key, { ...crown, playingSurface: window.playingSurface ?? null });
    }
  }
  return matches;
}

/* Subtract only the measured crown cells from every overlapping campaign's
   residual stand. An overlapping older scan must not replant the same crown. */
export function subtractIsolatedCrowns(matches, fields, label = 0, replace = current => current < 0) {
  for (const crown of matches.values()) for (const { raster, individualExtents } of fields) {
    const { width, height, sampleSpacingMetres: step, originEasting: east, originNorthing: north } = raster;
    const [left, bottom, right, top] = crown.bounds;
    const x0 = Math.max(0, Math.floor((left - east) / step)), x1 = Math.min(width, Math.ceil((right - east) / step));
    const y0 = Math.max(0, Math.floor((north - top) / step)), y1 = Math.min(height, Math.ceil((north - bottom) / step));
    for (let row = y0; row < y1; row++) for (let col = x0; col < x1; col++) {
      const index = row * width + col;
      if (replace(individualExtents[index]) && crown.contains(east + (col + .5) * step, north - (row + .5) * step)) individualExtents[index] = label;
    }
  }
}
