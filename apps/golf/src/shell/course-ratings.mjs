/* Official Swedish SGF Course Rating (CR) & Slope Rating tables for Banvy's
   rated layouts, plus pure World Handicap System (WHS) calculations:
   - Exact HCP (1 decimal) -> automatic Spelhandicap (Course Handicap) per tee
   - Net Double Bogey caps & "Klar för Min Golf" post-round summary
   - Per-round Score Differential & rolling Banvy WHS Handicap Index trend

   All ratings live outside the SHA-256 course pack pipeline so updating a club's
   slope table never requires re-baking 3D course startup data. Unrated courses
   (such as korthålsbanan or 9-hole layouts without verified SGF certificates)
   return null and fall back smoothly to manual Spelhandicap. */
import { MAX_HANDICAP, MIN_HANDICAP, stablefordPoints, strokesReceived } from '../map/map-score.mjs';

export const RATING_GENDERS = Object.freeze(['men', 'women']);
export const GENDER_LABELS = Object.freeze({ men: 'Herr', women: 'Dam' });
export const MIN_GOLF_URL = 'https://mingolf.golf.se';

/* Verified SGF/club CR & Slope entries keyed by course slug -> { par, holes, approx?, men, women }.
   Tee keys match apps/golf/public/courses/index.json tees.names verbatim. */
export const COURSE_RATINGS = Object.freeze({
  angso: Object.freeze({
    par: 72, holes: 18,
    men: Object.freeze({
      Vit: Object.freeze({ cr: 73.0, slope: 133 }),
      Gul: Object.freeze({ cr: 70.9, slope: 128 }),
      Blå: Object.freeze({ cr: 67.7, slope: 121 }),
      Röd: Object.freeze({ cr: 64.2, slope: 116 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 77.0, slope: 130 }),
      Blå: Object.freeze({ cr: 73.0, slope: 123 }),
      Röd: Object.freeze({ cr: 68.9, slope: 114 }),
      Ora: Object.freeze({ cr: 63.3, slope: 101 }),
    }),
  }),
  norrfallsviken: Object.freeze({
    par: 73, holes: 18,
    men: Object.freeze({
      Gul: Object.freeze({ cr: 72.5, slope: 128 }),
      Röd: Object.freeze({ cr: 68.9, slope: 121 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 78.9, slope: 134 }),
      Röd: Object.freeze({ cr: 74.6, slope: 125 }),
      Orange: Object.freeze({ cr: 68.7, slope: 112 }),
    }),
  }),
  puttom: Object.freeze({
    par: 72, holes: 18,
    men: Object.freeze({
      Vit: Object.freeze({ cr: 73.1, slope: 146 }),
      Gul: Object.freeze({ cr: 71.3, slope: 142 }),
      Röd: Object.freeze({ cr: 67.3, slope: 134 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 77.6, slope: 142 }),
      Röd: Object.freeze({ cr: 72.7, slope: 131 }),
      Orange: Object.freeze({ cr: 67.4, slope: 121 }),
    }),
  }),
  upsala: Object.freeze({
    par: 72, holes: 18,
    men: Object.freeze({
      62: Object.freeze({ cr: 74.5, slope: 140 }),
      59: Object.freeze({ cr: 72.5, slope: 139 }),
      56: Object.freeze({ cr: 71.3, slope: 135 }),
      51: Object.freeze({ cr: 69.5, slope: 130 }),
      47: Object.freeze({ cr: 67.2, slope: 125 }),
    }),
    women: Object.freeze({
      59: Object.freeze({ cr: 78.2, slope: 142 }),
      56: Object.freeze({ cr: 76.4, slope: 139 }),
      51: Object.freeze({ cr: 73.8, slope: 138 }),
      47: Object.freeze({ cr: 71.3, slope: 130 }),
      42: Object.freeze({ cr: 68.6, slope: 124 }),
    }),
  }),
  johannesberg: Object.freeze({
    par: 72, holes: 18, approx: true,
    men: Object.freeze({
      Vit: Object.freeze({ cr: 74.2, slope: 135 }),
      Gul: Object.freeze({ cr: 71.9, slope: 130 }),
      Blå: Object.freeze({ cr: 69.4, slope: 125 }),
      Röd: Object.freeze({ cr: 68.3, slope: 123 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 77.9, slope: 137 }),
      Blå: Object.freeze({ cr: 74.8, slope: 131 }),
      Röd: Object.freeze({ cr: 73.4, slope: 128 }),
      Orange: Object.freeze({ cr: 67.3, slope: 115 }),
    }),
  }),
  veckefjarden: Object.freeze({
    par: 72, holes: 18,
    men: Object.freeze({
      65: Object.freeze({ cr: 75.5, slope: 144 }),
      61: Object.freeze({ cr: 73.9, slope: 141 }),
      58: Object.freeze({ cr: 72.2, slope: 138 }),
      55: Object.freeze({ cr: 70.7, slope: 135 }),
      48: Object.freeze({ cr: 67.0, slope: 128 }),
    }),
    women: Object.freeze({
      58: Object.freeze({ cr: 78.4, slope: 145 }),
      55: Object.freeze({ cr: 76.6, slope: 141 }),
      48: Object.freeze({ cr: 72.1, slope: 131 }),
      40: Object.freeze({ cr: 67.4, slope: 121 }),
    }),
  }),
  visby: Object.freeze({
    par: 72, holes: 18,
    men: Object.freeze({
      63: Object.freeze({ cr: 73.5, slope: 134 }),
      59: Object.freeze({ cr: 71.4, slope: 127 }),
      55: Object.freeze({ cr: 70.4, slope: 118 }),
      51: Object.freeze({ cr: 66.9, slope: 117 }),
    }),
    women: Object.freeze({
      59: Object.freeze({ cr: 77.3, slope: 139 }),
      55: Object.freeze({ cr: 75.3, slope: 134 }),
      51: Object.freeze({ cr: 72.1, slope: 123 }),
    }),
  }),
  tortuna: Object.freeze({
    par: 71, holes: 18,
    men: Object.freeze({
      Gul: Object.freeze({ cr: 68.5, slope: 122 }),
      Blå: Object.freeze({ cr: 65.8, slope: 117 }),
      Röd: Object.freeze({ cr: 64.0, slope: 114 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 73.6, slope: 126 }),
      Röd: Object.freeze({ cr: 68.2, slope: 115 }),
      Orange: Object.freeze({ cr: 66.0, slope: 110 }),
    }),
  }),
  lidingo: Object.freeze({
    par: 70, holes: 18,
    men: Object.freeze({
      Vit: Object.freeze({ cr: 71.9, slope: 134 }),
      Gul: Object.freeze({ cr: 69.6, slope: 129 }),
      Blå: Object.freeze({ cr: 68.2, slope: 126 }),
      Röd: Object.freeze({ cr: 65.5, slope: 119 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 75.6, slope: 131 }),
      Blå: Object.freeze({ cr: 74.0, slope: 128 }),
      Röd: Object.freeze({ cr: 70.2, slope: 120 }),
    }),
  }),
  'bro-hof-stadium': Object.freeze({
    par: 72, holes: 18,
    men: Object.freeze({
      Vit: Object.freeze({ cr: 77.3, slope: 140 }),
      Gul: Object.freeze({ cr: 73.1, slope: 132 }),
      Blå: Object.freeze({ cr: 72.0, slope: 130 }),
      Röd: Object.freeze({ cr: 67.9, slope: 122 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 80.1, slope: 139 }),
      Blå: Object.freeze({ cr: 78.9, slope: 137 }),
      Röd: Object.freeze({ cr: 73.8, slope: 126 }),
    }),
  }),
  'bro-hof-castle': Object.freeze({
    par: 72, holes: 18,
    men: Object.freeze({
      Vit: Object.freeze({ cr: 74.2, slope: 145 }),
      Gul: Object.freeze({ cr: 71.2, slope: 139 }),
      Blå: Object.freeze({ cr: 68.9, slope: 133 }),
      Röd: Object.freeze({ cr: 65.3, slope: 127 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 77.6, slope: 144 }),
      Blå: Object.freeze({ cr: 74.7, slope: 138 }),
      Röd: Object.freeze({ cr: 70.1, slope: 128 }),
    }),
  }),
  tjusta: Object.freeze({
    par: 72, holes: 18,
    men: Object.freeze({
      Gul: Object.freeze({ cr: 71.2, slope: 127 }),
      Röd: Object.freeze({ cr: 66.9, slope: 117 }),
    }),
    women: Object.freeze({
      Gul: Object.freeze({ cr: 77.3, slope: 142 }),
      Röd: Object.freeze({ cr: 71.9, slope: 130 }),
    }),
  }),
});

const round1 = value => Math.round(value * 10) / 10;

export const DEFAULT_HCP_PROFILE = Object.freeze({ exact: null, gender: 'men', targetHcp: null });

export function normalizeExactHandicap(value) {
  if (value === null || value === undefined || value === '') return null;
  const text = typeof value === 'string' ? value.trim().replace(',', '.') : value;
  const n = Number(text);
  if (!Number.isFinite(n)) return null;
  return round1(Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, n)));
}

export function normalizeHcpProfile(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_HCP_PROFILE };
  const exact = normalizeExactHandicap(raw.exact);
  const gender = raw.gender === 'women' ? 'women' : 'men';
  const rawTarget = raw.targetHcp === null || raw.targetHcp === undefined || raw.targetHcp === ''
    ? null
    : Number(String(raw.targetHcp).replace(',', '.'));
  const targetHcp = rawTarget !== null && Number.isFinite(rawTarget)
    ? Math.max(0, Math.min(MAX_HANDICAP, Math.round(rawTarget)))
    : null;
  return { exact, gender, targetHcp };
}

export function parseHcpProfile(text) {
  if (!text) return { ...DEFAULT_HCP_PROFILE };
  try {
    return normalizeHcpProfile(JSON.parse(text));
  } catch {
    return { ...DEFAULT_HCP_PROFILE };
  }
}

/* Look up CR & Slope for a course slug + tee label + rating gender. */
export function teeRating(slug, teeName, gender = 'men') {
  const course = COURSE_RATINGS[slug];
  if (!course || !teeName) return null;
  const g = gender === 'women' ? 'women' : 'men';
  const label = String(teeName).trim();
  const table = course[g];
  if (!table) return null;
  const hit = table[label]
    || Object.entries(table).find(([k]) => k.toLowerCase() === label.toLowerCase())?.[1]
    || null;
  if (!hit) return null;
  return {
    cr: hit.cr,
    slope: hit.slope,
    par: course.par,
    holes: course.holes,
    gender: g,
    tee: label,
    approx: Boolean(course.approx),
  };
}

/* Official WHS 2024+ Course Handicap (Spelhandicap):
   18 holes: round(HI * (Slope / 113) + (CR - Par))
   9 holes (on an 18-hole rated layout): round((HI / 2) * (Slope / 113) + (CR - Par) / 2) */
export function courseHandicap(exactHcp, rating, holesToPlay = 18) {
  const hi = normalizeExactHandicap(exactHcp);
  if (hi === null || !rating || !Number.isFinite(rating.cr) || !Number.isFinite(rating.slope) || !Number.isFinite(rating.par)) {
    return null;
  }
  const nine = holesToPlay === 9 && rating.holes === 18;
  const raw = nine
    ? (hi / 2) * (rating.slope / 113) + (rating.cr - rating.par) / 2
    : hi * (rating.slope / 113) + (rating.cr - rating.par);
  return Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, Math.round(raw)));
}

/* Resolve the best playing handicap (SHCP) for a course & tee:
   uses Exact HCP + CR/Slope automatically when available, else falls back cleanly. */
export function resolvePlayingHandicap({ slug, teeName, hcpProfile, fallbackHandicap = null, holesToPlay = 18 }) {
  const profile = normalizeHcpProfile(hcpProfile);
  const rating = teeRating(slug, teeName, profile.gender);
  if (profile.exact !== null && rating) {
    const auto = courseHandicap(profile.exact, rating, holesToPlay);
    return { handicap: auto, auto: true, rating, exact: profile.exact, gender: profile.gender };
  }
  const fallback = Number.isFinite(fallbackHandicap)
    ? Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, Math.round(fallbackHandicap)))
    : profile.exact !== null
      ? Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, Math.round(profile.exact)))
      : null;
  return { handicap: fallback, auto: false, rating, exact: profile.exact, gender: profile.gender };
}

/* WHS Net Double Bogey ceiling for one hole: Par + 2 + strokes received. */
export function netDoubleBogeyCap(par, received = 0) {
  if (!Number.isFinite(par)) return null;
  return Math.max(1, Math.round(par) + 2 + (Number.isFinite(received) ? Math.round(received) : 0));
}

/* Format CR/Slope badge in Swedish decimal comma style: "CR 70,9 · Slope 128". */
export function formatRating(rating) {
  if (!rating) return '';
  return `CR ${rating.cr.toFixed(1).replace('.', ',')} · Slope ${rating.slope}`;
}

export function formatExactHcp(value) {
  const n = normalizeExactHandicap(value);
  if (n === null) return '';
  return n < 0 ? `−${Math.abs(n).toFixed(1).replace('.', ',')}` : n.toFixed(1).replace('.', ',');
}

/* Score Differential for an 18-hole adjusted gross score: (113 / Slope) * (AdjGross - CR). */
export function scoreDifferential18(adjustedGross, rating) {
  if (!Number.isFinite(adjustedGross) || !rating || !Number.isFinite(rating.cr) || !Number.isFinite(rating.slope)) return null;
  return round1((113 / rating.slope) * (adjustedGross - rating.cr));
}

/* Build a complete "Klar för Min Golf" summary for any saved round record.
   Uses hole stroke indices from record.holeIndices or optional holeMeta when present;
   if indices are missing, falls back to even allocation across holes so Net Double Bogey
   still estimates cleanly while marking exactAllocation = false. */
export function minGolfSummary(record, { holeMeta = null, gender = null } = {}) {
  if (!record || !Array.isArray(record.holes) || !record.holes.length) return null;
  const g = gender || record.ratingGender || 'men';
  const storedRating = Number.isFinite(record.cr) && Number.isFinite(record.slope)
    ? { cr: record.cr, slope: record.slope, par: (record.pars || []).reduce((s, p) => s + (p || 0), 0) || record.totals?.par || 72, holes: record.holeCount || 18, gender: g, tee: record.tee || '' }
    : teeRating(record.course, record.tee, g);
  const shcp = Number.isFinite(record.handicap) ? Math.round(record.handicap) : null;
  const holeCount = record.holeCount || record.pars?.length || 18;

  // Build index lookup from record.holeIndices (array indexed by hole n-1) or passed holeMeta.
  const metaHoles = [];
  for (let i = 0; i < holeCount; i++) {
    const n = i + 1;
    const fromMeta = Array.isArray(holeMeta) ? holeMeta.find(h => h.n === n) : null;
    const fromArr = Array.isArray(record.holeIndices) ? record.holeIndices[i] : null;
    const par = fromMeta?.par ?? record.pars?.[i] ?? record.holes.find(h => h.n === n)?.par ?? 4;
    const index = Number.isFinite(fromMeta?.index) ? fromMeta.index : (Number.isFinite(fromArr) ? fromArr : null);
    metaHoles.push({ n, par, index });
  }
  const hasIndices = metaHoles.length > 0 && metaHoles.every(h => Number.isFinite(h.index));
  const evenReceived = (n) => {
    if (shcp === null) return 0;
    const whole = Math.floor(Math.abs(shcp) / holeCount);
    const rest = Math.abs(shcp) % holeCount;
    return shcp >= 0 ? whole + (n <= rest ? 1 : 0) : -(whole + (n > holeCount - rest ? 1 : 0));
  };

  let gross = 0;
  let adjustedGross = 0;
  let parPlayed = 0;
  let parScored = 0;
  let points = 0;
  let scoredCount = 0;
  let pickedCount = 0;
  let cappedCount = 0;
  let receivedPlayed = 0;

  const holes = record.holes
    .slice()
    .sort((a, b) => a.n - b.n)
    .map(h => {
      const meta = metaHoles[h.n - 1] || { n: h.n, par: h.par, index: null };
      const par = Number.isFinite(h.par) ? h.par : meta.par;
      const received = shcp === null
        ? null
        : hasIndices
          ? strokesReceived(shcp, meta, metaHoles)
          : evenReceived(h.n);
      const cap = netDoubleBogeyCap(par, received ?? 0);
      const picked = Boolean(h.picked);
      const rawStrokes = !picked && Number.isFinite(h.strokes) ? h.strokes : null;
      const adjusted = picked ? cap : (rawStrokes !== null ? Math.min(rawStrokes, cap) : null);
      const capped = !picked && rawStrokes !== null && adjusted !== null && rawStrokes > adjusted;
      const pts = received === null
        ? null
        : picked
          ? 0
          : rawStrokes !== null
            ? stablefordPoints(par, rawStrokes, received)
            : null;
      if (picked) {
        pickedCount++;
        parPlayed += par;
        adjustedGross += adjusted;
        if (received !== null) receivedPlayed += received;
      } else if (rawStrokes !== null) {
        scoredCount++;
        gross += rawStrokes;
        adjustedGross += adjusted;
        parPlayed += par;
        parScored += par;
        if (received !== null) receivedPlayed += received;
        if (capped) cappedCount++;
      }
      if (pts !== null) points += pts;
      return { n: h.n, par, strokes: rawStrokes, picked, received, cap, adjusted, capped, points: pts };
    });

  const played = scoredCount + pickedCount;
  const full18 = holeCount === 18 && played === 18;
  const qualifying18 = holeCount === 18 && played >= 14;
  // WHS unplayed holes (14-17 played): add Net Par (par + received) for missing holes.
  let whsAdjusted18 = null;
  if (qualifying18) {
    let missingAdj = 0;
    const playedSet = new Set(holes.map(h => h.n));
    for (const meta of metaHoles) {
      if (playedSet.has(meta.n)) continue;
      const rec = shcp === null ? 0 : (hasIndices ? strokesReceived(shcp, meta, metaHoles) : evenReceived(meta.n));
      missingAdj += meta.par + rec;
    }
    whsAdjusted18 = adjustedGross + missingAdj;
  }

  const net = shcp !== null && pickedCount === 0 && scoredCount > 0 ? gross - receivedPlayed : null;
  const netToPar = net !== null ? net - parScored : null;
  const differential = whsAdjusted18 !== null && storedRating ? scoreDifferential18(whsAdjusted18, storedRating) : null;

  const lines = [
    `${record.courseName || record.course} · ${record.date || ''}${record.tee ? ` · Tee ${record.tee}` : ''}`,
    `Hål: ${played}/${holeCount}${shcp !== null ? ` · Spelhandicap: ${shcp}` : ''}${storedRating ? ` · ${formatRating(storedRating)}` : ''}`,
    [
      pickedCount === 0 && scoredCount > 0 ? `Brutto: ${gross} (${gross - parScored === 0 ? 'E' : `${gross - parScored > 0 ? '+' : '−'}${Math.abs(gross - parScored)}`})` : null,
      net !== null ? `Netto: ${net} (${netToPar === 0 ? 'E' : `${netToPar > 0 ? '+' : '−'}${Math.abs(netToPar)}`})` : null,
      `Justerad (WHS): ${whsAdjusted18 ?? adjustedGross}`,
      shcp !== null ? `Poängbogey: ${points} p` : null,
      differential !== null ? `Rundindex: ${differential.toFixed(1).replace('.', ',')}` : null,
    ].filter(Boolean).join(' · '),
    '',
    holes.map(h => `H${h.n}: ${h.picked ? `X (${h.adjusted}*)` : `${h.strokes}${h.capped ? `→${h.adjusted}*` : ''}`}`).join('  '),
  ];
  if (cappedCount > 0 || pickedCount > 0) {
    lines.push('* Justerad till netto dubbelbogey (WHS)');
  }

  return {
    played,
    holeCount,
    full18,
    qualifying18,
    hasIndices,
    shcp,
    rating: storedRating,
    gross: pickedCount === 0 && scoredCount > 0 ? gross : null,
    grossToPar: pickedCount === 0 && scoredCount > 0 ? gross - parScored : null,
    net,
    netToPar,
    adjustedGross: whsAdjusted18 ?? adjustedGross,
    points: shcp !== null ? points : null,
    cappedCount,
    pickedCount,
    differential,
    holes,
    copyText: lines.join('\n'),
  };
}

/* Official WHS sliding table (Rules of Handicapping 5.2a) for best N of last M differentials. */
const WHS_TABLE = [
  null,
  { count: 1, adj: -2.0 }, // 1 (provisional)
  { count: 1, adj: -2.0 }, // 2 (provisional)
  { count: 1, adj: -2.0 }, // 3
  { count: 1, adj: -1.0 }, // 4
  { count: 1, adj: 0.0 },  // 5
  { count: 2, adj: -1.0 }, // 6
  { count: 2, adj: 0.0 },  // 7
  { count: 2, adj: 0.0 },  // 8
  { count: 3, adj: 0.0 },  // 9
  { count: 3, adj: 0.0 },  // 10
  { count: 3, adj: 0.0 },  // 11
  { count: 4, adj: 0.0 },  // 12
  { count: 4, adj: 0.0 },  // 13
  { count: 4, adj: 0.0 },  // 14
  { count: 5, adj: 0.0 },  // 15
  { count: 5, adj: 0.0 },  // 16
  { count: 6, adj: 0.0 },  // 17
  { count: 6, adj: 0.0 },  // 18
  { count: 7, adj: 0.0 },  // 19
  { count: 8, adj: 0.0 },  // 20
];

export function whsIndexFromDifferentials(differentials) {
  const window = differentials.filter(Number.isFinite).slice(-20);
  if (!window.length) return null;
  const rule = WHS_TABLE[Math.min(window.length, 20)];
  const best = window.slice().sort((a, b) => a - b).slice(0, rule.count);
  const avg = best.reduce((s, d) => s + d, 0) / best.length + rule.adj;
  return round1(Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, avg)));
}

/* Build chronological WHS Score Differential & rolling Banvy Handicap Index trend
   from rated qualifying 18-hole rounds. */
export function whsIndexTrend(rounds, { gender = 'men' } = {}) {
  const ordered = (rounds || [])
    .slice()
    .sort((a, b) => (a.endedAt ?? a.id ?? 0) - (b.endedAt ?? b.id ?? 0));
  const diffs = [];
  const points = [];
  for (const r of ordered) {
    const summary = minGolfSummary(r, { gender: r.ratingGender || gender });
    if (!summary || summary.differential === null) continue;
    diffs.push(summary.differential);
    const index = whsIndexFromDifferentials(diffs);
    points.push({
      id: r.id,
      course: r.course,
      courseName: r.courseName || r.course,
      date: r.date,
      tee: r.tee,
      adjustedGross: summary.adjustedGross,
      cr: summary.rating.cr,
      slope: summary.rating.slope,
      differential: summary.differential,
      index,
      provisional: diffs.length < 3,
    });
  }
  const latest = points.at(-1) || null;
  const bestDiff = points.length ? Math.min(...points.map(p => p.differential)) : null;
  return {
    points,
    currentIndex: latest?.index ?? null,
    latestDifferential: latest?.differential ?? null,
    bestDifferential: bestDiff,
    provisional: points.length < 3,
    count: points.length,
  };
}
