/* Some outlines came off a raster and step at its cells. Drawn, never measured:
   two rounds of corner-cutting ease the stairs without moving an edge a golfer
   reads, and no distance is ever taken from a painted fairway. */
export function softened(ring, rounds = 2) {
  let points = ring;
  for (let round = 0; round < rounds; round++) {
    const next = [];
    for (let i = 0; i < points.length; i++) {
      const [ax, az] = points[i], [bx, bz] = points[(i + 1) % points.length];
      next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    points = next;
  }
  return points;
}
