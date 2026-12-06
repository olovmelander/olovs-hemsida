import { describe, expect, it } from 'vitest';
import { createTestDb, seedTestUser } from './test-db.mjs';
import { ensureSocialProfile } from './account.mjs';
import { acceptInviteCode, blockPlayer, requestFriendByHandle } from './friends.mjs';
import { persistDirtyState } from './sync-repo.mjs';
import { compareFriends } from './compare.mjs';

function buildRound({ id, course = 'visby', date = '2026-07-10', strokesPerHole = 4, puttsPerHole = 2, fairway = 'hit', points = 36 }) {
  const pars = Array(18).fill(4);
  const holes = pars.map((par, i) => ({
    n: i + 1, par, strokes: strokesPerHole, putts: puttsPerHole, fairway, picked: false,
  }));
  const strokes = strokesPerHole * 18;
  const par = 72;
  const gir = strokesPerHole - puttsPerHole <= 2 ? 18 : 0;
  return {
    course, id, updatedAt: id * 100, deletedAt: null,
    record: {
      id, course, courseName: course, date, endedAt: id * 100,
      tee: '58', handicap: 14, holeCount: 18, pars, holes,
      totals: {
        played: 18, strokes, par, toPar: strokes - par, putts: puttsPerHole * 18,
        points, fairways: fairway === 'hit' ? 18 : 0, fairwaysTried: 18, greens: gir, greensTried: 18,
      },
    },
  };
}

function buildClubShots(course, roundId, club, distances, atBase = Date.parse('2026-07-10')) {
  return {
    course,
    roundId,
    updatedAt: roundId * 100,
    deletedAt: null,
    shots: distances.map((d, i) => ({
      course, round: roundId, hole: 1, club, at: atBase + i * 1000,
      from: [0, 0], fromAccuracy: 4, fromLie: 'tee',
      to: [d, 0], toAccuracy: 5, toLie: 'fairway',
      outcome: 'played', penalty: 0, rise: 0, suspect: false,
    })),
  };
}

describe('cross-player friend comparison', () => {
  it('blocks non-friends, pending requests, and blocked users with 403', async () => {
    const db = createTestDb();
    const alice = seedTestUser(db, 'u_alice', 'Alice');
    const bob = seedTestUser(db, 'u_bob', 'Bob');
    const pBob = await ensureSocialProfile(db, bob, 10);
    await ensureSocialProfile(db, alice, 10);

    expect(await compareFriends(db, alice.id, bob.id)).toMatchObject({ ok: false, status: 403 });

    // Still 403 while request is only pending.
    await requestFriendByHandle(db, alice, pBob.handle, 20);
    expect(await compareFriends(db, alice.id, bob.id)).toMatchObject({ ok: false, status: 403 });

    // Accept invite -> allowed; then block -> 403 again.
    await acceptInviteCode(db, alice, pBob.inviteCode, 30);
    expect((await compareFriends(db, alice.id, bob.id)).ok).toBe(true);

    await blockPlayer(db, bob.id, alice.id, 40);
    expect(await compareFriends(db, alice.id, bob.id)).toMatchObject({ ok: false, status: 403 });
  });

  it('compares KPIs, shared courses, hole-by-hole averages, and typical club distances accurately', async () => {
    const db = createTestDb();
    const alice = seedTestUser(db, 'u_alice', 'Alice');
    const bob = seedTestUser(db, 'u_bob', 'Bob');
    const pAlice = await ensureSocialProfile(db, alice, 10);
    await ensureSocialProfile(db, bob, 10);
    await acceptInviteCode(db, bob, pAlice.inviteCode, 20);

    // Alice: par golfer (72, GIR 100%, FW 100%, 2 putts), driver ~220 m (6 shots)
    await persistDirtyState(db, alice.id, {
      rounds: [
        buildRound({ id: 1, course: 'visby', strokesPerHole: 4, puttsPerHole: 2, fairway: 'hit', points: 36 }),
        buildRound({ id: 2, course: 'lidingo', strokesPerHole: 4, puttsPerHole: 2, fairway: 'hit', points: 38 }),
      ],
      shotSets: [
        buildClubShots('visby', 1, 'driver', [160, 170, 215, 220, 225, 230]),
      ],
    }, 100);

    // Bob: bogey golfer (90, missed GIR but 0% scrambling since 5 > 4, FW 0%), driver ~245 m (6 shots)
    await persistDirtyState(db, bob.id, {
      rounds: [
        buildRound({ id: 10, course: 'visby', strokesPerHole: 5, puttsPerHole: 2, fairway: 'right', points: 28 }),
        buildRound({ id: 11, course: 'upsala', strokesPerHole: 5, puttsPerHole: 2, fairway: 'left', points: 26 }),
      ],
      shotSets: [
        buildClubShots('visby', 10, 'driver', [180, 190, 240, 245, 250, 255]),
      ],
    }, 100);

    const cmpAll = await compareFriends(db, alice.id, bob.id, { now: Date.parse('2026-08-01') });
    expect(cmpAll.ok).toBe(true);
    expect(cmpAll.me.stats).toMatchObject({ rounds: 2, avgToParPer18: 0, fairwayRate: 1, girRate: 1, puttsPerGreen: 2 });
    expect(cmpAll.friend.stats).toMatchObject({ rounds: 2, avgToParPer18: 18, fairwayRate: 0, girRate: 0, puttsPerGreen: 2, scramblingRate: 0 });
    expect(cmpAll.sharedCourses).toEqual([
      { courseSlug: 'visby', myRounds: 1, myAvg: 0, myBest: 0, friendRounds: 1, friendAvg: 18, friendBest: 18 },
    ]);
    expect(cmpAll.clubs).toEqual([
      { club: 'driver', myTypical: 225, myShots: 6, friendTypical: 250, friendShots: 6 },
    ]);

    // Course-specific comparison returns all 18 holes with both players' averages.
    const cmpVisby = await compareFriends(db, alice.id, bob.id, { course: 'visby', now: Date.parse('2026-08-01') });
    expect(cmpVisby.holes).toHaveLength(18);
    expect(cmpVisby.holes[0]).toEqual({ holeN: 1, par: 4, myToPar: 0, friendToPar: 1, courseToPar: null });
  });
});
