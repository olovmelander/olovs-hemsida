/* Anonymous course statistics & course leaderboards (public opt-in + friends).
   Queries normalized columns on `rounds` and `round_holes` in Cloudflare D1.
   Never returns user emails; enforces strict privacy & picked-hole rules. */
import { acceptedFriendIds } from './friends.mjs';

const SLUG_RE = /^[a-z0-9-]{1,64}$/;
const DAY_MS = 86400000;

export const MIN_COURSE_STATS_PLAYERS = 3;

export function periodStartDate(period, now = Date.now()) {
  if (period === 'season') {
    return `${new Date(now).getUTCFullYear()}-01-01`;
  }
  if (period === '30d' || period === '30') {
    return new Date(now - 30 * DAY_MS).toISOString().slice(0, 10);
  }
  if (period === '90d' || period === '90') {
    return new Date(now - 90 * DAY_MS).toISOString().slice(0, 10);
  }
  return null;
}

export async function getCourseStats(db, slug, {
  period = 'all',
  tee = '',
  now = Date.now(),
  minPlayers = MIN_COURSE_STATS_PLAYERS,
} = {}) {
  if (!SLUG_RE.test(slug || '')) {
    return { ok: false, status: 400, error: 'Ogiltig bana.' };
  }
  const since = periodStartDate(period, now);
  const teeClean = typeof tee === 'string' && tee.trim() ? tee.trim().slice(0, 64) : null;

  const where = [
    'r.course_slug = ?',
    'r.deleted_at IS NULL',
    'COALESCE(p.contribute_course_stats, 1) = 1',
    'r.holes_scored >= 1',
    'r.strokes >= r.holes_scored',
    'r.to_par >= -25',
  ];
  const binds = [slug];
  if (since) { where.push('r.played_date >= ?'); binds.push(since); }
  if (teeClean) { where.push('r.tee = ?'); binds.push(teeClean); }
  const whereSql = where.join(' AND ');

  const summaryRow = await db.prepare(`
    SELECT
      COUNT(*) AS total_rounds,
      COUNT(DISTINCT r.user_id) AS unique_players,
      SUM(CASE WHEN r.picked_holes = 0 AND r.holes_scored = r.hole_count AND r.hole_count >= 9 THEN 1 ELSE 0 END) AS full_rounds,
      AVG(CASE WHEN r.holes_scored >= 9 THEN (r.to_par * 18.0 / r.holes_scored) END) AS avg_to_par_per18,
      MIN(CASE WHEN r.picked_holes = 0 AND r.holes_scored = r.hole_count AND r.hole_count >= 9 THEN r.to_par END) AS best_to_par_full,
      AVG(CASE WHEN r.points IS NOT NULL AND r.holes_played = r.hole_count AND r.hole_count >= 9 THEN r.points END) AS avg_points,
      SUM(r.fairways_hit) AS fw_hit,
      SUM(r.fairways_tried) AS fw_tried,
      SUM(r.greens_hit) AS gir_hit,
      SUM(r.greens_tried) AS gir_tried,
      SUM(CASE WHEN r.greens_tried > 0 THEN r.putts ELSE 0 END) AS putts_total
    FROM rounds r
    LEFT JOIN player_profile p ON p.user_id = r.user_id
    WHERE ${whereSql}
  `).bind(...binds).first();

  const totalRounds = Number(summaryRow?.total_rounds) || 0;
  const uniquePlayers = Number(summaryRow?.unique_players) || 0;

  if (uniquePlayers < minPlayers) {
    return {
      ok: true,
      courseSlug: slug,
      period,
      tee: teeClean,
      enoughData: false,
      minPlayers,
      uniquePlayers,
      totalRounds,
      tees: [],
      summary: null,
      holes: [],
    };
  }

  const teesRes = await db.prepare(`
    SELECT DISTINCT r.tee
    FROM rounds r
    LEFT JOIN player_profile p ON p.user_id = r.user_id
    WHERE r.course_slug = ? AND r.deleted_at IS NULL
      AND COALESCE(p.contribute_course_stats, 1) = 1
      AND r.tee IS NOT NULL AND r.tee != ''
    ORDER BY r.tee ASC
  `).bind(slug).all();

  const holesRes = await db.prepare(`
    SELECT
      rh.hole_n,
      MAX(rh.par) AS par,
      COUNT(*) AS rounds,
      AVG(rh.strokes) AS avg_strokes,
      AVG(rh.strokes - rh.par) AS avg_to_par,
      MIN(rh.strokes) AS best_strokes,
      SUM(CASE WHEN rh.strokes - rh.par <= -2 THEN 1 ELSE 0 END) AS eagles,
      SUM(CASE WHEN rh.strokes - rh.par = -1 THEN 1 ELSE 0 END) AS birdies,
      SUM(CASE WHEN rh.strokes - rh.par = 0 THEN 1 ELSE 0 END) AS pars,
      SUM(CASE WHEN rh.strokes - rh.par = 1 THEN 1 ELSE 0 END) AS bogeys,
      SUM(CASE WHEN rh.strokes - rh.par >= 2 THEN 1 ELSE 0 END) AS doubles_plus,
      SUM(CASE WHEN rh.par >= 4 AND rh.fairway = 'hit' THEN 1 ELSE 0 END) AS fw_hit,
      SUM(CASE WHEN rh.par >= 4 AND rh.fairway = 'left' THEN 1 ELSE 0 END) AS fw_left,
      SUM(CASE WHEN rh.par >= 4 AND rh.fairway = 'right' THEN 1 ELSE 0 END) AS fw_right,
      SUM(CASE WHEN rh.par >= 4 AND rh.fairway IS NOT NULL THEN 1 ELSE 0 END) AS fw_tried,
      SUM(CASE WHEN rh.gir = 1 THEN 1 ELSE 0 END) AS gir_hit,
      SUM(CASE WHEN rh.gir IS NOT NULL THEN 1 ELSE 0 END) AS gir_tried,
      AVG(rh.putts) AS avg_putts
    FROM round_holes rh
    JOIN rounds r
      ON r.user_id = rh.user_id AND r.course_slug = rh.course_slug AND r.round_id = rh.round_id
    LEFT JOIN player_profile p ON p.user_id = r.user_id
    WHERE ${whereSql}
      AND rh.picked = 0
      AND rh.strokes IS NOT NULL
      AND rh.par IS NOT NULL
    GROUP BY rh.hole_n
    ORDER BY rh.hole_n ASC
  `).bind(...binds).all();

  const holes = (holesRes.results || []).map(h => {
    const fwTried = Number(h.fw_tried) || 0;
    const girTried = Number(h.gir_tried) || 0;
    return {
      holeN: Number(h.hole_n),
      par: Number(h.par),
      rounds: Number(h.rounds),
      avgStrokes: Number(h.avg_strokes),
      avgToPar: Number(h.avg_to_par),
      best: Number(h.best_strokes),
      distribution: {
        better: Number(h.eagles) || 0,
        birdie: Number(h.birdies) || 0,
        par: Number(h.pars) || 0,
        bogey: Number(h.bogeys) || 0,
        double: Number(h.doubles_plus) || 0,
      },
      fairwayRate: fwTried ? Number(h.fw_hit) / fwTried : null,
      fairwayLeftRate: fwTried ? Number(h.fw_left) / fwTried : null,
      fairwayRightRate: fwTried ? Number(h.fw_right) / fwTried : null,
      girRate: girTried ? Number(h.gir_hit) / girTried : null,
      avgPutts: h.avg_putts != null ? Number(h.avg_putts) : null,
      difficultyRank: null,
    };
  });

  // Rank holes hardest (1) to easiest (N) by average strokes over par.
  const ranked = [...holes].sort((a, b) => b.avgToPar - a.avgToPar || a.holeN - b.holeN);
  ranked.forEach((hole, idx) => { hole.difficultyRank = idx + 1; });

  const fwTried = Number(summaryRow.fw_tried) || 0;
  const girTried = Number(summaryRow.gir_tried) || 0;

  return {
    ok: true,
    courseSlug: slug,
    period,
    tee: teeClean,
    enoughData: true,
    minPlayers,
    uniquePlayers,
    totalRounds,
    tees: (teesRes.results || []).map(t => t.tee),
    summary: {
      fullRounds: Number(summaryRow.full_rounds) || 0,
      avgToParPer18: summaryRow.avg_to_par_per18 != null ? Number(summaryRow.avg_to_par_per18) : null,
      bestToParFull: summaryRow.best_to_par_full != null ? Number(summaryRow.best_to_par_full) : null,
      avgPoints: summaryRow.avg_points != null ? Number(summaryRow.avg_points) : null,
      fairwayRate: fwTried ? Number(summaryRow.fw_hit) / fwTried : null,
      girRate: girTried ? Number(summaryRow.gir_hit) / girTried : null,
      puttsPerGreen: girTried ? Number(summaryRow.putts_total) / girTried : null,
      hardestHole: ranked[0] ? { holeN: ranked[0].holeN, par: ranked[0].par, avgToPar: ranked[0].avgToPar } : null,
      easiestHole: ranked.at(-1) ? { holeN: ranked.at(-1).holeN, par: ranked.at(-1).par, avgToPar: ranked.at(-1).avgToPar } : null,
    },
    holes,
  };
}

function assignRanks(entries, metric) {
  let prevKey = null;
  let prevRank = 0;
  return entries.map((entry, idx) => {
    const key = metric === 'stableford' ? `${entry.points}` : `${entry.toPar}|${entry.strokes}`;
    const rank = key === prevKey ? prevRank : idx + 1;
    prevKey = key;
    prevRank = rank;
    return { ...entry, rank };
  });
}

function formatLeaderboardRow(row, viewerId) {
  const showAvatar = row.show_avatar !== 0;
  return {
    userId: row.user_id,
    displayName: row.display_name || row.user_name || 'Golfare',
    handle: row.handle ?? null,
    image: showAvatar ? (row.user_image ?? null) : null,
    isSelf: viewerId ? row.user_id === viewerId : false,
    isPublic: Boolean(row.public_leaderboards),
    roundId: Number(row.round_id),
    playedDate: row.played_date,
    tee: row.tee ?? null,
    handicap: row.handicap ?? null,
    holeCount: Number(row.hole_count),
    holesPlayed: Number(row.holes_played),
    holesScored: Number(row.holes_scored),
    strokes: Number(row.strokes),
    toPar: Number(row.to_par),
    points: row.points != null ? Number(row.points) : null,
  };
}

export async function getCourseLeaderboard(db, slug, {
  viewerId = null,
  scope = 'public',
  metric = 'stroke',
  period = 'season',
  holes = 'full',
  tee = '',
  limit = 50,
  now = Date.now(),
} = {}) {
  if (!SLUG_RE.test(slug || '')) {
    return { ok: false, status: 400, error: 'Ogiltig bana.' };
  }
  const cleanScope = scope === 'friends' ? 'friends' : 'public';
  const cleanMetric = metric === 'stableford' ? 'stableford' : 'stroke';
  const cleanHoles = holes === '9' ? '9' : 'full';
  const cleanPeriod = ['season', 'all', '30d', '90d'].includes(period) ? period : 'season';
  const cleanLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const since = periodStartDate(cleanPeriod, now);
  const teeClean = typeof tee === 'string' && tee.trim() ? tee.trim().slice(0, 64) : null;

  if (cleanScope === 'friends' && !viewerId) {
    return { ok: false, status: 401, error: 'Logga in för att se vänners topplista.' };
  }

  const qualWhere = ['r.course_slug = ?', 'r.deleted_at IS NULL'];
  const qualBinds = [slug];
  if (since) { qualWhere.push('r.played_date >= ?'); qualBinds.push(since); }
  if (teeClean) { qualWhere.push('r.tee = ?'); qualBinds.push(teeClean); }

  if (cleanMetric === 'stroke') {
    if (cleanHoles === '9') {
      qualWhere.push('r.picked_holes = 0 AND r.holes_scored = 9 AND r.strokes >= 9 AND r.to_par >= -15');
    } else {
      qualWhere.push('r.picked_holes = 0 AND r.holes_scored = r.hole_count AND r.hole_count >= 9 AND r.strokes >= r.holes_scored AND r.to_par >= -25');
    }
  } else {
    if (cleanHoles === '9') {
      qualWhere.push('r.points IS NOT NULL AND r.handicap IS NOT NULL AND r.holes_played = 9 AND r.points <= 45');
    } else {
      qualWhere.push('r.points IS NOT NULL AND r.handicap IS NOT NULL AND r.holes_played = r.hole_count AND r.hole_count >= 9 AND r.points <= r.holes_played * 5');
    }
  }

  const orderBy = cleanMetric === 'stableford'
    ? 'r.points DESC, r.to_par ASC, r.played_date DESC, COALESCE(r.ended_at, r.updated_at) DESC'
    : 'r.to_par ASC, r.strokes ASC, r.played_date DESC, COALESCE(r.ended_at, r.updated_at) DESC';
  const outerOrder = cleanMetric === 'stableford'
    ? 'points DESC, to_par ASC, played_date DESC'
    : 'to_par ASC, strokes ASC, played_date DESC';

  if (cleanScope === 'friends') {
    const friendIds = await acceptedFriendIds(db, viewerId);
    const allowed = [viewerId, ...friendIds];
    const placeholders = allowed.map(() => '?').join(',');
    const rows = await db.prepare(`
      WITH ranked AS (
        SELECT
          r.user_id, r.round_id, r.played_date, r.tee, r.handicap,
          r.hole_count, r.holes_played, r.holes_scored, r.strokes, r.to_par, r.points,
          u.name AS user_name, u.image AS user_image,
          p.display_name, p.handle, p.show_avatar, p.public_leaderboards,
          ROW_NUMBER() OVER (PARTITION BY r.user_id ORDER BY ${orderBy}) AS rn
        FROM rounds r
        JOIN user u ON u.id = r.user_id
        LEFT JOIN player_profile p ON p.user_id = r.user_id
        WHERE ${qualWhere.join(' AND ')} AND r.user_id IN (${placeholders})
      )
      SELECT * FROM ranked WHERE rn = 1 ORDER BY ${outerOrder} LIMIT ?
    `).bind(...qualBinds, ...allowed, cleanLimit).all();

    const entries = assignRanks((rows.results || []).map(r => formatLeaderboardRow(r, viewerId)), cleanMetric);
    const myEntry = entries.find(e => e.isSelf) ?? null;
    return {
      ok: true,
      courseSlug: slug,
      scope: cleanScope,
      metric: cleanMetric,
      period: cleanPeriod,
      holes: cleanHoles,
      tee: teeClean,
      entries,
      myEntry,
    };
  }

  // Public leaderboard: opted-in players only (public_leaderboards = 1).
  const pubRows = await db.prepare(`
    WITH ranked AS (
      SELECT
        r.user_id, r.round_id, r.played_date, r.tee, r.handicap,
        r.hole_count, r.holes_played, r.holes_scored, r.strokes, r.to_par, r.points,
        u.name AS user_name, u.image AS user_image,
        p.display_name, p.handle, p.show_avatar, p.public_leaderboards,
        ROW_NUMBER() OVER (PARTITION BY r.user_id ORDER BY ${orderBy}) AS rn
      FROM rounds r
      JOIN user u ON u.id = r.user_id
      JOIN player_profile p ON p.user_id = r.user_id AND p.public_leaderboards = 1
      WHERE ${qualWhere.join(' AND ')}
    )
    SELECT * FROM ranked WHERE rn = 1 ORDER BY ${outerOrder} LIMIT ?
  `).bind(...qualBinds, cleanLimit).all();

  const entries = assignRanks((pubRows.results || []).map(r => formatLeaderboardRow(r, viewerId)), cleanMetric);
  let myEntry = entries.find(e => e.isSelf) ?? null;

  // If viewer is signed in and has a qualifying round but is not opted in (or outside top limit),
  // compute their private placement privately without exposing them to others.
  if (viewerId && !myEntry) {
    const ownRow = await db.prepare(`
      SELECT
        r.user_id, r.round_id, r.played_date, r.tee, r.handicap,
        r.hole_count, r.holes_played, r.holes_scored, r.strokes, r.to_par, r.points,
        u.name AS user_name, u.image AS user_image,
        p.display_name, p.handle, p.show_avatar, COALESCE(p.public_leaderboards, 0) AS public_leaderboards
      FROM rounds r
      JOIN user u ON u.id = r.user_id
      LEFT JOIN player_profile p ON p.user_id = r.user_id
      WHERE ${qualWhere.join(' AND ')} AND r.user_id = ?
      ORDER BY ${orderBy}
      LIMIT 1
    `).bind(...qualBinds, viewerId).first();

    if (ownRow) {
      const formatted = formatLeaderboardRow(ownRow, viewerId);
      const ahead = entries.filter(e => (
        cleanMetric === 'stableford'
          ? e.points > formatted.points
          : (e.toPar < formatted.toPar || (e.toPar === formatted.toPar && e.strokes < formatted.strokes))
      )).length;
      myEntry = { ...formatted, rank: ahead + 1 };
    }
  }

  return {
    ok: true,
    courseSlug: slug,
    scope: cleanScope,
    metric: cleanMetric,
    period: cleanPeriod,
    holes: cleanHoles,
    tee: teeClean,
    entries,
    myEntry,
  };
}
