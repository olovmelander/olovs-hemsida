/* Banvy Cloudflare Worker entrypoint.
   - /api/health         : lightweight capability check (Google OAuth / dev mode)
   - /api/auth/*         : Better Auth (Google OAuth + session management in D1)
   - /api/dev-login      : localhost-only test golfer login when ALLOW_DEV_AUTH=true
   - /api/profile        : authenticated social profile (@handle, display name, privacy)
   - /api/account        : authenticated permanent self-service account deletion
   - /api/sync           : authenticated offline-first round/shot/bag/handicap sync
   - /api/active-rounds  : authenticated single-writer live round sync & handoff
   - /api/player         : authenticated summary of the signed-in golfer's cloud data
   - everything else     : served by Cloudflare Static Assets (apps/golf/dist) */
import { Hono } from 'hono';
import { createAuth, isGoogleConfigured, isLocalDevAuthEnabled, isTrustedOrigin, resolveBaseURL } from './auth.mjs';
import { mergeSyncState, validateSyncPayload } from './sync-logic.mjs';
import { loadUserState, persistDirtyState } from './sync-repo.mjs';
import { changeLiveRound, listLiveRounds, liveMutation } from './live-rounds.mjs';
import { DELETE_CONFIRM_WORD, deleteAccount, ensureSocialProfile, rotateInviteCode, updateSocialProfile } from './account.mjs';
import {
  acceptFriendRequest,
  acceptInviteCode,
  blockPlayer,
  declineOrRemoveFriend,
  listFriends,
  previewInviteCode,
  requestFriendByHandle,
  searchPlayersByHandle,
  unblockPlayer,
} from './friends.mjs';
import { getCourseLeaderboard, getCourseStats } from './course-stats.mjs';
import { compareFriends } from './compare.mjs';
import { createShareLink, getFriendLiveRound, getSharedRound, listFriendsActivity, listUserShares, revokeShareLink } from './sharing.mjs';

const app = new Hono();

const NO_STORE = { 'Cache-Control': 'no-store' };

app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

app.get('/api/health', c => {
  return c.json({
    ok: true,
    google: isGoogleConfigured(c.env),
    devAuth: isLocalDevAuthEnabled(c.env, c.req.raw),
    courseReleaseSha: c.env.COURSE_RELEASE_SHA ?? null,
  }, 200, NO_STORE);
});

/* Localhost-only convenience endpoint so you can test Better Auth sessions +
   D1 player sync before registering Google Cloud OAuth credentials. */
app.post('/api/dev-login', async c => {
  if (!isLocalDevAuthEnabled(c.env, c.req.raw)) {
    return c.json({ error: 'Not found' }, 404, NO_STORE);
  }
  const body = await c.req.json().catch(() => ({}));
  const email = typeof body.email === 'string' && body.email.includes('@')
    ? body.email.trim().toLowerCase()
    : 'testgolfare@banvy.local';
  const name = typeof body.name === 'string' && body.name.trim()
    ? body.name.trim().slice(0, 64)
    : 'Testgolfare';
  const password = 'banvy-local-dev-password';
  const auth = createAuth(c.env, c.req.raw);
  const baseURL = resolveBaseURL(c.env, c.req.raw);

  // Try sign-in first; if this local dev user doesn't exist yet, sign up.
  const tryEndpoint = (path, payload) => auth.handler(new Request(`${baseURL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseURL },
    body: JSON.stringify(payload),
  }));

  let res = await tryEndpoint('/api/auth/sign-in/email', { email, password });
  if (!res.ok) {
    res = await tryEndpoint('/api/auth/sign-up/email', { email, password, name });
  }
  return res;
});

app.all('/api/auth/*', c => {
  const auth = createAuth(c.env, c.req.raw);
  return auth.handler(c.req.raw);
});

async function requireSession(c) {
  const auth = createAuth(c.env, c.req.raw);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session?.user?.id) return null;
  return session;
}

app.get('/api/active-rounds', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409);
  return c.json({ rounds: await listLiveRounds(c.env.DB, session.user.id) });
});

app.post('/api/active-rounds', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409);
  if (!c.req.header('Content-Type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'JSON krävs.' }, 415);
  const raw = await c.req.text();
  if (raw.length > 750000) return c.json({ error: 'Rundan är för stor.' }, 413);
  let input;
  try { input = liveMutation(JSON.parse(raw)); } catch { /* malformed card */ }
  if (!input) return c.json({ error: 'Rundan kunde inte läsas.' }, 400);
  const result = await changeLiveRound(c.env.DB, session.user.id, input);
  return c.json(result, result.accepted ? 200 : 409);
});

app.get('/api/profile', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  const profile = await ensureSocialProfile(c.env.DB, session.user);
  return c.json({ profile }, 200, NO_STORE);
});

app.patch('/api/profile', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  let body;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Ogiltig JSON.' }, 400, NO_STORE); }
  const result = await updateSocialProfile(c.env.DB, session.user, body);
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json({ profile: result.profile }, 200, NO_STORE);
});

app.post('/api/profile/rotate-invite', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  const result = await rotateInviteCode(c.env.DB, session.user);
  if (!result.ok) return c.json({ error: result.error }, result.status || 500, NO_STORE);
  return c.json({ inviteCode: result.inviteCode }, 200, NO_STORE);
});

app.delete('/api/account', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  let body;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Ogiltig begäran.' }, 400, NO_STORE); }
  if (String(body?.confirm || '').trim().toUpperCase() !== DELETE_CONFIRM_WORD) {
    return c.json({ error: `Skriv ${DELETE_CONFIRM_WORD} för att bekräfta.` }, 400, NO_STORE);
  }

  // Ask Better Auth to produce expired Set-Cookie headers before deleting the user row.
  const clearCookies = [];
  try {
    const auth = createAuth(c.env, c.req.raw);
    const baseURL = resolveBaseURL(c.env, c.req.raw);
    const cookie = c.req.header('cookie') || '';
    const signOutRes = await auth.handler(new Request(`${baseURL}/api/auth/sign-out`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseURL, ...(cookie ? { Cookie: cookie } : {}) },
      body: '{}',
    }));
    const list = typeof signOutRes.headers.getSetCookie === 'function'
      ? signOutRes.headers.getSetCookie()
      : (signOutRes.headers.get('set-cookie') ? [signOutRes.headers.get('set-cookie')] : []);
    clearCookies.push(...list);
  } catch { /* deleting the session & user row below still invalidates the token server-side */ }

  await deleteAccount(c.env.DB, session.user.id, session.user.email);
  const headers = new Headers({ 'Content-Type': 'application/json', ...NO_STORE });
  for (const cookie of clearCookies) headers.append('Set-Cookie', cookie);
  return new Response(JSON.stringify({ deleted: true }), { status: 200, headers });
});

app.get('/api/friends', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  const data = await listFriends(c.env.DB, session.user);
  return c.json(data, 200, NO_STORE);
});

app.get('/api/friends/search', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  const q = c.req.query('q') || '';
  const players = await searchPlayersByHandle(c.env.DB, session.user.id, q);
  return c.json({ players }, 200, NO_STORE);
});

app.post('/api/friends/request', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  let body;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Ogiltig JSON.' }, 400, NO_STORE); }
  const result = await requestFriendByHandle(c.env.DB, session.user, body?.handle);
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.get('/api/friends/invite/:code', async c => {
  const session = await requireSession(c);
  const result = await previewInviteCode(c.env.DB, c.req.param('code'), session?.user?.id ?? null);
  if (!result.ok) return c.json({ error: result.error }, result.status || 404, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.post('/api/friends/invite/:code/accept', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  const result = await acceptInviteCode(c.env.DB, session.user, c.req.param('code'));
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.post('/api/friends/:userId/accept', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  const result = await acceptFriendRequest(c.env.DB, session.user.id, c.req.param('userId'));
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.post('/api/friends/:userId/decline', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  const result = await declineOrRemoveFriend(c.env.DB, session.user.id, c.req.param('userId'));
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.delete('/api/friends/:userId', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  const result = await declineOrRemoveFriend(c.env.DB, session.user.id, c.req.param('userId'));
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.post('/api/friends/:userId/block', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  const result = await blockPlayer(c.env.DB, session.user.id, c.req.param('userId'));
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.delete('/api/friends/:userId/block', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  const result = await unblockPlayer(c.env.DB, session.user.id, c.req.param('userId'));
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.get('/api/friends/activity', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  const data = await listFriendsActivity(c.env.DB, session.user.id);
  return c.json(data, 200, NO_STORE);
});

app.get('/api/friends/:userId/live/:course/:roundId', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  const result = await getFriendLiveRound(c.env.DB, session.user.id, c.req.param('userId'), {
    course: c.req.param('course'),
    roundId: c.req.param('roundId'),
    since: c.req.query('since') ?? null,
  });
  if (!result.ok) return c.json({ error: result.error }, result.status || 404, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.get('/api/shared/:token', async c => {
  const result = await getSharedRound(c.env.DB, c.req.param('token'));
  if (!result.ok) return c.json({ error: result.error }, result.status || 404, NO_STORE);
  return c.json(result.shared, 200, NO_STORE);
});

app.get('/api/shared-rounds', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  const shares = await listUserShares(c.env.DB, session.user.id);
  return c.json({ shares }, 200, NO_STORE);
});

app.post('/api/shared-rounds', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  let body;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Ogiltig JSON.' }, 400, NO_STORE); }
  const result = await createShareLink(c.env.DB, session.user, body);
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.delete('/api/shared-rounds/:token', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  if (c.req.header('X-Banvy-User') !== session.user.id) return c.json({ error: 'Kontot har bytts.' }, 409, NO_STORE);
  if (!isTrustedOrigin(c.env, c.req.raw)) return c.json({ error: 'Otillåten källa.' }, 403, NO_STORE);
  const result = await revokeShareLink(c.env.DB, session.user.id, c.req.param('token'));
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.get('/api/friends/:userId/compare', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  const result = await compareFriends(c.env.DB, session.user.id, c.req.param('userId'), {
    course: c.req.query('course') || 'all',
    period: c.req.query('period') || 'all',
  });
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.get('/api/courses/:slug/stats', async c => {
  const result = await getCourseStats(c.env.DB, c.req.param('slug'), {
    period: c.req.query('period') || 'all',
    tee: c.req.query('tee') || '',
  });
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.get('/api/courses/:slug/leaderboard', async c => {
  const session = await requireSession(c);
  const result = await getCourseLeaderboard(c.env.DB, c.req.param('slug'), {
    viewerId: session?.user?.id ?? null,
    scope: c.req.query('scope') || 'public',
    metric: c.req.query('metric') || 'stroke',
    period: c.req.query('period') || 'season',
    holes: c.req.query('holes') || 'full',
    tee: c.req.query('tee') || '',
  });
  if (!result.ok) return c.json({ error: result.error }, result.status || 400, NO_STORE);
  return c.json(result, 200, NO_STORE);
});

app.get('/api/player', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);
  const state = await loadUserState(c.env.DB, session.user.id);
  const activeRounds = state.rounds.filter(r => !r.deletedAt);
  const activeShots = state.shotSets
    .filter(s => !s.deletedAt)
    .reduce((sum, s) => sum + s.shots.length, 0);
  return c.json({
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
    },
    profile: state.profile,
    roundCount: activeRounds.length,
    shotCount: activeShots,
  }, 200, NO_STORE);
});

app.post('/api/sync', async c => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: 'Inte inloggad.' }, 401, NO_STORE);

  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Ogiltig JSON.' }, 400, NO_STORE);
  }

  if (body?.expectedUserId != null && body.expectedUserId !== session.user.id) {
    return c.json({ error: 'Kontot har bytts. Kontrollera inloggningen.' }, 409, NO_STORE);
  }
  const parsed = validateSyncPayload(body);
  if (!parsed.ok) {
    return c.json({ error: parsed.error }, 400, NO_STORE);
  }

  const now = Date.now();
  await ensureSocialProfile(c.env.DB, session.user, now);
  const serverState = await loadUserState(c.env.DB, session.user.id);
  const { syncedAt, dirty } = mergeSyncState(serverState, parsed.payload, now);

  let canonical = serverState;
  if (dirty.profile || dirty.rounds.length || dirty.shotSets.length) {
    await persistDirtyState(c.env.DB, session.user.id, dirty, now);
    canonical = await loadUserState(c.env.DB, session.user.id);
  }

  return c.json({
    syncedAt, ...canonical,
  }, 200, NO_STORE);
});

app.all('/api/*', c => c.json({ error: 'Not found' }, 404, NO_STORE));

app.all('*', c => {
  if (c.env?.ASSETS) return c.env.ASSETS.fetch(c.req.raw);
  return c.text('Not found', 404);
});

export default app;
