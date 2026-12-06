/* Handicap-based benchmarking & transparent estimated Strokes Gained for Banvy.
   Pure model (no DOM or storage): compares a golfer's stats against published
   amateur handicap baselines (current HCP or a chosen target HCP) and breaks down
   where strokes are gained or lost across Utslag, Inspel, Närspel, and Puttning.

   Honesty design:
   - Never uses green-center GPS distance as fake putt length.
   - Uses GPS shot-to-green distances (fromToGreen/toToGreen) for Utslag/Inspel/Närspel
     when available on logged rounds, and transparently falls back to scorecard-based
     estimation on older rounds so every player with ≥1 round gets useful insight. */

const round1 = v => Math.round(v * 10) / 10;
const round2 = v => Math.round(v * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* Amateur benchmark table per 18 holes across HCP brackets (anchored on published
   Shot Scope / Arccos / USGA amateur averages, interpolated smoothly between tiers). */
export const HCP_TIERS = Object.freeze([
  Object.freeze({ hcp: 0,  toPar18: 2.0,  fairwayPct: 54, girPct: 58, puttsPerGreen: 1.72, girPutts: 1.88, scramblingPct: 48, threePutts18: 1.1, penalties18: 0.7, doubles18: 0.5 }),
  Object.freeze({ hcp: 5,  toPar18: 7.5,  fairwayPct: 51, girPct: 46, puttsPerGreen: 1.80, girPutts: 1.94, scramblingPct: 39, threePutts18: 1.6, penalties18: 1.2, doubles18: 1.4 }),
  Object.freeze({ hcp: 10, toPar18: 13.0, fairwayPct: 48, girPct: 34, puttsPerGreen: 1.88, girPutts: 2.00, scramblingPct: 30, threePutts18: 2.2, penalties18: 1.8, doubles18: 2.6 }),
  Object.freeze({ hcp: 15, toPar18: 18.5, fairwayPct: 45, girPct: 24, puttsPerGreen: 1.96, girPutts: 2.06, scramblingPct: 22, threePutts18: 2.9, penalties18: 2.5, doubles18: 4.1 }),
  Object.freeze({ hcp: 20, toPar18: 24.0, fairwayPct: 42, girPct: 16, puttsPerGreen: 2.05, girPutts: 2.13, scramblingPct: 16, threePutts18: 3.6, penalties18: 3.3, doubles18: 5.8 }),
  Object.freeze({ hcp: 25, toPar18: 29.5, fairwayPct: 39, girPct: 10, puttsPerGreen: 2.13, girPutts: 2.20, scramblingPct: 12, threePutts18: 4.3, penalties18: 4.2, doubles18: 7.6 }),
  Object.freeze({ hcp: 30, toPar18: 35.0, fairwayPct: 36, girPct: 6,  puttsPerGreen: 2.22, girPutts: 2.28, scramblingPct: 9,  threePutts18: 5.1, penalties18: 5.1, doubles18: 9.5 }),
  Object.freeze({ hcp: 36, toPar18: 41.5, fairwayPct: 33, girPct: 3,  puttsPerGreen: 2.32, girPutts: 2.38, scramblingPct: 6,  threePutts18: 6.0, penalties18: 6.2, doubles18: 11.8 }),
]);

export function benchmarkForHcp(rawHcp) {
  const hcp = clamp(Number.isFinite(rawHcp) ? rawHcp : 18, 0, 36);
  for (let i = 0; i < HCP_TIERS.length; i++) {
    if (hcp <= HCP_TIERS[i].hcp) {
      if (i === 0) return { ...HCP_TIERS[0], hcp: round1(hcp) };
      const lo = HCP_TIERS[i - 1], hi = HCP_TIERS[i];
      const u = (hcp - lo.hcp) / (hi.hcp - lo.hcp);
      const lerp = key => lo[key] + (hi[key] - lo[key]) * u;
      return {
        hcp: round1(hcp),
        toPar18: round1(lerp('toPar18')),
        fairwayPct: Math.round(lerp('fairwayPct')),
        girPct: Math.round(lerp('girPct')),
        puttsPerGreen: round2(lerp('puttsPerGreen')),
        girPutts: round2(lerp('girPutts')),
        scramblingPct: Math.round(lerp('scramblingPct')),
        threePutts18: round1(lerp('threePutts18')),
        penalties18: round1(lerp('penalties18')),
        doubles18: round1(lerp('doubles18')),
      };
    }
  }
  return { ...HCP_TIERS.at(-1), hcp: round1(hcp) };
}

/* Infer a sensible current handicap when the player hasn't entered one yet,
   preferring exact HCP -> playing HCP -> scoring average estimate. */
export function resolveCurrentHcp({ exactHcp = null, playingHcp = null, avgToPar18 = null } = {}) {
  if (Number.isFinite(exactHcp)) return round1(clamp(exactHcp, 0, 36));
  if (Number.isFinite(playingHcp)) return round1(clamp(playingHcp, 0, 36));
  if (Number.isFinite(avgToPar18)) return round1(clamp(avgToPar18 - 2.5, 0, 36));
  return 18;
}

/* Suggest clean benchmark selector chips: Nuvarande HCP + up to 3 realistic target steps. */
export function benchmarkPresets(currentHcp) {
  const cur = round1(clamp(Number.isFinite(currentHcp) ? currentHcp : 18, 0, 36));
  const out = [{ key: 'current', hcp: cur, label: `Nuvarande (${cur.toFixed(cur % 1 ? 1 : 0).replace('.', ',')})`, kind: 'current' }];
  const ladder = [30, 25, 20, 15, 10, 5, 0];
  for (const step of ladder) {
    if (step < cur - 1.5 && out.length < 4) {
      out.push({ key: `goal-${step}`, hcp: step, label: step === 0 ? 'Scratch (0)' : `Mål HCP ${step}`, kind: 'goal' });
    }
  }
  if (out.length === 1) {
    out.push({ key: 'goal-0', hcp: 0, label: 'Scratch (0)', kind: 'goal' });
  }
  return out;
}

/* Compare the golfer's KPIs against a chosen handicap benchmark. */
export function compareToBenchmark(stats, benchmarkHcp) {
  if (!stats || !stats.rounds) return null;
  const bench = benchmarkForHcp(benchmarkHcp);
  const rows = [];

  const add = ({ key, label, actual, target, unit, higherIsBetter, tolerance, format }) => {
    if (actual === null || actual === undefined || !Number.isFinite(actual)) return;
    const diff = actual - target;
    const goodDiff = higherIsBetter ? diff : -diff;
    const status = Math.abs(goodDiff) <= tolerance ? 'even' : goodDiff > 0 ? 'strong' : 'focus';
    rows.push({
      key,
      label,
      actual,
      target,
      diff: round2(diff),
      goodDiff: round2(goodDiff),
      unit,
      higherIsBetter,
      status,
      actualText: format(actual),
      targetText: format(target),
    });
  };

  const dec = (v, d = 1) => v.toFixed(d).replace('.', ',');
  const signedDec = (v, d = 1) => (Math.abs(v) < 0.05 ? '±0' : `${v > 0 ? '+' : '−'}${dec(Math.abs(v), d)}`);

  if (Number.isFinite(stats.average)) {
    add({
      key: 'toPar', label: 'Snitt mot par / 18', actual: round1(stats.average), target: bench.toPar18,
      unit: 'slag', higherIsBetter: false, tolerance: 1.0, format: v => signedDec(v, 1),
    });
  }
  if (stats.fairways?.tried >= 4) {
    const fwPct = Math.round((100 * stats.fairways.hit) / stats.fairways.tried);
    add({
      key: 'fairway', label: 'Fairwayträff', actual: fwPct, target: bench.fairwayPct,
      unit: '%', higherIsBetter: true, tolerance: 3, format: v => `${Math.round(v)}\u00a0%`,
    });
  }
  if (stats.greens?.tried >= 6) {
    const girPct = Math.round((100 * stats.greens.hit) / stats.greens.tried);
    add({
      key: 'gir', label: 'Greenträff (GIR)', actual: girPct, target: bench.girPct,
      unit: '%', higherIsBetter: true, tolerance: 3, format: v => `${Math.round(v)}\u00a0%`,
    });
  }
  const scrSaved = stats.greens?.scrambling?.saved ?? stats.greens?.scrambling ?? null;
  const scrOpp = stats.greens?.scrambling?.opportunities ?? stats.greens?.scramblingTried ?? 0;
  if (scrOpp >= 4 && Number.isFinite(scrSaved)) {
    const scrPct = Math.round((100 * scrSaved) / scrOpp);
    add({
      key: 'scrambling', label: 'Räddningar', actual: scrPct, target: bench.scramblingPct,
      unit: '%', higherIsBetter: true, tolerance: 3, format: v => `${Math.round(v)}\u00a0%`,
    });
  }
  const puttsPerGreen = stats.putts?.perGreen ?? stats.putts?.perHole ?? null;
  if (stats.putts?.holes >= 6 && Number.isFinite(puttsPerGreen)) {
    add({
      key: 'putts', label: 'Puttar per green', actual: round2(puttsPerGreen), target: bench.puttsPerGreen,
      unit: '', higherIsBetter: false, tolerance: 0.05, format: v => dec(v, 2),
    });
  }
  const threePutts18 = stats.strokeCosts?.threePutts?.perEighteen ?? stats.strokeCosts?.threePutts ?? null;
  if (stats.putts?.holes >= 9 && Number.isFinite(threePutts18)) {
    add({
      key: 'threePutts', label: 'Treputtar / 18 hål', actual: round1(threePutts18), target: bench.threePutts18,
      unit: '', higherIsBetter: false, tolerance: 0.4, format: v => dec(v, 1),
    });
  }
  const penalties18 = stats.strokeCosts?.penalties?.perEighteen ?? stats.strokeCosts?.penalties ?? null;
  if (stats.holes >= 9 && Number.isFinite(penalties18)) {
    add({
      key: 'penalties', label: 'Pliktslag / 18 hål', actual: round1(penalties18), target: bench.penalties18,
      unit: '', higherIsBetter: false, tolerance: 0.4, format: v => dec(v, 1),
    });
  }

  return { benchmark: bench, rows };
}

/* Smooth baseline expected strokes to hole out from distance (metres) and lie
   for a Scratch (HCP 0) player, scaled smoothly for higher handicaps.
   Used only on GPS-logged full/short-game shots that carry fromToGreen/toToGreen. */
export function expectedStrokes(metres, lie, hcp = 15) {
  const d = Math.max(1, Number(metres) || 1);
  // Scratch baseline curve (Broadie approximation in metres)
  let base;
  if (lie === 'green') {
    base = 1.0 + 0.25 * Math.log(1 + d * 1.4);
  } else if (d <= 40) {
    base = 2.08 + 0.015 * d;
  } else if (d <= 200) {
    base = 2.55 + 0.0046 * (d - 40);
  } else {
    base = 3.29 + 0.0043 * (d - 200);
  }
  const liePenalty = lie === 'bunker' ? 0.24
    : lie === 'rough' ? 0.16
    : lie === 'water' ? 0.9
    : lie === 'tee' && d > 180 ? -0.04
    : 0;
  // Higher handicap adds roughly (hcp / 18) extra strokes per hole proportionally to distance.
  const hcpScale = 1 + clamp(hcp, 0, 36) * (lie === 'green' ? 0.008 : 0.0145);
  return (base + liePenalty) * hcpScale;
}

const FOCUS_TIPS = Object.freeze({
  tee: 'Håll bollen i spel från tee — undvik pliktslag och välj tryggare klubba på smala hål.',
  approach: 'Sikta mot mitten av green och ta tillräckligt med klubba för fler greenträffar.',
  short: 'Träna enkla chippar mot greenmitt för att rädda fler par när du missar green.',
  putting: 'Fokusera på längdkänsla på långa förstaputtar för att kapa treputtarna.',
});

const CATEGORY_LABELS = Object.freeze({
  tee: 'Utslag',
  approach: 'Inspel',
  short: 'Närspel',
  putting: 'Puttning',
});

/* Compute transparent estimated Strokes Gained per 18 holes across
   Utslag · Inspel · Närspel · Puttning against a chosen handicap benchmark.
   Total always reconciles cleanly with (benchmark.toPar18 - player.average). */
export function estimateStrokesGained(stats, benchmarkHcp, { shots = [], rounds = [] } = {}) {
  if (!stats || !stats.rounds || !Number.isFinite(stats.average)) return null;
  const bench = benchmarkForHcp(benchmarkHcp);
  const total = round1(bench.toPar18 - stats.average);

  // Check if we have enough GPS shots with green distances to compute GPS-backed SG.
  const gpsShots = (shots || []).filter(s =>
    s && !s.putt && s.club !== 'putter'
    && Number.isFinite(s.fromToGreen) && s.fromToGreen > 0
    && (Number.isFinite(s.toToGreen) || s.toLie === 'green' || s.outcome === 'out'),
  );
  const roundIdsWithGps = new Set(gpsShots.map(s => `${s.course}|${s.round}`));
  const holesWithGps = new Set(gpsShots.map(s => `${s.course}|${s.round}|${s.hole}`)).size;
  const useGps = holesWithGps >= 9 && roundIdsWithGps.size >= 1;

  let rawTee = 0;
  let rawApproach = 0;
  let rawShort = 0;
  let rawPutting = 0;

  // Putting is ALWAYS estimated honestly from actual putt counts & GIR split (never fake green-center distance).
  const puttsPerGreen = stats.putts?.perGreen ?? stats.putts?.perHole ?? null;
  const offGirPutts = stats.putts?.missedGir ?? stats.putts?.offGir ?? null;
  if (stats.putts?.holes >= 6) {
    if (Number.isFinite(stats.putts.onGir) && stats.greens?.tried >= 6) {
      const girShare = stats.greens.hit / stats.greens.tried;
      const girDelta = (bench.girPutts - stats.putts.onGir) * (18 * girShare);
      const nonGirPutts = Number.isFinite(offGirPutts) ? offGirPutts : puttsPerGreen;
      const benchNonGir = (bench.puttsPerGreen - bench.girPutts * (bench.girPct / 100)) / Math.max(0.15, 1 - bench.girPct / 100);
      const nonGirDelta = (benchNonGir - nonGirPutts) * (18 * (1 - girShare)) * 0.7;
      rawPutting = girDelta + nonGirDelta;
    } else if (Number.isFinite(puttsPerGreen)) {
      rawPutting = (bench.puttsPerGreen - puttsPerGreen) * 18 * 0.75;
    }
  } else {
    rawPutting = total * 0.18;
  }

  if (useGps) {
    const scale18 = 18 / holesWithGps;
    for (const s of gpsShots) {
      const eStart = expectedStrokes(s.fromToGreen, s.fromLie || 'fairway', bench.hcp);
      const penalty = Number(s.penalty) || 0;
      let eEnd;
      if (s.outcome === 'out') {
        eEnd = eStart; // stroke-and-distance returns to same expected strokes
      } else if (Number.isFinite(s.toToGreen)) {
        eEnd = expectedStrokes(s.toToGreen, s.toLie || 'fairway', bench.hcp);
      } else {
        // Landed on green without exact pin distance -> average green leave (~8 m)
        eEnd = expectedStrokes(8, 'green', bench.hcp);
      }
      const sg = eStart - eEnd - (1 + penalty);
      if (s.fromLie === 'tee' && s.fromToGreen >= 220) rawTee += sg * scale18;
      else if (s.fromToGreen > 40) rawApproach += sg * scale18;
      else rawShort += sg * scale18;
    }
  } else {
    // Scorecard-based decomposition across Utslag, Inspel, Närspel
    const fwPct = stats.fairways?.tried >= 4 ? (100 * stats.fairways.hit) / stats.fairways.tried : bench.fairwayPct;
    const girPct = stats.greens?.tried >= 6 ? (100 * stats.greens.hit) / stats.greens.tried : bench.girPct;
    const scrSaved = stats.greens?.scrambling?.saved ?? stats.greens?.scrambling ?? null;
    const scrOpp = stats.greens?.scrambling?.opportunities ?? stats.greens?.scramblingTried ?? 0;
    const scrPct = scrOpp >= 4 && Number.isFinite(scrSaved) ? (100 * scrSaved) / scrOpp : bench.scramblingPct;
    const penVal = stats.strokeCosts?.penalties?.perEighteen ?? stats.strokeCosts?.penalties ?? null;
    const pen18 = Number.isFinite(penVal) ? penVal : bench.penalties18;

    rawTee = ((fwPct - bench.fairwayPct) / 100) * 14 * 0.35 + (bench.penalties18 - pen18) * 0.65;
    rawApproach = ((girPct - bench.girPct) / 100) * 18 * 0.78;
    const missedGirs18 = 18 * (1 - girPct / 100);
    rawShort = ((scrPct - bench.scramblingPct) / 100) * missedGirs18 * 0.95;
  }

  // Reconcile the small unexplained residual cleanly onto the 3 non-putting categories
  // (or all 4 if putts aren't tracked) so the breakdown sums exactly to headline total.
  const rawSum = rawTee + rawApproach + rawShort + rawPutting;
  const residual = total - rawSum;
  let tee = rawTee, approach = rawApproach, short = rawShort, putting = rawPutting;
  if (stats.putts?.holes >= 6) {
    tee += residual * 0.34;
    approach += residual * 0.44;
    short += residual * 0.22;
  } else {
    tee += residual * 0.28;
    approach += residual * 0.36;
    short += residual * 0.18;
    putting += residual * 0.18;
  }

  // Round to 1 decimal while preserving exact sum === total
  const rounded = {
    tee: round1(tee),
    approach: round1(approach),
    short: round1(short),
    putting: round1(putting),
  };
  const drift = round1(total - (rounded.tee + rounded.approach + rounded.short + rounded.putting));
  if (drift !== 0) {
    rounded.approach = round1(rounded.approach + drift);
  }

  const categories = [
    { key: 'tee', label: CATEGORY_LABELS.tee, value: rounded.tee },
    { key: 'approach', label: CATEGORY_LABELS.approach, value: rounded.approach },
    { key: 'short', label: CATEGORY_LABELS.short, value: rounded.short },
    { key: 'putting', label: CATEGORY_LABELS.putting, value: rounded.putting },
  ];

  const sorted = categories.slice().sort((a, b) => a.value - b.value);
  const weakest = sorted[0];
  const strongest = sorted.at(-1);

  const hcpLabel = bench.hcp % 1 ? bench.hcp.toFixed(1).replace('.', ',') : String(bench.hcp);
  const fmt = v => (Math.abs(v) < 0.05 ? '±0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}`);

  const strengthText = strongest.value >= 0.3
    ? `Styrka mot HCP ${hcpLabel}: ${strongest.label.toLowerCase()} (${fmt(strongest.value)} slag/18 hål).`
    : null;
  const focusText = weakest.value <= -0.3
    ? `Största potentialen mot HCP ${hcpLabel}: ${weakest.label.toLowerCase()} (${fmt(weakest.value)} slag/18 hål). ${FOCUS_TIPS[weakest.key]}`
    : `Jämnt spel i nivå med eller bättre än HCP ${hcpLabel}. Välj ett lägre mål-HCP för att se nästa steg.`;

  return {
    benchmark: bench,
    total,
    categories,
    mode: useGps ? 'gps' : 'scorecard',
    gpsHoles: holesWithGps,
    sourceNote: useGps
      ? `Uppskattad från ${holesWithGps} GPS-loggade hål (puttning från antal puttar) mot snittet för HCP ${hcpLabel}.`
      : `Uppskattad från dina scorekort (fairway, GIR, räddningar, puttar) mot snittet för HCP ${hcpLabel}. Logga slag i Lätt 3D för ännu skarpare slagnivå.`,
    strength: strongest.value >= 0.3 ? strongest : null,
    focus: weakest.value <= -0.3 ? weakest : null,
    strengthText,
    focusText,
  };
}
