import { pointInPolygon } from './polygon-geometry.mjs';
import { inRingIndexed } from './ring-index.mjs';
/* Water the model does not know, read off the ground itself.
 *
 * The course pack's water rings come from an OpenStreetMap extract that is
 * clipped at its bounding box, so a lake that runs past the box ends in a
 * dead-straight edge, and lakes beyond it are not there at all. The 1 m
 * terrain knows better: laser does not penetrate water, so the Markhöjd-
 * modell over a lake is the lake's surface, flat to a few centimetres,
 * while land is never that flat for long. This finds those flats in a ring
 * raster, labels them, gives each its level, and hands the app a mask it
 * can tint by, keep trees off, and lay a sheet over where no ring does.    */

function finite(value, label) {
  if (!Number.isFinite(value)) throw new TypeError(`${label} must be finite`);
  return value;
}

/* WHAT IS MAPPED AS A FIELD IS NOT A LAKE (6 December). Uppland's clay plains are level
   to a few centimetres for hectares, and a field flooded on the spring day the laser
   flew is as flat as a lake: at Tjusta two such flats beside the 1st and 2nd holes
   (1.1 ha each, both inside the farm's mapped field, ploughed earth on every photo
   year) were drawn as one blue lake with stair-stepped shores, and the blind review
   doubted it. A flat whose uncovered cells lie mostly (`fieldShareMaximum`) inside
   land mapped as farmland is refused. Measured on every ground on 6 December, the
   rule refuses Tjusta's two, and fields 0.7 to 6.6 km out at Bro Hof (4, by Mälaren's
   shore meadows at 0.9-1.0 m), Ängsö (1), Tortuna (4), Upsala (4) and Visby (21); it
   keeps every other flat, and no lake a pack maps. Only farmland: a park, a meadow, a
   residential block or a wood may hold a pond the mapper left in it.

   WHAT IS MAPPED AS WETLAND IS NOT A LAKE EITHER (15 December). Mälaren's shore meadows
   and alder carr at Ängsö lie 6 to 14 cm above the lake, level for hectares, and were
   drawn as four lakes beside the 5th to 7th with the alders standing in them and the
   mask's stepped shores (the blind looks of 15 December), though the lake's own outline,
   traced off the photos and the laser, leaves them out. A pack's wetland (`veg.wetland`:
   marsh, reeds, a builder's not-water rings) is waterlogged ground, not open water, so a
   flat lying mostly on it is refused as a field is. Measured on every ground the same
   day, the rule refuses Ängsö's seven (four beside play), Upsala's two beside its traced
   pond (outside its outline, at its level) and nine level mires 1 to 2.4 km out at
   Ribbingsfors; it keeps every other flat, and no lake a pack maps. */
export { FIELD_KINDS, mappedFields, mappedWetlands } from './mapped-fields.mjs';
export const FIELD_SHARE_MAXIMUM = 0.5;
export const WETLAND_SHARE_MAXIMUM = 0.5;
/* two cells of the 8 m raster: Bro Hof's seam between two laser strips is two cells wide */
export const FLAT_SEAM_METRES = 16;

function bbox(ring) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return { x0, z0, x1, z1 };
}

/**
 * @param raster  { width, height, spacing, x0, z0, heights } on the lattice
 *                (x east, z south, legacy-origin-centred grid space; heights
 *                on the legacy datum)
 * @param knownBodies  [{ ring (legacy world points), level }] the model draws already
 * @param toLegacy  grid (x, z) -> legacy world [x, z]
 * Returns the mask (1 = flat water no ring covers), the full flat mask, and
 * the labelled components with their levels and footprints.
 */
export function detectFlatWater({
  raster,
  knownBodies = [],
  toLegacy = (x, z) => [x, z],
  flatToleranceMetres = 0.03,
  minimumAreaSquareMetres = 4800,
  minimumCells = Math.ceil(minimumAreaSquareMetres / raster.spacing ** 2),
  ringMarginMetres = 6,
  // Opt in only on grounds verified against quantized fields and real lakes.
  // Broader neighbour joins can connect a lake to a low floodplain elsewhere.
  quantizationAware = false,
  /* Water is LEVEL, and the neighbour test above only says it is SMOOTH.
     A field falling 0.75% is flat to 3 cm between 4 m neighbours everywhere
     and still drops two metres across itself, so it passed as a lake -- at
     Ängsö that painted 46 ha of field, clearing and one road as water, which
     reads as the lake leaking inland as soon as you zoom out. So a component
     must also sit at ONE height: at least `levelFractionMinimum` of it within
     `levelToleranceMetres` of its own median. Calibrated across two grounds
     that bracket the question -- at Ängsö the flats that are land (fields at
     1.4 to 4.6 m, a clearing, a road) read 0.20 to 0.64 while every real water
     body reads 0.79 or better, and at Norrfällsviken the Gulf of Bothnia is
     the WORST real water there is, 0.787, because the DTM carries its wave
     surface. So the threshold sits at 0.70, in the gap between 0.64 and 0.786,
     with margin on both sides. Lower it and a sloping field is a lake again;
     raise it past 0.78 and the sea stops being water. */
  levelToleranceMetres = 0.05,
  levelFractionMinimum = 0.7,
  /* field rings and polygons with interior islands (`mappedFields`), in the frame of `knownBodies` */
  fields = [],
  fieldShareMaximum = FIELD_SHARE_MAXIMUM,
  /* wetland rings and polygons (`mappedWetlands`), in the same frame */
  wetlands = [],
  wetlandShareMaximum = WETLAND_SHARE_MAXIMUM,
  /* the widest strip between two flats that is still their water (see below) */
  seamMetres = FLAT_SEAM_METRES,
} = {}) {
  const { width, height, spacing, x0, z0, heights } = raster;
  finite(spacing, 'raster.spacing'); finite(x0, 'raster.x0'); finite(z0, 'raster.z0');
  if (!heights || heights.length !== width * height) throw new RangeError('raster heights must match its dimensions');
  /* Coarse rings quantize heights more coarsely too (8 cm on the 8 m ring).
     A 3 cm neighbour test split Johannesberg's gently sloping fields at each
     quantization step, making every terrace a perfectly level "lake". Join
     adjacent height bins before testing the whole component's level fraction.
     Flatness alone still never suffices: the 5 cm / 70% level test below stays
     unchanged. Unquantized callers retain the original neighbour tolerance. */
  const heightScale = finite(quantizationAware ? raster.heightScaleMetres ?? 0 : 0, 'raster.heightScaleMetres');
  if (heightScale < 0) throw new RangeError('raster.heightScaleMetres must not be negative');
  const neighbourTolerance = Math.max(flatToleranceMetres, heightScale);
  const flat = new Uint8Array(width * height);
  for (let row = 1; row < height - 1; row++) {
    for (let column = 1; column < width - 1; column++) {
      const i = row * width + column;
      const h = heights[i];
      if (!Number.isFinite(h)) continue;
      // Decoding into Float32 can round a single bin slightly above its scale.
      const tolerance = neighbourTolerance + (heightScale ? Math.max(1e-6, Math.abs(h) * 2 ** -22) : 0);
      // Missing terrain is not evidence of a level surface at a tile edge.
      if (!(Math.abs(heights[i - 1] - h) <= tolerance && Math.abs(heights[i + 1] - h) <= tolerance &&
            Math.abs(heights[i - width] - h) <= tolerance && Math.abs(heights[i + width] - h) <= tolerance)) continue;
      flat[i] = 1;
    }
  }
  /* label 4-connected flats, keep the ones large enough to be a lake and not a lawn */
  const label = new Int32Array(width * height);
  const components = [];
  const stack = new Int32Array(width * height);
  for (let seed = 0; seed < flat.length; seed++) {
    if (!flat[seed] || label[seed]) continue;
    const id = components.length + 1;
    let top = 0, cells = 0, sum = 0;
    let minColumn = width, maxColumn = 0, minRow = height, maxRow = 0;
    const sample = [];
    stack[top++] = seed; label[seed] = id;
    while (top) {
      const i = stack[--top];
      cells++; sum += heights[i]; sample.push(heights[i]);
      const column = i % width, row = (i - column) / width;
      if (column < minColumn) minColumn = column; if (column > maxColumn) maxColumn = column;
      if (row < minRow) minRow = row; if (row > maxRow) maxRow = row;
      for (const j of [i - 1, i + 1, i - width, i + width]) {
        if (j < 0 || j >= flat.length || !flat[j] || label[j]) continue;
        if ((j === i - 1 || j === i + 1) && Math.floor(j / width) !== row) continue;
        label[j] = id; stack[top++] = j;
      }
    }
    /* one height for the whole component, and how much of it actually sits there */
    sample.sort((a, b) => a - b);
    const medianHeight = sample[sample.length >> 1];
    let atLevel = 0;
    for (const value of sample) if (Math.abs(value - medianHeight) <= levelToleranceMetres) atLevel++;
    components.push({
      id, cells, meanHeight: sum / cells, medianHeight,
      levelFraction: atLevel / cells,
      minColumn, maxColumn, minRow, maxRow,
    });
  }
  const kept = new Map(components
    .filter(component => component.cells >= minimumCells && component.levelFraction >= levelFractionMinimum)
    .map(component => [component.id, component]));
  const refusedNotLevel = components.filter(component =>
    component.cells >= minimumCells && component.levelFraction < levelFractionMinimum);
  /* A SEAM BETWEEN TWO FLIGHTS IS STILL THE LAKE (17 December, owner report: a straight line
     down Malaren from Bro Hof's 15th). The laser was flown in strips, and two strips can read
     one lake's surface a few centimetres apart: at Bro Hof 0.96 m and 0.88 m either side of a
     dead-straight line 6.5 km long. Every cell on the step fails the 3 cm neighbour test, so
     the lake was two flats with a strip between them that was no one's water: its ground was
     left uncarved and no sheet covered it, a pale straight band across the lake. A cell that
     is not flat, with a kept flat on both sides of it in a row or a column within
     `seamMetres`, whose height lies between those flats' levels (within the level tolerance),
     is that water: it takes the nearer flat. Land is never between two levels of one water
     for long: a causeway or a spit stands above both. `seamMetres: 0` (?flatseams=0) is the
     before. */
  const seamCells = Math.floor(seamMetres / spacing);
  let seamed = 0;
  if (seamCells > 0 && kept.size) {
    const join = new Int32Array(width * height);
    const keptAt = j => kept.get(label[j]);
    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        const i = row * width + column;
        if (keptAt(i)) continue;
        const h = heights[i];
        if (!Number.isFinite(h)) continue;
        /* the nearest kept flat each way along the row and the column */
        let best = null;
        for (const [dc, dr] of [[1, 0], [0, 1]]) {
          let a = null, b = null;
          for (let s = 1; s <= seamCells && !a; s++) {
            const c = column - dc * s, r = row - dr * s;
            if (c < 0 || r < 0) break;
            const component = keptAt(r * width + c);
            if (component) a = { component, s };
          }
          for (let s = 1; s <= seamCells && !b; s++) {
            const c = column + dc * s, r = row + dr * s;
            if (c >= width || r >= height) break;
            const component = keptAt(r * width + c);
            if (component) b = { component, s };
          }
          if (!a || !b) continue;
          const low = Math.min(a.component.medianHeight, b.component.medianHeight) - levelToleranceMetres;
          const high = Math.max(a.component.medianHeight, b.component.medianHeight) + levelToleranceMetres;
          if (h < low || h > high) continue;
          const near = b.s < a.s ? b : a;
          if (!best || near.s < best.s) best = near;
        }
        if (best) join[i] = best.component.id;
      }
    }
    for (let i = 0; i < join.length; i++) if (join[i]) { label[i] = join[i]; kept.get(join[i]).cells++; seamed++; }
  }
  /* cells inside a body the model already draws are left to that body; the
     component takes the body's level so the two sheets meet without a step */
  const known = knownBodies.filter(body => body.ring?.length >= 3).map(body => ({ ...body, bb: bbox(body.ring) }));
  const areas = list => list.map(area => Array.isArray(area) ? { ring: area } : area)
    .filter(area => area?.ring?.length >= 3).map(area => ({ ...area, bb: bbox(area.ring) }));
  const fieldRings = areas(fields), wetlandRings = areas(wetlands);
  const inArea = (lx, lz) => area => lx >= area.bb.x0 && lx <= area.bb.x1 && lz >= area.bb.z0 && lz <= area.bb.z1 &&
    pointInPolygon(lx, lz, area, inRingIndexed);
  const mask = new Uint8Array(width * height);
  const covered = new Map();
  const onField = new Map(), onWetland = new Map();
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const i = row * width + column;
      const component = kept.get(label[i]);
      if (!component) continue;
      const [lx, lz] = toLegacy(x0 + (column + 0.5) * spacing, z0 + (row + 0.5) * spacing);
      let inside = null;
      for (const body of known) {
        if (lx < body.bb.x0 - ringMarginMetres || lx > body.bb.x1 + ringMarginMetres ||
            lz < body.bb.z0 - ringMarginMetres || lz > body.bb.z1 + ringMarginMetres) continue;
        if (inRingIndexed(lx, lz, body.ring)) { inside = body; break; }   /* the same crossings, through the ring index */
      }
      if (inside) {
        const entry = covered.get(component.id) || { body: inside, cells: 0 };
        entry.cells++;
        covered.set(component.id, entry);
        continue;
      }
      mask[i] = 1;
      const at = inArea(lx, lz);
      if (fieldRings.some(at)) onField.set(component.id, (onField.get(component.id) ?? 0) + 1);
      if (wetlandRings.some(at)) onWetland.set(component.id, (onWetland.get(component.id) ?? 0) + 1);
    }
  }
  /* a flat lying mostly on a mapped field is that field, not a lake, and one lying mostly
     on mapped wetland is that wetland */
  const refusedOnField = [], refusedOnWetland = [];
  for (const component of kept.values()) {
    const uncovered = component.cells - (covered.get(component.id)?.cells ?? 0);
    const share = uncovered ? (onField.get(component.id) ?? 0) / uncovered : 0;
    const wetShare = uncovered ? (onWetland.get(component.id) ?? 0) / uncovered : 0;
    const onFieldRefused = share > fieldShareMaximum;
    if (!onFieldRefused && !(wetShare > wetlandShareMaximum)) continue;
    kept.delete(component.id);
    const refused = share => ({
      cells: uncovered,
      hectares: +(uncovered * spacing * spacing / 10000).toFixed(2),
      medianHeight: component.medianHeight,
      ...share,
      bounds: Object.freeze({
        x0: x0 + component.minColumn * spacing, x1: x0 + (component.maxColumn + 1) * spacing,
        z0: z0 + component.minRow * spacing, z1: z0 + (component.maxRow + 1) * spacing,
      }),
    });
    if (onFieldRefused) refusedOnField.push(Object.freeze(refused({ fieldShare: +share.toFixed(3) })));
    else refusedOnWetland.push(Object.freeze(refused({ wetlandShare: +wetShare.toFixed(3) })));
  }
  if (refusedOnField.length || refusedOnWetland.length) for (let i = 0; i < mask.length; i++) if (mask[i] && !kept.has(label[i])) mask[i] = 0;
  const result = [...kept.values()].map(component => {
    const overlap = covered.get(component.id);
    return Object.freeze({
      id: component.id,
      cells: component.cells,
      levelFraction: +component.levelFraction.toFixed(3),
      hectares: +(component.cells * spacing * spacing / 10000).toFixed(2),
      /* the flat surface IS the water; a known body's measured level wins where they overlap */
      level: overlap ? overlap.body.level : component.meanHeight,
      surfaceHeight: component.meanHeight,
      knownCells: overlap?.cells ?? 0,
      uncoveredCells: component.cells - (overlap?.cells ?? 0),
      bounds: Object.freeze({
        x0: x0 + component.minColumn * spacing, x1: x0 + (component.maxColumn + 1) * spacing,
        z0: z0 + component.minRow * spacing, z1: z0 + (component.maxRow + 1) * spacing,
      }),
    });
  });
  return flatWaterFromArrays({
    width, height, spacing, x0, z0,
    mask,
    label,
    components: Object.freeze(result),
    /* large flats that are smooth but not level: kept out of the water, and
       named so a harness can say what was refused and why */
    refusedNotLevel: Object.freeze(refusedNotLevel.map(component => Object.freeze({
      cells: component.cells,
      hectares: +(component.cells * spacing * spacing / 10000).toFixed(2),
      medianHeight: component.medianHeight,
      levelFraction: +component.levelFraction.toFixed(3),
    }))),
    /* level flats on land mapped as fields (`fields`): refused, and named */
    refusedOnField: Object.freeze(refusedOnField),
    /* and on land mapped as wetland (`wetlands`) */
    refusedOnWetland: Object.freeze(refusedOnWetland),
    /* cells on a seam between two flats, joined to the nearer one */
    seamCells: seamed,
  });
}

/** Reattach identical spatial queries to a calculated or verified flat mask. */
export function flatWaterFromArrays(data) {
  const { width, height, spacing, x0, z0, mask, label } = data;
  const kept = new Set(data.components.map(component => component.id));
  return Object.freeze({
    ...data,
    isWaterAt(gridX, gridZ) {
      const column = Math.floor((gridX - x0) / spacing), row = Math.floor((gridZ - z0) / spacing);
      if (column < 0 || row < 0 || column >= width || row >= height) return false;
      return mask[row * width + column] === 1;
    },
    isFlatAt(gridX, gridZ) {
      const column = Math.floor((gridX - x0) / spacing), row = Math.floor((gridZ - z0) / spacing);
      if (column < 0 || row < 0 || column >= width || row >= height) return false;
      return kept.has(label[row * width + column]);
    },
  });
}

/**
 * Use the finest resident ring that covers the entire terrain footprint.
 * LOD numbers describe resolution, not coverage: the old fixed LOD 2 ended
 * halfway to the horizon and turned the rest of a crossing lake into land.
 * Selecting by bounds also works for grounds with a different ring layout,
 * without upsampling the whole horizon into a much larger 4 m raster.
 */
export function waterRingTiles(ringTiles) {
  const levels = [...(ringTiles?.values() ?? [])].filter(tiles => tiles.length).map(tiles => ({
    tiles,
    spacing: tiles[0].grid.sampleSpacingMetres,
    minE: Math.min(...tiles.map(t => t.bounds.minEasting)),
    maxE: Math.max(...tiles.map(t => t.bounds.maxEasting)),
    minN: Math.min(...tiles.map(t => t.bounds.minNorthing)),
    maxN: Math.max(...tiles.map(t => t.bounds.maxNorthing)),
  }));
  if (!levels.length) throw new Error('terrain rings must be loaded before detecting water');
  const minE = Math.min(...levels.map(l => l.minE)), maxE = Math.max(...levels.map(l => l.maxE));
  const minN = Math.min(...levels.map(l => l.minN)), maxN = Math.max(...levels.map(l => l.maxN));
  const covering = levels.filter(l => l.minE <= minE && l.maxE >= maxE && l.minN <= minN && l.maxN >= maxN)
    .sort((a, b) => a.spacing - b.spacing);
  if (!covering.length) throw new Error('no terrain ring covers the complete water footprint');
  return covering[0].tiles;
}

/** Assemble one level of ring tiles (decoded payloads) into a raster in grid space. */
export function rasterFromRingTiles(tiles, { legacyOrigin, verticalDatumOffsetMetres }) {
  if (!tiles?.length) throw new TypeError('ring tiles are required');
  const spacing = tiles[0].grid.sampleSpacingMetres;
  const size = tiles[0].grid.width;
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  for (const tile of tiles) {
    minE = Math.min(minE, tile.bounds.minEasting); maxE = Math.max(maxE, tile.bounds.maxEasting);
    minN = Math.min(minN, tile.bounds.minNorthing); maxN = Math.max(maxN, tile.bounds.maxNorthing);
  }
  const span = tiles[0].bounds.maxEasting - tiles[0].bounds.minEasting;
  const tilesX = Math.round((maxE - minE) / span), tilesZ = Math.round((maxN - minN) / span);
  const width = tilesX * (size - 1) + 1, height = tilesZ * (size - 1) + 1;
  const heights = new Float32Array(width * height).fill(Number.NaN);
  for (const tile of tiles) {
    const column0 = Math.round((tile.bounds.minEasting - minE) / span) * (size - 1);
    const row0 = Math.round((maxN - tile.bounds.maxNorthing) / span) * (size - 1);
    const { grid, payload } = tile;
    const noData = grid.noDataValue ?? 65535;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      const o = (r * size + c) * 2;
      const q = payload[o] | payload[o + 1] << 8;
      heights[(row0 + r) * width + column0 + c] = q === noData ? Number.NaN : grid.heightOffsetMetres + q * grid.heightScaleMetres + verticalDatumOffsetMetres;
    }
  }
  return Object.freeze({
    width, height, spacing,
    heightScaleMetres: Math.max(...tiles.map(tile => tile.grid.heightScaleMetres)),
    x0: minE - legacyOrigin.easting,
    z0: legacyOrigin.northing - maxN,
    heights,
  });
}
