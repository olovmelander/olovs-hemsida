import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { FLAG_GRID } from './flag-appearance.mjs';
import { STANDING_FLAG_DESIGNS, drawStandingFlagCell, findStandingFlags, standingFlagScale } from './standing-flags.mjs';

function campus() {
  const root = new THREE.Group();
  const pole = new THREE.Group();
  pole.userData = { facilityId: 'flagpole-d', flagHoist: [-490.7, 22.18, 460.2], flagFly: 2.2, flagDesign: 'sweden' };
  for (const name of ['pole', 'gold', 'flag_blue', 'flag_yellow']) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry());
    mesh.name = `BroHof-Flagpole-D-${name}`;
    if (name.startsWith('flag_')) mesh.userData = { flagStandIn: true };
    pole.add(mesh);
  }
  const house = new THREE.Group();
  house.userData = { facilityId: 'forecourt-west-wing' };
  house.add(new THREE.Mesh(new THREE.BufferGeometry()));
  root.add(pole, house);
  return root;
}

describe('an estate flag flown as cloth', () => {
  it('finds the flagged poles and their still cloth, and nothing else', () => {
    const [flag, ...rest] = findStandingFlags(campus());
    expect(rest).toHaveLength(0);
    expect(flag).toMatchObject({ id: 'flagpole-d', fly: 2.2, design: 'sweden', hoist: [-490.7, 22.18, 460.2] });
    expect(flag.standIns.map(m => m.name)).toEqual(['BroHof-Flagpole-D-flag_blue', 'BroHof-Flagpole-D-flag_yellow']);
  });

  it('refuses a marked pole it cannot fly a flag from', () => {
    const root = campus();
    root.children[0].userData.flagDesign = 'crest';
    expect(() => findStandingFlags(root)).toThrow(/malformed/);
    root.children[0].userData.flagDesign = 'white';
    root.children[0].userData.flagHoist = [1, 2];
    expect(() => findStandingFlags(root)).toThrow(/malformed/);
  });

  it('is the pin cloth made larger, its clock as much slower', () => {
    const { scale, slow } = standingFlagScale(2.35);
    expect(scale).toBeCloseTo(2.35 / FLAG_GRID.width, 9);
    expect(slow).toBe(scale);
    // the Swedish rule: a flag a quarter of its pole and ten sixteenths as high as it flies; the pin's cloth is 0.78 by 0.5
    expect(FLAG_GRID.height * scale / 2.35).toBeCloseTo(10 / 16, 1);
  });

  it('draws the Swedish flag at 5:2:9 along and 4:2:4 across, and the white flag without a crest', () => {
    const calls = [];
    const ctx = new Proxy({}, { get: (target, key) => key in target ? target[key] : (...args) => calls.push([key, target.fillStyle, ...args]),
      set: (target, key, value) => { target[key] = value; return true; } });
    drawStandingFlagCell(ctx, 'sweden');
    const fills = calls.filter(c => c[0] === 'fillRect');
    expect(fills[0]).toEqual(['fillRect', '#006aa7', 0, 0, FLAG_GRID.width, FLAG_GRID.height]);
    expect(fills[1].slice(1)).toEqual(['#fecc02', FLAG_GRID.width * 5 / 16, 0, FLAG_GRID.width * 2 / 16, FLAG_GRID.height]);
    expect(fills[2].slice(1)).toEqual(['#fecc02', 0, FLAG_GRID.height * 4 / 10, FLAG_GRID.width, FLAG_GRID.height * 2 / 10]);
    calls.length = 0;
    drawStandingFlagCell(ctx, 'white');
    expect(calls.filter(c => c[0] === 'fillText' || c[0] === 'drawImage')).toHaveLength(0);
    expect(STANDING_FLAG_DESIGNS).toEqual(['white', 'sweden']);
  });
});
