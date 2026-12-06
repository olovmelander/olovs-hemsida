/* Symmetric friendships, @handle search, shareable invite links, and blocking.
   Never exposes user emails. Canonical ordering (user_low < user_high) prevents
   duplicate or contradictory relationship rows. */
import { HANDLE_RE, INVITE_CODE_RE, ensureSocialProfile } from './account.mjs';

export function pairOf(a, b) {
  return a < b ? [a, b] : [b, a];
}

function formatPlayer(row) {
  const showAvatar = row.show_avatar !== 0;
  return {
    userId: row.user_id,
    displayName: row.display_name || row.user_name || 'Golfare',
    handle: row.handle ?? null,
    image: showAvatar ? (row.user_image ?? null) : null,
    handicap: row.handicap ?? null,
    ...(row.rounds_count !== undefined ? { roundsCount: Number(row.rounds_count) || 0 } : {}),
  };
}

export async function listFriends(db, user, now = Date.now()) {
  const me = await ensureSocialProfile(db, user, now);
  const rows = await db.prepare(`
    SELECT
      f.user_low,
      f.user_high,
      f.requester_id,
      f.status,
      f.created_at,
      f.accepted_at,
      u.id AS user_id,
      u.name AS user_name,
      u.image AS user_image,
      p.display_name,
      p.handle,
      p.show_avatar,
      p.handicap,
      (SELECT COUNT(*) FROM rounds r WHERE r.user_id = u.id AND r.deleted_at IS NULL) AS rounds_count
    FROM friendships f
    JOIN user u ON u.id = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
    LEFT JOIN player_profile p ON p.user_id = u.id
    WHERE f.user_low = ? OR f.user_high = ?
    ORDER BY f.updated_at DESC
  `).bind(user.id, user.id, user.id).all();

  const friends = [];
  const incoming = [];
  const outgoing = [];
  const blocked = [];

  for (const row of rows.results || []) {
    const player = formatPlayer(row);
    if (row.status === 'accepted') {
      friends.push({ ...player, acceptedAt: row.accepted_at ?? row.created_at });
    } else if (row.status === 'pending') {
      if (row.requester_id === user.id) outgoing.push({ ...player, requestedAt: row.created_at });
      else incoming.push({ ...player, requestedAt: row.created_at });
    } else if (row.status === 'blocked' && row.requester_id === user.id) {
      blocked.push({ ...player, blockedAt: row.created_at });
    }
  }

  friends.sort((a, b) => a.displayName.localeCompare(b.displayName, 'sv'));
  return { me, friends, incoming, outgoing, blocked };
}

export async function searchPlayersByHandle(db, userId, rawQuery) {
  const clean = String(rawQuery || '').trim().replace(/^@+/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (clean.length < 3) return [];
  const rows = await db.prepare(`
    SELECT
      u.id AS user_id,
      u.name AS user_name,
      u.image AS user_image,
      p.display_name,
      p.handle,
      p.show_avatar,
      p.handicap,
      f.status AS rel_status,
      f.requester_id AS rel_requester
    FROM player_profile p
    JOIN user u ON u.id = p.user_id
    LEFT JOIN friendships f
      ON f.user_low = CASE WHEN ? < u.id THEN ? ELSE u.id END
     AND f.user_high = CASE WHEN ? < u.id THEN u.id ELSE ? END
    WHERE p.handle LIKE ? || '%'
      AND u.id != ?
      AND (f.status IS NULL OR f.status != 'blocked')
    ORDER BY (p.handle = ?) DESC, p.handle ASC
    LIMIT 10
  `).bind(userId, userId, userId, userId, clean, userId, clean).all();

  return (rows.results || []).map(row => {
    let relation = 'none';
    if (row.rel_status === 'accepted') relation = 'accepted';
    else if (row.rel_status === 'pending') relation = row.rel_requester === userId ? 'pending_out' : 'pending_in';
    return { ...formatPlayer(row), relation };
  });
}

export async function requestFriendByHandle(db, user, rawHandle, now = Date.now()) {
  await ensureSocialProfile(db, user, now);
  const clean = String(rawHandle || '').trim().replace(/^@+/, '').toLowerCase();
  if (!HANDLE_RE.test(clean)) {
    return { ok: false, status: 400, error: 'Ange ett giltigt @användarnamn (3–20 tecken).' };
  }
  const target = await db.prepare(`
    SELECT u.id AS user_id, u.name AS user_name, u.image AS user_image,
           p.display_name, p.handle, p.show_avatar, p.handicap
    FROM player_profile p
    JOIN user u ON u.id = p.user_id
    WHERE p.handle = ?
  `).bind(clean).first();
  if (!target) return { ok: false, status: 404, error: 'Ingen spelare hittades med det användarnamnet.' };
  if (target.user_id === user.id) return { ok: false, status: 400, error: 'Du kan inte lägga till dig själv som vän.' };

  const [low, high] = pairOf(user.id, target.user_id);
  const existing = await db.prepare(
    'SELECT requester_id, status FROM friendships WHERE user_low = ? AND user_high = ?',
  ).bind(low, high).first();

  if (existing?.status === 'blocked') {
    return { ok: false, status: 403, error: 'Kunde inte skicka vänförfrågan.' };
  }
  if (existing?.status === 'accepted') {
    return { ok: true, status: 'accepted', alreadyFriends: true, player: formatPlayer(target) };
  }
  if (existing?.status === 'pending') {
    if (existing.requester_id === user.id) {
      return { ok: true, status: 'pending', alreadyPending: true, player: formatPlayer(target) };
    }
    // Mutual request: auto-accept immediately.
    await db.prepare(
      "UPDATE friendships SET status = 'accepted', accepted_at = ?, updated_at = ? WHERE user_low = ? AND user_high = ?",
    ).bind(now, now, low, high).run();
    return { ok: true, status: 'accepted', autoAccepted: true, player: formatPlayer(target) };
  }

  await db.prepare(`
    INSERT INTO friendships (user_low, user_high, requester_id, status, created_at, updated_at, accepted_at)
    VALUES (?, ?, ?, 'pending', ?, ?, NULL)
  `).bind(low, high, user.id, now, now).run();
  return { ok: true, status: 'pending', player: formatPlayer(target) };
}

export async function previewInviteCode(db, rawCode, viewerId = null) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!INVITE_CODE_RE.test(code)) {
    return { ok: false, status: 404, error: 'Inbjudningslänken är ogiltig eller har upphört.' };
  }
  const owner = await db.prepare(`
    SELECT u.id AS user_id, u.name AS user_name, u.image AS user_image,
           p.display_name, p.handle, p.show_avatar, p.handicap
    FROM player_profile p
    JOIN user u ON u.id = p.user_id
    WHERE p.invite_code = ?
  `).bind(code).first();
  if (!owner) return { ok: false, status: 404, error: 'Inbjudningslänken är ogiltig eller har upphört.' };

  let relation = 'none';
  if (viewerId) {
    if (viewerId === owner.user_id) {
      relation = 'self';
    } else {
      const [low, high] = pairOf(viewerId, owner.user_id);
      const existing = await db.prepare(
        'SELECT status, requester_id FROM friendships WHERE user_low = ? AND user_high = ?',
      ).bind(low, high).first();
      if (existing?.status === 'blocked') {
        return { ok: false, status: 404, error: 'Inbjudningslänken är ogiltig eller har upphört.' };
      }
      if (existing?.status === 'accepted') relation = 'accepted';
      else if (existing?.status === 'pending') relation = existing.requester_id === viewerId ? 'pending_out' : 'pending_in';
    }
  }
  return { ok: true, inviter: formatPlayer(owner), relation };
}

export async function acceptInviteCode(db, user, rawCode, now = Date.now()) {
  await ensureSocialProfile(db, user, now);
  const code = String(rawCode || '').trim().toUpperCase();
  if (!INVITE_CODE_RE.test(code)) {
    return { ok: false, status: 404, error: 'Inbjudningslänken är ogiltig eller har upphört.' };
  }
  const owner = await db.prepare(`
    SELECT u.id AS user_id, u.name AS user_name, u.image AS user_image,
           p.display_name, p.handle, p.show_avatar, p.handicap
    FROM player_profile p
    JOIN user u ON u.id = p.user_id
    WHERE p.invite_code = ?
  `).bind(code).first();
  if (!owner) return { ok: false, status: 404, error: 'Inbjudningslänken är ogiltig eller har upphört.' };
  if (owner.user_id === user.id) {
    return { ok: false, status: 400, error: 'Det är din egen inbjudningslänk.' };
  }

  const [low, high] = pairOf(user.id, owner.user_id);
  const existing = await db.prepare(
    'SELECT status FROM friendships WHERE user_low = ? AND user_high = ?',
  ).bind(low, high).first();
  if (existing?.status === 'blocked') {
    return { ok: false, status: 403, error: 'Kunde inte lägga till spelaren som vän.' };
  }
  if (existing?.status === 'accepted') {
    return { ok: true, status: 'accepted', alreadyFriends: true, player: formatPlayer(owner) };
  }

  await db.prepare(`
    INSERT INTO friendships (user_low, user_high, requester_id, status, created_at, updated_at, accepted_at)
    VALUES (?, ?, ?, 'accepted', ?, ?, ?)
    ON CONFLICT(user_low, user_high) DO UPDATE SET
      status = 'accepted',
      accepted_at = COALESCE(friendships.accepted_at, excluded.accepted_at),
      updated_at = excluded.updated_at
    WHERE friendships.status != 'blocked'
  `).bind(low, high, owner.user_id, now, now, now).run();

  return { ok: true, status: 'accepted', player: formatPlayer(owner) };
}

export async function acceptFriendRequest(db, userId, otherUserId, now = Date.now()) {
  if (!otherUserId || otherUserId === userId) {
    return { ok: false, status: 400, error: 'Ogiltig spelare.' };
  }
  const [low, high] = pairOf(userId, otherUserId);
  const res = await db.prepare(`
    UPDATE friendships
    SET status = 'accepted', accepted_at = ?, updated_at = ?
    WHERE user_low = ? AND user_high = ? AND status = 'pending' AND requester_id = ?
  `).bind(now, now, low, high, otherUserId).run();
  const changed = res?.meta?.changes ?? res?.changes ?? 0;
  if (!changed) return { ok: false, status: 404, error: 'Ingen vänförfrågan att acceptera.' };
  return { ok: true, status: 'accepted' };
}

export async function declineOrRemoveFriend(db, userId, otherUserId) {
  if (!otherUserId || otherUserId === userId) {
    return { ok: false, status: 400, error: 'Ogiltig spelare.' };
  }
  const [low, high] = pairOf(userId, otherUserId);
  await db.prepare(
    "DELETE FROM friendships WHERE user_low = ? AND user_high = ? AND status IN ('pending', 'accepted')",
  ).bind(low, high).run();
  return { ok: true, removed: true };
}

export async function blockPlayer(db, userId, otherUserId, now = Date.now()) {
  if (!otherUserId || otherUserId === userId) {
    return { ok: false, status: 400, error: 'Ogiltig spelare.' };
  }
  const exists = await db.prepare('SELECT id FROM user WHERE id = ?').bind(otherUserId).first();
  if (!exists) return { ok: false, status: 404, error: 'Spelaren hittades inte.' };

  const [low, high] = pairOf(userId, otherUserId);
  const existing = await db.prepare(
    'SELECT status, requester_id FROM friendships WHERE user_low = ? AND user_high = ?',
  ).bind(low, high).first();
  if (existing?.status === 'blocked' && existing.requester_id !== userId) {
    return { ok: true, status: 'blocked' };
  }

  await db.prepare(`
    INSERT INTO friendships (user_low, user_high, requester_id, status, created_at, updated_at, accepted_at)
    VALUES (?, ?, ?, 'blocked', ?, ?, NULL)
    ON CONFLICT(user_low, user_high) DO UPDATE SET
      requester_id = excluded.requester_id,
      status = 'blocked',
      accepted_at = NULL,
      updated_at = excluded.updated_at
  `).bind(low, high, userId, now, now).run();
  return { ok: true, status: 'blocked' };
}

export async function unblockPlayer(db, userId, otherUserId) {
  if (!otherUserId || otherUserId === userId) {
    return { ok: false, status: 400, error: 'Ogiltig spelare.' };
  }
  const [low, high] = pairOf(userId, otherUserId);
  await db.prepare(
    "DELETE FROM friendships WHERE user_low = ? AND user_high = ? AND status = 'blocked' AND requester_id = ?",
  ).bind(low, high, userId).run();
  return { ok: true, unblocked: true };
}

export async function areAcceptedFriends(db, userA, userB) {
  if (!userA || !userB || userA === userB) return false;
  const [low, high] = pairOf(userA, userB);
  const row = await db.prepare(
    "SELECT 1 AS ok FROM friendships WHERE user_low = ? AND user_high = ? AND status = 'accepted'",
  ).bind(low, high).first();
  return Boolean(row?.ok);
}

export async function acceptedFriendIds(db, userId) {
  const rows = await db.prepare(`
    SELECT CASE WHEN user_low = ? THEN user_high ELSE user_low END AS friend_id
    FROM friendships
    WHERE (user_low = ? OR user_high = ?) AND status = 'accepted'
  `).bind(userId, userId, userId).all();
  return (rows.results || []).map(r => r.friend_id);
}
