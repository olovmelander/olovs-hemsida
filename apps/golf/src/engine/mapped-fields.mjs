/* The land a pack maps as fields, which v2-flat-water.mjs refuses to read as a lake (its "WHAT IS
   MAPPED AS A FIELD IS NOT A LAKE"). In a module of its own so the player can read the rings
   without a static import of a v2 module (packages/course-v2/check-app-build.mjs). */
export const FIELD_KINDS = Object.freeze(['farmland']);

/** The land a pack maps as fields (`infra.landuse`, the surroundings' too). */
export function mappedFields(landuse = []) {
  return landuse.filter(item => FIELD_KINDS.includes(item?.kind) && item.ring?.length >= 3).map(item => item.innerRings?.length ? { ring: item.ring, innerRings: item.innerRings } : item.ring);
}

/** The land a pack maps as wetland (`veg.wetland`: a ring, or an area with its islands), which
    v2-flat-water.mjs refuses to read as a lake too ("WHAT IS MAPPED AS WETLAND IS NOT A LAKE"). */
export function mappedWetlands(wetland = []) {
  return (Array.isArray(wetland) ? wetland : []).map(item => Array.isArray(item) ? item
    : item?.innerRings?.length ? { ring: item.ring, innerRings: item.innerRings } : item?.ring)
    .filter(ring => (Array.isArray(ring) ? ring : ring?.ring)?.length >= 3);
}
