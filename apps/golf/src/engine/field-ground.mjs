/* A MAPPED FIELD IS A FIELD, in both modes (owner request, 13 December 2026).

   Lätt 3D paints every mapped farmland or farmyard ring one field colour, and
   the detailed course's planters already treat it as open land: no guessed tree
   stands in a field (main.js openLand), and the map's bake keeps no guessed
   forest there. Only the detailed ground's colour still asked the orthophoto's
   land-cover record whether the field was there, and refused the crop wherever
   a 12 m cell read as trees. That record is an APPEARANCE mask (landcover.mjs):
   a June crop is as dark and as even as a stand, so at Tjusta 45% of the mapped
   field land read as trees and the field beside the 2nd hole was drawn as one
   lawn of rough. Ribbingsfors (39%), Veckefjärden (26%), Puttom (24%), Bro Hof
   (22%) and Upsala (19%) showed the same. As with water, a colour verdict never
   decides what the ground is: here it chooses only whether a field's crop
   stood green or pale. The trees that do stand in a field are the measured
   ones, drawn where the laser found them, whatever the ground's colour.

   Where a course is played over an old field outline (Ängsö's 2nd and 3rd),
   the ground is the course's rough: Lätt 3D strokes every hole's line in rough
   this wide over the land use (map-paint.mjs), and the detailed ground fades
   its crop out over the same line, across a ramp the 6 m tint raster can carry.

   Pure: the map imports it, so nothing here may bring three.js or the DOM. */
import { LANDCOVER, isTreeClass } from './landcover.mjs';

export const isFieldKind = kind => kind === 'farmland' || kind === 'farmyard';

export const PLAYED_OVER_FIELD = Object.freeze({
  /** metres from a hole's line within which a mapped field is the course's rough */
  reach: 48,
  /** half-width of the ramp the detailed ground fades across, metres */
  ramp: 8,
});
/** The width Lätt 3D strokes every hole's line in rough, over the land use. */
export const PLAYED_OVER_FIELD_WIDTH = 2 * PLAYED_OVER_FIELD.reach;

/** `?fields=before`: the detailed ground's rule before 13 December 2026. */
export const fieldsBefore = search => new URLSearchParams(search).get('fields') === 'before';

/* The crop a 12 m land-cover verdict asks for, as a palette name; `k` is the
   field's own appearance seed in [0, 1), which decides where the record is
   silent. A cell read as trees is a dense green crop. Before 13 December such
   a cell refused the crop (null), and the ground stayed rough. */
export function cropToneKey(lc, k, { before = false } = {}) {
  if (lc === LANDCOVER.OPEN_GREEN) return 'cropB';
  if (isTreeClass(lc)) return before ? null : 'cropB';
  if (lc === LANDCOVER.OPEN_PALE) return k < 0.5 ? 'cropA' : 'hay';
  return k < 0.4 ? 'cropA' : k < 0.75 ? 'cropB' : 'cropC';
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* How much of a point a field's crop paints, before the palette's own
   strength: `cover` is the field ring's edge ramp (1 inside, 0 outside) and
   `dLine` the distance to the nearest hole's line. Before 13 December the
   crop ran under the holes as well. */
export function fieldCropWeight(cover, dLine, { before = false } = {}) {
  if (before) return cover;
  const { reach, ramp } = PLAYED_OVER_FIELD;
  return cover * smooth(reach - ramp, reach + ramp, Number.isFinite(dLine) ? dLine : Infinity);
}
