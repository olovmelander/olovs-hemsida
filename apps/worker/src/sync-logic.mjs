/* Pure server-side validation and last-write-wins merge for Banvy player sync.
   No D1 or Workers imports: tested directly in Vitest.

   What syncs: rounds, shot sets, caddie bag, and handicap.
   What never syncs: device graphics, frame cap, lighting, and map display toggles. */

export const MIN_HANDICAP = -10;
export const MAX_HANDICAP = 54;
export const MAX_ROUNDS_PER_USER = 500;
export const MAX_SHOTS_PER_ROUND = 400;
export const MAX_TOTAL_SHOTS = 6000;
export const MAX_CLUBS = 30;
export const MAX_FAVORITE_CLUBS = 100;

const SLUG_RE = /^[a-z0-9-]{1,64}$/;

export const roundKey = (course, id) => `${course}|${id}`;

function nonNegInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function normalizeHandicap(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, Math.round(n)));
}

export function normalizeHcpProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let exact = null;
  if (raw.exact !== null && raw.exact !== undefined && raw.exact !== '') {
    const n = Number(typeof raw.exact === 'string' ? raw.exact.trim().replace(',', '.') : raw.exact);
    if (Number.isFinite(n)) {
      exact = Math.round(Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, n)) * 10) / 10;
    }
  }
  const gender = raw.gender === 'women' ? 'women' : 'men';
  let targetHcp = null;
  if (raw.targetHcp !== null && raw.targetHcp !== undefined && raw.targetHcp !== '') {
    const t = Number(typeof raw.targetHcp === 'string' ? raw.targetHcp.trim().replace(',', '.') : raw.targetHcp);
    if (Number.isFinite(t)) {
      targetHcp = Math.max(0, Math.min(MAX_HANDICAP, Math.round(t)));
    }
  }
  return { exact, gender, targetHcp };
}

export function normalizeFavoriteClubs(raw) {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw)) return null;
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const id = typeof item === 'string' ? item.trim() : '';
    if (!SLUG_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_FAVORITE_CLUBS) break;
  }
  return out;
}

export function normalizeBag(bag) {
  if (bag === null || bag === undefined) return null;
  if (typeof bag !== 'object' || !Array.isArray(bag.clubs)) return null;
  const clubs = [];
  for (const club of bag.clubs.slice(0, MAX_CLUBS)) {
    if (!club || typeof club !== 'object') continue;
    const id = typeof club.id === 'string' ? club.id.trim().slice(0, 64) : '';
    const name = typeof club.name === 'string' ? club.name.trim().slice(0, 64) : '';
    const carry = Number(club.carry);
    if (!id || !name || !Number.isFinite(carry) || carry < 0 || carry > 500) continue;
    clubs.push({ ...club, id, name, carry: Math.round(carry) });
  }
  if (!clubs.length) return null;
  return { version: Number.isInteger(bag.version) ? bag.version : 3, clubs };
}

const FAIRWAY_VALUES = new Set(['hit', 'left', 'right']);

export function extractRoundHoles(record) {
  const rawHoles = Array.isArray(record?.holes) ? record.holes : [];
  const pars = Array.isArray(record?.pars) ? record.pars : [];
  const byNumber = new Map();
  for (const h of rawHoles) {
    if (!h || typeof h !== 'object') continue;
    const holeN = Number(h.n);
    if (!Number.isInteger(holeN) || holeN < 1 || holeN > 36) continue;
    const picked = h.picked === true ? 1 : 0;
    const rawPar = Number.isFinite(Number(h.par)) ? Math.round(Number(h.par))
      : Number.isFinite(Number(pars[holeN - 1])) ? Math.round(Number(pars[holeN - 1])) : null;
    const par = rawPar !== null && rawPar >= 1 && rawPar <= 12 ? rawPar : null;
    const rawStrokes = !picked && h.strokes !== null && h.strokes !== undefined && h.strokes !== '' && Number.isFinite(Number(h.strokes))
      ? Math.floor(Number(h.strokes)) : null;
    const strokes = rawStrokes !== null && rawStrokes >= 1 && rawStrokes <= 99 ? rawStrokes : null;
    const rawPutts = !picked && h.putts !== null && h.putts !== undefined && h.putts !== '' && Number.isFinite(Number(h.putts))
      ? Math.floor(Number(h.putts)) : null;
    const putts = rawPutts !== null && rawPutts >= 0 && rawPutts <= 99 ? rawPutts : null;
    const fairway = typeof h.fairway === 'string' && FAIRWAY_VALUES.has(h.fairway) ? h.fairway : null;
    const gir = !picked && strokes !== null && putts !== null && par !== null
      ? (strokes - putts <= par - 2 ? 1 : 0) : null;
    byNumber.set(holeN, { holeN, par, strokes, putts, fairway, picked, gir });
  }
  return [...byNumber.values()].sort((a, b) => a.holeN - b.holeN);
}

export function extractRoundColumns(record) {
  const holes = Array.isArray(record.holes) ? record.holes : [];
  const normalizedHoles = extractRoundHoles(record);
  const totals = record.totals && typeof record.totals === 'object' ? record.totals : {};
  const holesScored = normalizedHoles.filter(h => !h.picked && h.strokes !== null).length;
  const pickedHoles = normalizedHoles.filter(h => h.picked === 1).length;
  const parPlayed = normalizedHoles.reduce((sum, h) => sum + (!h.picked && h.strokes !== null && h.par !== null ? h.par : 0), 0);
  return {
    courseName: String(record.courseName || record.course || '').slice(0, 120),
    playedDate: String(record.date || '').slice(0, 32),
    endedAt: Number.isFinite(Number(record.endedAt)) ? Math.floor(Number(record.endedAt)) : null,
    tee: typeof record.tee === 'string' ? record.tee.slice(0, 64) : null,
    handicap: normalizeHandicap(record.handicap),
    holeCount: nonNegInt(record.holeCount, holes.length || 18),
    holesPlayed: nonNegInt(totals.played, holes.length),
    holesScored,
    pickedHoles,
    parPlayed: parPlayed || nonNegInt(totals.par, 0),
    strokes: nonNegInt(totals.strokes, 0),
    toPar: Number.isFinite(Number(totals.toPar)) ? Math.round(Number(totals.toPar)) : 0,
    points: totals.points === null || totals.points === undefined || !Number.isFinite(Number(totals.points))
      ? null : Math.round(Number(totals.points)),
    putts: nonNegInt(totals.putts, 0),
    fairwaysHit: nonNegInt(totals.fairways, 0),
    fairwaysTried: nonNegInt(totals.fairwaysTried, 0),
    greensHit: nonNegInt(totals.greens, 0),
    greensTried: nonNegInt(totals.greensTried, 0),
  };
}

export function normalizeRoundEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const course = typeof entry.course === 'string' ? entry.course.trim() : '';
  const id = Number(entry.id);
  if (!SLUG_RE.test(course) || !Number.isSafeInteger(id) || id <= 0) return null;
  const updatedAt = nonNegInt(entry.updatedAt, 0);
  const deletedAt = entry.deletedAt ? nonNegInt(entry.deletedAt, 0) : null;
  if (deletedAt && deletedAt >= updatedAt) {
    return { course, id, updatedAt: deletedAt, deletedAt, record: null };
  }
  const record = entry.record;
  if (!record || typeof record !== 'object' || !Array.isArray(record.holes)) return null;
  const normalizedRecord = {
    ...record,
    id,
    course,
    courseName: String(record.courseName || course).slice(0, 120),
    date: String(record.date || '').slice(0, 32),
  };
  return {
    course,
    id,
    updatedAt: updatedAt || nonNegInt(record.endedAt, 0) || 1,
    deletedAt: null,
    record: normalizedRecord,
  };
}

export function shotDistanceMetres(shot) {
  if (!Array.isArray(shot?.from) || !Array.isArray(shot?.to)) return null;
  if (shot.from.length < 2 || shot.to.length < 2) return null;
  const dx = Number(shot.from[0]) - Number(shot.to[0]);
  const dy = Number(shot.from[1]) - Number(shot.to[1]);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  return Math.round(Math.hypot(dx, dy) * 10) / 10;
}

export function normalizeShotWeather(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const windMs = Number(raw.windMs);
  const windFromDeg = Number(raw.windFromDeg);
  if (!Number.isFinite(windMs) || windMs < 0 || windMs > 80) return null;
  if (!Number.isFinite(windFromDeg)) return null;
  const round1 = v => Math.round(v * 10) / 10;
  const out = {
    windMs: round1(windMs),
    windFromDeg: ((Math.round(windFromDeg) % 360) + 360) % 360,
  };
  const tempC = Number(raw.tempC);
  if (raw.tempC !== null && raw.tempC !== undefined && Number.isFinite(tempC) && tempC >= -50 && tempC <= 65) out.tempC = round1(tempC);
  const gustMs = Number(raw.gustMs);
  if (raw.gustMs !== null && raw.gustMs !== undefined && Number.isFinite(gustMs) && gustMs >= 0 && gustMs <= 100) out.gustMs = round1(gustMs);
  const code = Number(raw.code);
  if (Number.isInteger(code) && code >= 0 && code <= 99) out.code = code;
  const precipMm = Number(raw.precipMm);
  if (raw.precipMm !== null && raw.precipMm !== undefined && Number.isFinite(precipMm) && precipMm > 0 && precipMm <= 200) out.precipMm = round1(precipMm);
  const cloudPct = Number(raw.cloudPct);
  if (raw.cloudPct !== null && raw.cloudPct !== undefined && Number.isFinite(cloudPct) && cloudPct >= 0 && cloudPct <= 100) out.cloudPct = Math.round(cloudPct);
  const obs = Number(raw.observedAt);
  if (Number.isSafeInteger(obs) && obs > 0) out.observedAt = obs;
  if (raw.stale === true) out.stale = true;
  return out;
}

export function normalizeShotSetEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const course = typeof entry.course === 'string' ? entry.course.trim() : '';
  const roundId = Number(entry.roundId);
  if (!SLUG_RE.test(course) || !Number.isSafeInteger(roundId) || roundId <= 0) return null;
  const updatedAt = nonNegInt(entry.updatedAt, 0);
  const deletedAt = entry.deletedAt ? nonNegInt(entry.deletedAt, 0) : null;
  if (deletedAt && deletedAt >= updatedAt) {
    return { course, roundId, updatedAt: deletedAt, deletedAt, shots: [] };
  }
  if (!Array.isArray(entry.shots)) return null;
  const shots = [];
  for (const shot of entry.shots.slice(0, MAX_SHOTS_PER_ROUND)) {
    if (!shot || typeof shot !== 'object') continue;
    const hole = Number(shot.hole);
    const club = typeof shot.club === 'string' ? shot.club.trim().slice(0, 64) : '';
    const at = nonNegInt(shot.at, 0);
    if (!Number.isInteger(hole) || hole < 1 || hole > 36 || !club) continue;
    const { weather: rawWeather, ...rest } = shot;
    const weather = normalizeShotWeather(rawWeather);
    shots.push({
      ...rest,
      ...(weather ? { weather } : {}),
      course,
      round: roundId,
      hole,
      club,
      at,
      outcome: typeof shot.outcome === 'string' ? shot.outcome.slice(0, 32) : 'played',
      penalty: nonNegInt(shot.penalty, 0),
    });
  }
  return {
    course,
    roundId,
    updatedAt: Math.max(updatedAt, 1),
    deletedAt: null,
    shots,
  };
}

export function validateSyncPayload(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Ogiltig synkdata.' };
  }
  const rawProfile = body.profile && typeof body.profile === 'object' ? body.profile : {};
  const profile = {
    handicap: normalizeHandicap(rawProfile.handicap),
    handicapUpdatedAt: nonNegInt(rawProfile.handicapUpdatedAt, 0),
    hcpProfile: normalizeHcpProfile(rawProfile.hcpProfile),
    hcpProfileUpdatedAt: nonNegInt(rawProfile.hcpProfileUpdatedAt, 0),
    bag: normalizeBag(rawProfile.bag),
    bagUpdatedAt: nonNegInt(rawProfile.bagUpdatedAt, 0),
    favoriteClubs: normalizeFavoriteClubs(rawProfile.favoriteClubs),
    favoriteClubsUpdatedAt: nonNegInt(rawProfile.favoriteClubsUpdatedAt, 0),
  };

  const rawRounds = Array.isArray(body.rounds) ? body.rounds : [];
  const rawSets = Array.isArray(body.shotSets) ? body.shotSets : [];
  if (rawRounds.length > MAX_ROUNDS_PER_USER || rawSets.length > MAX_ROUNDS_PER_USER) {
    return { ok: false, error: 'Fler rundor än vad som ryms i en synkning. Dina lokala rundor finns kvar.' };
  }
  const rounds = rawRounds.map(normalizeRoundEntry).filter(Boolean);
  const shotSets = [];
  let totalShots = 0;
  for (const item of rawSets) {
    const count = Array.isArray(item?.shots) ? item.shots.length : 0;
    totalShots += count;
    if (count > MAX_SHOTS_PER_ROUND || totalShots > MAX_TOTAL_SHOTS) {
      return { ok: false, error: 'Fler slag än vad som ryms i en synkning. Dina lokala slag finns kvar.' };
    }
    const normalized = normalizeShotSetEntry(item);
    if (normalized) shotSets.push(normalized);
  }
  return { ok: true, payload: { profile, rounds, shotSets } };
}

const versionOf = item => Math.max(item?.updatedAt || 0, item?.deletedAt || 0);

/* Merge incoming client state into existing server state (last-write-wins per
   profile field, per round, and per round shot set). Returns both the canonical
   merged state and only the dirty slices that need writing back to D1. */
export function mergeSyncState(serverState, clientPayload, now = Date.now()) {
  const existingProfile = {
    handicap: null,
    handicapUpdatedAt: 0,
    hcpProfile: null,
    hcpProfileUpdatedAt: 0,
    bag: null,
    bagUpdatedAt: 0,
    favoriteClubs: null,
    favoriteClubsUpdatedAt: 0,
    ...(serverState.profile || {}),
  };

  const mergedProfile = { ...existingProfile };
  let dirtyProfile = false;

  if (clientPayload.profile.handicapUpdatedAt > existingProfile.handicapUpdatedAt) {
    mergedProfile.handicap = clientPayload.profile.handicap;
    mergedProfile.handicapUpdatedAt = clientPayload.profile.handicapUpdatedAt;
    dirtyProfile = true;
  }
  if ((clientPayload.profile.hcpProfileUpdatedAt || 0) > (existingProfile.hcpProfileUpdatedAt || 0)) {
    mergedProfile.hcpProfile = clientPayload.profile.hcpProfile ?? null;
    mergedProfile.hcpProfileUpdatedAt = clientPayload.profile.hcpProfileUpdatedAt;
    dirtyProfile = true;
  }
  if (clientPayload.profile.bagUpdatedAt > existingProfile.bagUpdatedAt) {
    mergedProfile.bag = clientPayload.profile.bag;
    mergedProfile.bagUpdatedAt = clientPayload.profile.bagUpdatedAt;
    dirtyProfile = true;
  }
  if ((clientPayload.profile.favoriteClubsUpdatedAt || 0) > (existingProfile.favoriteClubsUpdatedAt || 0)) {
    mergedProfile.favoriteClubs = clientPayload.profile.favoriteClubs ?? [];
    mergedProfile.favoriteClubsUpdatedAt = clientPayload.profile.favoriteClubsUpdatedAt;
    dirtyProfile = true;
  }

  // Rounds: union by (course, id), newest version (updatedAt or deletedAt) wins.
  const roundMap = new Map();
  for (const r of serverState.rounds || []) {
    roundMap.set(roundKey(r.course, r.id), r);
  }
  const dirtyRounds = [];
  for (const incoming of clientPayload.rounds || []) {
    const key = roundKey(incoming.course, incoming.id);
    const current = roundMap.get(key);
    if (!current || versionOf(incoming) > versionOf(current)) {
      roundMap.set(key, incoming);
      dirtyRounds.push(incoming);
    }
  }

  // Shot sets: union by (course, roundId), newest version wins.
  const shotSetMap = new Map();
  for (const s of serverState.shotSets || []) {
    shotSetMap.set(roundKey(s.course, s.roundId), s);
  }
  const dirtyShotSetMap = new Map();
  for (const incoming of clientPayload.shotSets || []) {
    const key = roundKey(incoming.course, incoming.roundId);
    const current = shotSetMap.get(key);
    if (!current || versionOf(incoming) > versionOf(current)) {
      shotSetMap.set(key, incoming);
      dirtyShotSetMap.set(key, incoming);
    }
  }

  // If a round is tombstoned, tombstone its shot set unless the shot set is strictly newer.
  for (const [key, round] of roundMap) {
    if (!round.deletedAt) continue;
    const shotSet = shotSetMap.get(key);
    if (!shotSet || versionOf(shotSet) <= round.deletedAt) {
      const tomb = {
        course: round.course,
        roundId: round.id,
        updatedAt: round.deletedAt,
        deletedAt: round.deletedAt,
        shots: [],
      };
      const alreadyDeleted = shotSet && shotSet.deletedAt && shotSet.deletedAt >= round.deletedAt;
      shotSetMap.set(key, tomb);
      if (!alreadyDeleted) dirtyShotSetMap.set(key, tomb);
    }
  }

  const mergedRounds = [...roundMap.values()].sort(
    (a, b) => (a.record?.endedAt ?? a.updatedAt) - (b.record?.endedAt ?? b.updatedAt) || a.id - b.id,
  );
  const mergedShotSets = [...shotSetMap.values()].sort(
    (a, b) => a.roundId - b.roundId || a.course.localeCompare(b.course),
  );

  return {
    syncedAt: now,
    merged: {
      profile: mergedProfile,
      rounds: mergedRounds,
      shotSets: mergedShotSets,
    },
    dirty: {
      profile: dirtyProfile ? mergedProfile : null,
      rounds: dirtyRounds,
      shotSets: [...dirtyShotSetMap.values()],
    },
  };
}
