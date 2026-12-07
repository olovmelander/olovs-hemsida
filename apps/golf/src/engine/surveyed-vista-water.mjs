/* A levelled survey outline can resolve ambiguous imagery and flat-water detection in the far
   ground. Visit only its footprint, including its surveyed islands. Grids are cell-centred. */
export function visitSurveyedWater(body, grid, visit, place = point => point) {
  if (!body?.surveyedBreak || !Number.isFinite(body.level) || !Array.isArray(body.ring) || body.ring.length < 3) return;
  const { x0, z0, spacing, width, height } = grid;
  const rings = [body.ring, ...(body.innerRings ?? [])].map(ring => ring.map(place));
  const edges = rings.map(ring => ring.map((point, index) => [point, ring[(index + 1) % ring.length]]));
  let north = Infinity, south = -Infinity;
  for (const [, z] of rings[0]) { north = Math.min(north, z); south = Math.max(south, z); }
  const firstRow = Math.max(0, Math.ceil((north - z0) / spacing - .5));
  const lastRow = Math.min(height - 1, Math.floor((south - z0) / spacing - .5));
  for (let row = firstRow; row <= lastRow; row++) {
    const z = z0 + (row + .5) * spacing;
    const intervals = edges.map(segments => {
      const crosses = [];
      for (const [[ax, az], [bx, bz]] of segments) {
        if ((az <= z) !== (bz <= z)) crosses.push(ax + (z - az) * (bx - ax) / (bz - az));
      }
      return crosses.sort((a, b) => a - b);
    });
    const islands = intervals.slice(1);
    for (let pair = 0; pair + 1 < intervals[0].length; pair += 2) {
      const from = Math.max(0, Math.ceil((intervals[0][pair] - x0) / spacing - .5));
      const until = Math.min(width, Math.ceil((intervals[0][pair + 1] - x0) / spacing - .5));
      for (let col = from; col < until; col++) {
        const x = x0 + (col + .5) * spacing;
        const island = islands.some(crosses => {
          for (let index = 0; index + 1 < crosses.length; index += 2) {
            if (x >= crosses[index] && x < crosses[index + 1]) return true;
          }
          return false;
        });
        visit(row * width + col, !island);
      }
    }
  }
}

export function atSurveyedWaterLevel(height, level) {
  return Number.isFinite(height) && Number.isFinite(level) && height < level + .5;
}
