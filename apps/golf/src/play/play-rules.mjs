/* The rules a played round keeps: out of bounds, penalty areas, holing out and
   the card. Pure functions, so they are tested without a course.

   Played rounds are stored under their own key and never beside the rounds
   recorded with the map, so a game can never reach the real club statistics
   (stats-model.mjs reads only the map's keys). */
import { strokesReceived, stablefordPoints } from '../map/map-score.mjs';

export const PLAY_KEYS = Object.freeze({
  rounds: 'banvy-play-rounds-v1',
  settings: 'banvy-play-settings-v1',
  checkpoint: 'banvy-play-checkpoint-v1:',
  ntp: 'banvy-play-ntp-v1:',
});
export const CLUB_LENGTH = 1.0;          // the drop's measuring club, in metres

export const ROUND_FORMATS = Object.freeze({
  full:   { id: 'full',   label: 'Full runda' },
  front9: { id: 'front9', label: 'Första 9' },
  back9:  { id: 'back9',  label: 'Sista 9' },
  quick3: { id: 'quick3', label: 'Snabb 3' },
  single: { id: 'single', label: 'Enskilt hål' },
  par3:   { id: 'par3',   label: 'Par 3' },
  custom: { id: 'custom', label: 'Välj hål' },
  ntp:    { id: 'ntp',    label: 'Närmast hål' },
});

/** Parse a comma/range hole string (e.g. "3,7,14" or "10-18") into unique valid 1-based hole numbers. */
export function parseHolesParam(text, holeCount) {
  if (!text || !(holeCount > 0)) return [];
  const out = [], seen = new Set();
  const push = n => {
    if (Number.isInteger(n) && n >= 1 && n <= holeCount && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  };
  for (const part of String(text).split(',')) {
    const token = part.trim();
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (range) {
      const a = Number(range[1]), b = Number(range[2]);
      const step = a <= b ? 1 : -1;
      for (let k = a; step > 0 ? k <= b : k >= b; k += step) push(k);
    } else if (/^\d+$/.test(token)) {
      push(Number(token));
    }
  }
  return out;
}

/** Build the ordered hole list for a chosen simulator format. */
export function buildHoleOrder(holes, format = 'full', { startHole = 1, customHoles = null } = {}) {
  const count = Array.isArray(holes) ? holes.length : 0;
  if (!count) return [];
  const start = Math.max(1, Math.min(count, Math.round(Number(startHole) || 1)));
  const rotateFrom = (from, len) => Array.from({ length: Math.min(count, len) }, (_, i) => ((from - 1 + i) % count) + 1);
  if (format === 'single') return [start];
  if (format === 'front9') return rotateFrom(1, Math.min(9, count));
  if (format === 'back9') return count >= 10 ? rotateFrom(10, Math.min(9, count - 9)) : rotateFrom(1, count);
  if (format === 'quick3') return rotateFrom(start, Math.min(3, count));
  if (format === 'par3' || format === 'ntp') {
    const par3s = holes.filter(h => h.par === 3).map(h => h.n);
    return par3s.length ? par3s : rotateFrom(start, Math.min(3, count));
  }
  if (format === 'custom') {
    const clean = [];
    const seen = new Set();
    for (const n of Array.isArray(customHoles) ? customHoles : []) {
      const v = Math.round(Number(n));
      if (Number.isInteger(v) && v >= 1 && v <= count && !seen.has(v)) { seen.add(v); clean.push(v); }
    }
    return clean.length ? clean : [start];
  }
  return rotateFrom(start, count);
}

/** Short Swedish label describing a round's format and length. */
export function formatLabel(round) {
  if (!round) return '';
  const n = round.order?.length || 0;
  if (round.format === 'ntp') return `Närmast hål · ${n} hål`;
  if (round.format === 'single' || n === 1) return `Enskilt hål · Hål ${round.order?.[0] ?? 1}`;
  if (round.format === 'front9') return 'Första 9';
  if (round.format === 'back9') return 'Sista 9';
  if (round.format === 'quick3') return `Snabbrunda · ${n} hål`;
  if (round.format === 'par3') return `Par 3 · ${n} hål`;
  if (round.format === 'custom') return `Eget urval · ${n} hål`;
  return `${n} hål`;
}

function segmentsCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

/** How many boundary lines the straight line between two points crosses. */
export function boundaryCrossings(lines, from, to) {
  let n = 0;
  for (const line of lines || []) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      if (segmentsCross(from[0], from[1], to[0], to[1], a[0], a[1], b[0], b[1])) n++;
    }
  }
  return n;
}

/** A hole's line of play: its line, and each tee's way onto it (a tee off the line). */
export function linesOfPlay(hole) {
  const line = hole?.line;
  if (!Array.isArray(line) || line.length < 2) return [];
  const lines = [line];
  for (const mark of hole.tees?.marks || []) {
    if (!mark?.c) continue;
    const near = nearestOnLines([line], mark.c);
    if (Math.hypot(near[0] - mark.c[0], near[1] - mark.c[1]) > 0.5) lines.push([mark.c, near]);
  }
  return lines;
}

function nearestOnLines(lines, [x, z]) {
  let best = null, bestD = Infinity;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
      const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0;
      const px = ax + dx * t, pz = az + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bestD) { bestD = d; best = [px, pz]; }
    }
  }
  return best;
}

/**
 * Out of bounds, where the ball comes to rest (rule 18.2a), not where it flew: a
 * ball is out when the line from it to the nearest point of the hole's line of play
 * (`play`, linesOfPlay; that line is in bounds) crosses the white stakes an odd
 * number of times, or when it rests beyond the course's own ground altogether.
 * Without a line of play the line runs to where the stroke was played (`from`).
 *
 * Until 6 December 2026 the line always ran to where the stroke was played. A run of
 * stakes is an open line, so a tee shot that cut a dogleg past the run's end and came
 * down on the fairway crossed it once and was called out: 458 of Johannesberg 16's
 * 1,228 good shots, past the club's stakes inside its dogleg.
 */
export function outTest({ lines, from, inCourse, play }) {
  const reference = play?.length ? (x, z) => nearestOnLines(play, [x, z]) : () => from;
  return (x, z) => (inCourse && !inCourse(x, z)) || boundaryCrossings(lines, reference(x, z), [x, z]) % 2 === 1;
}

/**
 * Relief from a penalty area (lateral relief, rule 17.1d(3)): a spot within two
 * club lengths of where the ball last crossed into it, no nearer the hole, on
 * dry playable ground. Falls back to further away along the line back from
 * the hole if nothing near is dry.
 */
export function dropPoint({ entry, cup, isDry, isOut = () => false }) {
  const holeDist = (x, z) => Math.hypot(x - cup[0], z - cup[1]);
  const limit = holeDist(entry[0], entry[1]);
  const ok = (x, z) => isDry(x, z) && !isOut(x, z) && holeDist(x, z) >= limit - 1e-6;
  let best = null;
  for (const reach of [2 * CLUB_LENGTH, 4 * CLUB_LENGTH, 7 * CLUB_LENGTH]) {
    for (let r = .5; r <= reach + 1e-9; r += .5) {
      for (let k = 0; k < 24; k++) {
        const a = k / 24 * Math.PI * 2;
        const x = entry[0] + Math.cos(a) * r, z = entry[1] + Math.sin(a) * r;
        if (ok(x, z)) {
          const score = r + .01 * holeDist(x, z);
          if (!best || score < best.score) best = { x, z, score };
        }
      }
      if (best) return [best.x, best.z];
    }
  }
  // Back on the line from the hole through the entry, as far as it takes.
  const dx = entry[0] - cup[0], dz = entry[1] - cup[1], l = Math.hypot(dx, dz) || 1;
  for (let back = 2; back <= 60; back += 1) {
    const x = entry[0] + dx / l * back, z = entry[1] + dz / l * back;
    if (ok(x, z)) return [x, z];
  }
  return entry.slice();
}

/** A new played round. */
export function createRound({
  slug, courseName, holes, startHole = 1, holeOrder = null, format = 'full',
  tee = 0, character = 'female', difficulty = 'normal', mulligans = false, now = Date.now(),
}) {
  const validFormat = Object.hasOwn(ROUND_FORMATS, format) ? format : 'full';
  const order = Array.isArray(holeOrder) && holeOrder.length
    ? buildHoleOrder(holes, 'custom', { startHole, customHoles: holeOrder })
    : buildHoleOrder(holes, validFormat, { startHole });
  return {
    version: 1, id: now, slug, courseName, tee, character, difficulty,
    format: validFormat, courseHoles: holes.length, mulligans: Boolean(mulligans),
    startedAt: now, endedAt: null,
    order, pars: Object.fromEntries(holes.map(h => [h.n, h.par])),
    holes: {}, current: order[0],
  };
}

/** The card of one hole: strokes include penalties. */
export function holeCard(round, n) {
  return round.holes[n] || (round.holes[n] = { strokes: 0, putts: 0, penalties: 0, shots: [], holed: false });
}

/** Count a stroke (and what it was) on the current hole. */
export function addStroke(round, shot) {
  const card = holeCard(round, round.current);
  card.strokes++;
  if (shot.putt) card.putts++;
  card.shots.push({
    club: shot.club, from: shot.from, to: shot.to, lie: shot.lie,
    result: shot.result, distance: shot.distance,
    ...(shot.putt ? { putt: true } : {}),
    ...(Number.isFinite(shot.carry) ? { carry: shot.carry } : {}),
    ...(Number.isFinite(shot.toPin) ? { toPin: shot.toPin } : {}),
    ...(Number.isFinite(shot.distFrom) ? { distFrom: shot.distFrom } : {}),
  });
  return card;
}

export function addPenalty(round, strokes = 1) {
  const card = holeCard(round, round.current);
  card.strokes += strokes; card.penalties += strokes;
  const lastShot = card.shots.at(-1);
  if (lastShot) lastShot.penalty = (lastShot.penalty || 0) + strokes;
  return card;
}

/** Undo the latest stroke on the current hole (for Mulligan in casual play). Returns removed shot or null. */
export function undoLastStroke(round) {
  const card = holeCard(round, round.current);
  if (!card.shots.length || card.holed || card.picked) return null;
  const removed = card.shots.pop();
  const pen = Number(removed.penalty) || 0;
  card.strokes = Math.max(0, card.strokes - 1 - pen);
  if (removed.putt || removed.club === 'putter') card.putts = Math.max(0, card.putts - 1);
  if (pen > 0) card.penalties = Math.max(0, card.penalties - pen);
  return removed;
}

/** Jump to any hole on the course, appending it to the round order if not already listed. */
export function selectRoundHole(round, n, holeCount = null) {
  const max = holeCount ?? round.courseHoles ?? round.order.length;
  if (!Number.isInteger(n) || n < 1 || n > max) return false;
  if (!round.order.includes(n)) round.order.push(n);
  round.current = n;
  holeCard(round, n);
  return true;
}

/** Reset the current hole card so the player can replay it from the tee. */
export function resetHoleCard(round, n = round.current) {
  round.holes[n] = { strokes: 0, putts: 0, penalties: 0, shots: [], holed: false };
  return round.holes[n];
}

/** The name a score has against par. */
export function scoreName(strokes, par) {
  if (strokes === 1) return 'Hole in one!';
  const names = { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', '0': 'Par', '1': 'Bogey', '2': 'Dubbelbogey', '3': 'Trippelbogey' };
  return names[String(strokes - par)] || `${strokes - par > 0 ? '+' : ''}${strokes - par}`;
}

/** How the golfer takes a hole (owner request, 12 November): Celebrate for a birdie or
    better, FistPump for a par, Disappointed for a double bogey or worse. A bogey, or a
    ball picked up, passes without one. */
export function holeReaction(strokes, par, picked = false) {
  if (picked || !(strokes > 0) || !(par > 0)) return null;
  const over = strokes - par;
  if (over < 0) return 'Celebrate';
  if (over === 0) return 'FistPump';
  return over >= 2 ? 'Disappointed' : null;
}

/** Play a hole's reaction if the golfer's model has it (the September golfers have only Celebrate). */
export function playHoleReaction(golfer, strokes, par, picked = false) {
  const name = holeReaction(strokes, par, picked);
  if (!name || !golfer?.clips?.has(name)) return null;
  golfer.play(name, { fade: .25 });
  return name;
}

/** The round's totals over the holes holed so far. */
export function roundTotals(round) {
  let strokes = 0, par = 0, putts = 0, played = 0;
  for (const [n, card] of Object.entries(round.holes)) {
    if (!card.holed) continue;
    strokes += card.strokes; putts += card.putts; par += round.pars[n] || 0; played++;
  }
  return { strokes, par, putts, played, toPar: strokes - par };
}

/* The handicap's share (the map's own rules, map/map-score.mjs): strokes given on a
   hole by its index, and Stableford points. A course without indexes counts strokes. */
const indexed = holes => holes.map(h => ({ n: h.n, index: Number.isFinite(h.idx) ? h.idx : h.index }));
export function receivedOn(round, holes, n) {
  if (!Number.isFinite(round.handicap)) return null;
  const list = indexed(holes);
  const hole = list.find(h => h.n === n);
  return hole ? strokesReceived(round.handicap, hole, list) : null;
}
/** A finished hole's points (a picked-up hole scores none), or null without a handicap. */
export function pointsOn(round, holes, n) {
  const card = round.holes[n], received = receivedOn(round, holes, n);
  if (received == null || !card || !(card.holed || card.picked)) return null;
  return card.picked ? 0 : stablefordPoints(round.pars[n], card.strokes, received);
}

/** What the round's holes add up to, as the map's round sheet counts it: fairways, greens, putts, points, plus tour breakdown. */
export function roundStats(round, holes) {
  const s = {
    fairways: 0, fairwaysTried: 0, greens: 0, greensTried: 0, putts: 0, points: null,
    scrambling: 0, scramblingTried: 0,
    eagles: 0, birdies: 0, pars: 0, bogeys: 0, doublesPlus: 0,
    longestDrive: 0, bestApproach: null,
  };
  for (const [key, card] of Object.entries(round.holes)) {
    if (!card.holed && !card.picked) continue;
    const n = Number(key), par = round.pars[n];
    if (par >= 4 && card.shots.length) {
      s.fairwaysTried++;
      // The second stroke's lie is where the tee shot finished.
      if (card.shots[1]?.lie === 'fairway' || (card.holed && card.shots.length === 1)) s.fairways++;
      const driveDist = Number(card.shots[0]?.distance) || 0;
      if (card.shots[0]?.result !== 'water' && card.shots[0]?.result !== 'out' && driveDist > s.longestDrive) {
        s.longestDrive = driveDist;
      }
    }
    for (let idx = 0; idx < card.shots.length; idx++) {
      const sh = card.shots[idx];
      if (!sh.putt && Number.isFinite(sh.distFrom) && sh.distFrom >= 35 && Number.isFinite(sh.toPin)) {
        if (!s.bestApproach || sh.toPin < s.bestApproach.toPin) {
          s.bestApproach = { hole: n, stroke: idx + 1, club: sh.club, distFrom: sh.distFrom, toPin: sh.toPin, holed: sh.result === 'holed' };
        }
      }
    }
    if (card.holed) {
      s.greensTried++;
      const gir = card.strokes - card.putts <= par - 2;
      if (gir) s.greens++;
      else {
        s.scramblingTried++;
        if (card.strokes <= par) s.scrambling++;
      }
      s.putts += card.putts;
      const diff = card.strokes - par;
      if (diff <= -2) s.eagles++;
      else if (diff === -1) s.birdies++;
      else if (diff === 0) s.pars++;
      else if (diff === 1) s.bogeys++;
      else s.doublesPlus++;
    } else if (card.picked) {
      s.doublesPlus++;
    }
    const points = pointsOn(round, holes, n);
    if (points != null) s.points = (s.points ?? 0) + points;
  }
  return s;
}

/* Where a ball lay, in the card's words (shot-model.mjs LIE_NAME, restated so the
   rules stay free of the ball's physics). */
const LIE_WORDS = Object.freeze({
  tee: 'Tee', fairway: 'Fairway', rough: 'Ruff', fringe: 'Förgreen', green: 'Green', sand: 'Bunker',
  waste: 'Sandmark', path: 'Stig', forest: 'Skog', water: 'Vatten',
});

/** Every stroke of the round, hole by hole in playing order: the club, where it was
    played from, how far it went and where it finished (the next stroke's lie, the
    cup, or the penalty it cost). Holes not yet begun are left out. Pure. */
export function playShotBreakdown(round, bag = []) {
  const names = new Map((bag || []).map(club => [String(club.id), club.name]));
  const order = Array.isArray(round?.order) && round.order.length ? round.order : Object.keys(round?.holes || {}).map(Number);
  const holes = [];
  for (const n of order) {
    const card = round.holes?.[n];
    if (!card?.shots?.length) continue;
    const shots = card.shots.map((shot, i) => {
      const next = card.shots[i + 1];
      const finish = shot.result === 'holed' ? 'I hål'
        : shot.result === 'water' ? 'Vatten'
        : shot.result === 'out' ? 'Out of bounds'
        : next ? LIE_WORDS[next.lie] || next.lie || '' : card.picked ? 'Upptagen' : '';
      return {
        stroke: i + 1,
        club: names.get(String(shot.club)) || (shot.putt ? 'Putter' : String(shot.club ?? '–')),
        putt: Boolean(shot.putt),
        from: LIE_WORDS[shot.lie] || shot.lie || '',
        distance: Number.isFinite(shot.distance) ? shot.distance : null,
        carry: Number.isFinite(shot.carry) ? shot.carry : null,
        toPin: Number.isFinite(shot.toPin) && shot.result !== 'holed' ? shot.toPin : null,
        finish,
        penalty: Number(shot.penalty) || 0,
      };
    });
    holes.push({ n, par: round.pars?.[n] ?? null, strokes: card.strokes, putts: card.putts,
      penalties: card.penalties || 0, holed: Boolean(card.holed), picked: Boolean(card.picked), shots });
  }
  return holes;
}

/** A played round as the record the share card draws (shell/round-card.mjs, the
    map's own shape): finished holes only, pars by hole number, the fairways the
    tee shots found, and the points. Only for the picture: it is never written to
    the map's keys. Pure. */
export function playRoundToCardRecord(round, holes, courseName = null) {
  const parOf = n => round.pars?.[n] ?? holes?.find(h => h.n === n)?.par ?? null;
  const count = round.courseHoles || holes?.length || Math.max(0, ...Object.keys(round.holes || {}).map(Number));
  const played = [];
  for (const n of round.order || []) {
    const card = round.holes?.[n];
    if (!card || (!card.holed && !card.picked)) continue;
    const par = parOf(n);
    const entry = { n, par, strokes: card.strokes, putts: card.putts, picked: Boolean(card.picked) };
    if (par >= 4 && card.shots?.length) {
      entry.fairway = card.shots[1]?.lie === 'fairway' || (card.holed && card.shots.length === 1) ? 'hit' : 'miss';
    }
    played.push(entry);
  }
  const started = new Date(round.startedAt || Date.now());
  const date = `${started.getFullYear()}-${String(started.getMonth() + 1).padStart(2, '0')}-${String(started.getDate()).padStart(2, '0')}`;
  const stats = roundStats(round, holes || []);
  return {
    id: round.id, course: round.slug, courseName: courseName || round.courseName || round.slug, date,
    holeCount: count, pars: Array.from({ length: count }, (_, i) => parOf(i + 1)),
    holes: played.sort((a, b) => a.n - b.n), totals: { points: stats.points },
  };
}

/** The next hole of the round, or null when it is over. */
export function nextHole(round) {
  const i = round.order.indexOf(round.current);
  return i >= 0 && i + 1 < round.order.length ? round.order[i + 1] : null;
}

/* The browser may deny the storage accessor itself (private or embedded contexts). */
export function getPlayStorage(scope = globalThis) {
  try { return scope.localStorage; } catch { return null; }
}

/* Storage: its own key, the newest 100 rounds. */
export function readPlayedRounds(storage) {
  try {
    return storedRounds(storage);
  } catch { return []; }
}
function storedRounds(storage) {
  const raw = storage.getItem(PLAY_KEYS.rounds);
  if (raw == null) return [];
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.rounds)) throw new Error('Ogiltig rundhistorik');
  return data.rounds;
}

const sameRound = (a, b) => a.id === b.id && a.slug === b.slug;

function writeHistory(storage, rounds, round) {
  const next = rounds.filter(r => !sameRound(r, round));
  next.push(round);
  const data = JSON.stringify({ version: 1, rounds: next.slice(-100) });
  storage.setItem(PLAY_KEYS.rounds, data);
  if (storage.getItem(PLAY_KEYS.rounds) !== data) throw new Error('Resultatet kunde inte verifieras');
}

export function savePlayedRound(storage, round) {
  try {
    const rounds = storedRounds(storage);
    if (rounds.some(r => sameRound(r, round) && r.endedAt != null)) return false;
    writeHistory(storage, rounds, round);
    return true;
  } catch { return false; }
}

/** One settled simulator lie per course. A stroke in flight still has its previous
    address saved; relief and its penalty are stored together when it lands. */
function storedCheckpoint(storage, slug, holeCount = null) {
  const raw = storage.getItem(PLAY_KEYS.checkpoint + slug);
  let saved;
  try { saved = JSON.parse(raw); } catch { return null; }
  if (!saved || saved.version !== 1) return null;
  const { round, position } = saved;
  const totalHoles = Number.isInteger(round?.courseHoles) && round.courseHoles >= 1 ? round.courseHoles : round?.order?.length;
  if (round?.slug !== slug || !Number.isFinite(round.id) || round.endedAt != null ||
      !Array.isArray(round.order) || !round.order.length || (holeCount != null && totalHoles !== holeCount) ||
      !round.order.every(n => Number.isInteger(n) && n >= 1 && n <= totalHoles) ||
      new Set(round.order).size !== round.order.length || !round.order.includes(round.current) ||
      !round.pars || !round.holes || !round.holes[round.current] || !Number.isInteger(round.tee) || round.tee < 0) return null;
  if (!Object.values(round.holes).every(c => c && [c.strokes, c.putts, c.penalties].every(n => Number.isInteger(n) && n >= 0) && Array.isArray(c.shots))) return null;
  if (!Array.isArray(position?.ball) || position.ball.length !== 2 || !position.ball.every(Number.isFinite) ||
      !['address', 'holed'].includes(position.phase)) return null;
  return saved;
}

export function readPlayCheckpoint(storage, slug, holeCount = null) {
  try {
    const saved = storedCheckpoint(storage, slug, holeCount);
    // History commits the finish. A failed cleanup must never offer a finished round again.
    if (saved && readPlayedRounds(storage).some(r => sameRound(r, saved.round) && r.endedAt != null)) return null;
    return saved;
  } catch { return null; }
}

export function writePlayCheckpoint(storage, round, position, previousRevision, revision = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`) {
  try {
    const rounds = storedRounds(storage);
    const ended = candidate => rounds.some(r => sameRound(r, candidate) && r.endedAt != null);
    if (ended(round)) return { error: 'conflict' };
    const current = storedCheckpoint(storage, round.slug, round.courseHoles ?? round.order.length);
    const activeRevision = current?.round && !ended(current.round) ? current.revision ?? null : null;
    if (previousRevision !== undefined && activeRevision !== previousRevision) return { error: 'conflict' };
    const key = PLAY_KEYS.checkpoint + round.slug;
    const data = JSON.stringify({ version: 1, revision, savedAt: Date.now(), round, position });
    storage.setItem(key, data);
    if (storage.getItem(key) !== data) return { error: 'unavailable' };
    return { revision };
  } catch { return { error: 'unavailable' }; }
}

export function savePlayCheckpoint(storage, round, position, previousRevision) {
  return writePlayCheckpoint(storage, round, position, previousRevision).revision ?? null;
}

export function clearPlayCheckpoint(storage, round, revision) {
  try {
    const current = storedCheckpoint(storage, round.slug);
    if (current?.round?.id === round.id && (revision === undefined || current.revision === revision)) storage.removeItem(PLAY_KEYS.checkpoint + round.slug);
  } catch { /* An unavailable store does not interrupt a round. */ }
}

/** Archive once, then discard just this revision's resume point. Archiving is the
    commit, so cleanup can safely be retried if storage closes between writes. */
export function finishPlayRound(storage, round, revision, endedAt = Date.now()) {
  if (!revision) return 'conflict';
  try {
    const rounds = storedRounds(storage);
    const previous = rounds.find(r => sameRound(r, round) && r.endedAt != null);
    if (previous && previous.finishRevision !== revision) return 'conflict';
    if (!previous) {
      const current = storedCheckpoint(storage, round.slug);
      if (current?.round?.id !== round.id || current.revision !== revision) return 'conflict';
      writeHistory(storage, rounds, { ...round, endedAt, finishRevision: revision });
    }
    clearPlayCheckpoint(storage, round, revision);
    return 'finished';
  } catch { return 'unavailable'; }
}

/** Read the saved Nearest-to-Pin personal best record for a course. */
export function readNtpBest(storage, slug) {
  try {
    const raw = storage?.getItem(PLAY_KEYS.ntp + slug);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (data?.version !== 1 || !Number.isFinite(data.bestDist)) return null;
    return data;
  } catch { return null; }
}

/** Persist a Nearest-to-Pin result if it beats the course record (or is the first). */
export function saveNtpBest(storage, slug, { bestDist, avgDist, hole, attempts, now = Date.now() }) {
  if (!storage || !slug || !Number.isFinite(bestDist)) return null;
  const prev = readNtpBest(storage, slug);
  const record = {
    version: 1,
    bestDist: prev ? Math.min(prev.bestDist, bestDist) : bestDist,
    bestHole: !prev || bestDist < prev.bestDist ? hole : prev.bestHole,
    avgDist: prev && Number.isFinite(prev.avgDist) ? Math.min(prev.avgDist, avgDist) : avgDist,
    sessions: (prev?.sessions || 0) + 1,
    attempts: (prev?.attempts || 0) + (attempts || 0),
    updatedAt: now,
  };
  try { storage.setItem(PLAY_KEYS.ntp + slug, JSON.stringify(record)); } catch { return prev; }
  return record;
}
