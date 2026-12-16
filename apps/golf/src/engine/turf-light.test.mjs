import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { float, vec2, vec3, vec4 } from 'three/tsl';
import { SURFACE } from './surface.js';
import { preparedTintAllowed } from './prepared-ground-tint.mjs';
import { CUT_RESPONSE, bladeLight, cutLight, cutResponse, cutWear, fanTuft, turfLightOptions } from './turf-light.mjs';
import { createLieContact } from './lie-contact.mjs';

const high = { tour: true, low: false, phone: false };
const before = '?nap=0&cutwear=0&tuftblend=0&liecontact=0';

describe('shared light on the cut', () => {
  it('keeps low quality, high on a phone and painted turf on their original graph', () => {
    for (const change of [{ low: true }, { phone: true }, { tour: false }]) {
      expect(turfLightOptions('?spela=1&q=hi&nap=1&liecontact=1', { ...high, ...change })).toBeNull();
    }
    expect(turfLightOptions(before + '&spela=1', high)).toBeNull();
    expect(preparedTintAllowed(before)).toBe(true);
    expect(preparedTintAllowed(before + '&bakeTint=1')).toBe(false);
  });

  it('lets each term stand alone and only binds contacts to a player', () => {
    const all = { nap: true, wear: true, tufts: true, contact: true };
    for (const [param, key] of Object.entries({ nap: 'nap', cutwear: 'wear', tuftblend: 'tufts', liecontact: 'contact' })) {
      expect(turfLightOptions(`?spela=1&${param}=0`, high)).toEqual({ ...all, [key]: false });
    }
    expect(turfLightOptions('', high)).toEqual({ ...all, contact: false });
    expect(turfLightOptions('?spela=1&aterupplev=1', high).contact).toBe(false);
  });

  it('limits the response to the five mown surfaces and protects the rolled green', () => {
    const { FAIRWAY, TEE, SEMI, GREEN, FRINGE } = SURFACE;
    expect(Object.keys(CUT_RESPONSE).map(Number).sort()).toEqual([FAIRWAY, TEE, SEMI, GREEN, FRINGE].sort());
    expect(CUT_RESPONSE[FAIRWAY]).toBe(1);
    expect(CUT_RESPONSE[GREEN]).toBeLessThan(CUT_RESPONSE[FRINGE]);
    expect(CUT_RESPONSE[FRINGE]).toBeLessThan(CUT_RESPONSE[SEMI]);
  });

  it('uses the existing taps, with no extra samplers or random seeds in the new terms', () => {
    const share = cutResponse([SURFACE.SAND, SURFACE.TEE], [float(.4), float(.6)]);
    const light = cutLight(share, vec3(1), vec3(0, 0, 1), float(.02), vec2(.01), float(.5));
    const blade = bladeLight(share, vec3(1), vec3(1), null);
    const tuft = fanTuft(vec2(1, 0), float(.5), float(.003), vec2(.15), float(.9), float(1), float(3), float(.5));
    for (const term of [light, blade, cutWear(share, vec4(.5), vec4(.5)), ...Object.values(tuft)]) {
      const inputs = new Set();
      term.traverse(node => { if (node.isTextureNode || node.isAttributeNode) inputs.add(node); });
      expect(inputs.size).toBe(0);
    }
  });
});

it('tracks both mirrored feet and the actual ball, then clears contact on hide or disposal', () => {
  const root = new Group(), left = new Group(), right = new Group(), ball = new Group();
  left.name = 'Foot_L'; right.name = 'Foot_R';
  left.position.x = -.3; right.position.x = .3;
  root.add(left, right);
  root.scale.x = -1;
  root.position.set(1, 2, 3);
  ball.position.set(2, 2.04, 4);
  const contact = createLieContact(), update = contact.bind(root);
  const points = new Set();
  contact.transmission().traverse(n => { if (n.isUniformNode && n.value?.isVector3) points.add(n.value); });
  const active = () => [...points].filter(p => p.y > -100);
  expect(active()).toHaveLength(0);
  update(ball);
  expect(active()).toHaveLength(5);
  expect(active()).toContainEqual(new Vector3(2, 2.04, 4));
  expect(active().filter(p => p.x === 1.3)).toHaveLength(2);
  ball.visible = false;
  right.position.y = .3;
  update(ball);
  expect(active()).toHaveLength(4);
  expect(active().filter(p => p.y > 2.3)).toHaveLength(2);
  root.visible = false;
  update(ball);
  expect(active()).toHaveLength(0);
  root.visible = true;
  update(ball);
  update(null);
  expect(active()).toHaveLength(0);
});
