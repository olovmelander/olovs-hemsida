/* Ängsö's authored Blender facilities are based on the reference pack's
   dated orthophoto, ground photographs and RH2000 laser heights. The three
   source courtyard buildings become the restaurant, reception and annex;
   separate traced roofs supply the missing canopies, cart shelter and range.
   Source evidence and estimated details: angsobuild/facilities/README.md.

   The appearance values below retain the old procedural fallback. Its
   uniform tile roofs, repeated windows and inferred terrace approximate the
   courtyard when authored geometry is unavailable or source view is selected. */
import { ringSD } from '../geom.js';

import roofColours from './angso-roof-colours.json' with { type: 'json' };
/* The houses on Ängsö's ground are drawn with the house kit (engine/house-kit.mjs, 8 November): a plinth,
   eaves and gables, and windows, doors and the rest modelled in Blender on each mapped footprint.
   The courtyard's facilities keep their models.
   Each roof takes its colour from Lantmäteriet's orthophoto (geobuild/facilities/roof-colours.py;
   Ortofoto Nedladdning © Lantmäteriet, CC BY 4.0); the walls keep the palette. */
export const houseKit = true;
export { roofColours };

/* THE ROCK. Ängsö's traced granite (geo_data/course-v2/angso/rock/traced-rock.json) reads a median of 81, 80, 82
   of 255 inside its outlines on the 2019-07-14 photo, its newest summer: a neutral grey, as Johannesberg's (87, 91, 86)
   and Tjusta's (90, 90, 86) read on the 2025 photo. It takes the display colour Johannesberg's ground review chose for
   its own, as Tjusta's does. The painted palette's rock is a pale blue-grey, and Tjusta's blind review of 14 December
   read every traced outcrop drawn in it as standing water or ice with stones in it. */
export const groundAppearance = Object.freeze({
  palette: Object.freeze({ rock: 0x77776b }),
});

let installedFacilities = null;
export const loadFacilitiesBeforeSurfaces = true;
export const replacesRangeFacilities = true;
const near = (facility, x, z, margin) => {
  const bounds = facility.bounds;
  return x >= bounds.minX - margin && x <= bounds.maxX + margin
    && z >= bounds.minZ - margin && z <= bounds.maxZ + margin && ringSD(x, z, facility.ring) <= margin;
};
export const isFacilityInterior = (x, z, margin = .2) =>
  installedFacilities?.facilityFootprints.some(facility => near(facility, x, z, margin)) ?? false;
// Exact draped surface outlines keep grass, rocks and tree trunks out of paving.
// Export bounds may span a whole campus, so they never define a clearing.
export const isFacilityGroundInterior = (x, z, margin = .1) =>
  installedFacilities?.groundSurfaceFootprints.some(facility => near(facility, x, z, margin)) ?? false;
export function isFacilityTreeObstruction(tree, crownBottomWorld) {
  if (isFacilityInterior(tree.x, tree.z, .3) || isFacilityGroundInterior(tree.x, tree.z)) return true;
  return installedFacilities?.facilityFootprints.some(facility => crownBottomWorld < facility.roofTopWorld
    && tree.y + tree.height > facility.floorWorld && near(facility, tree.x, tree.z, tree.radius + .25)) ?? false;
}
export const isFacilityLegacyTreeObstruction = isFacilityTreeObstruction;

export async function loadFacilities(context) {
  const { loadAngsoFacilities } = await import('./angso-facilities.mjs');
  const result = await loadAngsoFacilities(context);
  if (result.report.status === 'loaded') installedFacilities = result;
  const dispose = result.dispose;
  result.dispose = () => {
    if (installedFacilities === result) installedFacilities = null;
    dispose();
  };
  return result;
}

export const clubhouse = {
  wall: 0x8b3a2c,          /* falurött */
  roof: 0xc0552c,          /* terracotta pantile */
  height: 5.0,             /* a storey and a half, dormers in the pitch */
  windowRows: [1.4, 3.6],
  terrace: true,
};

/* "Sikta på det lilla röda huset i horisonten" -- the club's own aiming line on
   the 5th. Of every building within twelve degrees of the hole's last leg
   (bearing 142), the one on the axis is OSM way 215457959: a 168 m2 building
   standing twenty metres from the shore of the eastern bay, 792 m from the
   tee, 2.2 degrees off the line, with the open water between. The imagery
   gives it a dark roof and no more; the club's text gives it its colour. */
export const buildingLooks = {
  w215457959: { wall: 0x8b3a2c, roof: 0x3d3f43 },
};

/* The woods here are Mälardalen's, not the High Coast's: leaf-off imagery over
   the course shows bare deciduous crowns through most of the stands with dark
   conifers among them, and the low shore plain by the lake -- reeds, then
   alder and birch -- carries almost no pine at all. The SPECIES table has no
   alder or oak, so birch stands in for both, as it does at Veckefjärden.
   Ids: 0 spruce, 1 pine, 2 birch. h is the ground height in RH 2000 now that
   the pack is re-grounded; the shore plain lies under 3 m. */
export function species({ r, h, extended = false }) {
  /* with the authored set: alder on the shore plain, oak among the dry-ground broadleaves */
  if (h < 3) return r < 0.72 ? (extended && r < 0.4 ? 3 : 2) : 0;
  return r < 0.36 ? 0 : r < 0.68 ? 1 : (extended && r > 0.86 ? 4 : 2);
}

/* Ängsö slott and its church stand on the island 4.5 km south, and the
   published laser ground says the terrain line of sight from the clubhouse,
   the 3rd green and the 6th tee is clear -- it runs over open Mälaren. Without
   a clearing the far scatter's stand-in conifers bury both. */
export const clearings = [
  { c: [-777, 4563], r: 110, wobble: 40 },
  { c: [-877, 4512], r: 60, wobble: 20 },
];

/* Footprints from OpenStreetMap ways 215052664 (the castle) and 215052661
   (the church), projected through the pack's own frame. */
const SLOTT = [[-769.6, 4579.3], [-793, 4569.4], [-783.6, 4547.1], [-760.2, 4557]];
const KYRKA = [[-872.1, 4515.8], [-871.5, 4522.7], [-881.8, 4523.6], [-882.3, 4516.9], [-893.1, 4517.8], [-893.8, 4509.2],
  [-883.5, 4508.4], [-884.2, 4501], [-872.2, 4500], [-871.8, 4507.4], [-860.7, 4506.6], [-858.9, 4511], [-860.2, 4514.9]];

export function build(ctx) {
  const { quad, tri, demH, L, stats } = ctx;
  const before = stats.draws;
  const centroid = ring => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  /* a walled block on its footprint: walls to `height`, a hipped roof `rise`
     higher meeting at the centroid, a plinth sunk into the ground so a sloping
     site never shows daylight under a wall */
  const block = (ring, height, rise, wall, roof) => {
    const c = centroid(ring);
    const y0 = Math.min(...ring.map(p => demH(p[0], p[1]))) - 0.6;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + height, b[1]], [a[0], y0 + height, a[1]], wall);
      tri([a[0], y0 + height, a[1]], [b[0], y0 + height, b[1]], [c[0], y0 + height + rise, c[1]], roof);
    }
    return y0;
  };
  /* Ängsö slott: the square medieval keep rebuilt as a baroque block in the
     1740s, plastered pale, three tall storeys under a hipped roof. Whitewashed
     is the one thing every description agrees on; the roof reads dark from the
     imagery. Nothing finer is visible at four kilometres. */
  block(SLOTT, 14, 6, L(0xe6dfcb), L(0x45474b));
  /* Ängsö kyrka: the medieval church beside it, white, with a tower at its
     west end under a dark spire -- drawn low and plain, a white shape under a
     dark roof against the island's treeline, which is all the distance keeps. */
  const y0 = block(KYRKA, 7.5, 3.5, L(0xece8dc), L(0x3f3a36));
  {
    const west = KYRKA.reduce((m, p) => (p[0] < m[0] ? p : m), KYRKA[0]);
    const tx = west[0] + 5, tz = west[1], hw = 4.5;
    const sq = [[tx - hw, tz - hw], [tx + hw, tz - hw], [tx + hw, tz + hw], [tx - hw, tz + hw]];
    for (let i = 0; i < 4; i++) {
      const a = sq[i], b = sq[(i + 1) % 4];
      quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + 16, b[1]], [a[0], y0 + 16, a[1]], L(0xece8dc));
      tri([a[0], y0 + 16, a[1]], [b[0], y0 + 16, b[1]], [tx, y0 + 30, tz], L(0x2e2b29));
    }
  }
  /* "Gå över enen om du ska in på två": the juniper on the 18th. The z18
     imagery shows one lone dark columnar tree at (-253, 109) on the fairway's
     right edge, level with the two ponds, exactly where a second shot from the
     right side of the landing area has to carry it. Two crossed dark-green
     rhombi, 4.5 m tall and 1.6 m wide, the way a juniper reads from a tee. */
  {
    const x = -253, z = 109, y = demH(x, z) - 0.1, H = 4.5, W = 0.8;
    const J = L(0x2f4a2a);
    for (const [ax, az] of [[1, 0], [0, 1], [0.7, 0.7], [-0.7, 0.7]]) {
      quad([x - ax * W, y, z - az * W], [x + ax * W, y, z + az * W], [x + ax * 0.15, y + H, z + az * 0.15], [x - ax * 0.15, y + H, z - az * 0.15], J);
    }
  }
  return stats.draws - before;
}
