/* Player social profile, handle/invite management, and permanent account deletion.
   Email is NEVER returned by public/social endpoints. */

export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
export const INVITE_CODE_RE = /^[A-Z2-9]{8,16}$/;
export const DELETE_CONFIRM_WORD = 'RADERA';

const RESERVED_HANDLES = new Set([
  'admin', 'api', 'banvy', 'golf', 'help', 'installningar', 'klubbar', 'konto',
  'me', 'null', 'root', 'statistik', 'support', 'system', 'undefined', 'vanner',
]);

// Unambiguous Crockford-style alphabet (no 0/O, 1/I/L).
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

export function normalizeDisplayName(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 32);
  return clean.length >= 1 ? clean : null;
}

export function normalizeHandle(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'Ange ett användarnamn.' };
  const clean = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!HANDLE_RE.test(clean)) {
    return { ok: false, error: 'Användarnamnet måste vara 3–20 tecken (a–z, 0–9 eller _).' };
  }
  if (RESERVED_HANDLES.has(clean)) {
    return { ok: false, error: 'Det användarnamnet är reserverat.' };
  }
  return { ok: true, handle: clean };
}

export function deriveHandleBase(name, email = '') {
  const source = (name || email.split('@')[0] || 'golfare')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  let base = source.slice(0, 14).replace(/_+$/, '');
  if (base.length < 3 || RESERVED_HANDLES.has(base)) base = 'golfare';
  return base;
}

function randomDigits(len = 4) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => String(b % 10)).join('');
}

export function generateInviteCode(length = 10) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => INVITE_ALPHABET[b % INVITE_ALPHABET.length]).join('');
}

function isUniqueError(err) {
  const msg = String(err?.message || err || '');
  return msg.includes('UNIQUE') || msg.includes('SQLITE_CONSTRAINT');
}

export function formatSocialProfile(row, user) {
  const showAvatar = row?.show_avatar !== 0;
  return {
    userId: user.id,
    displayName: row?.display_name || normalizeDisplayName(user.name) || 'Golfare',
    handle: row?.handle ?? null,
    inviteCode: row?.invite_code ?? null,
    image: showAvatar ? (user.image ?? null) : null,
    hasGoogleImage: Boolean(user.image),
    showAvatar,
    publicLeaderboards: Boolean(row?.public_leaderboards),
    contributeCourseStats: row?.contribute_course_stats !== 0,
    handicap: row?.handicap ?? null,
  };
}

export async function ensureSocialProfile(db, user, now = Date.now()) {
  const existing = await db.prepare(
    `SELECT handicap, display_name, handle, invite_code, public_leaderboards, show_avatar, contribute_course_stats
     FROM player_profile WHERE user_id = ?`,
  ).bind(user.id).first();

  if (existing?.display_name && existing?.handle && existing?.invite_code) {
    return formatSocialProfile(existing, user);
  }

  const displayName = existing?.display_name || normalizeDisplayName(user.name) || 'Golfare';
  const baseHandle = deriveHandleBase(user.name, user.email);

  for (let attempt = 0; attempt < 8; attempt++) {
    const candidateHandle = existing?.handle || (attempt === 0 ? baseHandle : `${baseHandle.slice(0, 15)}_${randomDigits(4)}`);
    const candidateCode = existing?.invite_code || generateInviteCode();
    try {
      await db.prepare(`
        INSERT INTO player_profile (
          user_id, display_name, handle, invite_code,
          public_leaderboards, show_avatar, contribute_course_stats, updated_at
        ) VALUES (?, ?, ?, ?, 0, 1, 1, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          display_name = COALESCE(player_profile.display_name, excluded.display_name),
          handle = COALESCE(player_profile.handle, excluded.handle),
          invite_code = COALESCE(player_profile.invite_code, excluded.invite_code),
          updated_at = MAX(player_profile.updated_at, excluded.updated_at)
      `).bind(user.id, displayName, candidateHandle, candidateCode, now).run();
      break;
    } catch (err) {
      if (!isUniqueError(err) || attempt === 7) throw err;
    }
  }

  const saved = await db.prepare(
    `SELECT handicap, display_name, handle, invite_code, public_leaderboards, show_avatar, contribute_course_stats
     FROM player_profile WHERE user_id = ?`,
  ).bind(user.id).first();
  return formatSocialProfile(saved, user);
}

export async function updateSocialProfile(db, user, patch, now = Date.now()) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, status: 400, error: 'Ogiltiga profiluppgifter.' };
  }
  const current = await ensureSocialProfile(db, user, now);

  let nextDisplayName = current.displayName;
  if (Object.hasOwn(patch, 'displayName')) {
    const clean = normalizeDisplayName(patch.displayName);
    if (!clean) return { ok: false, status: 400, error: 'Visningsnamn får inte vara tomt (max 32 tecken).' };
    nextDisplayName = clean;
  }

  let nextHandle = current.handle;
  if (Object.hasOwn(patch, 'handle')) {
    const parsed = normalizeHandle(patch.handle);
    if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
    nextHandle = parsed.handle;
  }

  const nextPublic = Object.hasOwn(patch, 'publicLeaderboards')
    ? (patch.publicLeaderboards ? 1 : 0)
    : (current.publicLeaderboards ? 1 : 0);
  const nextAvatar = Object.hasOwn(patch, 'showAvatar')
    ? (patch.showAvatar ? 1 : 0)
    : (current.showAvatar ? 1 : 0);
  const nextContribute = Object.hasOwn(patch, 'contributeCourseStats')
    ? (patch.contributeCourseStats ? 1 : 0)
    : (current.contributeCourseStats ? 1 : 0);

  if (nextHandle !== current.handle) {
    const taken = await db.prepare(
      'SELECT user_id FROM player_profile WHERE handle = ? AND user_id != ?',
    ).bind(nextHandle, user.id).first();
    if (taken) return { ok: false, status: 409, error: 'Användarnamnet är redan upptaget.' };
  }

  try {
    await db.prepare(`
      UPDATE player_profile
      SET display_name = ?, handle = ?, public_leaderboards = ?, show_avatar = ?, contribute_course_stats = ?, updated_at = ?
      WHERE user_id = ?
    `).bind(nextDisplayName, nextHandle, nextPublic, nextAvatar, nextContribute, now, user.id).run();
  } catch (err) {
    if (isUniqueError(err)) return { ok: false, status: 409, error: 'Användarnamnet är redan upptaget.' };
    throw err;
  }

  const updated = await db.prepare(
    `SELECT handicap, display_name, handle, invite_code, public_leaderboards, show_avatar, contribute_course_stats
     FROM player_profile WHERE user_id = ?`,
  ).bind(user.id).first();
  return { ok: true, profile: formatSocialProfile(updated, user) };
}

export async function rotateInviteCode(db, user, now = Date.now()) {
  await ensureSocialProfile(db, user, now);
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateInviteCode();
    try {
      await db.prepare(
        'UPDATE player_profile SET invite_code = ?, updated_at = ? WHERE user_id = ?',
      ).bind(code, now, user.id).run();
      return { ok: true, inviteCode: code };
    } catch (err) {
      if (!isUniqueError(err) || attempt === 7) throw err;
    }
  }
  return { ok: false, status: 500, error: 'Kunde inte skapa ny inbjudningskod.' };
}

/* Permanently delete the user and all associated cloud data in one atomic D1 batch.
   Explicitly removes child rows as defense in depth alongside ON DELETE CASCADE. */
export async function deleteAccount(db, userId, userEmail = null) {
  const statements = [
    db.prepare('DELETE FROM shared_rounds WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM shots WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM round_shot_sets WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM round_holes WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM rounds WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM live_rounds WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM friendships WHERE user_low = ? OR user_high = ?').bind(userId, userId),
    db.prepare('DELETE FROM player_profile WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM session WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM account WHERE user_id = ?').bind(userId),
    ...(userEmail
      ? [db.prepare('DELETE FROM verification WHERE identifier = ? OR identifier = ?').bind(userId, userEmail)]
      : [db.prepare('DELETE FROM verification WHERE identifier = ?').bind(userId)]),
    db.prepare('DELETE FROM user WHERE id = ?').bind(userId),
  ];
  await db.batch(statements);
  return { deleted: true };
}
