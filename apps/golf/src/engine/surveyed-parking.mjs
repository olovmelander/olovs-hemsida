// Bearings describe an unoriented roof axis clockwise from grid north. The roof
// class and centre were observed; the estate-car dimensions are representative.
export const CAR_ROOFS = Object.freeze({ light: 0xd8d9d6, dark: 0x343b40, red: 0x813e3b });

export function surveyedParkingSpots(lot, place = point => point) {
  return (lot.observedCars ?? []).map(({ id, c, axisBearingDegrees, roof }) => {
    const theta = axisBearingDegrees * Math.PI / 180;
    const centre = place(c), tip = place([c[0] + Math.sin(theta), c[1] - Math.cos(theta)]);
    return { id, c: centre, yaw: Math.atan2(tip[0] - centre[0], tip[1] - centre[1]), roof };
  });
}

export function parkedCarFaces({ c, yaw, roof }) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const position = ([x, y, z]) => [c[0] + cos * x + sin * z, y, c[1] - sin * x + cos * z];
  const faces = [];
  const section = (w, y, front, rear) => [
    [-w, y, front], [w, y, front], [w, y, rear], [-w, y, rear],
  ].map(position);
  const add = (corners, colour) => {
    const [a, b, d] = corners;
    const u = b.map((value, i) => value - a[i]), v = d.map((value, i) => value - a[i]);
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...cross);
    faces.push({ corners, normal: cross.map(n => n / length), colour });
  };
  const band = (lower, upper, colour) => {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      add([lower[i], lower[j], upper[j], upper[i]], colour);
    }
  };
  const body = CAR_ROOFS[roof];
  const bottom = section(0.82, 0.12, 2.1, -2.1), belt = section(0.90, 0.71, 2.15, -2.15);
  const cabin = section(0.86, 0.73, 1.30, -1.62), top = section(0.68, 1.46, 0.70, -1.30);
  band(bottom, belt, body);
  add(belt, body);
  band(cabin, top, 0x35434b);
  add(top, body);
  return faces;
}
