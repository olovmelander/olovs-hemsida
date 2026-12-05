import { LessDepth, LessEqualDepth } from 'three/webgpu';

/* A pond/lake/sea mesh is a flat sheet: separating its front and back faces
   submits an empty second pass. Keep DoubleSide visibility with one draw.
   Masked water combines sheets at different elevations in one geometry;
   retain its existing pass ordering until that case is separately verified. */
export function configureWaterRenderPasses(material, { mask = null } = {}) {
  material.forceSinglePass = mask === null;
  return material;
}

export const MEASURED_WATER_CLEARANCE_METRES = 0.06;

/* THE SHEET ON A MEASURED GROUND (5 December). Visby, Lidingö and Tortuna keep their packs'
   levels on the laser's ground as it is, uncarved, and draw each body as its traced outline:
   a sheet that ends on the outline itself, faded in from it. The sheet stood a fixed 6 cm
   (`MEASURED_WATER_CLEARANCE_METRES`) over the level, so ground inside the outline more than
   6 cm over the level hid the water the photos see there, along the 1 m steps of the agency's
   flattened plate (Tortuna's pond by the 1st: a notch and a margin 5-20 cm over the plate,
   drawn dry), while the map drew the whole outline. The game already calls that ground water
   (inside the outline and under the level plus `gameWaterMetres`, main.js's lie).

   So the sheet stands just high enough to cover that ground: `coverShare` of it, with
   `clearMetres` to spare, in whole centimetres, never under the 6 cm it stood at and never
   over the game's own water. The level, the hazard and the ground are unchanged, and the
   water still ends on the outline. Ground the game does not call water (over the level plus
   `gameWaterMetres`: a mound, or a reed bed the laser took for ground) stays above it.
   ?measuredsheet=0 is the before. */
export const MEASURED_SHEET = Object.freeze({
  minimumMetres: MEASURED_WATER_CLEARANCE_METRES,
  gameWaterMetres: 0.3,
  coverShare: 0.98,
  clearMetres: 0.02,
  /* the most points read inside one outline; a large lake is read on a coarser lattice */
  samples: 4000,
  finestMetres: 0.5,
});

const inside = (ring, x, z) => {
  let inRing = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < xi + (z - zi) * (xj - xi) / (zj - zi)) inRing = !inRing;
  }
  return inRing;
};

/**
 * How high over its level a measured ground's sheet stands. `heightAt` is the ground the sheet
 * is drawn over (a number or { height }); `islands` are holes in the outline. Returns
 * { lift, coveredShare, points, gameWaterPoints }.
 */
export function measuredSheetLift({ ring, islands = [], level, heightAt, options = {} }) {
  const o = { ...MEASURED_SHEET, ...options };
  const height = (x, z) => { const p = heightAt(x, z); return Number.isFinite(p) ? p : p?.height; };
  const none = Object.freeze({ lift: o.minimumMetres, coveredShare: 1, points: 0, gameWaterPoints: 0 });
  if (!Array.isArray(ring) || ring.length < 3 || !Number.isFinite(level)) return none;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const step = Math.max(o.finestMetres, Math.sqrt((x1 - x0) * (z1 - z0) / o.samples));
  const over = [];
  let points = 0;
  for (let z = z0 + step / 2; z < z1; z += step) {
    for (let x = x0 + step / 2; x < x1; x += step) {
      if (!inside(ring, x, z) || islands.some(island => island?.length >= 3 && inside(island, x, z))) continue;
      const h = height(x, z);
      if (!Number.isFinite(h)) continue;
      points++;
      const d = h - level;
      if (d < o.gameWaterMetres) over.push(d);
    }
  }
  if (!over.length) return Object.freeze({ ...none, points });
  over.sort((a, b) => a - b);
  const wanted = over[Math.min(over.length - 1, Math.floor(over.length * o.coverShare))] + o.clearMetres;
  const lift = Math.min(o.gameWaterMetres, Math.max(o.minimumMetres, Math.ceil(Math.round(wanted * 1000) / 10) / 100));
  let covered = 0;
  for (const d of over) if (d + o.clearMetres <= lift + 1e-9) covered++;
  return Object.freeze({ lift, coveredShare: +(covered / over.length).toFixed(3), points, gameWaterPoints: over.length });
}

/* A sheet is see-through only where there is a bed to see through it to. The
   shader's opacity ramp (0.62 at the shore to 0.97 over deep water) exists so
   a carved lake bed reads through the shallows. On a measured-only ground the
   bed is never drawn -- `showBed` is false, the laser plate under the sea is a
   surface with no bathymetry -- so the same ramp paints the sea as WHATEVER
   HAPPENS TO BE BEHIND IT: the khaki-tinted plate where the coastal mask keeps
   it (a 32 m cell staircase along every shore, its own margin) and the pale
   sky where the mask has removed it. Measured on Visby from 1,000 m up, that
   was a band of dark rectangles hugging the coast against lighter open sea --
   the mask's cells, drawn by the water. The connected ocean already draws
   opaque for the same reason; a measured sea takes the same rule. */
export function waterSheetIsOpaque({ ocean = false, showBed = true } = {}) {
  return ocean === true || showBed === false;
}

/* Measured sheets already have a world-space clearance above the DTM. An
   additional depth-space nudge can pull the ocean through foreground land.
   Even constant units are not a distance in metres: fixed depth loses
   precision at range, and float depth bias uses the triangle's largest
   depth exponent, not the fragment's. Long ocean triangles are especially
   vulnerable when they cross the near plane. Keep normal terrain occlusion
   for these sheets; retain the existing carved-lake policy elsewhere. */
export function configureWaterDepth(material, { measuredOnly = false, depthSign = -1 } = {}) {
  material.depthTest = true;
  // At long range a shallow buffer can quantize land and water to the same
  // value. Terrain wins that tie; a later transparent sheet must not flood it.
  // Three reverses this comparison together with the camera's depth direction.
  material.depthFunc = measuredOnly ? LessDepth : LessEqualDepth;
  material.polygonOffset = !measuredOnly;
  material.polygonOffsetFactor = measuredOnly ? 0 : depthSign;
  material.polygonOffsetUnits = measuredOnly ? 0 : depthSign * 2;
  return material;
}
