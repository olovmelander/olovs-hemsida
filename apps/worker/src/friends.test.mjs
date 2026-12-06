import { describe, expect, it } from 'vitest';
import { createTestDb } from './test-db.mjs';
import { ensureSocialProfile, rotateInviteCode } from './account.mjs';
import {
  acceptFriendRequest,
  acceptInviteCode,
  areAcceptedFriends,
  blockPlayer,
  declineOrRemoveFriend,
  listFriends,
  previewInviteCode,
  requestFriendByHandle,
  searchPlayersByHandle,
  unblockPlayer,
} from './friends.mjs';

function seedUser(db, id, name) {
  const email = `${id}@example.com`;
  db.sql.prepare(
    'INSERT INTO user (id, name, email, image, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1)',
  ).run(id, name, email, `https://img/${id}.png`);
  return { id, name, email, image: `https://img/${id}.png` };
}

describe('friends system', () => {
  it('supports handle search, pending requests, accept/decline, and mutual auto-accept without exposing emails', async () => {
    const db = createTestDb();
    const alice = seedUser(db, 'u_alice', 'Alice Andersson');
    const bob = seedUser(db, 'u_bob', 'Bob Berg');
    const carl = seedUser(db, 'u_carl', 'Carl Ek');
    const pAlice = await ensureSocialProfile(db, alice, 10);
    const pBob = await ensureSocialProfile(db, bob, 10);
    const pCarl = await ensureSocialProfile(db, carl, 10);

    // Search requires >= 3 chars and never leaks email.
    expect(await searchPlayersByHandle(db, alice.id, 'bo')).toEqual([]);
    const hits = await searchPlayersByHandle(db, alice.id, 'bob');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ userId: bob.id, handle: pBob.handle, relation: 'none' });
    expect(hits[0].email).toBeUndefined();

    // Alice requests Bob; Bob accepts.
    const req1 = await requestFriendByHandle(db, alice, pBob.handle, 20);
    expect(req1).toMatchObject({ ok: true, status: 'pending' });
    expect((await listFriends(db, bob, 25)).incoming).toHaveLength(1);
    expect((await acceptFriendRequest(db, alice.id, bob.id, 30)).ok).toBe(false); // requester cannot self-accept
    expect(await acceptFriendRequest(db, bob.id, alice.id, 30)).toEqual({ ok: true, status: 'accepted' });
    expect(await areAcceptedFriends(db, alice.id, bob.id)).toBe(true);

    // Mutual requests between Alice and Carl auto-accept immediately.
    expect(await requestFriendByHandle(db, alice, pCarl.handle, 40)).toMatchObject({ ok: true, status: 'pending' });
    expect(await requestFriendByHandle(db, carl, pAlice.handle, 50)).toMatchObject({ ok: true, status: 'accepted', autoAccepted: true });
    expect(await areAcceptedFriends(db, alice.id, carl.id)).toBe(true);

    // Unfriend removes relationship cleanly.
    await declineOrRemoveFriend(db, alice.id, carl.id);
    expect(await areAcceptedFriends(db, alice.id, carl.id)).toBe(false);
  });

  it('connects immediately via invite link and respects invite rotation', async () => {
    const db = createTestDb();
    const alice = seedUser(db, 'u_alice', 'Alice');
    const bob = seedUser(db, 'u_bob', 'Bob');
    const pAlice = await ensureSocialProfile(db, alice, 10);
    await ensureSocialProfile(db, bob, 10);

    const preview = await previewInviteCode(db, pAlice.inviteCode, bob.id);
    expect(preview).toMatchObject({ ok: true, relation: 'none', inviter: { userId: alice.id, handle: pAlice.handle } });

    const rotated = await rotateInviteCode(db, alice, 20);
    expect((await previewInviteCode(db, pAlice.inviteCode, bob.id)).ok).toBe(false);

    const connected = await acceptInviteCode(db, bob, rotated.inviteCode, 30);
    expect(connected).toMatchObject({ ok: true, status: 'accepted' });
    expect(await areAcceptedFriends(db, alice.id, bob.id)).toBe(true);
  });

  it('enforces blocking across search, requests, invites, and prevents the blocked user from unblocking', async () => {
    const db = createTestDb();
    const alice = seedUser(db, 'u_alice', 'Alice');
    const bob = seedUser(db, 'u_bob', 'Bob');
    const pAlice = await ensureSocialProfile(db, alice, 10);
    const pBob = await ensureSocialProfile(db, bob, 10);

    await acceptInviteCode(db, bob, pAlice.inviteCode, 20);
    expect(await areAcceptedFriends(db, alice.id, bob.id)).toBe(true);

    await blockPlayer(db, alice.id, bob.id, 30);
    expect(await areAcceptedFriends(db, alice.id, bob.id)).toBe(false);
    expect(await searchPlayersByHandle(db, bob.id, pAlice.handle)).toEqual([]);
    expect((await requestFriendByHandle(db, bob, pAlice.handle, 40)).ok).toBe(false);
    expect((await previewInviteCode(db, pAlice.inviteCode, bob.id)).ok).toBe(false);
    expect((await acceptInviteCode(db, bob, pAlice.inviteCode, 40)).ok).toBe(false);

    // Bob cannot unblock Alice's block, and Bob does not see Alice in Bob's blocked list.
    expect((await listFriends(db, bob, 50)).blocked).toEqual([]);
    await unblockPlayer(db, bob.id, alice.id);
    expect((await requestFriendByHandle(db, bob, pAlice.handle, 60)).ok).toBe(false);

    // Alice unblocks Bob -> Bob can search & request again.
    expect((await listFriends(db, alice, 65)).blocked).toHaveLength(1);
    await unblockPlayer(db, alice.id, bob.id);
    expect(await searchPlayersByHandle(db, bob.id, pAlice.handle)).toHaveLength(1);
    expect((await requestFriendByHandle(db, bob, pAlice.handle, 70)).ok).toBe(true);
    expect(pBob.handle).toBeTruthy();
  });
});
