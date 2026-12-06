/* Opt-in shareable 3D Relive round links, live friend spectating, and
   recent friend activity feed. Strictly privacy-preserving:
   - Never exposes user email or internal user IDs on public share links.
   - Live friend spectating requires both accepted friendship AND explicit
     share_with_friends = 1 on the active round, and omits raw GPS coordinates.
   - Share links are revocable anytime by the round owner. */
import { ensureSocialProfile } from './account.mjs';

const SLUG_RE = /^[a-z0-9-]{1,64}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{12,64}$/;
const LIVE_WINDOW_MS = 6 * 60 * 60 * 1000;
export const LIVE_CATCHUP_MS = 24 * 60 * 60 * 1000;
const FEED_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

function safeJson(text, fallback = null) {
  if (!text) return fallback;
  try { return JSON.parse(text); } catch { return fallback; }
}

function generateShareToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function publicPlayer(row) {
  const showAvatar = row.show_avatar == null ? true : Boolean(row.show_avatar);
  return {
    displayName: row.display_name || row.user_name || 'Golfare',
    handle: row.handle || null,
    image: showAvatar ? (row.user_image ?? null) : null,
  };
}

export async function createShareLink(db, user, { course, roundId, hole = null } = {}, now = Date.now()) {
  const slug = typeof course === 'string' ? course.trim() : '';
  const id = Number(roundId);
  const holeN = hole == null || hole === '' || Number(hole) === 0 ? 0 : Number(hole);
  if (!SLUG_RE.test(slug) || !Number.isSafeInteger(id) || id <= 0) {
    return { ok: false, status: 400, error: 'Ogiltig runda att dela.' };
  }
  if (!Number.isInteger(holeN) || holeN < 0 || holeN > 36) {
    return { ok: false, status: 400, error: 'Ogiltigt hålnummer.' };
  }

  const owned = await db.prepare(
    'SELECT round_id FROM rounds WHERE user_id = ? AND course_slug = ? AND round_id = ? AND deleted_at IS NULL',
  ).bind(user.id, slug, id).first();
  if (!owned) {
    return { ok: false, status: 404, error: 'Rundan finns inte synkad på ditt konto ännu. Prova att synka och försök igen.' };
  }

  await ensureSocialProfile(db, user, now);

  const existing = await db.prepare(
    `SELECT token, created_at FROM shared_rounds
     WHERE user_id = ? AND course_slug = ? AND round_id = ? AND hole_n = ? AND revoked_at IS NULL
     ORDER BY created_at DESC LIMIT 1`,
  ).bind(user.id, slug, id, holeN).first();
  if (existing) {
    return { ok: true, token: existing.token, course: slug, roundId: id, hole: holeN || null, createdAt: Number(existing.created_at) };
  }

  const token = generateShareToken();
  await db.prepare(
    'INSERT INTO shared_rounds (token, user_id, course_slug, round_id, hole_n, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, NULL)',
  ).bind(token, user.id, slug, id, holeN, now).run();

  return { ok: true, token, course: slug, roundId: id, hole: holeN || null, createdAt: now };
}

export async function revokeShareLink(db, userId, token, now = Date.now()) {
  const t = typeof token === 'string' ? token.trim() : '';
  if (!TOKEN_RE.test(t)) return { ok: false, status: 400, error: 'Ogiltig delningslänk.' };
  const row = await db.prepare(
    'SELECT token FROM shared_rounds WHERE token = ? AND user_id = ? AND revoked_at IS NULL',
  ).bind(t, userId).first();
  if (!row) return { ok: false, status: 404, error: 'Delningslänken hittades inte.' };
  await db.prepare(
    'UPDATE shared_rounds SET revoked_at = ? WHERE token = ? AND user_id = ?',
  ).bind(now, t, userId).run();
  return { ok: true, revoked: true };
}

export async function listUserShares(db, userId) {
  const res = await db.prepare(
    `SELECT s.token, s.course_slug, s.round_id, s.hole_n, s.created_at
     FROM shared_rounds s
     JOIN rounds r ON r.user_id = s.user_id AND r.course_slug = s.course_slug AND r.round_id = s.round_id
     WHERE s.user_id = ? AND s.revoked_at IS NULL AND r.deleted_at IS NULL
     ORDER BY s.created_at DESC`,
  ).bind(userId).all();
  return (res.results || []).map(row => ({
    token: row.token,
    course: row.course_slug,
    roundId: Number(row.round_id),
    hole: Number(row.hole_n) || null,
    createdAt: Number(row.created_at),
  }));
}

export async function getSharedRound(db, token) {
  const t = typeof token === 'string' ? token.trim() : '';
  if (!TOKEN_RE.test(t)) return { ok: false, status: 404, error: 'Delningslänken hittades inte.' };

  const row = await db.prepare(
    `SELECT s.token, s.user_id, s.course_slug, s.round_id, s.hole_n, s.created_at,
            r.record_json,
            u.name AS user_name, u.image AS user_image,
            p.display_name, p.handle, p.show_avatar
     FROM shared_rounds s
     JOIN rounds r ON r.user_id = s.user_id AND r.course_slug = s.course_slug AND r.round_id = s.round_id
     JOIN user u ON u.id = s.user_id
     LEFT JOIN player_profile p ON p.user_id = s.user_id
     WHERE s.token = ? AND s.revoked_at IS NULL AND r.deleted_at IS NULL`,
  ).bind(t).first();

  if (!row) return { ok: false, status: 404, error: 'Den delade rundan finns inte längre.' };
  const record = safeJson(row.record_json, null);
  if (!record) return { ok: false, status: 404, error: 'Den delade rundan kunde inte läsas.' };

  const shotsRes = await db.prepare(
    'SELECT shot_json FROM shots WHERE user_id = ? AND course_slug = ? AND round_id = ? ORDER BY seq ASC',
  ).bind(row.user_id, row.course_slug, row.round_id).all();

  const shots = (shotsRes.results || [])
    .map(s => safeJson(s.shot_json, null))
    .filter(Boolean);

  return {
    ok: true,
    shared: {
      token: row.token,
      course: row.course_slug,
      roundId: Number(row.round_id),
      hole: Number(row.hole_n) || null,
      createdAt: Number(row.created_at),
      player: publicPlayer(row),
      record,
      shots,
    },
  };
}

function summarizeLiveCard(snapshot) {
  const card = snapshot?.card;
  if (!card || typeof card.scores !== 'object') return null;
  const entries = Object.entries(card.scores)
    .map(([hole, s]) => ({
      n: Number(hole),
      strokes: s?.picked ? null : (Number.isInteger(s?.strokes) ? s.strokes : null),
      putts: Number.isInteger(s?.putts) ? s.putts : null,
      picked: Boolean(s?.picked),
    }))
    .filter(h => Number.isInteger(h.n) && (h.strokes !== null || h.picked))
    .sort((a, b) => a.n - b.n);
  const strokes = entries.reduce((sum, h) => sum + (h.strokes ?? 0), 0);
  const shotCount = Array.isArray(snapshot?.shots)
    ? snapshot.shots.filter(s => Array.isArray(s?.from)).length
    : 0;
  return {
    playingHole: Number(card.playingHole) || 1,
    begunAt: Number(card.begunAt) || 0,
    handicap: Number.isFinite(Number(card.handicap)) ? Math.round(Number(card.handicap)) : null,
    tee: Number.isInteger(snapshot.tee) ? snapshot.tee : null,
    holesPlayed: entries.length,
    pickedHoles: entries.filter(h => h.picked).length,
    strokes,
    shotCount,
    scores: entries,
  };
}

export async function getFriendLiveRound(db, viewerId, targetUserId, { course, roundId, since = null } = {}, now = Date.now()) {
  const target = typeof targetUserId === 'string' ? targetUserId.trim() : '';
  const slug = typeof course === 'string' ? course.trim() : '';
  const id = Number(roundId);
  if (!target || target.length > 128 || !SLUG_RE.test(slug) || !Number.isSafeInteger(id) || id <= 0) {
    return { ok: false, status: 400, error: 'Ogiltig liverunda.' };
  }
  const sinceNum = since != null && since !== '' && Number.isSafeInteger(Number(since)) && Number(since) >= 0
    ? Number(since)
    : null;

  const isSelf = viewerId === target;
  if (!isSelf) {
    const [low, high] = viewerId < target ? [viewerId, target] : [target, viewerId];
    const rel = await db.prepare(
      'SELECT status FROM friendships WHERE user_low = ? AND user_high = ?',
    ).bind(low, high).first();
    if (rel?.status !== 'accepted') {
      return { ok: false, status: 403, error: 'Ni måste vara vänner för att följa rundan i 3D.' };
    }
  }

  const row = await db.prepare(
    `SELECT lr.user_id, lr.course, lr.round_id, lr.revision, lr.status, lr.snapshot,
            lr.share_with_friends, lr.updated_at,
            u.name AS user_name, u.image AS user_image,
            p.display_name, p.handle, p.show_avatar
     FROM live_rounds lr
     JOIN user u ON u.id = lr.user_id
     LEFT JOIN player_profile p ON p.user_id = lr.user_id
     WHERE lr.user_id = ? AND lr.course = ? AND lr.round_id = ?`,
  ).bind(target, slug, id).first();

  if (!row || (!isSelf && !row.share_with_friends)) {
    return { ok: false, status: 404, error: 'Liverundan delas inte längre.' };
  }

  const revision = Number(row.revision) || 0;
  const updatedAt = Number(row.updated_at) || 0;
  const player = publicPlayer(row);

  if (row.status !== 'ended') {
    if (updatedAt < now - LIVE_WINDOW_MS || !row.snapshot) {
      return { ok: false, status: 404, error: 'Liverundan är inte längre aktiv.' };
    }
    if (sinceNum !== null && sinceNum === revision) {
      return { ok: true, unchanged: true, status: row.status, revision, updatedAt };
    }
    const snap = safeJson(row.snapshot, null);
    if (!snap?.card) {
      return { ok: false, status: 404, error: 'Liverundan kunde inte läsas.' };
    }
    return {
      ok: true,
      unchanged: false,
      status: row.status,
      revision,
      updatedAt,
      player,
      course: slug,
      roundId: id,
      tee: Number.isInteger(snap.tee) ? snap.tee : null,
      card: snap.card,
      shots: Array.isArray(snap.shots) ? snap.shots : [],
    };
  }

  // Ended live-shared round: serve the finished synced round for up to 24 hours.
  const finished = await db.prepare(
    `SELECT record_json, ended_at, updated_at
     FROM rounds
     WHERE user_id = ? AND course_slug = ? AND round_id = ? AND deleted_at IS NULL`,
  ).bind(target, slug, id).first();

  if (!finished) {
    // Brief gap between live_rounds 'end' (~650 ms) and /api/sync (~1–2 s).
    if (updatedAt >= now - 5 * 60 * 1000) {
      return { ok: true, unchanged: true, status: 'ending', revision, updatedAt };
    }
    return { ok: false, status: 404, error: 'Rundan är avslutad och finns inte längre som liverunda.' };
  }

  const finishedAt = Number(finished.ended_at) || Number(finished.updated_at) || updatedAt;
  if (!isSelf && finishedAt < now - LIVE_CATCHUP_MS) {
    return { ok: false, status: 404, error: '3D-reprisen för rundan har gått ut (visas i 24 timmar efter avslutad runda).' };
  }

  const record = safeJson(finished.record_json, null);
  if (!record) {
    return { ok: false, status: 404, error: 'Den avslutade rundan kunde inte läsas.' };
  }

  const shotsRes = await db.prepare(
    'SELECT shot_json FROM shots WHERE user_id = ? AND course_slug = ? AND round_id = ? ORDER BY seq ASC',
  ).bind(target, slug, id).all();
  const shots = (shotsRes.results || [])
    .map(s => safeJson(s.shot_json, null))
    .filter(Boolean);

  return {
    ok: true,
    unchanged: false,
    status: 'ended',
    revision,
    updatedAt: finishedAt,
    expiresAt: finishedAt + LIVE_CATCHUP_MS,
    player,
    course: slug,
    roundId: id,
    record,
    shots,
  };
}

export async function listFriendsActivity(db, viewerId, now = Date.now()) {
  const liveCutoff = now - LIVE_WINDOW_MS;
  const catchupCutoff = now - LIVE_CATCHUP_MS;
  const feedCutoff = now - FEED_WINDOW_MS;

  const [liveRes, feedRes] = await db.batch([
    db.prepare(
      `SELECT lr.user_id, lr.course, lr.round_id, lr.snapshot, lr.updated_at,
              u.name AS user_name, u.image AS user_image,
              p.display_name, p.handle, p.show_avatar
       FROM friendships f
       JOIN live_rounds lr
         ON lr.user_id = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
       JOIN user u ON u.id = lr.user_id
       LEFT JOIN player_profile p ON p.user_id = lr.user_id
       WHERE (f.user_low = ? OR f.user_high = ?)
         AND f.status = 'accepted'
         AND lr.status != 'ended'
         AND lr.share_with_friends = 1
         AND lr.updated_at >= ?
         AND lr.snapshot IS NOT NULL
       ORDER BY lr.updated_at DESC
       LIMIT 20`,
    ).bind(viewerId, viewerId, viewerId, liveCutoff),
    db.prepare(
      `SELECT r.user_id, r.course_slug, r.course_name, r.round_id, r.played_date, r.ended_at,
              r.tee, r.handicap, r.hole_count, r.holes_played, r.holes_scored, r.picked_holes,
              r.par_played, r.strokes, r.to_par, r.points, r.putts,
              r.fairways_hit, r.fairways_tried, r.greens_hit, r.greens_tried,
              u.name AS user_name, u.image AS user_image,
              p.display_name, p.handle, p.show_avatar,
              (SELECT s.token FROM shared_rounds s
                 WHERE s.user_id = r.user_id AND s.course_slug = r.course_slug
                   AND s.round_id = r.round_id AND s.hole_n = 0 AND s.revoked_at IS NULL
                 ORDER BY s.created_at DESC LIMIT 1) AS share_token,
              (SELECT 1 FROM live_rounds lr
                 WHERE lr.user_id = r.user_id AND lr.course = r.course_slug
                   AND lr.round_id = r.round_id AND lr.share_with_friends = 1
                   AND COALESCE(r.ended_at, r.updated_at) >= ?
                   AND EXISTS (SELECT 1 FROM shots sh
                                 WHERE sh.user_id = r.user_id
                                   AND sh.course_slug = r.course_slug
                                   AND sh.round_id = r.round_id)
                 LIMIT 1) AS live_replay
       FROM friendships f
       JOIN rounds r
         ON r.user_id = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
       JOIN user u ON u.id = r.user_id
       LEFT JOIN player_profile p ON p.user_id = r.user_id
       WHERE (f.user_low = ? OR f.user_high = ?)
         AND f.status = 'accepted'
         AND r.deleted_at IS NULL
         AND r.holes_played > 0
         AND COALESCE(r.ended_at, r.updated_at) >= ?
       ORDER BY COALESCE(r.ended_at, r.updated_at) DESC
       LIMIT 15`,
    ).bind(catchupCutoff, viewerId, viewerId, viewerId, feedCutoff),
  ]);

  const live = [];
  for (const row of liveRes.results || []) {
    const snap = safeJson(row.snapshot, null);
    const summary = summarizeLiveCard(snap);
    if (!summary) continue;
    live.push({
      player: { userId: row.user_id, ...publicPlayer(row) },
      course: row.course,
      roundId: Number(row.round_id),
      updatedAt: Number(row.updated_at),
      ...summary,
    });
  }

  const feed = (feedRes.results || []).map(row => ({
    player: { userId: row.user_id, ...publicPlayer(row) },
    course: row.course_slug,
    courseName: row.course_name || row.course_slug,
    roundId: Number(row.round_id),
    date: row.played_date,
    endedAt: Number(row.ended_at) || 0,
    tee: row.tee || null,
    handicap: row.handicap == null ? null : Number(row.handicap),
    holeCount: Number(row.hole_count) || 18,
    holesPlayed: Number(row.holes_played) || 0,
    holesScored: Number(row.holes_scored) || 0,
    pickedHoles: Number(row.picked_holes) || 0,
    parPlayed: Number(row.par_played) || 0,
    strokes: Number(row.strokes) || 0,
    toPar: Number(row.to_par) || 0,
    points: row.points == null ? null : Number(row.points),
    putts: Number(row.putts) || 0,
    fairwaysHit: Number(row.fairways_hit) || 0,
    fairwaysTried: Number(row.fairways_tried) || 0,
    greensHit: Number(row.greens_hit) || 0,
    greensTried: Number(row.greens_tried) || 0,
    shareToken: row.share_token || null,
    liveReplay: Boolean(row.live_replay),
  }));

  return { live, feed };
}
