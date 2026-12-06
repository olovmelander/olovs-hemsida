/* Friend-gated cross-player comparison: side-by-side KPIs, shared course records,
   hole-by-hole comparison with course community benchmark, and typical GPS club
   distances. Strictly requires status = 'accepted' friendship. */
import { areAcceptedFriends } from './friends.mjs';
import { getCourseStats, periodStartDate } from './course-stats.mjs';

const SLUG_RE = /^[a-z0-9-]{1,64}$/;
const LEAST_CLUB_SHOTS = 5;
const MEASURABLE_ACCURACY_M = 15;

async function loadPlayerSummary(db, userId) {
  const row = await db.prepare(`
    SELECT u.id AS user_id, u.name AS user_name, u.image AS user_image,
           p.display_name, p.handle, p.show_avatar, p.handicap
    FROM user u
    LEFT JOIN player_profile p ON p.user_id = u.id
    WHERE u.id = ?
  `).bind(userId).first();
  if (!row) return null;
  const showAvatar = row.show_avatar !== 0;
  return {
    userId: row.user_id,
    displayName: row.display_name || row.user_name || 'Golfare',
    handle: row.handle ?? null,
    image: showAvatar ? (row.user_image ?? null) : null,
    handicap: row.handicap ?? null,
  };
}

async function computePlayerStats(db, userId, { courseSlug, since }) {
  const where = ['r.user_id = ?', 'r.deleted_at IS NULL', 'r.holes_scored >= 1'];
  const binds = [userId];
  if (courseSlug) { where.push('r.course_slug = ?'); binds.push(courseSlug); }
  if (since) { where.push('r.played_date >= ?'); binds.push(since); }
  const whereSql = where.join(' AND ');

  const [roundRow, scrambleRow] = await Promise.all([
    db.prepare(`
      SELECT
        COUNT(*) AS rounds,
        AVG(CASE WHEN r.holes_scored >= 9 THEN (r.to_par * 18.0 / r.holes_scored) END) AS avg_to_par_per18,
        MIN(CASE WHEN r.holes_scored >= 9 THEN (r.to_par * 18.0 / r.holes_scored) END) AS best_to_par_per18,
        AVG(CASE WHEN r.points IS NOT NULL AND r.holes_played = r.hole_count AND r.hole_count >= 9 THEN r.points END) AS avg_points,
        SUM(r.fairways_hit) AS fw_hit,
        SUM(r.fairways_tried) AS fw_tried,
        SUM(r.greens_hit) AS gir_hit,
        SUM(r.greens_tried) AS gir_tried,
        SUM(CASE WHEN r.greens_tried > 0 THEN r.putts ELSE 0 END) AS putts_total
      FROM rounds r
      WHERE ${whereSql}
    `).bind(...binds).first(),
    db.prepare(`
      SELECT
        SUM(CASE WHEN rh.gir = 0 AND rh.strokes <= rh.par THEN 1 ELSE 0 END) AS saved,
        SUM(CASE WHEN rh.gir = 0 THEN 1 ELSE 0 END) AS opps
      FROM round_holes rh
      JOIN rounds r
        ON r.user_id = rh.user_id AND r.course_slug = rh.course_slug AND r.round_id = rh.round_id
      WHERE ${whereSql}
        AND rh.picked = 0 AND rh.strokes IS NOT NULL AND rh.par IS NOT NULL
    `).bind(...binds).first(),
  ]);

  const fwTried = Number(roundRow?.fw_tried) || 0;
  const girTried = Number(roundRow?.gir_tried) || 0;
  const opps = Number(scrambleRow?.opps) || 0;

  return {
    rounds: Number(roundRow?.rounds) || 0,
    avgToParPer18: roundRow?.avg_to_par_per18 != null ? Number(roundRow.avg_to_par_per18) : null,
    bestToParPer18: roundRow?.best_to_par_per18 != null ? Number(roundRow.best_to_par_per18) : null,
    avgPoints: roundRow?.avg_points != null ? Number(roundRow.avg_points) : null,
    fairwayRate: fwTried ? Number(roundRow.fw_hit) / fwTried : null,
    girRate: girTried ? Number(roundRow.gir_hit) / girTried : null,
    puttsPerGreen: girTried ? Number(roundRow.putts_total) / girTried : null,
    scramblingRate: opps ? Number(scrambleRow.saved) / opps : null,
  };
}

async function computeSharedCourses(db, viewerId, friendId, { since }) {
  const dateClause = since ? 'AND played_date >= ?' : '';
  const dateBind = since ? [since] : [];
  const res = await db.prepare(`
    SELECT
      user_id,
      course_slug,
      COUNT(*) AS rounds,
      AVG(CASE WHEN holes_scored >= 9 THEN (to_par * 18.0 / holes_scored) END) AS avg_to_par,
      MIN(CASE WHEN holes_scored >= 9 THEN (to_par * 18.0 / holes_scored) END) AS best_to_par
    FROM rounds
    WHERE user_id IN (?, ?) AND deleted_at IS NULL AND holes_scored >= 1 ${dateClause}
    GROUP BY user_id, course_slug
  `).bind(viewerId, friendId, ...dateBind).all();

  const byCourse = new Map();
  for (const r of res.results || []) {
    if (!byCourse.has(r.course_slug)) byCourse.set(r.course_slug, { courseSlug: r.course_slug });
    const entry = byCourse.get(r.course_slug);
    const prefix = r.user_id === viewerId ? 'my' : 'friend';
    entry[`${prefix}Rounds`] = Number(r.rounds);
    entry[`${prefix}Avg`] = r.avg_to_par != null ? Number(r.avg_to_par) : null;
    entry[`${prefix}Best`] = r.best_to_par != null ? Number(r.best_to_par) : null;
  }

  return [...byCourse.values()]
    .filter(c => c.myRounds > 0 && c.friendRounds > 0)
    .sort((a, b) => (b.myRounds + b.friendRounds) - (a.myRounds + a.friendRounds) || a.courseSlug.localeCompare(b.courseSlug));
}

async function computeCourseHolesComparison(db, viewerId, friendId, courseSlug, { period, since, now }) {
  const dateClause = since ? 'AND r.played_date >= ?' : '';
  const dateBind = since ? [since] : [];
  const [rowsRes, courseStats] = await Promise.all([
    db.prepare(`
      SELECT
        rh.user_id,
        rh.hole_n,
        MAX(rh.par) AS par,
        AVG(rh.strokes - rh.par) AS avg_to_par
      FROM round_holes rh
      JOIN rounds r
        ON r.user_id = rh.user_id AND r.course_slug = rh.course_slug AND r.round_id = rh.round_id
      WHERE rh.user_id IN (?, ?) AND rh.course_slug = ? AND r.deleted_at IS NULL ${dateClause}
        AND rh.picked = 0 AND rh.strokes IS NOT NULL AND rh.par IS NOT NULL
      GROUP BY rh.user_id, rh.hole_n
      ORDER BY rh.hole_n ASC
    `).bind(viewerId, friendId, courseSlug, ...dateBind).all(),
    getCourseStats(db, courseSlug, { period, now }),
  ]);

  const byHole = new Map();
  const touch = (n, par) => {
    if (!byHole.has(n)) byHole.set(n, { holeN: n, par: par ?? null, myToPar: null, friendToPar: null, courseToPar: null });
    const h = byHole.get(n);
    if (h.par == null && par != null) h.par = par;
    return h;
  };
  for (const r of rowsRes.results || []) {
    const h = touch(Number(r.hole_n), Number(r.par));
    if (r.user_id === viewerId) h.myToPar = Number(r.avg_to_par);
    else h.friendToPar = Number(r.avg_to_par);
  }
  if (courseStats?.ok && courseStats.enoughData) {
    for (const ch of courseStats.holes || []) {
      const h = touch(ch.holeN, ch.par);
      h.courseToPar = ch.avgToPar;
    }
  }
  return [...byHole.values()].sort((a, b) => a.holeN - b.holeN);
}

async function computeClubDistances(db, userId, { courseSlug, sinceMs }) {
  const where = [
    's.user_id = ?',
    's.outcome = \'played\'',
    's.is_putt = 0',
    's.suspect = 0',
    's.length_m IS NOT NULL',
    's.length_m > 0',
    '(rs.deleted_at IS NULL)',
  ];
  const binds = [userId];
  if (courseSlug) { where.push('s.course_slug = ?'); binds.push(courseSlug); }
  if (sinceMs) { where.push('s.at >= ?'); binds.push(sinceMs); }

  const res = await db.prepare(`
    SELECT s.club, s.length_m, s.shot_json
    FROM shots s
    LEFT JOIN round_shot_sets rs
      ON rs.user_id = s.user_id AND rs.course_slug = s.course_slug AND rs.round_id = s.round_id
    WHERE ${where.join(' AND ')}
  `).bind(...binds).all();

  const byClub = new Map();
  for (const row of res.results || []) {
    let parsed = null;
    try { parsed = JSON.parse(row.shot_json); } catch { continue; }
    if (parsed?.inHazard) continue;
    const fa = Number(parsed?.fromAccuracy);
    const ta = Number(parsed?.toAccuracy);
    if (!Number.isFinite(fa) || fa < 0 || fa > MEASURABLE_ACCURACY_M) continue;
    if (!Number.isFinite(ta) || ta < 0 || ta > MEASURABLE_ACCURACY_M) continue;
    if (!byClub.has(row.club)) byClub.set(row.club, []);
    byClub.get(row.club).push(Number(row.length_m));
  }

  const stats = new Map();
  for (const [club, lengths] of byClub) {
    if (lengths.length < LEAST_CLUB_SHOTS) continue;
    const sorted = lengths.sort((a, b) => a - b);
    const earnest = sorted.slice(Math.floor(sorted.length / 3));
    stats.set(club, { typical: earnest[earnest.length >> 1], shots: sorted.length });
  }
  return stats;
}

export async function compareFriends(db, viewerId, friendId, {
  course = 'all',
  period = 'all',
  now = Date.now(),
} = {}) {
  if (!viewerId || !friendId || viewerId === friendId) {
    return { ok: false, status: 400, error: 'Ogiltig spelare att jämföra med.' };
  }
  const allowed = await areAcceptedFriends(db, viewerId, friendId);
  if (!allowed) {
    return { ok: false, status: 403, error: 'Ni måste vara vänner för att jämföra statistik.' };
  }

  const courseSlug = course && course !== 'all' && SLUG_RE.test(course) ? course : null;
  const cleanPeriod = ['all', 'season', '90', '90d', '30', '30d'].includes(period) ? period : 'all';
  const since = periodStartDate(cleanPeriod, now);
  const sinceMs = since ? Date.parse(since) : null;

  const [mePlayer, friendPlayer, meStats, friendStats, sharedCourses, myClubs, friendClubs] = await Promise.all([
    loadPlayerSummary(db, viewerId),
    loadPlayerSummary(db, friendId),
    computePlayerStats(db, viewerId, { courseSlug, since }),
    computePlayerStats(db, friendId, { courseSlug, since }),
    computeSharedCourses(db, viewerId, friendId, { since }),
    computeClubDistances(db, viewerId, { courseSlug, sinceMs }),
    computeClubDistances(db, friendId, { courseSlug, sinceMs }),
  ]);

  if (!mePlayer || !friendPlayer) {
    return { ok: false, status: 404, error: 'Spelaren hittades inte.' };
  }

  const holes = courseSlug
    ? await computeCourseHolesComparison(db, viewerId, friendId, courseSlug, { period: cleanPeriod, since, now })
    : [];

  const clubIds = new Set([...myClubs.keys(), ...friendClubs.keys()]);
  const clubs = [...clubIds].map(club => ({
    club,
    myTypical: myClubs.get(club)?.typical ?? null,
    myShots: myClubs.get(club)?.shots ?? 0,
    friendTypical: friendClubs.get(club)?.typical ?? null,
    friendShots: friendClubs.get(club)?.shots ?? 0,
  })).sort((a, b) => Math.max(b.myTypical ?? 0, b.friendTypical ?? 0) - Math.max(a.myTypical ?? 0, a.friendTypical ?? 0));

  return {
    ok: true,
    course: courseSlug ?? 'all',
    period: cleanPeriod,
    me: { player: mePlayer, stats: meStats },
    friend: { player: friendPlayer, stats: friendStats },
    sharedCourses,
    holes,
    clubs,
  };
}
