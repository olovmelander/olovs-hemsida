import { describe, it, expect } from 'vitest';
import { boundaryCrossings, linesOfPlay, outTest, dropPoint, createRound, addStroke, addPenalty, undoLastStroke, selectRoundHole, resetHoleCard, holeCard, roundTotals, roundStats, nextHole, scoreName, holeReaction, playHoleReaction, readPlayedRounds, savePlayedRound, readPlayCheckpoint, savePlayCheckpoint, clearPlayCheckpoint, finishPlayRound, writePlayCheckpoint, getPlayStorage, PLAY_KEYS, buildHoleOrder, parseHolesParam, formatLabel, readNtpBest, saveNtpBest, playShotBreakdown, playRoundToCardRecord } from './play-rules.mjs';
import { playBag, clubCategory, suggestClub, launchFor, puttRangeFor, setupForClub } from './shot-model.mjs';
import { DEFAULT_BAG } from '../engine/caddie.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };

describe('out of bounds', () => {
  const fence = [[[-50, 100], [50, 100]]];
  it('a ball beyond the white stakes is out, one short of them is in', () => {
    const out = outTest({ lines: fence, from: [0, 0] });
    expect(out(0, 120)).toBe(true);
    expect(out(0, 80)).toBe(false);
  });
  it('crossing out and back in again is in', () => {
    expect(boundaryCrossings([[[-10, 10], [10, 10]], [[-10, 20], [10, 20]]], [0, 0], [0, 30])).toBe(2);
  });
  it('beyond the course ground is out even with no stakes', () => {
    expect(outTest({ lines: [], from: [0, 0], inCourse: (x, z) => z < 500 })(0, 600)).toBe(true);
  });
  it('is decided where the ball rests: a corner cut past the open end of the stakes is in', () => {
    /* a dogleg right, its stakes inside the corner from the elbow (Johannesberg 16) */
    const hole = { line: [[0, 0], [-200, 0], [-300, -150]], tees: { marks: [{ c: [0, 0] }, { c: [10, 20] }] } };
    const stakes = [Array.from({ length: 12 }, (_, i) => [-190 - 9 * i, -15 - 13.5 * i])];
    const play = linesOfPlay(hole);
    expect(play).toHaveLength(2);
    const fromTee = outTest({ lines: stakes, from: [0, 0], play });
    expect(fromTee(-260, -100)).toBe(false);
    expect(outTest({ lines: stakes, from: [0, 0] })(-260, -100)).toBe(true);
    /* and a ball that rests past the stakes, inside the corner, is out */
    expect(fromTee(-220, -120)).toBe(true);
  });
});

describe('penalty area relief', () => {
  it('drops within two club lengths of the entry, dry and no nearer the hole', () => {
    const cup = [0, 200], entry = [0, 120];
    const isDry = (x, z) => z < 120.5;           // the water begins at z = 120.5
    const [x, z] = dropPoint({ entry, cup, isDry });
    expect(Math.hypot(x - entry[0], z - entry[1])).toBeLessThanOrEqual(2.0001);
    expect(isDry(x, z)).toBe(true);
    expect(Math.hypot(x - cup[0], z - cup[1])).toBeGreaterThanOrEqual(80 - 1e-6);
  });
  it('goes further back when nothing near is dry', () => {
    const cup = [0, 200], entry = [0, 120];
    const isDry = (x, z) => z < 110;
    const [, z] = dropPoint({ entry, cup, isDry });
    expect(z).toBeLessThan(110);
  });
});

describe('the card', () => {
  const holes = [{ n: 1, par: 4 }, { n: 2, par: 3 }, { n: 3, par: 5 }];
  it('counts strokes, putts and penalties and names the score', () => {
    const round = createRound({ slug: 'bana', courseName: 'Banan', holes, startHole: 2, now: 1 });
    expect(round.order).toEqual([2, 3, 1]);
    addStroke(round, { club: 'iron-7' }); addStroke(round, { club: 'putter', putt: true }); addPenalty(round);
    holeCard(round, 2).holed = true;
    expect(roundTotals(round)).toMatchObject({ strokes: 3, par: 3, putts: 1, played: 1, toPar: 0 });
    expect(nextHole(round)).toBe(3);
    expect(scoreName(2, 3)).toBe('Birdie');
    expect(scoreName(1, 3)).toBe('Hole in one!');
    expect(scoreName(7, 4)).toBe('Trippelbogey');
  });
  it('takes each hole with the golfer\'s reaction: birdie or better, par, double bogey or worse', () => {
    expect(holeReaction(1, 3)).toBe('Celebrate');
    expect(holeReaction(3, 5)).toBe('Celebrate');
    expect(holeReaction(3, 4)).toBe('Celebrate');
    expect(holeReaction(4, 4)).toBe('FistPump');
    expect(holeReaction(5, 4)).toBe(null);
    expect(holeReaction(6, 4)).toBe('Disappointed');
    expect(holeReaction(9, 4)).toBe('Disappointed');
    expect(holeReaction(9, 4, true)).toBe(null);
    expect(holeReaction(0, 4)).toBe(null);
    const played = [];
    const golfer = { clips: new Map([['Celebrate', {}], ['FistPump', {}], ['Disappointed', {}]]), play: (name, opts) => played.push([name, opts.fade]) };
    expect(playHoleReaction(golfer, 4, 4)).toBe('FistPump');
    expect(playHoleReaction(golfer, 5, 4)).toBe(null);
    expect(played).toEqual([['FistPump', .25]]);
    // The September golfers have only Celebrate: a par passes quietly rather than failing.
    const september = { clips: new Map([['Celebrate', {}]]), play: () => { throw new Error('no clip'); } };
    expect(playHoleReaction(september, 4, 4)).toBe(null);
  });
  it('keeps played rounds under their own key, apart from the map\'s rounds', () => {
    const store = memory();
    const round = createRound({ slug: 'bana', courseName: 'Banan', holes, now: 5 });
    expect(savePlayedRound(store, round)).toBe(true);
    expect(readPlayedRounds(store)).toHaveLength(1);
    expect([...store.m.keys()]).toEqual([PLAY_KEYS.rounds]);
    expect(PLAY_KEYS.rounds.startsWith('banvy-map')).toBe(false);
  });
});

describe('the bag in play', () => {
  const clubs = playBag(DEFAULT_BAG);
  it('maps every default club to a launch family, putter last', () => {
    expect(clubs.at(-1).cat).toBe('putter');
    expect(clubs[0].cat).toBe('driver');
    expect(clubs.map(c => c.cat)).toContain('iron7');
    expect(clubCategory({ id: 'club-3', name: 'Järn 6', carry: 150 })).toBe('iron6');
    expect(clubCategory({ id: 'club-9', name: 'Min klubba', carry: 95 })).toBe('gw');
  });
  it('reads a club as the bag editor does: the kind chosen, then the name, then the id', () => {
    // Swedish names put the number first; a short hitter's irons are still irons
    expect(clubCategory({ id: 'custom-mh3k2x1', name: '6-järn', carry: 120 })).toBe('iron6');
    expect(clubCategory({ id: 'custom-mh3k2x2', name: '7-järn', carry: 110 })).toBe('iron7');
    expect(clubCategory({ id: 'custom-mh3k2x3', name: '7i', carry: 110 })).toBe('iron7');
    // a renamed row keeps its old id: the name wins
    expect(clubCategory({ id: 'pw', name: 'Driver', carry: 205 })).toBe('driver');
    expect(clubCategory({ id: 'gw', name: 'Järn 6', carry: 140 })).toBe('iron6');
    expect(clubCategory({ id: 'iron-5', name: 'Hybrid', carry: 170 })).toBe('hybrid');
    // the kind the player chose, and a wedge's loft
    expect(clubCategory({ id: 'custom-a', name: 'Driver 10.5°', carry: 190 })).toBe('driver');
    expect(clubCategory({ id: 'custom-b', name: 'Min långa', carry: 175, kind: 'fairway' })).toBe('wood');
    expect(clubCategory({ id: 'custom-c', name: '52°', carry: 85, kind: 'wedge' })).toBe('gw');
    expect(clubCategory({ id: 'custom-d', name: '58°', carry: 55, kind: 'wedge' })).toBe('lw');
    expect(clubCategory({ id: 'custom-e', name: 'Wedge', carry: 70 })).toBe('sw');
    // a custom id's digits are not an iron's number
    expect(clubCategory({ id: 'custom-k9x3', name: 'Järn', carry: 150 })).toBe('iron6');
  });
  it('a new club starts its full swing; the short game stays only from wedge to wedge', () => {
    const by = cat => clubs.find(c => c.cat === cat);
    const chip = { type: 'chip', shape: 0, height: 0, spin: 0 };
    expect(setupForClub(chip, by('sw'), by('pw')).type).toBe('chip');
    expect(setupForClub(chip, by('pw'), by('iron6')).type).toBe('full');
    expect(setupForClub({ ...chip, type: 'pitch' }, by('gw'), by('driver')).type).toBe('full');
    expect(setupForClub({ ...chip, type: 'bump' }, by('iron9'), by('iron7')).type).toBe('full');
    const low = { type: 'punch', shape: 1, height: -1, spin: 0 };
    expect(setupForClub(low, by('iron7'), by('iron6'))).toEqual(low);
    expect(setupForClub(low, by('iron7'), by('driver'))).toEqual({ type: 'full', shape: 1, height: -1, spin: 0 });
  });
  it('suggests the shortest club that reaches, and the putter on the green', () => {
    expect(suggestClub(clubs, 135).carry).toBeGreaterThanOrEqual(125);
    expect(suggestClub(clubs, 135).carry).toBeLessThanOrEqual(140);
    expect(suggestClub(clubs, 8, 'green').cat).toBe('putter');
    expect(suggestClub(clubs, 400).cat).toBe('driver');
  });
  it('a straight full swing launches along the aim; an open face starts right', () => {
    const iron = clubs.find(c => c.cat === 'iron7');
    const straight = launchFor({ club: iron, power: 1, yaw: 0 });
    expect(straight.yaw).toBeCloseTo(0, 9);
    expect(straight.speed).toBeGreaterThan(40);
    const open = launchFor({ club: iron, power: 1, face: 1, yaw: 0 });
    // Facing +z, right is -x, which is a smaller yaw.
    expect(open.yaw).toBeLessThan(0);
    const rough = launchFor({ club: iron, power: 1, yaw: 0, lie: 'rough' });
    expect(rough.speed).toBeLessThan(straight.speed);
    expect(rough.spinRpm).toBeLessThan(straight.spinRpm);
  });
  it('a putt rolls on, with a meter a little longer than the putt', () => {
    const putter = clubs.at(-1);
    expect(launchFor({ club: putter, power: .5, yaw: 0, puttRange: 10 }).roll).toBe(true);
    expect(puttRangeFor(4)).toBe(5);
    expect(puttRangeFor(15)).toBe(20);
  });
});

describe('planned power', async () => {
  const { powerFor, planPower, flatShot } = await import('./shot-model.mjs');
  const clubs = playBag(DEFAULT_BAG);
  const by = cat => clubs.find(c => c.cat === cat);
  it('a lob wedge eased off sends a chip its distance, a full swing is the cap', () => {
    const lw = clubs.find(c => c.cat === 'lw');
    const p = powerFor(lw, 20);
    expect(p).toBeLessThan(.75);
    expect(Math.abs(flatShot(lw, p).total - 20)).toBeLessThan(1.5);
    expect(powerFor(lw, 500)).toBe(1);
  });
  it('finds the strongest swing whose run reaches, not a soft one that skids there', () => {
    // a 6-iron to a 140 m pin, planned onto a green: it used to settle on a 42% swing
    // that landed 36 m out and was meant to run the other 104
    const iron = by('iron6');
    const p = powerFor(iron, 140, 'fairway', undefined, null, 'green');
    expect(p).toBeGreaterThan(.75);
    expect(flatShot(iron, p, 'fairway', undefined, null, 'green').carry).toBeGreaterThan(110);
  });
  it('every club and shot type stops at the target, on the hole\'s shape round a green', async () => {
    const { shotTypesFor } = await import('./shot-model.mjs');
    const playing = clubs.filter(c => c.cat !== 'putter');
    for (const landOn of ['fairway', 'green']) {
      for (const type of ['full', 'punch', 'pitch', 'chip', 'flop', 'bump']) {
        const setup = { type, shape: 0, height: 0, spin: 0 };
        // every 40 m: each pin's hole shape is a set of simulations of its own (CI is slower)
        for (let pin = 20; pin <= 240; pin += 40) {
          for (const c of playing.filter(club => shotTypesFor(club).includes(type))) {
            const full = flatShot(c, 1, 'fairway', setup, null, landOn, pin);
            if (full.total < pin) continue;
            const p = planPower(c, pin, 'fairway', setup, null, landOn);
            if (p <= .05) continue;                    // even the softest swing runs past: a wood by a green
            const s = flatShot(c, p, 'fairway', setup, null, landOn, pin);
            // within the pad's own step: a whole percent moves a softly swung wood 3-4 m
            expect(Math.abs(s.total - pin), `${landOn} ${type} ${c.name} ${pin} m`).toBeLessThanOrEqual(Math.max(4, pin * .04));
            expect(s.carry, `${landOn} ${type} ${c.name} ${pin} m`).toBeLessThanOrEqual(pin + 1);
          }
        }
      }
    }
  }, 30000);
  it('a softer swing lands shorter and runs up, rather than running past', () => {
    // at a 100 m pin on a green: the near-full 8-iron flies further than the soft 7-iron,
    // which flies further than the softer 6-iron, and all three stop at the pin
    const land = cat => {
      const c = by(cat), p = planPower(c, 100, 'fairway', undefined, null, 'green');
      return flatShot(c, p, 'fairway', undefined, null, 'green', 100);
    };
    const [six, seven, eight] = ['iron6', 'iron7', 'iron8'].map(land);
    expect(six.carry).toBeLessThan(seven.carry);
    expect(seven.carry).toBeLessThan(eight.carry);
    for (const s of [six, seven, eight]) expect(Math.abs(s.total - 100)).toBeLessThan(3);
    expect(six.carry).toBeGreaterThan(50);                // short of the pin, not absurdly so
  });
  it('plans the short game by its whole run', () => {
    const pw = by('pw'), chip = { type: 'chip', shape: 0, height: 0, spin: 0 };
    expect(planPower(pw, 25, 'fairway', chip)).toBe(powerFor(pw, 25, 'fairway', chip));
    expect(planPower(by('putter'), 5)).toBeNull();
  });
});


describe('simulator checkpoints', () => {
  const course = { slug: 'testbanan', courseName: 'Testbanan', holes: [{ n: 1, par: 4 }, { n: 2, par: 3 }] };
  it('restores settled relief and its score together, independently for each course', () => {
    const store = memory(), round = createRound(course), position = { phase: 'address', ball: [24, 39], plugged: false };
    addStroke(round, { from: [0, 0], to: [28, 40], club: '7i', lie: 'tee', result: 'water', distance: 47 });
    addPenalty(round);
    store.setItem('banvy:round', 'physical round');
    expect(savePlayCheckpoint(store, round, position)).toEqual(expect.any(String));
    const saved = readPlayCheckpoint(store, course.slug, 2);
    expect(saved.position).toEqual(position);
    expect(saved.round.holes[1]).toMatchObject({ strokes: 2, penalties: 1 });
    expect(readPlayCheckpoint(store, course.slug, 9)).toBeNull();
    expect(readPlayCheckpoint(store, 'other')).toBeNull();
    expect(savePlayCheckpoint(store, round, { ...position, ball: [9, 9] }, 'stale-tab')).toBeNull();
    clearPlayCheckpoint(store, { ...round, id: round.id + 1 });
    expect(readPlayCheckpoint(store, course.slug)).toEqual(saved);
    clearPlayCheckpoint(store, round);
    expect(readPlayCheckpoint(store, course.slug)).toBeNull();
    expect(store.getItem('banvy:round')).toBe('physical round');
    expect(readPlayedRounds(store)).toEqual([]);
  });
  it('can play when the browser denies the storage accessor and retry when it becomes available', () => {
    const store = memory(), round = createRound(course), position = { phase: 'address', ball: [1, 2] };
    holeCard(round, 1);
    let allowed = false;
    const scope = { get localStorage() { if (!allowed) throw Error('SecurityError'); return store; } };
    expect(readPlayCheckpoint(getPlayStorage(scope), course.slug)).toBeNull();
    expect(writePlayCheckpoint(getPlayStorage(scope), round, position, null)).toEqual({ error: 'unavailable' });
    expect(finishPlayRound(getPlayStorage(scope), round, 'previous')).toBe('unavailable');
    allowed = true;
    const revision = writePlayCheckpoint(getPlayStorage(scope), round, position, null).revision;
    expect(readPlayCheckpoint(getPlayStorage(scope), course.slug).revision).toBe(revision);
  });
  it('saves a completed hole for resume without ending it; an older tab cannot leave or finish over it', () => {
    const store = memory(), round = createRound(course), position = { phase: 'address', ball: [0, 0] };
    holeCard(round, 1);
    const first = savePlayCheckpoint(store, round, position, null);
    round.holes[1].holed = true;
    const latest = savePlayCheckpoint(store, round, { phase: 'holed', ball: [4, 9] }, first);
    expect(writePlayCheckpoint(store, round, position, first)).toEqual({ error: 'conflict' });
    expect(finishPlayRound(store, round, first)).toBe('conflict');
    expect(readPlayCheckpoint(store, course.slug)).toMatchObject({ revision: latest, position: { phase: 'holed', ball: [4, 9] } });
    expect(readPlayedRounds(store)).toEqual([]);
  });
  it('keeps the active checkpoint on a failed archive and retries including interrupted cleanup', () => {
    const store = memory(), round = createRound(course), position = { phase: 'address', ball: [4, 9] };
    holeCard(round, 1);
    const revision = savePlayCheckpoint(store, round, position, null);
    const denied = { ...store, setItem() { throw Error('quota'); } };
    expect(writePlayCheckpoint(denied, round, position, revision)).toEqual({ error: 'unavailable' });
    expect(finishPlayRound(denied, round, revision)).toBe('unavailable');
    const ignored = { ...store, setItem() {} };
    expect(finishPlayRound(ignored, round, revision)).toBe('unavailable');
    expect(writePlayCheckpoint(ignored, round, position, revision)).toEqual({ error: 'unavailable' });
    expect(round.endedAt).toBeNull();
    expect(readPlayCheckpoint(store, course.slug).revision).toBe(revision);
    expect(readPlayedRounds(store)).toEqual([]);
    const cleanupDenied = { ...store, removeItem() { throw Error('unavailable'); } };
    expect(finishPlayRound(cleanupDenied, round, revision, 100)).toBe('finished');
    expect(readPlayCheckpoint(store, course.slug)).toBeNull();
    expect(writePlayCheckpoint(store, round, position, revision)).toEqual({ error: 'conflict' });
    expect(savePlayedRound(store, round)).toBe(false);
    expect(finishPlayRound(store, round, revision, 101)).toBe('finished');
    expect(finishPlayRound(store, round, 'stale', 103)).toBe('conflict');
    expect(readPlayedRounds(store)).toEqual([{ ...round, endedAt: 100, finishRevision: revision }]);
    expect(store.getItem(PLAY_KEYS.checkpoint + round.slug)).toBeNull();
    const newer = { ...round, id: round.id + 1 };
    const nextRevision = savePlayCheckpoint(store, newer, position, null);
    expect(finishPlayRound(store, round, revision, 102)).toBe('finished');
    expect(readPlayCheckpoint(store, course.slug).revision).toBe(nextRevision);
  });
  it('preserves previous history if a storage read fails', () => {
    const store = memory(), round = createRound(course);
    holeCard(round, 1);
    const revision = savePlayCheckpoint(store, round, { phase: 'address', ball: [0, 0] }, null);
    store.setItem(PLAY_KEYS.rounds, 'unreadable');
    expect(finishPlayRound(store, round, revision)).toBe('unavailable');
    expect(store.getItem(PLAY_KEYS.rounds)).toBe('unreadable');
    expect(store.getItem(PLAY_KEYS.checkpoint + course.slug)).toContain(revision);
  });
  it('ignores broken checkpoints and preserves previously published history', () => {
    const store = memory(), round = createRound(course);
    holeCard(round, 1);
    savePlayedRound(store, round);
    savePlayCheckpoint(store, round, { phase: 'address', ball: [0, null] });
    expect(readPlayCheckpoint(store, course.slug)).toBeNull();
    expect(writePlayCheckpoint(store, round, { phase: 'address', ball: [2, 4] }, null).revision).toEqual(expect.any(String));
    store.setItem(PLAY_KEYS.checkpoint + course.slug, 'broken');
    expect(readPlayCheckpoint(store, course.slug)).toBeNull();
    expect(readPlayedRounds(store)).toEqual([round]);
  });
});

describe('flexible round formats, hole jumping, mulligan and NTP', () => {
  const holes18 = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: [4, 3, 5, 4, 4, 3, 4, 5, 4][i % 9] }));
  it('builds hole orders for single, front9, back9, quick3, par3 and custom formats', () => {
    expect(buildHoleOrder(holes18, 'single', { startHole: 7 })).toEqual([7]);
    expect(buildHoleOrder(holes18, 'front9')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(buildHoleOrder(holes18, 'back9')).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(buildHoleOrder(holes18, 'quick3', { startHole: 16 })).toEqual([16, 17, 18]);
    expect(buildHoleOrder(holes18, 'par3')).toEqual([2, 6, 11, 15]);
    expect(buildHoleOrder(holes18, 'custom', { customHoles: [18, 7, 7, 99, 3] })).toEqual([18, 7, 3]);
    expect(parseHolesParam('3, 7-9, 14, 99', 18)).toEqual([3, 7, 8, 9, 14]);
  });
  it('saves and resumes subset rounds (single hole, back 9) while checking course hole count', () => {
    const store = memory();
    const back9 = createRound({ slug: 'visby', courseName: 'Visby', holes: holes18, format: 'back9', now: 10 });
    expect(back9.order).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(formatLabel(back9)).toBe('Sista 9');
    holeCard(back9, 10);
    const rev = savePlayCheckpoint(store, back9, { phase: 'address', ball: [10, 20] });
    expect(rev).toEqual(expect.any(String));
    expect(readPlayCheckpoint(store, 'visby', 18)?.round.order).toEqual(back9.order);
    expect(readPlayCheckpoint(store, 'visby', 9)).toBeNull();
  });
  it('supports mulligan undo (strokes, putts, penalties), hole jumping, reset and NTP records', () => {
    const round = createRound({ slug: 'visby', courseName: 'Visby', holes: holes18, format: 'single', startHole: 4, mulligans: true, now: 20 });
    addStroke(round, { club: 'driver', from: [0, 0], to: [10, 220], lie: 'tee', result: 'water', distance: 220 });
    addPenalty(round, 1);
    expect(holeCard(round, 4).strokes).toBe(2);
    expect(undoLastStroke(round)).toMatchObject({ club: 'driver' });
    expect(holeCard(round, 4)).toMatchObject({ strokes: 0, penalties: 0, shots: [] });
    expect(selectRoundHole(round, 12, 18)).toBe(true);
    expect(round.current).toBe(12);
    expect(round.order).toEqual([4, 12]);
    addStroke(round, { club: 'iron-7', from: [0, 0], to: [0, 150], lie: 'tee', result: 'rest', distance: 150, distFrom: 150, toPin: 1.8 });
    addStroke(round, { club: 'putter', putt: true, from: [0, 150], to: [0, 151.8], lie: 'green', result: 'holed', distance: 1.8 });
    holeCard(round, 12).holed = true;
    const stats = roundStats(round, holes18);
    expect(stats.bestApproach).toMatchObject({ hole: 12, toPin: 1.8 });
    resetHoleCard(round, 12);
    expect(holeCard(round, 12).strokes).toBe(0);
    const store = memory();
    saveNtpBest(store, 'visby', { bestDist: 2.4, avgDist: 4.5, hole: 2, attempts: 3 });
    saveNtpBest(store, 'visby', { bestDist: 1.1, avgDist: 3.1, hole: 6, attempts: 3 });
    expect(readNtpBest(store, 'visby')).toMatchObject({ bestDist: 1.1, bestHole: 6, sessions: 2, attempts: 6 });
  });
});

describe('the round, shot by shot, and as a picture', () => {
  const holes = [{ n: 1, par: 4 }, { n: 2, par: 3 }, { n: 3, par: 5 }];
  const bag = [{ id: 'd', name: 'Driver' }, { id: 'i7', name: 'Järn 7' }, { id: 'putter', name: 'Putter' }];
  function played() {
    const round = createRound({ slug: 'testbanan', courseName: 'Testbanan', holes, now: Date.UTC(2026, 11, 7, 10) });
    addStroke(round, { club: 'd', from: [0, 0], to: [0, 230], lie: 'tee', result: 'rest', distance: 231.4, carry: 214, toPin: 140 });
    addStroke(round, { club: 'i7', from: [0, 230], to: [0, 360], lie: 'fairway', result: 'rest', distance: 136, toPin: 6.2 });
    addStroke(round, { club: 'putter', putt: true, from: [0, 360], to: [0, 366], lie: 'green', result: 'holed', distance: 6.2 });
    holeCard(round, 1).holed = true;
    selectRoundHole(round, 2, holes.length);
    addStroke(round, { club: 'i7', from: [0, 0], to: [0, 130], lie: 'tee', result: 'water', distance: 128 });
    addPenalty(round, 1);
    return round;
  }

  it('lists each stroke with the club, the lie and where it finished', () => {
    const [first, second] = playShotBreakdown(played(), bag);
    expect(first).toMatchObject({ n: 1, par: 4, strokes: 3, putts: 1, holed: true });
    expect(first.shots.map(s => [s.club, s.from, s.finish])).toEqual([
      ['Driver', 'Tee', 'Fairway'], ['Järn 7', 'Fairway', 'Green'], ['Putter', 'Green', 'I hål'],
    ]);
    expect(first.shots[0]).toMatchObject({ distance: 231.4, carry: 214, toPin: 140 });
    expect(first.shots[2].toPin).toBeNull();
    expect(second.shots[0]).toMatchObject({ finish: 'Vatten', penalty: 1 });
  });

  it('makes the share card\'s record from finished holes only', () => {
    const record = playRoundToCardRecord(played(), holes, 'Testklubben · Testbanan');
    expect(record).toMatchObject({ course: 'testbanan', courseName: 'Testklubben · Testbanan', date: '2026-12-07', holeCount: 3 });
    expect(record.pars).toEqual([4, 3, 5]);
    expect(record.holes).toEqual([{ n: 1, par: 4, strokes: 3, putts: 1, picked: false, fairway: 'hit' }]);
  });
});
