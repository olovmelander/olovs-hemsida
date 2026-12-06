import { subdivideSurface } from './subdivide-surface.mjs';

/** Old packs can omit a footprint. A measured footprint carries its dimensions in metres and the survey that supports them. */
export function matFootprintProblem(footprint) {
  if (!footprint || typeof footprint.survey !== 'string' || !footprint.survey.trim()) return 'a survey is required';
  for (const key of ['matAlong', 'matAcross', 'pavingAcross']) {
    if (!Number.isFinite(footprint[key]) || footprint[key] <= 0) return `${key} must be a positive distance in metres`;
  }
  for (const key of ['terminalMargin', 'pavingLift', 'backingHeight']) {
    if (!Number.isFinite(footprint[key]) || footprint[key] < 0) return `${key} must be a non-negative distance in metres`;
  }
  if (footprint.pavingAcross < footprint.matAcross) return 'the paving must support the full width of the mats';
  return null;
}

export function measuredMatLine(range) {
  if (range?.placement !== 'mat-centres' || matFootprintProblem(range.matFootprint) || !Array.isArray(range.bays) || range.bays.length < 2) return null;
  const { matAlong, matAcross, pavingAcross, terminalMargin, pavingLift, backingHeight } = range.matFootprint;
  const halfLength = matAlong / 2, halfWidth = matAcross / 2, support = pavingAcross / 2;
  const mats = [], sections = [];
  for (const [i, [x, z]] of range.bays.entries()) {
    const previous = range.bays[Math.max(0, i - 1)], next = range.bays[Math.min(range.bays.length - 1, i + 1)];
    const dx = next[0] - previous[0], dz = next[1] - previous[1], length = Math.hypot(dx, dz);
    if (!(length > 0)) return null;
    const point = (along, across) => [x + (along * dx + across * dz) / length, z + (along * dz - across * dx) / length];
    const pavingEdge = along => [point(along, -support), point(along, support)];
    if (i === 0 && terminalMargin > 0) sections.push(pavingEdge(-halfLength - terminalMargin));
    sections.push(pavingEdge(-halfLength), pavingEdge(halfLength));
    if (i === range.bays.length - 1 && terminalMargin > 0) sections.push(pavingEdge(halfLength + terminalMargin));
    mats.push([point(-halfLength, -halfWidth), point(halfLength, -halfWidth), point(halfLength, halfWidth), point(-halfLength, halfWidth)]);
  }
  const paving = sections.slice(1).map(([near, far], i) => [sections[i][0], near, far, sections[i][1]]);
  return { mats, paving, pavingLift, backingHeight };
}

/** The terrain can rise several centimetres inside a single paved panel. Use the same
 * shared-edge subdivision as the Norrfällsviken range so adjacent panels still meet. */
export function matLineFaces(layout, heightAt) {
  const faces = [];
  function addSurface(ring, surface, lift, backing = 0) {
    const mesh = subdivideSurface(ring, [[0, 1, 2], [0, 2, 3]], 0.4);
    const top = mesh.vertices.map(([x, z]) => [x, heightAt(x, z) + lift, z]);
    const boundary = new Map();
    for (const triangle of mesh.faces) {
      faces.push({ surface, corners: triangle.map(i => top[i]) });
      if (!backing) continue;
      for (let i = 0; i < 3; i++) {
        const a = triangle[i], b = triangle[(i + 1) % 3];
        const key = Math.min(a, b) * top.length + Math.max(a, b);
        if (boundary.has(key)) boundary.delete(key);
        else boundary.set(key, [top[a], top[b]]);
      }
    }
    for (const [a, b] of boundary.values()) {
      faces.push({ surface: 'edge', corners: [[a[0], a[1] - backing, a[2]], [b[0], b[1] - backing, b[2]], b, a] });
    }
  }
  for (const ring of layout.paving) addSurface(ring, 'paving', layout.pavingLift);
  for (const ring of layout.mats) addSurface(ring, 'mat', layout.pavingLift + layout.backingHeight, layout.backingHeight);
  return faces;
}
