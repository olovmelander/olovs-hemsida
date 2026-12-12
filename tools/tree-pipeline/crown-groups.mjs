/* Regrow the measured cells of a reviewed group from its distinct laser tops.
   A source window and its exact detector labels travel with the verdict. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRaster } from '../../packages/course-v2/vegetation/canopy-fields.mjs';
import { crownStatistics } from '../../packages/course-v2/vegetation/crown-detect.mjs';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Copy the entire cells of each selected crown. A clipped group may include
// an unseen neighbour, so neither the panel nor a decision may use it.
export function groupPatch(raster, labels, bbox) {
  const { grid, values } = raster,
    s = grid.sampleSpacingMetres;
  assert(labels.length === grid.width * grid.height && values.length === labels.length, 'inconsistent group raster');
  const [west, south, east, north] = bbox;
  const x = Math.floor((west - grid.minEasting) / s),
    y = Math.floor((grid.maxNorthing - north) / s);
  const width = Math.ceil((east - grid.minEasting) / s) - x,
    height = Math.ceil((grid.maxNorthing - south) / s) - y;
  assert(
    [x, y, width, height].every(Number.isSafeInteger) &&
      x >= 0 &&
      y >= 0 &&
      width > 2 &&
      height > 2 &&
      x + width <= grid.width &&
      y + height <= grid.height,
    'invalid group bounds'
  );
  const local = createRaster({
    width,
    height,
    sampleSpacingMetres: s,
    originEasting: grid.minEasting + x * s,
    originNorthing: grid.maxNorthing - y * s
  });
  const owners = new Int32Array(width * height);
  const edge = new Set();
  for (let row = 0; row < height; row++) {
    const start = (y + row) * grid.width + x;
    local.values.set(values.subarray(start, start + width), row * width);
    owners.set(labels.subarray(start, start + width), row * width);
    for (let col = 0; col < width; col++)
      if (!row || row === height - 1 || !col || col === width - 1) edge.add(owners[row * width + col]);
  }
  const digest = createHash('sha256')
    .update(JSON.stringify([local.originEasting, local.originNorthing, s, width, height]))
    .update(Buffer.from(local.values.buffer))
    .update(Buffer.from(owners.buffer))
    .digest('hex');
  return { local, owners, edge, x, y, digest };
}

export function groupTops(patch) {
  const { local, owners, edge } = patch,
    { width, height, values, sampleSpacingMetres: s } = local;
  const tops = [];
  for (let row = 1; row < height - 1; row++)
    for (let col = 1; col < width - 1; col++) {
      const k = row * width + col,
        id = owners[k],
        h = values[k];
      if (id < 0 || edge.has(id) || !(h >= 3)) continue;
      let peak = true;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const j = k + dy * width + dx;
          if (values[j] > h || (values[j] === h && j < k)) peak = false;
        }
      if (peak)
        tops.push({
          cell: k,
          owner: id,
          easting: local.originEasting + (col + 0.5) * s,
          northing: local.originNorthing - (row + 0.5) * s,
          height: h
        });
    }
  return tops;
}

// Rank well-separated peaks inside a single detector crown for inspection.
// Connectivity above the shorter top's contour distinguishes a saddle from
// two high samples on one flat ridge. The photo reviewer decides the count.
export function splitCandidates(patch, tops) {
  const { width, values, sampleSpacingMetres: spacing } = patch.local;
  const byOwner = new Map();
  for (const p of tops) {
    if (!byOwner.has(p.owner)) byOwner.set(p.owner, []);
    byOwner.get(p.owner).push(p);
  }
  const results = [];
  for (const [owner, group] of byOwner) {
    group.sort((a, b) => b.height - a.height || a.cell - b.cell);
    const first = group[0];
    const second = group.slice(1).find((p) => {
      if (p.height < first.height * 0.55 || Math.hypot(p.easting - first.easting, p.northing - first.northing) < 3)
        return false;
      const floor = p.height - Math.max(0.8, 0.08 * p.height);
      const reached = new Set([p.cell]),
        queue = [p.cell];
      for (let i = 0; i < queue.length; i++) {
        const k = queue[i];
        if (k === first.cell) return false;
        for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
          const j = k + offset;
          if (!reached.has(j) && patch.owners[j] === owner && values[j] >= floor) {
            reached.add(j);
            queue.push(j);
          }
        }
      }
      return reached.size * spacing ** 2 >= 1;
    });
    if (second) results.push({ owner, first, second });
  }
  return results.sort((a, b) => b.second.height - a.second.height || a.owner - b.owner);
}

// Two detector crowns can describe lobes of the same tree. A continuously
// high laser surface between distinct segment peaks makes a useful review pair.
export function mergeCandidates(patch, tops) {
  const { values, width, sampleSpacingMetres: spacing } = patch.local;
  const strongest = new Map();
  for (const p of tops)
    if (!strongest.has(p.owner) || p.height > strongest.get(p.owner).height) strongest.set(p.owner, p);
  const local = [...strongest.values()],
    proposals = [];
  for (let i = 0; i < local.length; i++)
    for (let j = i + 1; j < local.length; j++) {
      const first = local[i],
        second = local[j];
      const distance = Math.hypot(first.easting - second.easting, first.northing - second.northing);
      if (distance > 6) continue;
      const steps = Math.ceil(distance / spacing),
        threshold = Math.min(first.height, second.height) * 0.85;
      let continuous = true;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const col = Math.round((1 - t) * (first.cell % width) + t * (second.cell % width));
        const row = Math.round((1 - t) * Math.floor(first.cell / width) + t * Math.floor(second.cell / width));
        const cell = row * width + col;
        if (
          !(values[cell] >= threshold) ||
          (patch.owners[cell] !== first.owner && patch.owners[cell] !== second.owner)
        ) {
          continuous = false;
          break;
        }
      }
      if (continuous) proposals.push({ first, second, owner: first.owner, neighbour: second.owner, distance });
    }
  return proposals.sort((a, b) => a.distance - b.distance || a.owner - b.owner || a.neighbour - b.neighbour);
}

/* Partition by shortest connected path on the measured canopy. Edges between
   neighbouring cells cost more across steep relief. This keeps detached lobes
   from jumping across open ground, and assigns a shared saddle only once. */
export function partitionGroup(patch, owners, keep) {
  const selected = new Set(owners),
    { local, edge } = patch,
    { width, values } = local;
  assert(
    selected.size &&
      selected.size === owners.length &&
      owners.every((id) => Number.isSafeInteger(id) && id >= 0 && !edge.has(id)),
    'invalid or clipped crown group'
  );
  const peaks = new Map(groupTops(patch).map((top) => [top.cell, top]));
  assert(
    keep.length && new Set(keep).size === keep.length && keep.every((k) => selected.has(peaks.get(k)?.owner)),
    'choose distinct laser peaks inside the group'
  );
  const targets = keep.map((k) => peaks.get(k));
  const mask = Int32Array.from(patch.owners, (id) => (selected.has(id) ? -2 : -1));
  // A reviewer can join touching detector labels; detached neighbours require their own review.
  const cells = new Set([keep[0]]),
    queue = [keep[0]];
  const offsets = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1];
  for (let i = 0; i < queue.length; i++)
    for (const step of offsets) {
      const j = queue[i] + step;
      if (mask[j] === -2 && !cells.has(j)) {
        cells.add(j);
        queue.push(j);
      }
    }
  assert(cells.size === mask.reduce((n, v) => n + (v === -2), 0), 'group contains disconnected canopy');
  const cost = new Float64Array(mask.length).fill(Infinity);
  const pending = keep.map((k, i) => {
    cost[k] = 0;
    mask[k] = i;
    return k;
  });
  // Group windows are small. The queue relaxes a cell again when a cheaper path reaches it.
  const queued = new Set(pending);
  for (let i = 0; i < pending.length; i++) {
    const k = pending[i];
    queued.delete(k);
    for (const step of offsets) {
      const j = k + step;
      if (!cells.has(j)) continue;
      const diagonal = step !== 1 && step !== -1 && step !== width && step !== -width;
      const dh = Math.abs(values[k] - values[j]);
      const next = cost[k] + (diagonal ? Math.SQRT2 : 1) * local.sampleSpacingMetres + (Number.isFinite(dh) ? dh : 10);
      if (next > cost[j] || (next === cost[j] && mask[k] >= mask[j])) continue;
      cost[j] = next;
      mask[j] = mask[k];
      if (!queued.has(j)) {
        pending.push(j);
        queued.add(j);
      }
    }
  }
  const maxima = targets.map((p) => ({
    index: p.cell,
    column: p.cell % width,
    row: Math.floor(p.cell / width),
    height: p.height
  }));
  const crowns = crownStatistics(local, mask, maxima);
  assert(
    crowns.every((c) => c.equivalentRadiusMetres >= 1),
    'reviewed peak has insufficient crown area'
  );
  return { cells, mask, targets, crowns };
}

// Fit a measured crown to a photographed area, or restore a low laser peak
// missed by the detector. Leave automatic thresholds and existing IDs alone.
export function applyCrownFits(fits, rows, { points, verifySite, nextId, baseAt, playOf }) {
  const prior = new Map(rows.map(row => [row.id, row])), seen = new Set(), added = [];
  for (const site of fits) {
    const { trees, note, photos, bbox } = site;
    assert(note?.trim() && trees?.length && new Set(photos.map(p => p.date)).size >= 2, 'missing dated crown evidence');
    const tops = trees.map(({ peakENH: [easting, northing, height] }) => ({ easting, northing, height }));
    verifySite(site, tops);
    for (const [index, fit] of trees.entries()) {
      const { id, areaM2, boxEN, type } = fit;
      const { easting, northing, height } = tops[index];
      assert(!seen.has(id) && easting >= bbox[0] && northing >= bbox[1] && easting < bbox[2] && northing < bbox[3] &&
        Number.isFinite(height) && height > 0, 'duplicate or invalid reviewed crown ' + id);
      seen.add(id);
      const radiusMetres = areaM2 == null && boxEN ? Math.max(1.5, Math.min(4, 0.25 * height + 0.5))
        : +Math.sqrt(areaM2 / Math.PI).toFixed(2);
      assert(Number.isFinite(radiusMetres) && radiusMetres > 0, 'invalid crown area ' + id);
      const evidence = { note, photos, ...fit };
      if (!boxEN) {
        const row = prior.get(id);
        assert(row?.decision === 'add' && row.source === 'detector' && !row.evidence.confirmedSingle, 'missing reviewed detector crown ' + id);
        assert.deepEqual([row.easting, row.northing, row.objectHeightMetres, row.radiusMetres],
          [...fit.peakENH, fit.laserRadiusMetres], 'reviewed detector crown changed ' + id);
        row.radiusMetres = radiusMetres;
        row.evidence.crownFit = evidence;
        continue;
      }
      assert.equal(id, nextId(), 'reviewed recovery identity changed');
      assert(!prior.has(id) && ['conifer', 'broadleaf', 'unknown'].includes(type), 'invalid recovery ' + id);
      const [west, south, east, north] = boxEN;
      assert(west >= bbox[0] && south >= bbox[1] && east <= bbox[2] && north <= bbox[3], 'laser box outside review');
      let peak = -1;
      for (let i = 0; i < points.count; i++) {
        if (points.easting[i] < west || points.easting[i] >= east || points.northing[i] < south || points.northing[i] >= north) continue;
        if (points.hag[i] > (peak < 0 ? 0 : points.hag[peak])) peak = i;
      }
      assert(peak >= 0, 'no laser return for ' + id);
      assert.deepEqual([points.easting[peak], points.northing[peak], points.hag[peak]].map(x => +x.toFixed(2)),
        fit.peakENH, 'laser peak changed ' + id);
      assert(!rows.some(row => row.easting === easting && row.northing === northing), 'laser peak already recorded ' + id);
      const base = baseAt(easting, northing);
      assert(Number.isFinite(base), 'invalid ground for ' + id);
      const row = { id, decision: 'add', source: 'sparse-laser-recovery', play: playOf(easting, northing),
        easting, northing, heightRH2000: +base.toFixed(3), objectHeightMetres: height, radiusMetres: +radiusMetres.toFixed(2),
        type, typeConfidence: null, reasons: [note], evidence: { crownFit: evidence }, outline: null };
      rows.push(row);
      added.push(row);
    }
  }
  return added;
}

export function applyGroupReviews(detection, raster, review, source) {
  assert(
    review.groundId === source.groundId &&
      review.detectorSha256 === source.detectorSha256 &&
      review.schemaVersion === 1 &&
      Array.isArray(review.groups),
    'crown group review belongs to different inputs'
  );
  const original = new Map(detection.crowns.map((c) => [c.id, c])),
    seen = new Set(),
    edits = [];
  let next = detection.maxima.length;
  for (const entry of review.groups) {
    assert(
      typeof entry.note === 'string' &&
        entry.note.trim() &&
        Array.isArray(entry.owners) &&
        entry.owners.every((id) => original.has(id) && !seen.has(id)),
      'review needs a source observation and exclusive crown owners'
    );
    const patch = groupPatch(raster, detection.labels, entry.bbox);
    assert.equal(patch.digest, entry.patchSha256, 'reviewed laser cells or detector footprints changed');
    const result = partitionGroup(patch, entry.owners, entry.keep);
    const ownerPeaks = groupTops(patch).filter((p) => entry.owners.includes(p.owner));
    assert.deepEqual(
      entry.photos,
      source.photos(entry.bbox, [...result.targets, ...ownerPeaks]),
      'dated photo or registration changed'
    );
    assert(entry.photos.length >= 2 && new Set(entry.photos.map((p) => p.date)).size >= 2, 'two dated photos required');
    const areas = new Map();
    for (const cell of result.cells) areas.set(patch.owners[cell], (areas.get(patch.owners[cell]) ?? 0) + 1);
    for (const id of entry.owners)
      assert.equal(areas.get(id), original.get(id).cells, 'part of a reviewed crown lies outside the window');
    entry.owners.forEach((id) => seen.add(id));
    const ids = result.targets.map((_, i) => entry.owners[i] ?? next++);
    edits.push({ patch, result, ids, entry });
  }
  const sourceMaxima = detection.maxima.slice();
  const crowns = detection.crowns.filter((c) => !seen.has(c.id));
  for (const { patch, result, ids, entry } of edits) {
    const global = (k) =>
      (patch.y + Math.floor(k / patch.local.width)) * raster.grid.width + patch.x + (k % patch.local.width);
    for (const k of result.cells) detection.labels[global(k)] = ids[result.mask[k]];
    for (const [i, c] of result.crowns.entries()) {
      const top = result.targets[i],
        id = ids[i],
        index = global(top.cell);
      const apex = { ...c.apex, column: index % raster.grid.width, row: Math.floor(index / raster.grid.width) };
      detection.maxima[id] = {
        ...sourceMaxima[top.owner],
        index,
        column: apex.column,
        row: apex.row,
        height: top.height
      };
      crowns.push({
        ...c,
        id,
        apex,
        type: original.get(top.owner).type,
        position: c.centroid,
        groupObservation: entry.note
      });
    }
  }
  detection.crowns = crowns.sort((a, b) => a.id - b.id);
  return detection;
}
