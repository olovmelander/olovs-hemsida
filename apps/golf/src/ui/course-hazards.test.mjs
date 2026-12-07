/* The hazards ahead, from the detailed course's own records, as Lätt 3D lists them. */
import { describe, expect, it } from 'vitest';
import { bunkerGroupsFrom, corridorHazards, formatHazardRow, waterShapesFrom } from './course-hazards.mjs';

const square = (cx, cz, half) => [[cx - half, cz - half], [cx + half, cz - half], [cx + half, cz + half], [cx - half, cz + half]];
/* a 300 m hole from its tee at the origin toward +z, which is south in the course's
   frame (x east, z south): ground at +x lies on the player's left */
const hole = {
  n: 1, line: [[0, 0], [0, 150], [0, 300]], green: { c: [0, 300] },
  bunkers: [{ ring: square(20, 200, 4) }, { ring: square(26, 204, 3) }, { ring: square(-200, 100, 4) }],
};

describe('course hazards', () => {
  it('groups side by side bunkers and keeps rings in either record shape', () => {
    const groups = bunkerGroupsFrom([hole, { bunkers: [square(0, 500, 3)] }], [square(10, 10, 1)]);
    /* the two near (20, 200) are one group; the far one, the other hole's and the extra stay apart */
    expect(groups).toHaveLength(4);
  });

  it('turns rings and streams into the map\'s water shapes', () => {
    const shapes = waterShapesFrom({
      water: [{ ring: square(0, 120, 10) }, { ring: [[0, 0], [1, 1]] }],
      streams: [{ line: [[-50, 60], [50, 60]], w: 3 }, { line: [[0, 0], [0, 5]], contextOnly: true }, { line: [[-50, 80], [50, 80]] }],
    });
    expect(shapes).toHaveLength(3);
    expect(shapes[0].rings).toHaveLength(1);
    expect(shapes[1].approximate).toBe(false);
    expect(shapes[2].approximate).toBe(true);
  });

  it('lists the bunkers and water ahead, nearest first, with what carries them', () => {
    const waters = waterShapesFrom({ water: [{ ring: square(0, 120, 10) }] });
    const found = corridorHazards({ hole, teePoint: [0, 0], waters });
    expect(found.map(h => h.kind)).toEqual(['water', 'bunker']);
    const [water, bunker] = found;
    expect(water.front).toBeCloseTo(110, 0);
    expect(water.carry).toBeCloseTo(130, 0);
    expect(water.side).toBe('mitt');
    expect(bunker.side).toBe('vänster');
    expect(bunker.front).toBeLessThan(bunker.carry);
  });

  it('forgets what is behind the ball', () => {
    const waters = waterShapesFrom({ water: [{ ring: square(0, 120, 10) }] });
    const found = corridorHazards({ hole, teePoint: [0, 0], origin: [0, 160], waters });
    expect(found.map(h => h.kind)).toEqual(['bunker']);
  });

  it('words a row as the map does', () => {
    expect(formatHazardRow({ kind: 'bunker', side: 'höger', front: 182.4, carry: 199.6 }))
      .toMatchObject({ title: 'Bunker, höger', front: '182 m', far: 'förbi 200 m' });
    expect(formatHazardRow({ kind: 'water', side: 'mitt', front: 90, carry: null, openWater: true, approximate: true }))
      .toMatchObject({ title: 'Vatten, mitt i', front: '≈90 m', far: 'slut okänt' });
    expect(formatHazardRow({ kind: 'water', side: 'vänster', front: 60, carry: null }).far).toBe('');
  });

  it('finds nothing on a hole without a line or a tee', () => {
    expect(corridorHazards({ hole: { line: [] }, teePoint: [0, 0] })).toEqual([]);
    expect(corridorHazards({ hole, teePoint: null })).toEqual([]);
  });
});
