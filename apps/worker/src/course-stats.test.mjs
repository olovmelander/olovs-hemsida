import { describe, expect, it } from 'vitest';
import { createTestDb, seedTestUser } from './test-db.mjs';
import { ensureSocialProfile, updateSocialProfile } from './account.mjs';
import { acceptInviteCode } from './friends.mjs';
import { persistDirtyState } from './sync-repo.mjs';
import { getCourseLeaderboard, getCourseStats } from './course-stats.mjs';

function makeRound({
  id, course = 'visby', date = '2026-07-01', holeCount = 18,
  holeStrokes = Array(18).fill(4), pars = Array(18).fill(4),
  pickedIndices = [], points = 36, handicap = 14, tee = '58',
}) {
  const holes = [];
  let strokes = 0, par = 0, putts = 0, played = 0, fwHit = 0, fwTried = 0, gHit = 0, gTried = 0;
  for (let i = 0; i < holeStrokes.length; i++) {
    const picked = pickedIndices.includes(i);
    const p = pars[i] ?? 4;
    const s = picked ? null : holeStrokes[i];
    const pt = picked ? null : 2;
    const fw = p >= 4 ? (i % 2 === 0 ? 'hit' : 'right') : null;
    holes.push({ n: i + 1, par: p, strokes: s, putts: pt, fairway: fw, picked });
    played++;
    if (!picked && s != null) {
      strokes += s;
      par += p;
      putts += pt;
      if (p >= 4 && fw) { fwTried++; if (fw === 'hit') fwHit++; }
      gTried++;
      if (s - pt <= p - 2) gHit++;
    }
  }
  return {
    course,
    id,
    updatedAt: id * 100,
    deletedAt: null,
    record: {
      id, course, courseName: 'Visby GK', date, endedAt: id * 100,
      tee, handicap, holeCount, pars, holes,
      totals: {
        played, strokes, par, toPar: strokes - par, putts, points,
        fairways: fwHit, fairwaysTried: fwTried, greens: gHit, greensTried: gTried,
      },
    },
  };
}

describe('course stats & leaderboards', () => {
  it('enforces the 3-player anonymity floor and computes hole difficulty & community stats', async () => {
    const db = createTestDb();
    const u1 = seedTestUser(db, 'u1', 'Anna');
    const u2 = seedTestUser(db, 'u2', 'Bertil');
    const u3 = seedTestUser(db, 'u3', 'Cissi');
    const u4 = seedTestUser(db, 'u4', 'David');
    for (const u of [u1, u2, u3, u4]) await ensureSocialProfile(db, u, 10);
    // u4 opts out of contributing anonymous course stats.
    await updateSocialProfile(db, u4, { contributeCourseStats: false }, 15);

    const h1 = Array(18).fill(4); h1[0] = 6; h1[1] = 3; // hole 1 hard (+2), hole 2 easy (-1)
    await persistDirtyState(db, u1.id, { rounds: [makeRound({ id: 1, holeStrokes: h1 })] }, 100);
    await persistDirtyState(db, u2.id, { rounds: [makeRound({ id: 2, holeStrokes: h1 })] }, 100);
    await persistDirtyState(db, u4.id, { rounds: [makeRound({ id: 4, holeStrokes: Array(18).fill(3) })] }, 100);

    // Only 2 contributing players -> below privacy floor of 3.
    const tooFew = await getCourseStats(db, 'visby', { now: Date.parse('2026-08-01') });
    expect(tooFew).toMatchObject({ ok: true, enoughData: false, uniquePlayers: 2, summary: null, holes: [] });

    // Third contributing player arrives -> stats unlock (and u4's opted-out round stays excluded).
    await persistDirtyState(db, u3.id, { rounds: [makeRound({ id: 3, holeStrokes: h1 })] }, 100);
    const stats = await getCourseStats(db, 'visby', { now: Date.parse('2026-08-01') });
    expect(stats.enoughData).toBe(true);
    expect(stats.uniquePlayers).toBe(3);
    expect(stats.totalRounds).toBe(3);
    expect(stats.summary.avgToParPer18).toBeCloseTo(1, 5);
    expect(stats.summary.hardestHole.holeN).toBe(1);
    expect(stats.summary.easiestHole.holeN).toBe(2);
    expect(stats.holes[0]).toMatchObject({ holeN: 1, avgStrokes: 6, avgToPar: 2, difficultyRank: 1 });
    expect(stats.holes[1]).toMatchObject({ holeN: 2, avgStrokes: 3, avgToPar: -1, difficultyRank: 18 });
  });

  it('excludes picked-up rounds from stroke-play leaderboards, deduplicates per player, and enforces public opt-in vs friends', async () => {
    const db = createTestDb();
    const alice = seedTestUser(db, 'u_alice', 'Alice');
    const bob = seedTestUser(db, 'u_bob', 'Bob');
    const carl = seedTestUser(db, 'u_carl', 'Carl');
    const pAlice = await ensureSocialProfile(db, alice, 10);
    await ensureSocialProfile(db, bob, 10);
    await ensureSocialProfile(db, carl, 10);

    // Alice opts into public leaderboards; Bob stays private; Carl is public & not Alice's friend.
    await updateSocialProfile(db, alice, { publicLeaderboards: true }, 20);
    await updateSocialProfile(db, carl, { publicLeaderboards: true }, 20);
    await acceptInviteCode(db, bob, pAlice.inviteCode, 30);

    // Alice has TWO complete rounds (+4 and +1) -> only +1 should appear on leaderboard.
    await persistDirtyState(db, alice.id, {
      rounds: [
        makeRound({ id: 10, holeStrokes: [5, 5, 5, 5, ...Array(14).fill(4)], points: 34 }),
        makeRound({ id: 11, holeStrokes: [5, ...Array(17).fill(4)], points: 37 }),
      ],
    }, 100);

    // Bob has a round with 1 picked hole (par on other 17 -> toPar 0) -> MUST NOT qualify for stroke play,
    // MUST qualify for Stableford (40 pts). Plus a complete +2 stroke round.
    await persistDirtyState(db, bob.id, {
      rounds: [
        makeRound({ id: 20, holeStrokes: Array(18).fill(4), pickedIndices: [5], points: 40 }),
        makeRound({ id: 21, holeStrokes: [5, 5, ...Array(16).fill(4)], points: 35 }),
      ],
    }, 100);

    // Carl shoots -1 (best public round).
    await persistDirtyState(db, carl.id, {
      rounds: [makeRound({ id: 30, holeStrokes: [3, ...Array(17).fill(4)], points: 39 })],
    }, 100);

    // Public stroke-play board: Carl (-1) #1, Alice (+1) #2; Bob is private so excluded from entries,
    // yet when Bob views it, myEntry shows Bob's own private placement (#3, +2 from round 21, NOT round 20!).
    const pubStroke = await getCourseLeaderboard(db, 'visby', {
      viewerId: bob.id, scope: 'public', metric: 'stroke', period: 'season', now: Date.parse('2026-08-01'),
    });
    expect(pubStroke.entries.map(e => [e.rank, e.userId, e.toPar])).toEqual([
      [1, carl.id, -1],
      [2, alice.id, 1],
    ]);
    expect(pubStroke.myEntry).toMatchObject({ userId: bob.id, isPublic: false, roundId: 21, toPar: 2, rank: 3 });

    // Friends Stableford board for Alice: includes Alice (37) and friend Bob (40, picked hole allowed!), excludes non-friend Carl.
    const friendsPts = await getCourseLeaderboard(db, 'visby', {
      viewerId: alice.id, scope: 'friends', metric: 'stableford', period: 'season', now: Date.parse('2026-08-01'),
    });
    expect(friendsPts.entries.map(e => [e.rank, e.userId, e.points])).toEqual([
      [1, bob.id, 40],
      [2, alice.id, 37],
    ]);
  });
});
