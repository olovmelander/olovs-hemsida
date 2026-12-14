import { describe, expect, it } from 'vitest';
import { createOverlay } from './map-overlay.mjs';

const origin = [105, 250], target = [185, 250], corner = [260, 150], green = [360, 150];
const hole = {
  line: [[90, 300], [90, 150], green],
  green: { c: green, ring: [[350, 140], [370, 140], [370, 160], [350, 160]] },
  pin: green,
};

function draw(guidance, options = {}) {
  let path = [], dash = [];
  const strokes = [], labels = [], texts = [];
  const ctx = {
    setTransform() {}, clearRect() {}, closePath() {}, fill() {}, ellipse() {}, arc() {}, roundRect() {},
    beginPath() { path = []; },
    moveTo(x, y) { path.push([x, y]); },
    lineTo(x, y) { path.push([x, y]); },
    setLineDash(pattern) { dash = pattern; },
    stroke() { strokes.push({ path: [...path], dash, colour: this.strokeStyle }); },
    measureText(text) { return { width: text.length * 8 }; },
    fillText(text, x, y) { labels.push(text); texts.push({ text, x, y }); },
  };
  const overlay = createOverlay({ getContext: () => ctx });
  overlay.resize(412, 915, 1);
  overlay.draw({
    camera: { project: (x, y, z) => ({ x, y: z }) }, ground: () => 0,
    mode: 'hole', hole, origin: [90, 300], carryArcs: false, guidance, ...options,
  });
  const primary = strokes.filter(s => s.colour === '#ffd23f' && s.path.length);
  const later = strokes.filter(s => s.dash.length && s.colour.startsWith('rgba(255,210,63,'));
  return { primary, later, labels, texts };
}

const plan = {
  mode: 'auto', origin, target, reading: { distance: 80 },
  legs: [{ from: origin, point: target }, { from: target, point: corner }, { from: corner, point: green }],
};
const ends = ({ path }) => [path[0], path.at(-1)];

describe('active shot overlay', () => {
  it('draws the active shot from its accepted origin and each later stroke through its own landing', () => {
    const { primary, later, labels } = draw(plan);
    expect(primary.map(ends)).toEqual([[origin, target]]);
    expect(later.map(ends)).toEqual([[target, corner], [corner, green]]);
    expect(labels).toEqual(['80 m']);
  });

  it('points the selected club arc at the active target, independent of the mapped dogleg', () => {
    const { primary } = draw(plan, { clubArc: { carry: 40 } });
    const arc = primary.find(stroke => stroke.path.length === 13);
    expect(arc.path[6][0]).toBeCloseTo(origin[0] + 40);
    expect(arc.path[6][1]).toBeCloseTo(origin[1]);
  });

  it('measures a tap immediately when there is no validated continuation', () => {
    const { primary, later, labels } = draw({ ...plan, mode: 'manual', legs: [] });
    expect(primary.map(ends)).toEqual([[origin, target]]);
    expect(later).toEqual([]);
    expect(labels).toEqual(['80 m']);
  });

  it('shows no directional guidance when no landing is available', () => {
    const { primary, later, labels } = draw({ ...plan, target: null, legs: [], reading: null }, { clubArc: { carry: 140 } });
    expect(primary).toEqual([]);
    expect(later).toEqual([]);
    expect(labels).toEqual([]);
  });

  it('keeps the immediate shot visible at eye level, including when the ball projects behind the camera', () => {
    const { primary, later, labels } = draw(plan, {
      atEye: true,
      camera: { project: (x, y, z) => ({ x: x > origin[0] ? x : NaN, y: z }) },
    });
    expect(primary).toHaveLength(1);
    expect(primary[0].path.length).toBeGreaterThan(1);
    expect(primary[0].path.at(-1)).toEqual(target);
    expect(later).toEqual([]);
    expect(labels).toEqual([]);
  });
});

describe('hazard pills', () => {
  /* The line of play runs on screen from the tee (90, 300) toward the pin (360, 150). */
  const sand = (x, z) => [[x - 6, z - 5], [x + 6, z - 5], [x + 6, z + 5], [x - 6, z + 5]];
  const bunker = (x, z, side) => ({ kind: 'bunker', at: [x, z], outline: sand(x, z), front: 95, carry: 108, side });
  const pillOf = hazard => draw(null, { hazards: [hazard] }).texts.find(({ text }) => text === '95–108 m');

  it('stands a bunker\'s distances beside its sand, on the side away from the line, never on the sand', () => {
    const right = pillOf(bunker(300, 260, 'höger'));
    expect(right.x).toBeGreaterThan(306);
    expect(Math.abs(right.y - 0.5 - 260)).toBeLessThan(1);
    const left = pillOf(bunker(120, 200, 'vänster'));
    expect(left.x).toBeLessThan(114);
  });

  it('takes the side from the screen, so a turned map keeps the pill off the sand', () => {
    /* Called right of play, yet drawn left of the line on this screen. */
    expect(pillOf(bunker(120, 200, 'höger')).x).toBeLessThan(114);
  });

  it('stands the pill above a bunker on the line', () => {
    expect(pillOf(bunker(200, 237, 'mitt')).y).toBeLessThan(232);
  });

  it("shows every pill whole: by the screen's edge a bunker's pill takes a side that fits", () => {
    /* Cut off at the left edge in the blind review (Bro Hof Stadium 11, 13 and 16, Castle 12, 27 November). */
    const half = '95–108 m'.length * 3.7 + 12;
    for (const side of ['vänster', 'mitt', 'höger']) {
      const at = pillOf(bunker(10, 240, side));
      expect(at.x - half, side).toBeGreaterThanOrEqual(8);
      expect(at.x > 16 || at.y < 235, `${side}: off the sand`).toBe(true);
    }
    const water = pillOf({ kind: 'water', at: [12, 240], front: 95, carry: 108, side: 'vänster' });
    expect(water.x - half).toBeGreaterThanOrEqual(8);
  });

  it("keeps a greenside bunker's pill off its sand when the flag takes the place above it", () => {
    /* The pin is drawn at (360, 150): the place above this bunker falls on the flag, and the flag rule moved the
       pill down onto the sand (Tjusta 4 and Johannesberg 9, the blind reviews of 13 and 14 December). */
    const half = '95–108 m'.length * 3.7 + 12, at = pillOf(bunker(360, 178, 'mitt'));
    expect(Math.abs(at.x - 360) < 6 + half && Math.abs(at.y - 0.5 - 178) < 5 + 12, 'on the sand').toBe(false);
    expect(Math.abs(at.x - 360) < 42 && Math.abs(at.y - 0.5 - 138) < 30, 'on the flag').toBe(false);
  });

  it("never stands a pill on another bunker's sand, so the other keeps its own pill", () => {
    /* Tjusta 4 (the blind review, 14 December): the flag took the place above the front-left bunker, the screen's
       edge the place to its left, and its pill crossed the line onto the second bunker, whose pill was then
       crowded out. The pin is at (40, 150) and the line runs up to it from (200, 300). */
    const pin = [40, 150];
    const nearPin = { line: [[200, 300], pin], green: { c: pin, ring: [[30, 140], [50, 140], [50, 160], [30, 160]] }, pin };
    const a = { kind: 'bunker', at: [60, 178], outline: sand(60, 178), front: 95, carry: 108, side: 'vänster' };
    const b = { kind: 'bunker', at: [112, 178], outline: sand(112, 178), front: 100, carry: 112, side: 'höger' };
    const { texts } = draw(null, { hole: nearPin, origin: [200, 300], hazards: [a, b] });
    const pills = { '95–108 m': a, '100–112 m': b };
    expect(texts.map(({ text }) => text).sort()).toEqual(Object.keys(pills).sort());
    for (const { text, x, y } of texts) {
      const half = text.length * 3.7 + 12;
      for (const bunker of [a, b]) {
        const [cx, cz] = bunker.at;
        expect(Math.abs(x - cx) < 6 + half && Math.abs(y - 0.5 - cz) < 5 + 11, `${text} on the sand at ${cx}`).toBe(false);
      }
    }
  });

  it('keeps a hazard without an outline on its middle', () => {
    const water = pillOf({ kind: 'water', at: [250, 240], front: 95, carry: 108, side: 'höger' });
    expect(water.x).toBe(250);
  });
});
