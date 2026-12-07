/* The hole's height profile, tee to green, as Lätt 3D draws it (map-session.js
   refreshProfile), for Detaljerad 3D and Spela: the ground along the way the hole
   is played, the stretch already behind the player stepped back, where the player
   stands and where they aim, and what is left to the green in words.

   buildProfileViewModel is pure: it takes the path, a height reader and the
   points, and returns what to draw in a viewBox of `width` by `height`.
   createElevationProfile builds the drawing in two densities: 44 px for a panel,
   32 px compact for a glance beside the distances. */
import '../styles/caddie-widgets.css';
import { elevationProfile, placeOnProfile, shotReading, smoothProfile, stripX } from '../map/map-measure.mjs';

/* The map's own reach: a player further than this from the line is not on it. */
export const ON_THE_STRIP_METRES = 150;
export const PROFILE_WIDTH = 300;
export const PROFILE_HEIGHT = { standard: 44, compact: 32 };

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/* The ground's height a share of the way along the sampled points. */
function heightAtShare(points, share) {
  const exact = clamp(share, 0, 1) * (points.length - 1);
  const i = Math.floor(exact), t = exact - i;
  const a = points[i], b = points[Math.min(points.length - 1, i + 1)];
  return a + (b - a) * t;
}

/* What the profile draws, or null where there is no ground to draw.
   - path: the way the hole is played (map-measure playedPath), tee first, green last.
   - heightAt(x, z): the ground's height.
   - from: where the player stands; null or the tee itself keeps the whole hole ahead.
   - target: where they aim, marked on the line when it lies near it.
   - green: the point the words measure to (the path's end by default).
   - weather: { windFromDeg, windMs, tempC } for what the rest plays like.
   - plays: what the rest plays as, when the caller reckons it its own way (Spela's
     wind and air), so the profile's words and the caller's card say one number. */
export function buildProfileViewModel({
  path, heightAt, from = null, target = null, green = null, weather = null, plays = null,
  samples = 180, width = PROFILE_WIDTH, height = PROFILE_HEIGHT.standard, reach = ON_THE_STRIP_METRES,
} = {}) {
  if (!Array.isArray(path) || path.length < 2 || typeof heightAt !== 'function') return null;
  const line = elevationProfile(path, heightAt, samples);
  if (!line || !line.points.every(Number.isFinite)) return null;
  const points = smoothProfile(line.points, 3);
  const atTee = !from || Math.hypot(from[0] - path[0][0], from[1] - path[0][1]) < 1;
  const you = atTee ? null : placeOnProfile(from, path, line, reach);
  const walked = you?.share ?? 0;
  const shareOf = i => i / (points.length - 1);

  /* The height scale belongs to the ground still to come, so a rise before the green
     reads as one however big the hole's hills were (the map's rule, scaled to the
     strip's height: 34 of 44 at the foot, 26 of it for the range, 5-37 in all). */
  const ahead = points.filter((_, i) => shareOf(i) >= walked);
  const low = Math.min(...ahead), high = Math.max(...ahead);
  const range = Math.max(high - low, 10);
  const k = height / 44;
  const y = value => clamp((34 - (value - low) / range * 26) * k, 5 * k, 37 * k);
  const curve = points.map((value, i) => `${i ? 'L' : 'M'}${(stripX(shareOf(i), walked) * width).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
  const fill = `${curve} L${width} ${height} L0 ${height} Z`;
  const markAt = place => place ? {
    share: place.share, x: stripX(place.share, walked), y: y(heightAtShare(points, place.share)) / height,
  } : null;
  const aim = target ? placeOnProfile(target, path, line, reach) : null;

  const end = green || path.at(-1);
  const origin = from || path[0];
  const reading = shotReading(origin, end, heightAt, weather);
  const flat = reading.rise === null || Math.abs(reading.rise) < 0.5;
  const text = flat ? 'Plant till green' : `${Math.round(Math.abs(reading.rise))} m ${reading.rise > 0 ? 'uppför' : 'nedför'} till green`;
  const playsAs = Number.isFinite(plays) ? plays : reading.plays;
  const playsText = Number.isFinite(playsAs) ? `Spelas ${Math.round(playsAs)} m` : '';
  const aria = you
    ? `Höjdprofil. Du är ${Math.round(you.along)} av ${Math.round(line.distance)} meter in på hålet. ${text}.`
    : `Höjdprofil över hålet, ${Math.round(line.distance)} meter. ${text}.`;
  return {
    width, height, distance: line.distance, walked, curve, fill,
    walkedWidth: +(stripX(walked, walked) * width).toFixed(1),
    you: markAt(you), aim: markAt(aim), rise: reading.rise, plays: Number.isFinite(playsAs) ? playsAs : null,
    text, playsText, aria,
  };
}

const SVG = 'http://www.w3.org/2000/svg';

/* The drawing. update(model) draws a view model (null hides it). */
export function createElevationProfile(doc = globalThis.document, { compact = false, className = '' } = {}) {
  const height = compact ? PROFILE_HEIGHT.compact : PROFILE_HEIGHT.standard;
  const root = doc.createElement('div');
  root.className = ['bv-profile', compact ? 'bv-profile--compact' : '', className].filter(Boolean).join(' ');
  root.setAttribute('role', 'img');
  const plot = doc.createElement('div');
  plot.className = 'bv-profile-plot';
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${PROFILE_WIDTH} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const fill = doc.createElementNS(SVG, 'path');
  fill.setAttribute('class', 'bv-profile-fill');
  const line = doc.createElementNS(SVG, 'path');
  line.setAttribute('class', 'bv-profile-line');
  line.setAttribute('vector-effect', 'non-scaling-stroke');
  const walked = doc.createElementNS(SVG, 'rect');
  walked.setAttribute('class', 'bv-profile-walked');
  walked.setAttribute('y', '0');
  walked.setAttribute('height', String(height));
  walked.setAttribute('width', '0');
  svg.append(fill, line, walked);
  const you = doc.createElement('i');
  you.className = 'bv-profile-mark bv-profile-you';
  const aim = doc.createElement('i');
  aim.className = 'bv-profile-mark bv-profile-aim';
  plot.append(svg, you, aim);
  const words = doc.createElement('div');
  words.className = 'bv-profile-words';
  const text = doc.createElement('span');
  const plays = doc.createElement('span');
  plays.className = 'bv-profile-plays';
  words.append(text, plays);
  root.append(plot, words);
  root.hidden = true;

  const mark = (element, place) => {
    element.hidden = !place;
    if (!place) return;
    element.style.setProperty('--x', place.x.toFixed(4));
    element.style.setProperty('--y', place.y.toFixed(4));
  };
  let lastCurve = '';
  return {
    el: root, height,
    update(model) {
      if (!model) { root.hidden = true; return; }
      if (model.curve !== lastCurve) {
        line.setAttribute('d', model.curve);
        fill.setAttribute('d', model.fill);
        lastCurve = model.curve;
      }
      walked.setAttribute('width', String(model.walkedWidth));
      mark(you, model.you);
      mark(aim, model.aim);
      if (text.textContent !== model.text) text.textContent = model.text;
      if (plays.textContent !== model.playsText) plays.textContent = model.playsText;
      plays.hidden = !model.playsText;
      root.setAttribute('aria-label', model.aria);
      root.hidden = false;
    },
    hide() { root.hidden = true; },
  };
}
