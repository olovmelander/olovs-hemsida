import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  deleteAccount,
  deriveHandleBase,
  ensureSocialProfile,
  normalizeDisplayName,
  normalizeHandle,
  rotateInviteCode,
  updateSocialProfile,
} from './account.mjs';
import { persistDirtyState } from './sync-repo.mjs';
import { createTestDb, seedTestUser as addUser } from './test-db.mjs';

describe('social profile & self-service account deletion', () => {
  it('normalizes display names and handles safely', () => {
    expect(normalizeDisplayName('  Åsa   Lindqvist  ')).toBe('Åsa Lindqvist');
    expect(normalizeDisplayName('   ')).toBeNull();
    expect(deriveHandleBase('Åsa Östberg')).toBe('asa_ostberg');
    expect(deriveHandleBase('admin')).toBe('golfare');
    expect(normalizeHandle('@Olov_1')).toEqual({ ok: true, handle: 'olov_1' });
    expect(normalizeHandle('ab').ok).toBe(false);
    expect(normalizeHandle('admin').ok).toBe(false);
    expect(normalizeHandle('bad-char').ok).toBe(false);
  });

  it('seeds unique handles & invite codes with public leaderboards OFF by default', async () => {
    const db = createTestDb();
    const u1 = addUser(db, 'u1', 'Åsa Östberg', 'asa1@example.com', 'https://img/u1.png');
    const u2 = addUser(db, 'u2', 'Åsa Östberg', 'asa2@example.com');

    const p1 = await ensureSocialProfile(db, u1, 100);
    const p2 = await ensureSocialProfile(db, u2, 200);

    expect(p1).toMatchObject({
      displayName: 'Åsa Östberg',
      handle: 'asa_ostberg',
      publicLeaderboards: false,
      showAvatar: true,
      contributeCourseStats: true,
      image: 'https://img/u1.png',
    });
    expect(p1.inviteCode).toMatch(/^[A-Z2-9]{10}$/);
    expect(p2.handle).toMatch(/^asa_ostberg_\d{4}$/);
    expect(p2.inviteCode).not.toBe(p1.inviteCode);
  });

  it('updates display name, handle, privacy flags, and rejects duplicate handles', async () => {
    const db = createTestDb();
    const u1 = addUser(db, 'u1', 'Olov', 'o@example.com', 'https://img/o.png');
    const u2 = addUser(db, 'u2', 'Kalle', 'k@example.com');
    await ensureSocialProfile(db, u1, 100);
    await ensureSocialProfile(db, u2, 100);

    const res = await updateSocialProfile(db, u1, {
      displayName: 'Olov M',
      handle: '@Olov_Golf',
      publicLeaderboards: true,
      showAvatar: false,
      contributeCourseStats: false,
    }, 200);
    expect(res.ok).toBe(true);
    expect(res.profile).toMatchObject({
      displayName: 'Olov M',
      handle: 'olov_golf',
      publicLeaderboards: true,
      showAvatar: false,
      image: null,
      contributeCourseStats: false,
    });

    const dup = await updateSocialProfile(db, u2, { handle: 'olov_golf' }, 300);
    expect(dup).toMatchObject({ ok: false, status: 409 });

    const before = res.profile.inviteCode;
    const rotated = await rotateInviteCode(db, u1, 400);
    expect(rotated.ok).toBe(true);
    expect(rotated.inviteCode).not.toBe(before);
  });

  it('backfills existing pre-0003 rounds into round_holes and qualification columns', () => {
    const sql = new DatabaseSync(':memory:');
    sql.exec(readFileSync(new URL('../migrations/0001_initial.sql', import.meta.url), 'utf8'));
    sql.exec(readFileSync(new URL('../migrations/0002_active_rounds.sql', import.meta.url), 'utf8'));
    sql.exec("INSERT INTO user (id,name,email,created_at,updated_at) VALUES ('u1','Olov','o@example.com',1,1)");
    const record = JSON.stringify({
      id: 7, course: 'visby', courseName: 'Visby', date: '2026-07-01', holeCount: 18,
      pars: [4, 3],
      holes: [
        { n: 1, par: 4, strokes: 4, putts: 2, fairway: 'hit', picked: false },
        { n: 2, par: 3, strokes: null, putts: null, fairway: null, picked: true },
      ],
      totals: { played: 2, strokes: 4, par: 4, toPar: 0, putts: 2 },
    });
    sql.prepare(
      `INSERT INTO rounds (user_id, course_slug, round_id, course_name, played_date, hole_count, holes_played, strokes, to_par, record_json, updated_at)
       VALUES ('u1', 'visby', 7, 'Visby', '2026-07-01', 18, 2, 4, 0, ?, 10)`,
    ).run(record);
    sql.prepare(
      `INSERT INTO rounds (user_id, course_slug, round_id, course_name, played_date, hole_count, holes_played, strokes, to_par, record_json, updated_at, deleted_at)
       VALUES ('u1', 'visby', 8, 'Stale', '2026-07-02', 18, 18, 72, 0, '{}', 10, 10)`,
    ).run();

    sql.exec(readFileSync(new URL('../migrations/0003_social_and_course_stats.sql', import.meta.url), 'utf8'));

    expect(sql.prepare('SELECT holes_scored, picked_holes, par_played FROM rounds WHERE round_id = 7').get())
      .toEqual({ holes_scored: 1, picked_holes: 1, par_played: 4 });
    expect(sql.prepare('SELECT course_name, strokes, holes_played FROM rounds WHERE round_id = 8').get())
      .toEqual({ course_name: '', strokes: 0, holes_played: 0 });
    expect(sql.prepare('SELECT hole_n, par, strokes, picked, gir FROM round_holes WHERE round_id = 7 ORDER BY hole_n').all())
      .toEqual([
        { hole_n: 1, par: 4, strokes: 4, picked: 0, gir: 1 },
        { hole_n: 2, par: 3, strokes: null, picked: 1, gir: null },
      ]);
  });

  it('permanently deletes every row owned by the user across all tables without affecting other users', async () => {
    const db = createTestDb();
    const u1 = addUser(db, 'u1', 'Olov', 'o@example.com');
    const u2 = addUser(db, 'u2', 'Sara', 's@example.com');
    await ensureSocialProfile(db, u1, 10);
    await ensureSocialProfile(db, u2, 10);

    db.sql.prepare("INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES ('s1', 999999, 't1', 1, 1, 'u1')").run();
    db.sql.prepare("INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at) VALUES ('a1', 'g1', 'google', 'u1', 1, 1)").run();
    db.sql.prepare("INSERT INTO verification (id, identifier, value, expires_at) VALUES ('v1', 'o@example.com', 'tok', 999)").run();
    db.sql.prepare("INSERT INTO live_rounds (user_id, course, round_id, writer, revision, status, snapshot, updated_at, last_operation) VALUES ('u1', 'visby', 1, 'dev', 1, 'recording', '{}', 1, 'op1')").run();
    db.sql.prepare("INSERT INTO friendships (user_low, user_high, requester_id, status, created_at, updated_at, accepted_at) VALUES ('u1', 'u2', 'u1', 'accepted', 1, 1, 1)").run();

    const round = {
      course: 'visby', id: 1, updatedAt: 20, deletedAt: null,
      record: { id: 1, course: 'visby', courseName: 'Visby', date: '2026-07-01', holeCount: 18, holes: [{ n: 1, par: 4, strokes: 4, putts: 2 }], totals: { played: 1, strokes: 4, par: 4, toPar: 0, putts: 2 } },
    };
    const shotSet = { course: 'visby', roundId: 1, updatedAt: 20, deletedAt: null, shots: [{ hole: 1, club: 'driver', at: 20, from: [0, 0], to: [200, 0], outcome: 'played', penalty: 0 }] };
    await persistDirtyState(db, 'u1', { rounds: [round], shotSets: [shotSet] }, 20);
    await persistDirtyState(db, 'u2', { rounds: [round], shotSets: [shotSet] }, 20);

    await deleteAccount(db, 'u1', 'o@example.com');

    for (const table of ['user', 'session', 'account', 'player_profile', 'rounds', 'round_holes', 'round_shot_sets', 'shots', 'live_rounds']) {
      const col = table === 'user' ? 'id' : 'user_id';
      expect(db.sql.prepare(`SELECT count(*) AS c FROM ${table} WHERE ${col} = 'u1'`).get().c).toBe(0);
    }
    expect(db.sql.prepare("SELECT count(*) AS c FROM friendships WHERE user_low = 'u1' OR user_high = 'u1'").get().c).toBe(0);
    expect(db.sql.prepare("SELECT count(*) AS c FROM verification WHERE identifier = 'o@example.com'").get().c).toBe(0);

    // Other user remains completely intact.
    expect(db.sql.prepare("SELECT count(*) AS c FROM user WHERE id = 'u2'").get().c).toBe(1);
    expect(db.sql.prepare("SELECT count(*) AS c FROM rounds WHERE user_id = 'u2'").get().c).toBe(1);
    expect(db.sql.prepare("SELECT count(*) AS c FROM round_holes WHERE user_id = 'u2'").get().c).toBe(1);
    expect(db.sql.prepare("SELECT count(*) AS c FROM shots WHERE user_id = 'u2'").get().c).toBe(1);
  });
});
