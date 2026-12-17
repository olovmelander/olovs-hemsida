import { inRingIndexed, ringSDIndexed } from './ring-index.mjs';

/** Refine explicitly reviewed pond beds without enlarging the 16 km raster.
 * The broad field remains responsible for other lakes. Within a mapped pond
 * and the coarse interpolation margin around it, its exact polygon owns the
 * bed. Dry banks have zero depth, including narrow causeways the 8 m raster
 * cannot represent. Depth is illustrative; the source DTM has no bathymetry.
 *
 * Wrap both freshly built and restored fields. The prepared payload retains
 * its arrays; post-measurement knownBodies pins these flags, rings and levels.
 * All CPU and GPU terrain decodes then consume the same bounded function.
 *
 * A LAKE TOO LARGE FOR ITS REACH KEEPS ITS RING AT ITS SHORE TOO (17 December, owner report:
 * stepped terraces and dark zigzag notches along the spit in Malaren beside Bro Hof's 15th).
 * `coarseShores` are the lakes whose reach's lattice was too coarse to draw their shore
 * (water-reach.mjs `reachTooCoarse`): they keep their traced ring as their sheet, but their bed
 * was still the broad field's, cut by its 8 m cells, which dug every bank up to half a metre over
 * the level inside a cell whose centre was water, in squares, where no sheet covers them. Near
 * such a lake's shore (`isOpenWater` aside: the flat water past a ring is the broad field's) its
 * ring decides what is water, as a reviewed pond's does, and the broad field keeps the depth, so
 * a ring that ends in open water leaves no shallow seam along that end. Away from its shore
 * (`shoreBandCells` from any edge of the broad mask) the broad field answers as before. */
export function refineMappedWaterBeds(field, knownBodies, toGrid, { coarseShores = [], isOpenWater = null, shoreBandCells = 2 } = {}) {
  const shape = (w, coarse) => {
    if (!Number.isFinite(w.level) || !Array.isArray(w.ring) || w.ring.length < 3) {
      throw new TypeError('a refined water bed needs a finite level and mapped ring');
    }
    const ring = w.ring.map(p => toGrid(...p));
    const holes = (w.holes ?? []).map(r => r.map(p => toGrid(...p)));
    return { ring, holes, level: w.level, coarse,
      x0: Math.min(...ring.map(p => p[0])), x1: Math.max(...ring.map(p => p[0])),
      z0: Math.min(...ring.map(p => p[1])), z1: Math.max(...ring.map(p => p[1])) };
  };
  const bodies = [...knownBodies.filter(w => w.exactShore === true).map(w => shape(w, false)),
    ...coarseShores.filter(w => w?.ring?.length >= 3 && Number.isFinite(w.level)).map(w => shape(w, true))];
  if (!bodies.length) return field;
  // A bilinear cell-centre field can influence a point up to 1.5 cells from
  // the polygon. Own the full margin, so none of that depth cuts dry ground.
  const margin = field.spacing * 1.5;
  const cutoff = Math.max(margin, (field.maximumDepthMetres - field.shoreDepthMetres) / field.depthPerMetre);
  /* the broad mask's shore band: cells within `shoreBandCells` of both water and land */
  let band = null;
  if (bodies.some(body => body.coarse)) band = shoreBand(field, shoreBandCells);
  const cellOf = (x, z) => {
    const column = Math.floor((x - field.x0) / field.spacing), row = Math.floor((z - field.z0) / field.spacing);
    return column < 0 || row < 0 || column >= field.width || row >= field.height ? -1 : row * field.width + column;
  };
  let lastX = NaN, lastZ = NaN, last = null;
  const sample = (x, z) => {
    if (x === lastX && z === lastZ) return last;
    lastX = x; lastZ = z; last = null;
    let controlled = false;
    for (const body of bodies) {
      if (x < body.x0 - margin || x > body.x1 + margin || z < body.z0 - margin || z > body.z1 + margin) continue;
      if (body.coarse) {
        const i = cellOf(x, z);
        if (i < 0 || !band[i]) continue;
        const inside = inRingIndexed(x, z, body.ring) && !body.holes.some(hole => inRingIndexed(x, z, hole));
        if (inside) {
          last = { wet: true, level: body.level, depth: Math.max(field.shoreDepthMetres, field.depthAt(x, z)) };
          return last;
        }
        /* open water past the ring is the broad field's, as is another body's water (at its own
           level); dry ground within the margin is the ring's */
        if (isOpenWater?.(x, z)) continue;
        if (field.inWater(x, z) && Math.abs(field.levelAt(x, z) - body.level) > 1e-3) continue;
        if (ringSDIndexed(x, z, body.ring, margin) > margin && !body.holes.some(hole => ringSDIndexed(x, z, hole, margin) < margin)) continue;
        controlled = true;
        continue;
      }
      let sd = ringSDIndexed(x, z, body.ring, cutoff);
      // An island inside this footprint belongs to its exclusion even when
      // its centre is farther than the coarse margin from the island shore.
      if (sd <= 0) controlled = true;
      for (const hole of body.holes) sd = Math.max(sd, -ringSDIndexed(x, z, hole, cutoff));
      if (sd > margin) continue;
      controlled = true;
      if (sd <= 0) {
        last = { wet: true, level: body.level,
          depth: Math.min(field.maximumDepthMetres, field.shoreDepthMetres + field.depthPerMetre * -sd) };
        return last;
      }
    }
    if (controlled) last = { wet: false, depth: 0, level: NaN };
    return last;
  };
  return Object.freeze({ ...field,
    refinedBodies: bodies.length,
    inWater(x, z) { const s = sample(x, z); return s ? s.wet : field.inWater(x, z); },
    nearWater(x, z) { const s = sample(x, z); return s ? s.wet : field.nearWater(x, z); },
    depthAt(x, z) { const s = sample(x, z); return s ? s.depth : field.depthAt(x, z); },
    levelAt(x, z) { const s = sample(x, z); return s ? s.level : field.levelAt(x, z); },
  });
}

/* cells of the broad mask with both water and land within `reach` cells (a square), by two
   separable passes of a running count */
function shoreBand({ mask, width, height }, reach) {
  const dilate = (source, want) => {
    const across = new Uint8Array(width * height), out = new Uint8Array(width * height);
    for (let row = 0; row < height; row++) {
      let count = 0;
      const base = row * width;
      for (let c = 0; c < Math.min(reach, width); c++) if ((source[base + c] === 1) === want) count++;
      for (let column = 0; column < width; column++) {
        const add = column + reach, drop = column - reach - 1;
        if (add < width && (source[base + add] === 1) === want) count++;
        if (drop >= 0 && (source[base + drop] === 1) === want) count--;
        across[base + column] = count > 0 ? 1 : 0;
      }
    }
    for (let column = 0; column < width; column++) {
      let count = 0;
      for (let r = 0; r < Math.min(reach, height); r++) count += across[r * width + column];
      for (let row = 0; row < height; row++) {
        const add = row + reach, drop = row - reach - 1;
        if (add < height) count += across[add * width + column];
        if (drop >= 0) count -= across[drop * width + column];
        out[row * width + column] = count > 0 ? 1 : 0;
      }
    }
    return out;
  };
  const nearWater = dilate(mask, true), nearLand = dilate(mask, false);
  for (let i = 0; i < nearWater.length; i++) nearWater[i] &= nearLand[i];
  return nearWater;
}
