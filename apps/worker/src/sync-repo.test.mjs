import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadUserState, persistDirtyState } from './sync-repo.mjs';

function fixture() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../migrations/0001_initial.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0002_active_rounds.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0003_social_and_course_stats.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0004_hcp_and_sharing.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0005_favorite_clubs.sql', import.meta.url), 'utf8'));
  sql.exec("INSERT INTO user (id,name,email,created_at,updated_at) VALUES ('u','Golfer','u@example.com',1,1)");
  return {
    sql, sizes: [],
    prepare(query) { return { bind(...args) { return { query, args }; } }; },
    batch(statements) {
      this.sizes.push(statements.length);
      sql.exec('BEGIN');
      try {
        const result = statements.map(({ query, args }) => ({ results: sql.prepare(query).all(...args) }));
        sql.exec('COMMIT');
        return result;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
}

const profile = (hcp, hpRevision, bagRevision, hcpProfile = null, hcpProfileUpdatedAt = 0, favoriteClubs = null, favoriteClubsUpdatedAt = 0) => ({
  handicap: hcp, handicapUpdatedAt: hpRevision, hcpProfile, hcpProfileUpdatedAt,
  bag: { clubs: [{ id: 'iron', carry: bagRevision }] }, bagUpdatedAt: bagRevision,
  favoriteClubs, favoriteClubsUpdatedAt,
});
const set = (updatedAt, count, id = 8) => ({
  course: 'visby', roundId: id, updatedAt, deletedAt: null,
  shots: Array.from({ length: count }, (_, i) => ({ hole: 1, club: 'iron', at: updatedAt + i, outcome: 'played', from: [0, 0], to: [0, i] })),
});
const round = updatedAt => ({ course: 'visby', id: 8, updatedAt, deletedAt: null, record: { holes: [], date: String(updatedAt) } });

describe('D1 concurrent sync writes', () => {
  it('checks independent revisions when requests computed against the same read arrive out of order', async () => {
    const db = fixture();
    await persistDirtyState(db, 'u', { profile: profile(11, 30, 1), rounds: [round(30)], shotSets: [set(30, 2)] });
    await persistDirtyState(db, 'u', { profile: profile(14, 10, 35), rounds: [round(10)], shotSets: [set(10, 12), set(30, 11)] });
    const data = await loadUserState(db, 'u');
    expect(data.profile).toEqual(profile(11, 30, 35));
    expect(data.rounds).toEqual([round(30)]);
    expect(data.shotSets).toEqual([set(30, 2)]);
  });

  it('commits a 400-shot replacement with its revision or rolls it back as a unit', async () => {
    const db = fixture();
    const old = set(10, 100);
    await persistDirtyState(db, 'u', { shotSets: [old] });
    const next = set(20, 400);
    db.sql.exec("CREATE TRIGGER interrupt BEFORE UPDATE ON round_shot_sets BEGIN SELECT RAISE(ABORT, 'interrupted'); END");
    await expect(persistDirtyState(db, 'u', { shotSets: [next] })).rejects.toThrow('interrupted');
    expect((await loadUserState(db, 'u')).shotSets).toEqual([old]);
    db.sql.exec('DROP TRIGGER interrupt');
    await persistDirtyState(db, 'u', { shotSets: [next] });
    expect((await loadUserState(db, 'u')).shotSets).toEqual([next]);
    expect(db.sizes).toEqual([3, 3, 4, 3, 4]);
  });

  it('keeps the round tombstone and all its shots in the same D1 batch, including a tied live revision', async () => {
    const db = fixture();
    await persistDirtyState(db, 'u', { rounds: [round(4)], shotSets: [set(10, 2)] });
    const tomb = { course: 'visby', roundId: 8, updatedAt: 10, deletedAt: 10, shots: [] };
    const deleted = { course: 'visby', id: 8, updatedAt: 10, deletedAt: 10, record: null };
    await persistDirtyState(db, 'u', { rounds: [deleted], shotSets: [tomb] });
    await persistDirtyState(db, 'u', { rounds: [round(9)], shotSets: [set(10, 2)] });
    expect(await loadUserState(db, 'u')).toMatchObject({ rounds: [deleted], shotSets: [tomb] });
    expect(db.sql.prepare('SELECT count(*) AS count FROM shots').get().count).toBe(0);
  });

  it('populates round_holes and qualification counts, and wipes summary columns & round_holes on tombstone', async () => {
    const db = fixture();
    const record = {
      id: 9,
      course: 'visby',
      courseName: 'Visby GK',
      date: '2026-08-01',
      holeCount: 18,
      pars: [4, 3, 5],
      holes: [
        { n: 1, par: 4, strokes: 4, putts: 2, fairway: 'hit', picked: false },
        { n: 2, par: 3, strokes: 4, putts: 2, fairway: null, picked: false },
        { n: 3, par: 5, strokes: null, putts: null, fairway: 'right', picked: true },
      ],
      totals: { played: 3, strokes: 8, par: 7, toPar: 1, putts: 4, points: 4, fairways: 1, fairwaysTried: 1, greens: 1, greensTried: 2 },
    };
    await persistDirtyState(db, 'u', { rounds: [{ course: 'visby', id: 9, updatedAt: 50, deletedAt: null, record }] });

    const rRow = db.sql.prepare('SELECT holes_played, holes_scored, picked_holes, par_played, strokes, to_par FROM rounds WHERE round_id = 9').get();
    expect(rRow).toEqual({ holes_played: 3, holes_scored: 2, picked_holes: 1, par_played: 7, strokes: 8, to_par: 1 });
    const hRows = db.sql.prepare('SELECT hole_n, par, strokes, putts, fairway, picked, gir FROM round_holes WHERE round_id = 9 ORDER BY hole_n').all();
    expect(hRows).toEqual([
      { hole_n: 1, par: 4, strokes: 4, putts: 2, fairway: 'hit', picked: 0, gir: 1 },
      { hole_n: 2, par: 3, strokes: 4, putts: 2, fairway: null, picked: 0, gir: 0 },
      { hole_n: 3, par: 5, strokes: null, putts: null, fairway: 'right', picked: 1, gir: null },
    ]);

    // Stale update must not overwrite round_holes.
    await persistDirtyState(db, 'u', { rounds: [{ course: 'visby', id: 9, updatedAt: 40, deletedAt: null, record: { ...record, holes: [] } }] });
    expect(db.sql.prepare('SELECT count(*) AS c FROM round_holes WHERE round_id = 9').get().c).toBe(3);

    // Tombstone clears stale summary columns and removes round_holes.
    await persistDirtyState(db, 'u', { rounds: [{ course: 'visby', id: 9, updatedAt: 60, deletedAt: 60, record: null }] });
    const tombRow = db.sql.prepare('SELECT course_name, strokes, to_par, holes_scored, picked_holes, deleted_at FROM rounds WHERE round_id = 9').get();
    expect(tombRow).toEqual({ course_name: '', strokes: 0, to_par: 0, holes_scored: 0, picked_holes: 0, deleted_at: 60 });
    expect(db.sql.prepare('SELECT count(*) AS c FROM round_holes WHERE round_id = 9').get().c).toBe(0);
  });

  it('persists and reloads favoriteClubs without clobbering newer revisions', async () => {
    const db = fixture();
    await persistDirtyState(db, 'u', {
      profile: {
        handicap: null, handicapUpdatedAt: 0,
        hcpProfile: null, hcpProfileUpdatedAt: 0,
        bag: null, bagUpdatedAt: 0,
        favoriteClubs: ['angso', 'bro-hof'], favoriteClubsUpdatedAt: 250,
      },
    }, 250);
    expect((await loadUserState(db, 'u')).profile).toMatchObject({
      favoriteClubs: ['angso', 'bro-hof'],
      favoriteClubsUpdatedAt: 250,
    });
    // Older revision is ignored
    await persistDirtyState(db, 'u', {
      profile: {
        handicap: null, handicapUpdatedAt: 0,
        hcpProfile: null, hcpProfileUpdatedAt: 0,
        bag: null, bagUpdatedAt: 0,
        favoriteClubs: ['visby'], favoriteClubsUpdatedAt: 100,
      },
    }, 300);
    expect((await loadUserState(db, 'u')).profile.favoriteClubs).toEqual(['angso', 'bro-hof']);
  });
});
