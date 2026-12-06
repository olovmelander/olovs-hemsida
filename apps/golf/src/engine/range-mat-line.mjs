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

/** Sample each corner of the curved strip and each pad against the drawn terrain. */
export function matLineFaces(layout, heightAt) {
  const lift = (ring, height) => ring.map(([x, z]) => [x, heightAt(x, z) + height, z]);
  const faces = layout.paving.map(ring => ({ surface: 'paving', corners: lift(ring, layout.pavingLift) }));
  for (const ring of layout.mats) {
    const base = lift(ring, layout.pavingLift), top = lift(ring, layout.pavingLift + layout.backingHeight);
    faces.push({ surface: 'mat', corners: top });
    for (let i = 0; layout.backingHeight && i < ring.length; i++) {
      const next = (i + 1) % ring.length;
      faces.push({ surface: 'edge', corners: [base[i], base[next], top[next], top[i]] });
    }
  }
  return faces;
}
