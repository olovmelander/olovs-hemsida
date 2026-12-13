/* A bare upright at a measured footing. Both renderers use this silhouette.
   The 18 cm diameter and the muted grey are estimates from the ground view. */
export const RANGE_POLE_COLOUR = 0x626963;

export function rangePoleFaces([x, z], height, radius = 0.09) {
  const ring = Array.from({ length: 8 }, (_, i) => {
    const a = i * Math.PI / 4;
    return [x + radius * Math.cos(a), z + radius * Math.sin(a)];
  });
  return ring.map(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    const angle = (i + 0.5) * Math.PI / 4;
    return { normal: [Math.cos(angle), 0, Math.sin(angle)],
      corners: [[ax, 0, az], [ax, height, az], [bx, height, bz], [bx, 0, bz]] };
  });
}

// The club locates a flag, its material, hue and dimensions are display estimates.
export function practiceFlagFaces([x, z]) {
  const height = 1.25, poleColour = 0xf1efe4, fabric = 0xe9e5d6;
  const faces = rangePoleFaces([x,z], height, 0.018).map(face => ({ ...face, colour: poleColour }));
  const cloth = [[x, height, z], [x + 0.32, height - 0.10, z + 0.08], [x, height - 0.22, z]];
  const length = Math.hypot(0.08, 0.32), normal = [0.08 / length, 0, -0.32 / length];
  faces.push({ corners: cloth, normal, colour: fabric }, { corners: [...cloth].reverse(), normal: normal.map(n => -n), colour: fabric });
  return faces;
}
