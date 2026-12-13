/* Negative inside the polygon, positive inside any of its islands. */
export function polygonSignedDistance(x, z, polygon, ringSD, cutoff) {
  let distance = ringSD(x, z, polygon.ring, cutoff);
  if (!polygon.innerRings) return distance;
  for (const island of polygon.innerRings) distance = Math.max(distance, -ringSD(x, z, island, cutoff));
  return distance;
}

export function pointInPolygon(x, z, polygon, inRing) {
  return inRing(x, z, polygon.ring) && !polygon.innerRings?.some(ring => inRing(x, z, ring));
}
