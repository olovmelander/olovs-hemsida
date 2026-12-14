/* Johannesberg's course-specific scenery.

   Worth being careful here, because two buildings could be called "the
   clubhouse" and only one of them is. The aerial shows a white multi-storey
   manor with a dark roof and a turreted centre standing east of the course --
   that is Johannesberg herrgård, the hotel, and it is NOT the golf clubhouse.
   The clubhouse is the long low Falu red range west of it, at the model's
   "klubbhus" footprint, under an orange-red tile roof: red walls, white window
   frames, a storey and a half, facing the practice ground and the 18th.

   The verified Blender asset replaces the exact source IDs of the clubhouse
   and estate buildings together. This appearance spec remains the fallback
   when that asset is unavailable; the name match still distinguishes the golf
   clubhouse from the manor. */
export { applyGroundSurfaceReview, groundAppearance } from './johannesberg-ground-surfaces.mjs';
export { applyWaterSourceReview, reviewedWaterLevel } from './johannesberg-water.mjs';
import roofColours from './johannesberg-roof-colours.json' with { type: 'json' };
import { withinRing } from '../geom.js';

/* The houses on Johannesberg's ground are drawn with the house kit (engine/house-kit.mjs; owner request,
   9 November: "Can we fix all the buildings in Johannesberg now"): a plinth, eaves and gables, and windows,
   doors and the rest modelled in Blender on each mapped footprint. The clubhouse, the manor and the estate
   buildings keep the verified Blender asset below.
   Each roof takes its colour from Lantmäteriet's June 2025 orthophoto (geobuild/facilities/roof-colours.py;
   Ortofoto Nedladdning © Lantmäteriet, CC BY 4.0; 288 of 307 footprints, the course shifted 0.96 m east and
   1.28 m north onto its roofs) unless this module states it; the walls keep the palette. */
export const houseKit = true;
export { roofColours };

/* The reviewed vegetation (review-2026-11-08, round 6) supplies both height and crown radius, and the map
   already draws its crowns at that radius. Keep the same widths in the detailed view and its shot obstacles
   (13 December). Without this a narrow measured tree was widened to 0.75 of its model's proportions: the
   20 m pine at the back of the 4th green (tree-johannesberg-019569, a 4.4 m crown on the laser, and on the
   June 2025 photo its crown ends at the green's edge) was drawn about 8.8 m out over the green, and the shot
   planner could not reach the pin under it. */
export const useMeasuredCrownWidths = true;
/* What this ground knows of single buildings, where the kit's guess was wrong (engine/house-kit.mjs
   houseKitBuildings). OpenStreetMap tags the horse farm 1 km west of the course (SWEREF 99 TM about
   E 678560, N 6624935) as three residential buildings, two of them close enough to be drawn as blocks of
   flats. Lantmäteriet's June 2025 and April 2021 orthophotos show two long stables, one beside the riding
   arena and one across the road, and a farmhouse at the arena's east side. */
export const houseKitBuildings = {
  w378947925: { type: 'barn' },
  w378947846: { type: 'barn' },
  w378947829: { type: 'villa' },
};

export const clubhouse = {
  wall: 0x8b3a2c,          /* falurött */
  roof: 0xb4502c,          /* orange-red tile */
  height: 4.6,             /* a storey and a half */
  windowRows: [1.5],
  terrace: true,
};

/* No tree grows inside a club building (13 December): the 2021 laser's returns off the old stable's
   roof end, the long barn's west gable and the grey hall were planted as trees standing in them. A trunk
   inside an installed model's footprint is left out, as on the other campus grounds; the map's draw
   proof reads the same footprints from the facilities receipt. */
let installedFacilities = null;
/* The campus is installed before the trees are planted (14 December), as on the other campus grounds: installed
   after them, as it was, isFacilityInterior answered nothing while main.js planted, and the roof returns of
   13 and 14 December stood in the buildings in Detaljerad 3D while the map, which reads the receipt, left them out. */
export const loadFacilitiesBeforeSurfaces = true;
export const isFacilityInterior = (x, z, margin = .2) =>
  installedFacilities?.facilityFootprints.some(({ ring }) => withinRing(x, z, ring, margin)) ?? false;
/* A roof return the club's model names (vegetationExclusionsLocal) is left out by its record, wherever the planter
   stands its trunk (14 December): a measured trunk off open ground is seated on the open ground beside it, out of
   the place its record was named at, and the old stable's corner tree and the range shelter's pine stood over their
   roofs again from the courtyard and from under the shelter. The draw proof withholds the same records. */
export const isFacilityTreeObstruction = tree => isFacilityInterior(tree.x, tree.z)
  || Boolean(tree.id && installedFacilities?.withheldRecords?.has(tree.id));

export async function loadFacilities(context) {
  const { loadJohannesbergFacilities } = await import('./johannesberg-facilities.mjs');
  const result = await loadJohannesbergFacilities(context);
  if (result.report.status === 'loaded') installedFacilities = result;
  const dispose = result.dispose;
  result.dispose = () => {
    if (installedFacilities === result) installedFacilities = null;
    dispose();
  };
  return result;
}
