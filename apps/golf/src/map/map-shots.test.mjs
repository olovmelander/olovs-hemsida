/* The shot log: two fixes and a club make a shot, and the awkward cases stay honest. */
import { describe, expect, it } from 'vitest';
import {
  addPenalty, beforePutterLock, changeClub, closeHole, clubStats, correctClub, holeTally, isMeasured, isPutter, learnedBag, lockShot, openShot, parseHistory, penaltyTargetShot, reachOf, reopenPuttOnlyScores, retakeShot, scoreAfterPutting, setPutts, shotAim, shotComparison, shotLength, shotReviewText, storeHistory, surfaceAt,
} from './map-shots.mjs';

const seven = { id: 'iron-7', carry: 140 }, driver = { id: 'driver', carry: 210 }, putter = { id: 'putter', carry: 0 };
const lock = (shots, club, point, extra = {}) => lockShot(shots, { hole: 1, club, point, accuracy: 5, at: 1000, ...extra });

describe('the target a player saw at the ball', () => {
  const guide = () => ({ origin: [0, 0], target: [0, -100], status: 'playable', source: 'gps', mode: 'auto', reading: { plays: 105 }, recommendedClub: seven });
  const played = (to, overrides = {}) => ({ ...lock(lock([], driver, [0, 0], { aim: shotAim(guide(), driver) }), seven, to)[0], ...overrides });

  it('freezes the shown auto or pinned target and the chosen club through wheel changes, corrections and reload', () => {
    const g = { ...guide(), mode: 'manual', status: 'measured' };
    const first = lock([], driver, [0, 0], { aim: shotAim(g, driver) });
    g.target[1] = -200;
    const changed = changeClub(first, seven), done = lock(changed, seven, [20, -74]);
    expect(parseHistory(storeHistory(done))[0]).toMatchObject({ club: seven.id, aim: { mode: 'manual', target: [0, -100], selectedClub: driver.id, recommendedClub: seven.id } });
    const review = shotReviewText(done[0]);
    for (const phrase of ['Eget mål 100 m', 'spelas 105 m', 'vald driver', 'förslag iron-7', 'GPS-längd 77 m', '26 m kort', '20 m höger']) expect(review).toContain(phrase);
  });

  it('starts the retake with the advice for that stroke alone and keeps the original', () => {
    const first = lock([], driver, [0, 0], { aim: shotAim(guide(), driver) });
    const next = retakeShot(first, { club: seven, at: 1001 });
    expect(next[0].aim.selectedClub).toBe(driver.id);
    expect(next[1]).not.toHaveProperty('aim');
    const own = shotAim({ ...guide(), target: [80, -100] }, seven);
    expect(retakeShot(first, { club: seven, at: 1001, aim: own })[1].aim).toEqual(own);
  });

  it('compares only eligible fixes and calls direction only outside their combined uncertainty', () => {
    expect(shotComparison(played([-20, -122])).misses).toEqual(['22 m långt', '20 m vänster']);
    expect(shotComparison(played([-8, -106])).misses).toEqual([]);
    for (const change of [{ fromAccuracy: null }, { toAccuracy: 18 }, { toAccuracy: -1 }, { to: null }, { suspect: true }, { inHazard: true }, { outcome: 'out' }]) {
      const s = played([30, -130], change);
      expect(isMeasured(s)).toBe(false);
      expect(shotComparison(s)).toMatchObject({ actual: null, misses: [] });
      expect(shotReviewText(s)).not.toMatch(/GPS-längd|höger|långt/);
    }
  });

  it('keeps previews, stale GPS, missing targets, putts and old shots out of comparisons', () => {
    for (const flags of [{ source: 'tee' }, { source: 'last-gps' }, { target: null }, { status: 'loading' }, { target: [0, 0] }]) {
      expect(shotAim({ ...guide(), ...flags }, seven)).toBeNull();
    }
    expect(shotAim(guide(), putter)).toBeNull();
    expect(shotReviewText({ club: seven.id })).toBe('');
  });
});

describe('confirming the hole score after putting', () => {
  const putts = count => setPutts(lock([], putter, [3, 5]), 1, count);

  it.each([0, 1, 2, 4])('stores %i putts without considering them the total', count => {
    expect(scoreAfterPutting(undefined, holeTally(putts(count), 1))).toEqual({ putts: count, strokes: null, logged: false });
  });

  it('keeps the derived total when a non-putt and penalty were logged', () => {
    const tally = holeTally([{ ...lock([], seven, [0, 0])[0], penalty: 1 }, ...putts(2)], 1);
    expect(scoreAfterPutting(undefined, tally)).toEqual({ putts: 2, strokes: 4, picked: false, logged: true });
  });

  it('retains a manual stroke total or pickup when the same putts are recorded', () => {
    const tally = holeTally(putts(2), 1);
    expect(scoreAfterPutting({ strokes: 6, logged: false }, tally)).toEqual({ putts: 2 });
    expect(scoreAfterPutting({ strokes: null, picked: true, logged: true }, tally)).toBeNull();
  });

  it('reopens a zero-stroke hole left after zero putts removed the pending lock', () => {
    const zero = { strokes: 0, putts: 0, logged: true };
    const round = { scores: { 1: zero, 2: zero, 3: { ...zero, picked: true }, 4: { ...zero, logged: false } } };
    expect(reopenPuttOnlyScores(round, [{ ...lock([], seven, [0, 0])[0], hole: 2 }])).toBe(true);
    expect(round.scores[1]).toEqual({ strokes: null, putts: 0, logged: false });
    expect(round.scores[2]).toEqual(zero);
    expect(round.scores[3]).toEqual({ ...zero, picked: true });
    expect(round.scores[4]).toEqual({ ...zero, logged: false });
  });

  it('reopens a legacy active hole only with corroborating saved putts', () => {
    const auto = { strokes: 2, putts: 2, logged: true, fairway: 'hit' };
    const round = { scores: { 1: { ...auto }, 2: { ...auto }, 3: { ...auto, logged: false } } };
    const two = putts(2);
    const log = [...two, { ...two[0], hole: 2 }, ...two.map(s => ({ ...s, hole: 3 }))];
    expect(reopenPuttOnlyScores(round, log)).toBe(true);
    expect(round.scores[1]).toEqual({ ...auto, strokes: null, logged: false });
    expect(round.scores[2]).toEqual(auto);
    expect(round.scores[3]).toEqual({ ...auto, logged: false });
    expect(reopenPuttOnlyScores(round, log)).toBe(false);
    for (const entry of [{ endedAt: 1 }, {}]) {
      const card = { ...entry, scores: { 1: auto } };
      const shots = entry.endedAt ? two : [...two, lock([], seven, [0, 0])[0]];
      expect(reopenPuttOnlyScores(card, shots)).toBe(false);
      expect(card.scores[1]).toEqual(auto);
    }
  });
});

describe('a shot', () => {
  it('starts at one lock and ends at the next', () => {
    const first = lock([], driver, [0, 0]);
    expect(openShot(first).club).toBe('driver');
    const second = lock(first, seven, [0, 220]);
    expect(second.length).toBe(2);
    expect(second[0].outcome).toBe('played');
    expect(shotLength(second[0])).toBe(220);
    expect(openShot(second).club).toBe('iron-7');
  });

  it('can undo a pending putter after reloading the history', () => {
    const previous = lock([], seven, [10, 5]);
    const pending = parseHistory(storeHistory(lock(previous, putter, [13, 18])));
    expect(beforePutterLock(pending)).toEqual(previous);
    expect(beforePutterLock(lock([], putter, [13, 18]))).toEqual([]);
    const ended = closeHole(previous, 1);
    expect(beforePutterLock(lock(ended, putter, [13, 18], { hole: 2 }))).toEqual(ended);
  });

  it('keeps out of the lengths a shot too long for its club: a lock was missed', () => {
    const list = lock(lock([], driver, [0, 0]), seven, [0, 400], { farthest: 300 });
    expect(list[0].suspect).toBe(true);
    expect(holeTally(list, 1).strokes).toBe(2);
    expect(clubStats(list).size).toBe(0);
  });

  it('knows a putter by what it does, whatever a bag calls it', () => {
    const own = { id: 'my-blade', carry: 0 };
    expect(isPutter(own)).toBe(true);
    const list = setPutts(lock(lock([], seven, [0, 0]), own, [0, 150]), 1, 2);
    expect(holeTally(list, 1)).toMatchObject({ strokes: 3, putts: 2 });
    expect(clubStats(list).get('my-blade')).toBeUndefined();
  });

  it('puts a club right afterwards: the length stands and is the new club\'s', () => {
    const list = lock(lock([], seven, [0, 0]), seven, [0, 150]);
    const fixed = correctClub(list, list[0], driver);
    expect(fixed[0].club).toBe('driver');
    expect(shotLength(fixed[0])).toBe(150);
    expect(fixed[1]).toBe(list[1]);
    expect(list[0].club).toBe('iron-7');
  });

  it('asks again whether a lock was missed, against the right club', () => {
    const list = lock(lock([], seven, [0, 0]), seven, [0, 260], { farthest: reachOf(seven) });
    expect(list[0].suspect).toBe(true);
    const fixed = correctClub(list, list[0], driver);
    expect(fixed[0].suspect).toBe(false);
    expect(clubStats(fixed).get('driver').shots).toBe(1);
    expect(correctClub(fixed, fixed[0], seven)[0].suspect).toBe(true);
  });

  it('puts right a shot still under way, and one played again, without a verdict on either', () => {
    const open = lock([], seven, [0, 0]);
    expect(correctClub(open, open[0], driver)[0]).toMatchObject({ club: 'driver', outcome: 'open' });
    expect(correctClub(open, open[0], driver)[0].suspect).toBeUndefined();
    const out = retakeShot(open, { club: seven, at: 2000 });
    expect(correctClub(out, out[0], driver).map(shot => shot.club)).toEqual(['driver', 'iron-7']);
  });

  it('leaves putts, the putter and a shot from another list alone', () => {
    const list = lock(lock([], seven, [0, 0]), putter, [0, 150]);
    expect(correctClub(list, list[1], driver)).toBe(list);
    expect(correctClub(list, list[0], putter)).toBe(list);
    expect(correctClub(list, { ...list[0] }, driver)).toBe(list);
  });

  it('takes a change of mind before the swing without a new stroke', () => {
    const list = changeClub(lock([], seven, [0, 0]), driver);
    expect(list.length).toBe(1);
    expect(list[0].club).toBe('driver');
  });
});

describe('the awkward shots', () => {
  it('counts out of bounds as stroke and distance, and leaves it out of the lengths', () => {
    const list = retakeShot(lock([], driver, [0, 0]), { club: driver, at: 2000 });
    expect(list.length).toBe(2);
    expect(list[0].outcome).toBe('out');
    expect(holeTally(list, 1).strokes).toBe(3);
    expect(list[1].from).toEqual([0, 0]);
    const played = lock(list, seven, [0, 200]);
    expect(clubStats(played).get('driver').shots).toBe(1);
    expect(openShot(list).outcome).toBe('open');
  });

  it('puts a penalty on the shot that went in, and keeps that shot out of the lengths', () => {
    const list = addPenalty(lock(lock([], seven, [0, 0]), seven, [0, 90]));
    expect(holeTally(list, 1).penalties).toBe(1);
    expect(holeTally(list, 1).strokes).toBe(3);
    expect(clubStats(list).get('iron-7')).toBeUndefined();
    const first = lock([], driver, [0, 0]);
    const penalized = addPenalty(first, first[0]);
    expect(penalized[0].penalty).toBe(1);
    expect(penalized[0].inHazard).toBe(true);
    const cleared = addPenalty(penalized, penalized[0], -1);
    expect(cleared[0].penalty).toBe(0);
    expect(cleared[0].inHazard).toBe(false);
  });

  it('supports pre-drop +1/+2 penalties before locking the next club and chooses the right target shot', () => {
    // Shot 1 logged on tee, player walks to pond (not at current spot) -> targets Shot 1 (open)
    let list = lock([], driver, [0, 0]);
    const target1 = penaltyTargetShot(list, { atCurrentSpot: false });
    expect(target1).toBe(list[0]);
    // Local rule E-5 fairway drop (+2) before logging Shot 2
    list = addPenalty(list, target1, 2);
    expect(list[0]).toMatchObject({ penalty: 2, inHazard: true });
    // Now lock Shot 2 from the drop spot -> Shot 1 closes with penalty=2, inHazard=true (excluded from clubStats)
    list = lock(list, seven, [0, 175]);
    expect(list[0]).toMatchObject({ outcome: 'played', penalty: 2, inHazard: true });
    expect(isMeasured(list[0])).toBe(false);
    expect(holeTally(list, 1)).toMatchObject({ strokes: 4, shots: 2, penalties: 2 });
    // While still standing at Shot 2's spot, penaltyTargetShot targets Shot 1 (previous played)
    expect(penaltyTargetShot(list, { atCurrentSpot: true })).toBe(list[0]);
    // Once player walks away after hitting Shot 2, penaltyTargetShot targets Shot 2 (open)
    expect(penaltyTargetShot(list, { atCurrentSpot: false })).toBe(list[1]);
    // Retaking an open shot after an accidental pre-drop clears inHazard on the new open shot
    const preDrop = addPenalty(lock([], driver, [0, 0]), null);
    const flagged = addPenalty(preDrop, preDrop[0], 1);
    const retaken = retakeShot(flagged, { club: driver, at: 2000 });
    expect(retaken[0]).toMatchObject({ outcome: 'out', penalty: 1, inHazard: false });
    expect(retaken[1].inHazard).toBeUndefined();
    expect(retaken[1].penalty).toBe(0);
  });

  it('records zero putts cleanly when a hole is chipped in', () => {
    let list = lock([], seven, [0, 0]);
    list = lock(list, putter, [0, 145]);
    list = setPutts(list, 1, 0);
    expect(holeTally(list, 1)).toMatchObject({ strokes: 1, putts: 0 });
    expect(openShot(list)).toBeNull();
  });

  it('counts putts as strokes and never as lengths', () => {
    let list = lock([], seven, [0, 0]);
    list = lock(list, putter, [0, 150]);
    list = lock(list, putter, [0, 152]);
    list = closeHole(list, 1);
    expect(holeTally(list, 1)).toMatchObject({ strokes: 3, putts: 2 });
    expect(clubStats(list).get('putter')).toBeUndefined();
    expect(clubStats(list).get('iron-7').typical).toBe(150);
  });

  it('takes a count of putts in place of walking each one', () => {
    let list = lock(lock([], seven, [0, 0]), putter, [0, 150]);
    list = setPutts(list, 1, 3);
    expect(holeTally(list, 1)).toMatchObject({ strokes: 4, putts: 3 });
    expect(openShot(list)).toBeNull();
    expect(holeTally(setPutts(list, 1, 1), 1)).toMatchObject({ strokes: 2, putts: 1 });
    expect(setPutts(lock([], seven, [0, 0]), 1, 2).length).toBe(1);
  });

  it('counts a last shot with no end as a stroke with no length', () => {
    const list = closeHole(lock([], seven, [0, 0]), 1);
    expect(list[0].outcome).toBe('ended');
    expect(holeTally(list, 1).strokes).toBe(1);
    expect(clubStats(list).size).toBe(0);
    expect(openShot(list)).toBeNull();
  });

  it('counts a stroke on a loose fix, without trusting its length', () => {
    const list = lock(lock([], seven, [0, 0], { accuracy: 30 }), seven, [0, 150]);
    expect(holeTally(list, 1).strokes).toBe(2);
    expect(clubStats(list).size).toBe(0);
  });

  it('keeps each hole\'s tally to itself', () => {
    const list = lock(closeHole(lock([], seven, [0, 0]), 1), driver, [500, 0], { hole: 2 });
    expect(holeTally(list, 1).strokes).toBe(1);
    expect(holeTally(list, 2).strokes).toBe(1);
  });
});

describe('a club\'s length', () => {
  /* Each on its own hole, so the walk to the next one is not a shot. */
  const strike = (club, lengths) => lengths.reduce((list, length, k) => {
    const start = lock(list, club, [k * 1000, 0], { hole: k + 1 });
    return closeHole(lock(start, club, [k * 1000, length], { hole: k + 1 }), k + 1);
  }, []);

  it('stands up to chips and tops', () => {
    const { typical, known, shots } = clubStats(strike(seven, [142, 138, 145, 40, 60, 140, 136, 20, 141])).get('iron-7');
    expect(shots).toBe(9);
    expect(typical).toBeGreaterThanOrEqual(138);
    expect(typical).toBeLessThanOrEqual(142);
    expect(known).toBe(true);
  });

  it('says nothing for the bag until enough shots are in', () => {
    const few = clubStats(strike(seven, [150, 152, 148]));
    expect(few.get('iron-7').known).toBe(false);
    expect(learnedBag([seven], few)[0].carry).toBe(140);
    const many = clubStats(strike(seven, [150, 152, 148, 151, 149, 150]));
    expect(learnedBag([seven], many)[0]).toMatchObject({ learned: true });
    expect(learnedBag([seven], many)[0].carry).toBeGreaterThanOrEqual(149);
  });

  it('leaves the putter out of the bag\'s lengths', () => {
    expect(isPutter(putter)).toBe(true);
    expect(learnedBag([putter], new Map([['putter', { known: true, typical: 12 }]]))[0].carry).toBe(0);
  });
});

describe('a club\'s spread', () => {
  const shoot = lengths => lengths.flatMap((length, k) => lock(lock([], seven, [k * 1000, 0]), driver, [k * 1000, length]).slice(0, 1));

  it('runs from its earnest shots\' shortest to their furthest, with a few to go on', () => {
    const stat = clubStats(shoot([60, 130, 135, 140, 150])).get('iron-7');
    expect(stat).toMatchObject({ shortest: 130, reach: 150, typical: 140 });
  });

  it('leaves out the one in ten that flew furthest once it has enough', () => {
    const lengths = Array.from({ length: 21 }, (_, k) => 100 + k);
    const stat = clubStats(shoot(lengths)).get('iron-7');
    expect(stat.longest).toBe(120);
    expect(stat.reach).toBe(119);
  });
});

describe('where a ball lies', () => {
  const square = (x, z, half) => [[x - half, z - half], [x + half, z - half], [x + half, z + half], [x - half, z + half]];
  const hole = { green: { ring: square(0, 0, 10) }, bunkers: [square(30, 0, 5)], teePads: [square(0, 300, 5)], fairways: [square(0, 150, 100)] };

  it('takes the tightest surface first', () => {
    expect(surfaceAt([0, 0], hole)).toBe('green');
    expect(surfaceAt([30, 0], hole)).toBe('bunker');
    expect(surfaceAt([0, 300], hole)).toBe('tee');
    expect(surfaceAt([0, 150], hole)).toBe('fairway');
    expect(surfaceAt([500, 500], hole)).toBe('rough');
    expect(surfaceAt([500, 500], hole, [{ ring: square(500, 500, 40) }])).toBe('water');
  });
});

describe('the history', () => {
  it('comes back as it went in, and survives damage', () => {
    const list = lock([], seven, [0, 0]);
    expect(parseHistory(storeHistory(list))).toEqual(list);
    expect(parseHistory('nonsense')).toEqual([]);
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory('{"version":99,"shots":[1]}')).toEqual([]);
  });

  it('captures a compact weather snapshot on full shots and omits it on putts', () => {
    const wx = { tempC: 14.46, windMs: 5.24, windFromDeg: 235.2, gustMs: 8.4, code: 2, precipMm: 0, cloudPct: 45, fetchedAt: 1700000000000, stale: false, source: 'open-meteo' };
    const withDrive = lockShot([], { hole: 1, club: driver, point: [0, 0], accuracy: 4, at: 1000, weather: wx });
    expect(withDrive[0].weather).toEqual({
      windMs: 5.2,
      windFromDeg: 235,
      tempC: 14.5,
      gustMs: 8.4,
      code: 2,
      cloudPct: 45,
      observedAt: 1700000000000,
    });
    const withPutt = lockShot(withDrive, { hole: 1, club: putter, point: [0, 210], accuracy: 4, at: 2000, weather: wx });
    expect(withPutt[1].weather).toBeUndefined();
  });
});
