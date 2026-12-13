/* A bunker is sand inside the outer ring, excluding any grass islands.
 * Keep the same signed-distance convention as geom.js: negative inside. */
export function bunkerRings(bunker) {
  return [bunker.ring, ...(bunker.innerRings ?? [])];
}

export { polygonSignedDistance as bunkerSignedDistance, pointInPolygon as pointInBunker } from './polygon-geometry.mjs';
