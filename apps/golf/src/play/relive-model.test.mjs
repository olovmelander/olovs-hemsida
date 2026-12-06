import { describe, it, expect } from 'vitest';
import { holeStrokes, reliveFromLiveSnapshot, reliveRound, recordedRounds, MAP_ROUNDS_KEY, MAP_SHOTS_KEY } from './relive-model.mjs';

const memory = data => ({ getItem: k => data[k] ?? null });
const id = p => p.slice();
const shot = (hole, club, from, to, extra = {}) => ({ course: 'bana', round: 7, hole, club, at: hole * 1000, from, to, fromLie: 'fairway', toLie: 'fairway', outcome: 'played', penalty: 0, ...extra });

describe('a recorded hole', () => {
  it('plays its measured shots from where each was locked to where the next began', () => {
    const shots = [shot(1, 'driver', [0, 0], null), shot(1, 'iron-7', [0, 200], [0, 340]),
      shot(1, 'putter', [0, 340], null, { putt: true }), shot(1, 'putter', [0, 340], null, { putt: true })];
    const strokes = holeStrokes(shots, id, [0, 348]);
    expect(strokes.map(s => s.club)).toEqual(['driver', 'iron-7', 'putter', 'putter']);
    expect(strokes[0].to).toEqual([0, 200]);
    expect(strokes[0].measured).toBe(true);
    expect(strokes[1].to).toEqual([0, 340]);
    // Two counted putts: the first lags short, the second goes in.
    expect(strokes[2].counted).toBe(true);
    expect(strokes[2].to[1]).toBeGreaterThan(340);
    expect(strokes[2].to[1]).toBeLessThan(348);
    expect(strokes[3].to).toEqual([0, 348]);
    expect(strokes[3].holed).toBe(true);
  });
  it('a hole with no putts counted finishes on its last shot', () => {
    const strokes = holeStrokes([shot(2, 'driver', [0, 0], [0, 150]), shot(2, 'pw', [0, 150], null)], id, [0, 250]);
    expect(strokes.at(-1).to).toEqual([0, 250]);
    expect(strokes.at(-1).holed).toBe(true);
  });
  it('keeps out of bounds and penalty areas', () => {
    const strokes = holeStrokes([shot(3, 'driver', [0, 0], [80, 120], { outcome: 'out', penalty: 1 }), shot(3, 'driver', [0, 0], [0, 210])], id, [0, 300]);
    expect(strokes[0].outcome).toBe('out');
    expect(strokes[0].penalty).toBe(1);
    expect(strokes[1].from).toEqual([0, 0]);
  });
  it('carries every position through the frame conversion', () => {
    const shift = ([x, z]) => [x + 1000, z - 50];
    const strokes = holeStrokes([shot(4, 'driver', [0, 0], [0, 200])], shift, [1000, 250]);
    expect(strokes[0].from).toEqual([1000, -50]);
    expect(strokes[0].to).toEqual([1000, 150]);
  });
  it('keeps the original comparison in map metres and converts the target, actual end and start into the course frame', () => {
    const aim = { mode: 'manual', origin: [1, 2], target: [1, 102], distance: 100, selectedClub: 'driver' };
    const measured = shot(4, 'driver', [1, 2], [11, 90], { aim, fromAccuracy: 4, toAccuracy: 4 });
    const convert = ([x, z]) => [z, -x];
    const [play] = holeStrokes([measured], convert, [0, 200]);
    expect(play).toMatchObject({ recordedShot: measured, target: [102, -1], from: [2, -1], to: [90, -11], measuredOutcome: true, holed: false });
    const [uncertain] = holeStrokes([{ ...measured, toAccuracy: 30 }], convert, [0, 200]);
    expect(uncertain.measuredOutcome).toBe(false);
    const [unknown] = holeStrokes([{ ...measured, to: null }], convert, [0, 200]);
    expect(unknown).toMatchObject({ measuredOutcome: false, to: null, holed: false });
  });
  it('carries recorded weather onto full strokes for 3D replay wind/conditions', () => {
    const wx = { windMs: 5.2, windFromDeg: 225, tempC: 15, code: 2 };
    const [play] = holeStrokes([shot(1, 'driver', [0, 0], [0, 210], { weather: wx })], id, [0, 350]);
    expect(play.weather).toEqual(wx);
  });
});

describe('a recorded round', () => {
  const rounds = { version: 1, rounds: [{ id: 7, course: 'bana', courseName: 'Banan', date: '2026-11-05', endedAt: 9, tee: 'Gul',
    holes: [{ n: 2, par: 3, strokes: 3, putts: 1 }, { n: 1, par: 4, strokes: 4, putts: 2 }] }, { id: 8, course: 'annan', holes: [] }] };
  const shots = { version: 1, shots: [shot(2, 'iron-7', [0, 0], [0, 140]), shot(2, 'putter', [0, 140], null, { putt: true, at: 2100 }),
    shot(1, 'driver', [5, 5], [5, 200], { at: 500 })] };
  const storage = memory({ [MAP_ROUNDS_KEY]: JSON.stringify(rounds), [MAP_SHOTS_KEY]: JSON.stringify(shots) });
  it('reads the round and puts its holes in the order they were played', () => {
    const round = reliveRound(storage, 'bana', '7', { toCourse: id, cupOf: () => [0, 145] });
    expect(round.courseName).toBe('Banan');
    expect(round.holes.map(h => h.n)).toEqual([1, 2]);
    expect(round.holes[1].plays).toHaveLength(2);
  });
  it('lists only the course\'s rounds, with how many shots have positions', () => {
    const list = recordedRounds(storage, 'bana');
    expect(list).toHaveLength(1);
    expect(list[0].located).toBe(3);
    expect(reliveRound(storage, 'bana', 99, { toCourse: id, cupOf: () => [0, 0] })).toBeNull();
  });
  it('replays logged shots on an unscored hole and leaves its final location unknown', () => {
    const archive = { ...rounds.rounds[0], holes: [], holeCount: 9 };
    const one = shot(7, 'iron-7', [10, 10], null);
    const saved = memory({ [MAP_ROUNDS_KEY]: JSON.stringify({ version: 1, rounds: [archive] }),
      [MAP_SHOTS_KEY]: JSON.stringify({ version: 1, shots: [one] }) });
    const result = reliveRound(saved, 'bana', '7', { toCourse: id, cupOf: () => [20, 100], parOf: () => 3 });
    expect(result.holes[0]).toMatchObject({ n: 7, par: 3, strokes: null, putts: null,
      plays: [{ club: 'iron-7', to: null, distance: null, holed: false }] });
    const orphan = memory({ [MAP_SHOTS_KEY]: JSON.stringify({ version: 1, shots: [one] }) });
    expect(reliveRound(orphan, 'bana', '7', { toCourse: id, cupOf: () => [20, 100], parOf: () => 3 }).holes).toEqual(result.holes);
  });
});

describe('an example round', async () => {
  const { exampleHoleShots, exampleRound, projectOnLine } = await import('./relive-model.mjs');
  const { exampleData } = await import('../shell/stats-model.mjs');
  const { parseBag } = await import('../engine/caddie.js');
  // A straight 400 m hole up +z, with two tees.
  const hole = { par: 4, line: [[0, 0], [0, 200], [0, 400]], pin: [0, 400], tees: { marks: [{ c: [0, 0] }, { c: [0, 30] }] } };
  it('starts on the real tee, follows the hole and finishes near the pin as the putts say', () => {
    const shots = exampleHoleShots({ card: { n: 1, par: 4, strokes: 4, putts: 2, fairway: 'hit' },
      lengths: [{ club: 'driver', metres: 215 }, { club: 'iron-8', metres: 125 }], hole, tee: 1, seed: 9 });
    expect(shots).toHaveLength(4);
    expect(shots[0].from).toEqual([0, 30]);
    expect(Math.abs(shots[0].to[0])).toBeLessThan(5);                 // fairway hit: near the line
    expect(projectOnLine(hole.line, shots[0].to)).toBeGreaterThan(150);
    const leave = Math.hypot(shots[1].to[0] - 0, shots[1].to[1] - 400);
    expect(leave).toBeGreaterThan(3); expect(leave).toBeLessThan(10);  // two putts: a lag
    expect(shots.slice(2).every(s => s.putt && s.to === null)).toBe(true);
  });
  it('sends a missed fairway to its side', () => {
    const left = exampleHoleShots({ card: { n: 2, par: 4, strokes: 4, putts: 2, fairway: 'left' }, lengths: [{ club: 'driver', metres: 210 }, { club: 'pw', metres: 100 }], hole, seed: 3 });
    const right = exampleHoleShots({ card: { n: 2, par: 4, strokes: 4, putts: 2, fairway: 'right' }, lengths: [{ club: 'driver', metres: 210 }, { club: 'pw', metres: 100 }], hole, seed: 3 });
    // Playing up +z, left is +x.
    expect(left[0].to[0]).toBeGreaterThan(12);
    expect(right[0].to[0]).toBeLessThan(-12);
    expect(left[0].toLie).toBe('rough');
  });
  it('lays Statistik\'s own example round onto the course, the same every time', () => {
    const courses = [{ slug: 'bana', name: 'Banan', par: 72, holes: 18, status: 'playable' }];
    const example = exampleData({ courses, bag: parseBag(null) });
    const holes = Array.from({ length: 18 }, () => hole);
    const a = exampleRound(example, example.rounds[0].id, { holes }), b = exampleRound(example, example.rounds[0].id, { holes });
    expect(a.example).toBe(true);
    expect(a.holes).toHaveLength(18);
    expect(a.holes.every(h => h.plays.length === h.strokes)).toBe(true);
    expect(a.holes.every(h => h.plays.at(-1).holed)).toBe(true);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(exampleRound(example, 'nope', { holes })).toBeNull();
  });
});

describe('a live friend snapshot', () => {
  it('builds earlier played holes, tags a trailing open shot as pending, and computes live totals', () => {
    const snap = {
      course: 'angso',
      roundId: 42,
      tee: 1,
      card: {
        version: 1,
        id: 42,
        begunAt: Date.UTC(2026, 7, 15, 8, 30),
        playingHole: 2,
        scores: { 1: { strokes: 4, putts: 2 } },
      },
      shots: [
        shot(1, 'driver', [0, 0], [0, 210], { at: 1000 }),
        shot(1, 'iron-8', [0, 210], [0, 340], { at: 1500 }),
        shot(1, 'putter', [0, 340], null, { putt: true, at: 1900 }),
        shot(1, 'putter', [0, 340], null, { putt: true, at: 1950 }),
        shot(2, 'driver', [10, 0], [10, 220], { at: 2500 }),
        shot(2, 'iron-7', [10, 220], null, { at: 3000, outcome: 'open' }),
      ],
    };
    const model = reliveFromLiveSnapshot(snap, {
      toCourse: id,
      cupOf: n => (n === 1 ? [0, 345] : [10, 360]),
      teePointOf: n => [n * 10, 0],
      parOf: () => 4,
      teeNameOf: t => (t === 1 ? 'Gul' : null),
      courseName: 'Ängsö GK',
      holeCount: 18,
    });
    expect(model.live).toBe(true);
    expect(model.playingHole).toBe(2);
    expect(model.tee).toBe('Gul');
    expect(model.date).toBe('2026-08-15');
    expect(model.totals).toEqual({ played: 1, strokes: 4, par: 4, toPar: 0 });
    expect(model.holes.map(h => h.n)).toEqual([1, 2]);
    expect(model.holes[0].plays).toHaveLength(4);
    expect(model.holes[0].plays.at(-1).holed).toBe(true);
    expect(model.holes[1].plays).toHaveLength(2);
    expect(model.holes[1].plays[0].to).toEqual([10, 220]);
    expect(model.holes[1].plays[0].pending).toBeUndefined();
    expect(model.holes[1].plays[1].pending).toBe(true);
    expect(model.holes[1].plays[1].to).toBeNull();
  });

  it('synthesizes a tee standby anchor when playingHole has 0 logged shots (new tee or score-only)', () => {
    const snap = {
      course: 'angso',
      roundId: 43,
      tee: 0,
      card: {
        version: 1,
        id: 43,
        begunAt: Date.UTC(2026, 7, 15, 9, 0),
        playingHole: 3,
        scores: { 1: { strokes: 5, putts: 2 }, 2: { strokes: 3, putts: 1 } },
      },
      shots: [],
    };
    const model = reliveFromLiveSnapshot(snap, {
      toCourse: id,
      cupOf: () => [0, 150],
      teePointOf: () => [5, 5],
      parOf: n => (n === 3 ? 3 : 4),
      holeCount: 18,
    });
    expect(model.holes.map(h => h.n)).toEqual([1, 2, 3]);
    expect(model.holes[0].plays).toEqual([]);
    expect(model.holes[2].plays).toHaveLength(1);
    expect(model.holes[2].plays[0]).toMatchObject({
      club: 'iron-7',
      from: [5, 5],
      to: null,
      pending: true,
      standby: true,
    });
    expect(model.totals).toEqual({ played: 2, strokes: 8, par: 8, toPar: 0 });
  });
});
