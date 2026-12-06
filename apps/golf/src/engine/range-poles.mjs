/* A bare upright at a measured footing. Both renderers use this silhouette.
   The 18 cm diameter and the muted grey are estimates from the ground view. */
export const RANGE_POLE_COLOUR = 0x626963;

export function rangePoleFaces([x, z], height) {
  const ring = Array.from({ length: 8 }, (_, i) => {
    const a = i * Math.PI / 4;
    return [x + 0.09 * Math.cos(a), z + 0.09 * Math.sin(a)];
  });
  return ring.map(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    const angle = (i + 0.5) * Math.PI / 4;
    return { normal: [Math.cos(angle), 0, Math.sin(angle)],
      corners: [[ax, 0, az], [ax, height, az], [bx, height, bz], [bx, 0, bz]] };
  });
}
