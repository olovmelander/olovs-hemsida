/* The shot log: what the club wheel writes. Pure.

   A golfer locks a club at the ball, which starts a shot from that spot, and locks
   the next club at the ball's new lie, which ends it there. So every shot is two
   GPS fixes and a club, and a round becomes the distance of every club and the path
   of every hole. See docs/club-wheel.md for why it is built the way it is.

   What GPS can and cannot say sets the rules here. A phone is good to about 5 m, so
   one shot's length is rough and a club's typical length, over many shots, is good.
   A putt is shorter than the error: putts are counted, never measured. And the ball
   stops where it stops, so these are total lengths, roll included, not carry. */
import { ringSD } from '../engine/geom.js';

export const LOG_VERSION = 1;
/* The same ball, near enough: a second lock here is a retake or a change of mind. */
export const SAME_SPOT_METRES = 12;
/* A fix looser than this still counts the stroke, but says nothing of a length. */
export const MEASURABLE_ACCURACY_METRES = 15;
/* A club's length is told only by enough of its shots. */
export const LEAST_SHOTS = 5;
const PUTTER_ID = 'putter';

/* By what it does, since a bag's own putter can have any name. */
export const isPutter = club => club?.carry === 0 || club?.id === PUTTER_ID || club === PUTTER_ID;
export const isPutt = shot => shot.putt === true || shot.club === PUTTER_ID;
const metresBetween = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const finitePoint = point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
export const shotLength = shot => (shot.to ? metresBetween(shot.from, shot.to) : null);
/* Past this a club cannot have gone: a lock was missed on the way. */
export const reachOf = club => (club?.carry ? club.carry * 1.4 + 20 : Infinity);
export const openShot = shots => {
  const last = shots.at(-1);
  return last && !last.to && last.outcome === 'open' ? last : null;
};

/* What a point is on the course: the tightest surface first. */
export function surfaceAt(point, hole, waters = []) {
  const inside = ring => ringSD(point[0], point[1], ring) < 0;
  if (hole.green?.ring && inside(hole.green.ring)) return 'green';
  if (hole.bunkers?.some(inside)) return 'bunker';
  if (hole.teePads?.some(inside)) return 'tee';
  if (hole.fairways?.some(inside)) return 'fairway';
  if (waters.some(water => {
    if (!water.rings) return !water.overLand && water.ring && inside(water.ring);
    return point[0] >= water.x0 && point[0] <= water.x1 && point[1] >= water.z0 && point[1] <= water.z1
      && water.rings.some(inside);
  })) return 'water';
  return 'rough';
}

/* Compact weather snapshot frozen at the moment a full shot is locked.
   Omits putts and default zeroes (~70–85 bytes per full shot). */
export function shotWeather(reading) {
  if (!reading || typeof reading !== 'object') return null;
  const windMs = Number(reading.windMs);
  const windFromDeg = Number(reading.windFromDeg);
  if (!Number.isFinite(windMs) || windMs < 0 || windMs > 80) return null;
  if (!Number.isFinite(windFromDeg)) return null;
  const round1 = v => Math.round(v * 10) / 10;
  const out = {
    windMs: round1(windMs),
    windFromDeg: ((Math.round(windFromDeg) % 360) + 360) % 360,
  };
  if (Number.isFinite(reading.tempC) && reading.tempC >= -50 && reading.tempC <= 65) out.tempC = round1(reading.tempC);
  if (Number.isFinite(reading.gustMs) && reading.gustMs >= 0 && reading.gustMs <= 100) out.gustMs = round1(reading.gustMs);
  if (Number.isInteger(reading.code) && reading.code >= 0 && reading.code <= 99) out.code = reading.code;
  if (Number.isFinite(reading.precipMm) && reading.precipMm > 0 && reading.precipMm <= 200) out.precipMm = round1(reading.precipMm);
  if (Number.isFinite(reading.cloudPct) && reading.cloudPct >= 0 && reading.cloudPct <= 100) out.cloudPct = Math.round(reading.cloudPct);
  const obs = Number(reading.observedAt ?? reading.fetchedAt);
  if (Number.isSafeInteger(obs) && obs > 0) out.observedAt = obs;
  if (reading.stale === true) out.stale = true;
  return out;
}

/* A lock at the ball: the shot under way ends here, and a new one starts. Returns a
   new list, and a shot left open on another hole never reaches this far. */
export function lockShot(shots, { hole, club, point, accuracy, at, lie = null, rise = null, farthest = Infinity, meta = {}, aim = null, toGreen = null, weather = null }) {
  const list = shots.slice();
  const open = openShot(list);
  const greenDist = Number.isFinite(toGreen) ? Math.round(toGreen) : null;
  const wx = isPutter(club) ? null : shotWeather(weather);
  if (open) {
    /* Further than the club goes: a lock was missed in between, and this is two shots. */
    const suspect = metresBetween(open.from, point) > farthest;
    list[list.length - 1] = {
      ...open,
      to: point,
      toAccuracy: accuracy,
      toLie: lie,
      ...(greenDist !== null ? { toToGreen: greenDist } : {}),
      outcome: 'played',
      rise,
      suspect,
    };
  }
  list.push({
    ...meta,
    hole,
    club: club.id,
    ...(isPutter(club) ? { putt: true } : aim ? { aim } : {}),
    ...(wx ? { weather: wx } : {}),
    at,
    from: point,
    fromAccuracy: accuracy,
    fromLie: lie,
    ...(greenDist !== null ? { fromToGreen: greenDist } : {}),
    to: null,
    toAccuracy: null,
    toLie: null,
    outcome: 'open',
    penalty: 0,
    rise: null,
  });
  return list;
}

/* On reload the open putter is the durable record of the unanswered putt count.
   A putter lock closed the preceding shot only when it ended at this exact fix. */
export function beforePutterLock(shots) {
  const putter = openShot(shots);
  if (!putter || !isPutt(putter)) return shots;
  const list = shots.slice(0, -1), previous = list.at(-1);
  if (previous?.outcome === 'played' && previous.round === putter.round && previous.course === putter.course
      && previous.hole === putter.hole && previous.to?.[0] === putter.from[0] && previous.to[1] === putter.from[1]) {
    const reopened = { ...previous, outcome: 'open', to: null, toAccuracy: null, toLie: null, rise: null };
    delete reopened.suspect;
    list[list.length - 1] = reopened;
  }
  return list;
}

/* A club changed at the same spot before the ball was struck. */
export const changeClub = (shots, club) => {
  const open = openShot(shots);
  return open ? [...shots.slice(0, -1), { ...open, club: club.id }] : shots;
};

/* The wrong club found out later, on any shot of the round. The length stands, since
   GPS measured it, and is now this club's, so the check for a missed lock is made again.
   A putt is counted rather than measured, and has no club to put right. */
export function correctClub(shots, shot, club) {
  const index = shots.indexOf(shot);
  if (index < 0 || isPutt(shot) || isPutter(club)) return shots;
  const list = shots.slice();
  list[index] = { ...shot, club: club.id, ...(shot.to ? { suspect: shotLength(shot) > reachOf(club) } : {}) };
  return list;
}

/* Out of bounds or lost: the ball goes again from the same place, one stroke on. The
   shot stays a stroke and leaves the clubs' lengths, since it has no end. */
export function retakeShot(shots, { club, at, aim = null }) {
  const open = openShot(shots);
  if (!open) return shots;
  const next = { ...open, club: club.id, at, penalty: 0 };
  delete next.inHazard;
  if (aim) next.aim = aim;
  else delete next.aim;
  return [...shots.slice(0, -1), { ...open, outcome: 'out', penalty: 1, inHazard: false },
    next];
}

/* Putts are counted, not walked: the hole's putter shots become this many. */
export function setPutts(shots, hole, count, matches = () => true) {
  const putt = shot => shot.hole === hole && isPutt(shot) && matches(shot);
  const first = shots.find(putt);
  if (!first) return shots;
  return [...shots.filter(shot => !putt(shot)), ...Array.from({ length: count }, () => ({ ...first, outcome: 'ended', to: null }))];
}

/* A penalty taken where the ball is, as from water: on the shot that went there,
   or a specific stroke when adjusted later. */
export function addPenalty(shots, target = null, delta = 1) {
  const apply = index => {
    const next = Math.max(0, shots[index].penalty + delta);
    if (next === shots[index].penalty) return shots;
    const list = shots.slice();
    list[index] = { ...shots[index], penalty: next, inHazard: next > 0 };
    return list;
  };
  if (target) {
    const index = shots.indexOf(target);
    if (index < 0 || isPutt(target) || target.outcome === 'out') return shots;
    return apply(index);
  }
  for (let k = shots.length - 2; k >= 0; k--) {
    if (shots[k].outcome === 'played') return apply(k);
  }
  return shots;
}

/* Which stroke on a hole a drop/penalty belongs to:
   - While standing at the spot where the current open shot was just logged, the
     penalty belongs to the previous played stroke that landed in the hazard.
   - Once the golfer has walked out after hitting (or on the first stroke), it
     belongs to the open stroke itself. */
export function penaltyTargetShot(holeShots, { atCurrentSpot = false } = {}) {
  const eligible = holeShots.filter(shot => !isPutt(shot) && shot.outcome !== 'out');
  if (!eligible.length) return null;
  const last = eligible.at(-1);
  if (atCurrentSpot && last.outcome === 'open') {
    const previous = eligible.at(-2);
    if (previous?.outcome === 'played') return previous;
  }
  return last;
}

/* The hole is over. The last shot was a putt, or went in, or nobody locked its end:
   it counts as a stroke either way, with no length to its name. */
export function closeHole(shots, hole) {
  const open = openShot(shots);
  if (!open || open.hole !== hole) return shots;
  return [...shots.slice(0, -1), { ...open, outcome: 'ended' }];
}

/* Strokes the log can vouch for on a hole, with the putts told apart: the card takes
   them from here. */
export function holeTally(shots, hole) {
  let strokes = 0, penalties = 0, putts = 0;
  for (const shot of shots) {
    if (shot.hole !== hole) continue;
    strokes++;
    penalties += shot.penalty;
    if (isPutt(shot)) putts++;
  }
  return { strokes: strokes + penalties, shots: strokes, penalties, putts };
}

/* Putts can be the first thing a golfer records. In that case the log
   knows the putts, while the player still needs to supply the total. */
export function scoreAfterPutting(score, tally) {
  if (score?.picked) return null;
  if (Number.isFinite(score?.strokes) && !score.logged) return { putts: tally.putts };
  if (tally.shots === tally.putts) return { putts: tally.putts, strokes: null, logged: false };
  return { putts: tally.putts, strokes: tally.strokes, picked: false, logged: true };
}

/* A zero is impossible even when choosing zero putts erased the original lock.
   For a positive total, the saved shots must still corroborate every putt. */
export function reopenPuttOnlyScores(round, roundShots) {
  if (round.endedAt) return false;
  let changed = false;
  const pending = openShot(roundShots);
  for (const [number, score] of Object.entries(round.scores)) {
    if (!score?.logged || score.picked || !Number.isInteger(score.putts) || score.putts < 0 || score.strokes !== score.putts) continue;
    const hole = Number(number), tally = holeTally(roundShots, hole);
    if (tally.shots !== tally.putts || tally.penalties) continue;
    if (score.putts > 0 && (pending?.hole === hole || tally.putts !== score.putts)) continue;
    round.scores[number] = { ...score, strokes: null, logged: false };
    changed = true;
  }
  return changed;
}

const measurableFix = accuracy => Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= MEASURABLE_ACCURACY_METRES;
export const isMeasured = shot => shot.outcome === 'played' && finitePoint(shot.from) && finitePoint(shot.to) && !shot.inHazard && !shot.suspect
  && !isPutt(shot) && measurableFix(shot.fromAccuracy) && measurableFix(shot.toAccuracy);

/* Copy the advice visible when this stroke was logged. Later GPS fixes, club
   corrections and new advice must leave the golfer's original choice intact. */
export function shotAim(guidance, club) {
  if (guidance?.source !== 'gps' || !['manual', 'auto'].includes(guidance.mode) || !['measured', 'playable', 'recovery'].includes(guidance.status)
      || !finitePoint(guidance.origin) || !finitePoint(guidance.target) || isPutter(club) || !club?.id) return null;
  const distance = metresBetween(guidance.origin, guidance.target);
  if (distance < 1) return null;
  return { mode: guidance.mode, origin: [...guidance.origin], target: [...guidance.target], distance,
    playsLike: Number.isFinite(guidance.reading?.plays) ? guidance.reading.plays : null,
    recommendedClub: guidance.recommendedClub?.id ?? null, recommendedName: guidance.recommendedClub?.name ?? null,
    selectedClub: club.id, selectedName: club.name ?? null };
}

export function shotComparison(shot) {
  const aim = shot.aim;
  if (!aim || !['manual', 'auto'].includes(aim.mode) || !finitePoint(aim.origin) || !finitePoint(aim.target)
      || !Number.isFinite(aim.distance) || aim.distance < 1 || isPutt(shot)) return null;
  const actual = isMeasured(shot) ? shotLength(shot) : null;
  const result = { aim, actual, misses: [] };
  if (actual === null) return result;
  const length = metresBetween(aim.origin, aim.target);
  // The displayed plan may have been retained for a nearby fix. Include that
  // displacement as well as both fixes' accuracy before calling a directional miss.
  const error = shot.fromAccuracy + shot.toAccuracy + metresBetween(aim.origin, shot.from);
  if (length <= error || !length) return result;
  const dx = (aim.target[0] - aim.origin[0]) / length, dz = (aim.target[1] - aim.origin[1]) / length;
  const x = shot.to[0] - aim.target[0], z = shot.to[1] - aim.target[1];
  const along = dx * x + dz * z, right = dx * z - dz * x;
  if (Math.abs(along) > error) result.misses.push(`${Math.round(Math.abs(along))} m ${along > 0 ? 'långt' : 'kort'}`);
  if (Math.abs(right) > error) result.misses.push(`${Math.round(Math.abs(right))} m ${right > 0 ? 'höger' : 'vänster'}`);
  return result;
}

export function shotReviewText(shot, clubName = id => id) {
  const review = shotComparison(shot);
  if (!review) return '';
  const { aim, actual, misses } = review;
  const parts = [`${aim.mode === 'manual' ? 'Eget mål' : 'Föreslaget mål'} ${Math.round(aim.distance)} m`];
  if (Number.isFinite(aim.playsLike) && Math.round(aim.playsLike) !== Math.round(aim.distance)) parts.push(`spelas ${Math.round(aim.playsLike)} m`);
  if (aim.selectedClub) parts.push(`vald ${aim.selectedName || clubName(aim.selectedClub)}`);
  if (aim.recommendedClub && aim.recommendedClub !== aim.selectedClub) parts.push(`förslag ${aim.recommendedName || clubName(aim.recommendedClub)}`);
  if (actual === null) parts.push(shot.outcome === 'out' ? 'omslag' : shot.to ? 'osäkert utfall' : 'slutpunkt saknas');
  else parts.push(`GPS-längd ${Math.round(actual)} m`, misses.length ? misses.join(', ') : 'avvikelse osäker med GPS');
  return parts.join(' · ');
}

/* A club's length is what it does when struck in earnest, and a log also holds every
   chip, top and punch-out with that club. So the lower third goes: a median of what
   is left stands up to them without a player marking each one. Its spread is where
   those earnest shots land, without the one in ten that went furthest. */
export function clubStats(shots) {
  const byClub = new Map();
  for (const shot of shots) {
    if (!isMeasured(shot)) continue;
    if (!byClub.has(shot.club)) byClub.set(shot.club, []);
    byClub.get(shot.club).push(shotLength(shot));
  }
  const stats = new Map();
  for (const [club, lengths] of byClub) {
    const sorted = [...lengths].sort((a, b) => a - b);
    const earnest = sorted.slice(Math.floor(sorted.length / 3));
    stats.set(club, {
      shots: sorted.length,
      typical: earnest[earnest.length >> 1],
      longest: sorted.at(-1),
      shortest: earnest[0],
      reach: earnest[Math.ceil(earnest.length * 0.9) - 1],
      known: sorted.length >= LEAST_SHOTS,
    });
  }
  return stats;
}

/* The bag as the player really hits it: their own length where the log can say, and
   the bag's figure where it cannot yet. */
export const learnedBag = (bag, stats) => bag.map(club => {
  const own = stats.get(club.id);
  return own?.known && club.carry > 0 ? { ...club, carry: Math.round(own.typical), learned: true } : club;
});

const MAX_STORED_SHOTS = 6000;

/* The history a player's lengths are drawn from, across every round. An old or
   damaged store is a fresh start, never a broken map. */
export function parseHistory(text) {
  try {
    const stored = JSON.parse(text);
    return stored?.version === LOG_VERSION && Array.isArray(stored.shots) ? stored.shots : [];
  } catch { return []; }
}
export const storeHistory = shots => JSON.stringify({ version: LOG_VERSION, shots: shots.slice(-MAX_STORED_SHOTS) });
