/* Source rings use pack coordinates. All rings of a polygon use the same map frame. */
export function projectLandArea(area, frame) {
  const ring = Array.isArray(area) ? area : area.ring;
  const project = points => points.map(([x, z]) => frame.toWorld(x, z));
  return { ring: project(ring), innerRings: (area.innerRings ?? []).map(project) };
}

/* Fill a single polygon so interiors stay open and a neighbouring polygon can cover them. */
export function markLandArea(target, { ring, innerRings = [] }, { x0, z0, spacing, width, height }) {
  if (ring.length < 3) return;
  const rings = [ring, ...innerRings];
  let top = Infinity, bottom = -Infinity;
  for (const [, z] of ring) { top = Math.min(top, z); bottom = Math.max(bottom, z); }
  const first = Math.max(0, Math.floor((top - z0) / spacing)), last = Math.min(height - 1, Math.ceil((bottom - z0) / spacing));
  for (let row = first; row <= last; row++) {
    const z = z0 + (row + 0.5) * spacing, crossings = [];
    for (const boundary of rings) {
      for (let k = 0; k < boundary.length; k++) {
        const [ax, az] = boundary[k], [bx, bz] = boundary[(k + 1) % boundary.length];
        if ((az <= z) !== (bz <= z)) crossings.push(ax + (z - az) / (bz - az) * (bx - ax));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil((crossings[k] - x0) / spacing - 0.5)), to = Math.min(width - 1, Math.floor((crossings[k + 1] - x0) / spacing - 0.5));
      for (let column = from; column <= to; column++) target[row * width + column] = 1;
    }
  }
}
