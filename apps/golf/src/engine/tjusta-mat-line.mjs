/* The facility inventory's club-range-mats photograph shows green pads on a narrow pale
   strip, flush with the ground. On the June 2025 orthophoto (16 cm pixels) the
   mats cover about 1.6 m along the line and 1.2–1.4 m across. The 2023 flight
   confirms the strip and its two ends. The bright centre of the paving between
   mats is about 1.1 m across; its diffuse edges are modelled at 1.4 m. The low
   dark mat backing is visible in the ground photograph; its height is estimated. */
export function tjustaMatLine(slug, range) {
  if (slug !== 'tjusta' || range?.placement !== 'mat-centres' || !Array.isArray(range.bays) || range.bays.length < 2) return null;
  const mats = [], sections = [];
  for (const [i, [x, z]] of range.bays.entries()) {
    const previous = range.bays[Math.max(0, i - 1)], next = range.bays[Math.min(range.bays.length - 1, i + 1)];
    const dx = next[0] - previous[0], dz = next[1] - previous[1], length = Math.hypot(dx, dz);
    if (!(length > 0)) return null;
    const point = (along, across) => [x + (along * dx + across * dz) / length, z + (along * dz - across * dx) / length];
    const pavingEdge = along => [point(along, -0.70), point(along, 0.70)];
    // Both terminal mats are supported to their outer edge. The final centimetres are estimated.
    if (i === 0) sections.push(pavingEdge(-0.96));
    sections.push(pavingEdge(-0.80), pavingEdge(0.80));
    if (i === range.bays.length - 1) sections.push(pavingEdge(0.96));
    mats.push([point(-0.80, -0.65), point(0.80, -0.65), point(0.80, 0.65), point(-0.80, 0.65)]);
  }
  const paving = sections.slice(1).map(([near, far], i) => [sections[i][0], near, far, sections[i][1]]);
  return { mats, paving };
}

/** Sample each corner of the curved strip and each pad against the drawn terrain. */
export function matLineFaces(layout, heightAt) {
  const lift = (ring, height) => ring.map(([x, z]) => [x, heightAt(x, z) + height, z]);
  const faces = layout.paving.map(ring => ({ surface: 'paving', corners: lift(ring, 0.035) }));
  for (const ring of layout.mats) {
    const base = lift(ring, 0.035), top = lift(ring, 0.075);
    faces.push({ surface: 'mat', corners: top });
    for (let i = 0; i < ring.length; i++) {
      const next = (i + 1) % ring.length;
      faces.push({ surface: 'edge', corners: [base[i], base[next], top[next], top[i]] });
    }
  }
  return faces;
}
