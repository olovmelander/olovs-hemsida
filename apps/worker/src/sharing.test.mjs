import { describe, expect, it } from 'vitest';
import { createTestDb, seedTestUser } from './test-db.mjs';
import { ensureSocialProfile } from './account.mjs';
import { persistDirtyState } from './sync-repo.mjs';
import { changeLiveRound, liveMutation } from './live-rounds.mjs';
import { acceptFriendRequest, requestFriendByHandle } from './friends.mjs';
import { createShareLink, getSharedRound, listFriendsActivity, listUserShares, revokeShareLink } from './sharing.mjs';

const sampleRound = (id = 1001, endedAt = 5000) => ({
  course: 'angso',
  id,
  updatedAt: endedAt,
  deletedAt: null,
  record: {
    id,
    course: 'angso',
    courseName: 'Ängsö GK',
    date: '2026-08-15',
    endedAt,
    tee: 'Gul',
    handicap: 14,
    holeCount: 18,
    pars: Array(18).fill(4),
    holes: [{ n: 1, par: 4, strokes: 4, putts: 2, fairway: 'hit', picked: false }],
    totals: { played: 1, strokes: 4, par: 4, toPar: 0, putts: 2, points: 3, fairways: 1, fairwaysTried: 1, greens: 1, greensTried: 1 },
  },
});

const sampleShotSet = (roundId = 1001, at = 5000) => ({
  course: 'angso',
  roundId,
  updatedAt: at,
  deletedAt: null,
  shots: [
    { course: 'angso', round: roundId, hole: 1, club: 'driver', at, from: [10, 20], to: [10, 240], fromLie: 'tee', toLie: 'fairway', outcome: 'played', penalty: 0 },
  ],
});

describe('shareable 3D rounds, live friend spectating & friend feed', () => {
  it('creates, fetches publicly without email/userId, lists, and revokes share links', async () => {
    const db = createTestDb();
    const u1 = seedTestUser(db, 'u1', 'Olov Melander', 'olov@secret.se', 'https://img/o.png');
    await ensureSocialProfile(db, u1, 100);
    await persistDirtyState(db, 'u1', { rounds: [sampleRound(1001, 5000)], shotSets: [sampleShotSet(1001, 5000)] }, 5000);

    const created = await createShareLink(db, u1, { course: 'angso', roundId: 1001 }, 6000);
    expect(created.ok).toBe(true);
    expect(created.token).toMatch(/^[A-Za-z0-9_-]{16,}$/);

    // Idempotent for same round & hole
    const again = await createShareLink(db, u1, { course: 'angso', roundId: 1001 }, 6100);
    expect(again.token).toBe(created.token);

    // Public read exposes shots & record, never email or userId
    const pub = await getSharedRound(db, created.token);
    expect(pub.ok).toBe(true);
    expect(pub.shared.player).toEqual({ displayName: 'Olov Melander', handle: 'olov_melander', image: 'https://img/o.png' });
    expect(pub.shared.shots).toHaveLength(1);
    expect(JSON.stringify(pub.shared)).not.toContain('olov@secret.se');
    expect(JSON.stringify(pub.shared)).not.toContain('"u1"');

    expect(await listUserShares(db, 'u1')).toHaveLength(1);

    // Revoking immediately blocks public access
    const rev = await revokeShareLink(db, 'u1', created.token, 7000);
    expect(rev.ok).toBe(true);
    expect((await getSharedRound(db, created.token)).ok).toBe(false);
    expect(await listUserShares(db, 'u1')).toHaveLength(0);
  });

  it('shows opt-in live rounds and recent completed rounds only to accepted friends', async () => {
    const db = createTestDb();
    const now = 100_000;
    const u1 = seedTestUser(db, 'u1', 'Olov', 'o@example.com');
    const u2 = seedTestUser(db, 'u2', 'Anna', 'a@example.com');
    const u3 = seedTestUser(db, 'u3', 'Främling', 's@example.com');
    const p1 = await ensureSocialProfile(db, u1, 10);
    await ensureSocialProfile(db, u2, 10);
    await ensureSocialProfile(db, u3, 10);

    // u1 and u2 become friends; u3 does not
    await requestFriendByHandle(db, u2, p1.handle, 20);
    await acceptFriendRequest(db, u1.id, u2.id, 30);

    // u1 has 1 completed shared round + 1 opt-in live round (and u3 has 1 live round)
    await persistDirtyState(db, 'u1', { rounds: [sampleRound(1001, now - 5000)] }, now - 5000);
    const shared = await createShareLink(db, u1, { course: 'angso', roundId: 1001 }, now - 4000);

    const liveSnap = {
      card: { version: 1, id: 2002, begunAt: now - 3000, playingHole: 7, handicap: 14, scores: { 1: { strokes: 4, putts: 2 } } },
      tee: 1,
      shots: [{ course: 'angso', round: 2002, hole: 1, club: 'driver', at: now - 2500, from: [12, 34] }],
    };
    await changeLiveRound(db, 'u1', liveMutation({
      course: 'angso', id: 2002, revision: 0, device: 'device-phone-0000001',
      action: 'save', shareWithFriends: true, snapshot: liveSnap, operation: 'op-token-0000000001',
    }), now - 1000);
    await changeLiveRound(db, 'u3', liveMutation({
      course: 'angso', id: 2002, revision: 0, device: 'device-phone-0000002',
      action: 'save', shareWithFriends: true, snapshot: liveSnap, operation: 'op-token-0000000002',
    }), now - 1000);

    const actU2 = await listFriendsActivity(db, 'u2', now);
    expect(actU2.live).toHaveLength(1);
    expect(actU2.live[0].player.displayName).toBe('Olov');
    expect(actU2.live[0].playingHole).toBe(7);
    expect(actU2.live[0].strokes).toBe(4);
    expect(JSON.stringify(actU2.live[0])).not.toContain('[12,34]'); // raw GPS omitted

    expect(actU2.feed).toHaveLength(1);
    expect(actU2.feed[0].courseName).toBe('Ängsö GK');
    expect(actU2.feed[0].shareToken).toBe(shared.token);

    // Non-friend sees nothing
    const actU3 = await listFriendsActivity(db, 'u3', now);
    expect(actU3.live).toEqual([]);
    expect(actU3.feed).toEqual([]);
  });
});
