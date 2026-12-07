/* Detaljerad 3D's green card: its words from Kikaren's reading, its wind and the
   arrow's turn to the view. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GREEN_CARD_CUE, cardWind, greenCardView, viewBearingDeg, windTurnDeg } from './detailed-green-card.mjs';

const reading = (over = {}) => ({
  origin: [0, 0], fromTee: true, fromGps: false, gpsAccuracy: null,
  green: { front: 253.2, centre: 259.4, back: 270.1 },
  toGreen: { plays: { total: 259.8 } },
  weather: null,
  ...over,
});

/* a camera at `from` looking at `to`, its world matrix as the renderer leaves it */
const cameraLooking = (from, to) => {
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 1, 1000);
  camera.position.set(...from);
  camera.lookAt(...to);
  camera.updateMatrixWorld();
  return camera.matrixWorld.elements;
};

describe('the green card', () => {
  it("says back, middle and front from the tee, as Lätt 3D's card does", () => {
    const view = greenCardView(reading());
    expect(view).toMatchObject({ back: '270', mid: '259', front: '253', midLabel: 'Mitt', from: 'från tee', gps: 'off', plays: '', wind: null, cue: GREEN_CARD_CUE.open });
    expect(view.aria).toBe('Till greenen från tee: fram 253, mitt 259, bak 270 meter. Tryck för att läsa greenen nära.');
  });

  it('says whose numbers they are: the ball laid down, the GPS fix, the green itself', () => {
    expect(greenCardView(reading({ fromTee: false })).from).toBe('från bollen');
    const gps = greenCardView(reading({ fromTee: false, fromGps: true, gpsAccuracy: 4.4 }));
    expect(gps).toMatchObject({ from: '±4 m', gps: 'live' });
    expect(gps.aria).toContain('från dig (±4 m)');
    expect(greenCardView(reading({ fromTee: false, fromGps: true, gpsAccuracy: 0.2 })).from).toBe('±1 m');
    const on = greenCardView(reading({ fromTee: false, green: { front: 0, centre: 6.2, back: 14 } }));
    expect(on).toMatchObject({ from: 'på greenen', plays: '' });
  });

  it('says what the shot plays as only when it differs by two metres or more', () => {
    expect(greenCardView(reading({ toGreen: { plays: { total: 260.4 } } })).plays).toBe('');
    expect(greenCardView(reading({ toGreen: { plays: { total: 261.2 } } })).plays).toBe('Spelas 261 m');
    const view = greenCardView(reading({ toGreen: { plays: { total: 268.6 } } }));
    expect(view.plays).toBe('Spelas 269 m');
    expect(view.aria).toContain('spelas 269 meter');
  });

  it('keeps the middle alone when the green has no outline to measure', () => {
    const view = greenCardView(reading({ green: { front: null, centre: 142.6, back: null } }));
    expect(view).toMatchObject({ back: null, front: null, mid: '143', midLabel: 'Green' });
    expect(view.aria).toContain('mitten 143 meter');
    expect(greenCardView(null)).toBeNull();
    expect(greenCardView(reading({ green: { front: null, centre: NaN, back: null } }))).toBeNull();
  });

  it('offers the way back from the green read', () => {
    const view = greenCardView(reading(), { inGreenView: true });
    expect(view.cue).toBe(GREEN_CARD_CUE.back);
    expect(view.aria).toMatch(/Tryck för att gå tillbaka\.$/);
  });

  it('reports the weather Kikaren reads, else a wind something set, never the flags\' default', () => {
    expect(cardWind({ windFromDeg: 250, windMs: 3.4 }, { fromDeg: 90, ms: 9, source: 'url' })).toEqual({ fromDeg: 250, ms: 3.4 });
    expect(cardWind(null, { fromDeg: 270, ms: 6, source: 'url' })).toEqual({ fromDeg: 270, ms: 6 });
    expect(cardWind(null, { fromDeg: null, ms: null, source: 'default' })).toBeNull();
    expect(cardWind(null, { fromDeg: 270, ms: 6, source: 'default' })).toBeNull();
    expect(cardWind(null, null)).toBeNull();
    expect(greenCardView(reading(), { wind: { fromDeg: 250, ms: 3.4 } }).wind).toEqual({ text: '3 m/s', fromDeg: 250 });
  });

  it('reads which way the screen faces on the ground, level or looking straight down', () => {
    /* x east, z south: north is -z */
    expect(viewBearingDeg(cameraLooking([0, 2, 0], [0, 2, -100]))).toBeCloseTo(0, 6);
    expect(viewBearingDeg(cameraLooking([0, 2, 0], [100, 2, 0]))).toBeCloseTo(90, 6);
    expect(viewBearingDeg(cameraLooking([0, 2, 0], [0, 2, 100]))).toBeCloseTo(180, 6);
    expect(viewBearingDeg(cameraLooking([0, 40, 0], [-50, 0, -50]))).toBeCloseTo(315, 6);
    /* a plan view whose top is east: the camera's up carries it */
    const camera = new THREE.PerspectiveCamera(48, 1, 1, 1000);
    camera.up.set(1, 0, 0);
    camera.position.set(0, 500, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    expect(viewBearingDeg(camera.matrixWorld.elements)).toBeCloseTo(90, 4);
  });

  it('turns the arrow the way the wind blows across the screen', () => {
    /* a westerly blows east: right across a view to the north, away down a view to the east, into the face of one to the west */
    expect(windTurnDeg(270, 0)).toBe(90);
    expect(windTurnDeg(270, 90)).toBe(0);
    expect(windTurnDeg(270, 270)).toBe(180);
    expect(windTurnDeg(0, 0)).toBe(180);
    for (const [from, view] of [[10, 350], [359.6, 0.2], [180, 180]]) {
      const turn = windTurnDeg(from, view);
      expect(turn).toBeGreaterThanOrEqual(0);
      expect(turn).toBeLessThan(360);
    }
  });
});
