/* Thin zero-dependency API client for Banvy's social profile, friends,
   anonymous course stats, leaderboards, and cross-player comparisons. */
import { getCloudState } from './cloud.mjs';

const API_BASE = '/api';

async function apiJson(path, { method = 'GET', body, requireUser = false } = {}) {
  const userId = getCloudState().user?.id ?? null;
  if (requireUser && !userId) {
    return { ok: false, status: 401, error: 'Logga in för att fortsätta.' };
  }
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (userId) headers['X-Banvy-User'] = userId;
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => null) : null;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: data?.error || (res.status === 401 ? 'Logga in igen för att fortsätta.' : 'Kunde inte nå servern just nu.'),
        data,
      };
    }
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, error: 'Ingen nätverksanslutning just nu.' };
  }
}

/* ----------------------------------------------------------- Social profile */
export const fetchProfile = () => apiJson('/profile', { requireUser: true });
export const updateProfile = patch => apiJson('/profile', { method: 'PATCH', body: patch, requireUser: true });
export const rotateInvite = () => apiJson('/profile/rotate-invite', { method: 'POST', body: {}, requireUser: true });

/* ------------------------------------------------------------------ Friends */
export const fetchFriends = () => apiJson('/friends', { requireUser: true });
export const searchPlayers = q => apiJson(`/friends/search?q=${encodeURIComponent(q)}`, { requireUser: true });
export const sendFriendRequest = handle => apiJson('/friends/request', { method: 'POST', body: { handle }, requireUser: true });
export const previewInvite = code => apiJson(`/friends/invite/${encodeURIComponent(code)}`);
export const acceptInvite = code => apiJson(`/friends/invite/${encodeURIComponent(code)}/accept`, { method: 'POST', body: {}, requireUser: true });
export const acceptFriend = userId => apiJson(`/friends/${encodeURIComponent(userId)}/accept`, { method: 'POST', body: {}, requireUser: true });
export const declineFriend = userId => apiJson(`/friends/${encodeURIComponent(userId)}/decline`, { method: 'POST', body: {}, requireUser: true });
export const removeFriend = userId => apiJson(`/friends/${encodeURIComponent(userId)}`, { method: 'DELETE', requireUser: true });
export const blockPlayer = userId => apiJson(`/friends/${encodeURIComponent(userId)}/block`, { method: 'POST', body: {}, requireUser: true });
export const unblockPlayer = userId => apiJson(`/friends/${encodeURIComponent(userId)}/block`, { method: 'DELETE', requireUser: true });

/* ------------------------------------------- Course stats & leaderboards */
export function fetchCourseStats(slug, { period = 'all', tee = '' } = {}) {
  const q = new URLSearchParams();
  if (period && period !== 'all') q.set('period', period);
  if (tee) q.set('tee', tee);
  const suffix = q.size ? `?${q}` : '';
  return apiJson(`/courses/${encodeURIComponent(slug)}/stats${suffix}`);
}

export function fetchCourseLeaderboard(slug, { scope = 'friends', metric = 'stroke', period = 'season', holes = 'full', tee = '' } = {}) {
  const q = new URLSearchParams({ scope, metric, period, holes });
  if (tee) q.set('tee', tee);
  return apiJson(`/courses/${encodeURIComponent(slug)}/leaderboard?${q}`, { requireUser: scope === 'friends' });
}

/* -------------------------------------------------- Cross-player comparison */
export function fetchFriendComparison(userId, { course = 'all', period = 'all' } = {}) {
  const q = new URLSearchParams();
  if (course && course !== 'all') q.set('course', course);
  if (period && period !== 'all') q.set('period', period);
  const suffix = q.size ? `?${q}` : '';
  return apiJson(`/friends/${encodeURIComponent(userId)}/compare${suffix}`, { requireUser: true });
}

/* ------------------------------------ Friends activity & shareable 3D rounds */
export const fetchFriendsActivity = () => apiJson('/friends/activity', { requireUser: true });
export function fetchFriendLiveRound(userId, course, roundId, since = null) {
  const suffix = since != null && since !== '' ? `?since=${encodeURIComponent(since)}` : '';
  // Cookie-authenticated directly so standalone 3D viewer links work outside hub.js.
  return apiJson(`/friends/${encodeURIComponent(userId)}/live/${encodeURIComponent(course)}/${encodeURIComponent(roundId)}${suffix}`);
}
export const listSharedRounds = () => apiJson('/shared-rounds', { requireUser: true });
export const createSharedRound = ({ course, roundId, hole = null }) =>
  apiJson('/shared-rounds', { method: 'POST', body: { course, roundId, hole }, requireUser: true });
export const revokeSharedRound = token =>
  apiJson(`/shared-rounds/${encodeURIComponent(token)}`, { method: 'DELETE', requireUser: true });
export const fetchSharedRound = token =>
  apiJson(`/shared/${encodeURIComponent(token)}`);
