/* The water and sand on the way a hole is played, as Lätt 3D lists them
   (map-session.js, "Hinder"): every bunker group within the corridor ahead and
   every crossing of water, nearest first, each with the distance to its front and
   what carries it. For Detaljerad 3D and Spela, from the detailed course's own
   records (HOLES' bunkers, M.water's rings, M.streams' lines); the ground rules
   stay in map/map-measure.mjs. Pure. */
import { groupBunkers, hazardsAhead, playedPath } from '../map/map-measure.mjs';
import { stripsOf, waterShape } from '../map/map-hazard-geometry.mjs';

/* The detailed course's water as the map's shapes: rings as they are, a stream or a
   ditch as strips of its width (a ditch without one is an estimate, as on the map). */
export function waterShapesFrom({ water = [], streams = [] } = {}) {
  const shapes = [];
  for (const body of water || []) {
    if (Array.isArray(body?.ring) && body.ring.length >= 3) shapes.push(waterShape(body.ring));
  }
  for (const stream of streams || []) {
    if (!Array.isArray(stream?.line) || stream.line.length < 2 || stream.contextOnly) continue;
    const width = Number.isFinite(stream.w) ? stream.w : Number.isFinite(stream.width) ? stream.width : null;
    const rings = stripsOf(stream.line, width ?? 2);
    if (rings.length) shapes.push({ ...waterShape(...rings), approximate: width === null });
  }
  return shapes;
}

/* Every hole's bunkers, side by side ones as one hazard (a bunker record may be a
   ring, or { ring } as the detailed course keeps them). */
export function bunkerGroupsFrom(holes, extraRings = []) {
  const rings = [];
  for (const hole of holes || []) for (const bunker of hole?.bunkers || []) {
    const ring = Array.isArray(bunker) ? bunker : bunker?.ring;
    if (Array.isArray(ring) && ring.length >= 3) rings.push(ring);
  }
  for (const ring of extraRings || []) if (Array.isArray(ring) && ring.length >= 3) rings.push(ring);
  return groupBunkers(rings);
}

/* The hazards ahead of `origin` (the tee when not given) on the hole played from
   `teePoint`: { kind, at, front, carry, openWater?, side, approximate?, outline? }. */
export function corridorHazards({ hole, teePoint, origin = null, bunkers = null, waters = [], limit = 5 } = {}) {
  if (!hole?.line?.length || !hole?.green?.c || !teePoint) return [];
  const path = playedPath(hole, teePoint);
  const groups = bunkers ?? bunkerGroupsFrom([hole]);
  return hazardsAhead({ origin: origin || teePoint, path, bunkers: groups, waters: waters || [], limit });
}

/* A row's words, the map's: "Bunker, höger", "112 m", "förbi 131 m". */
export function formatHazardRow(hazard) {
  const name = hazard.kind === 'water' ? 'Vatten' : 'Bunker';
  const where = hazard.side === 'mitt' ? 'mitt i' : hazard.side;
  const approx = hazard.approximate ? '≈' : '';
  const front = Math.round(hazard.front);
  const far = hazard.carry !== null && hazard.carry !== undefined
    ? `förbi ${approx}${Math.round(hazard.carry)} m`
    : hazard.openWater ? 'slut okänt' : '';
  return {
    kind: hazard.kind, name, where, title: `${name}, ${where}`,
    front: `${approx}${front} m`, far,
    aria: `Mät till ${name}, ${where}, ${front} meter${far ? `, ${far}` : ''}`,
  };
}
