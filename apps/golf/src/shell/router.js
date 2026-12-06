/* Where the app is, and how it got there.

   Two rules, and the second is the one that matters:

   1. ?bana=<slug> selects the course. A bare visit opens the lightweight chooser
      without loading the 3D engine.

   2. EVERY historical URL still resolves to the same view. The seven historical
      pages have been shared, bookmarked and linked with the full grammar --
      hal, vy, ljus, tee, skylt, ren, kiosk, q and gl -- and a link that used to
      show someone the 14th at dusk has to keep showing them the 14th at dusk.
      That is not a nicety: those links are the only distribution this project
      has ever had. The page name carries the course, the query carries the
      view, and gl=1 and q=lo are in the list because an audit found them
      missing from a plan that claimed the grammar was preserved verbatim.   */

/* Where the app is mounted. import.meta.env is absent when these pure functions
   are exercised by the unit tests outside a bundle, so it falls back to a root
   mount -- which is also the right answer for the Cloudflare deployment. */
const BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';

import { LEGACY_PAGES, VIEW_KEYS, mapLegacyLocation } from './legacy-links.mjs';
import { readSettings, withSettings } from './settings-store.mjs';
import { navigationParams, opensMap } from './map-default.mjs';
export { LEGACY_PAGES, VIEW_KEYS } from './legacy-links.mjs';

/* The mount belongs to this build, so a GitHub Pages bookmark never escapes
   its repository path. Both the app and generated pages use the same mapping. */
export function legacyTarget(pathname, search, base = BASE) {
  return mapLegacyLocation(pathname, search, base, LEGACY_PAGES, VIEW_KEYS);
}

export function currentSlug(search = location.search) {
  return new URLSearchParams(search).get('bana');
}

/* Switching courses is navigation: the engine still boots per course.
   The view keys are dropped on purpose: hole 14 of one course means
   nothing on another, and carrying a stale hole number across would open the
   new course on a hole the visitor never asked for.
   Backend, quality and diagnostic settings persist across courses. Retired
   visual-mode flags are dropped; every course uses v2 + Ghibli. */
export function courseUrl(slug, search = (typeof location !== 'undefined' ? location.search : '')) {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  to.set('bana', slug);
  for (const k of ['hero', 'gl', 'q', 'det', 'karta']) {
    if (from.has(k)) to.set(k, from.get(k));
  }
  return '?' + to.toString();
}

/* Camera handoffs within the same layout use the public, one-based hole and tee. */
function viewerUrl(slug, map, { hole, tee, preview } = {}) {
  const params = new URLSearchParams({ bana: slug, karta: map ? '1' : '0' });
  for (const [key, value] of [['hal', hole], ['tee', tee]]) {
    if (/^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value))) params.set(key, value);
  }
  if (map && preview) params.set('runda', 'visa');
  return '?' + params.toString();
}

export function mapUrl(slug, context) {
  return viewerUrl(slug, true, context);
}

/* The detailed course, on a device that would open the map by default. */
export function detailedUrl(slug, context) {
  return viewerUrl(slug, false, context);
}

/* Spela: the detailed course as a game (apps/golf/src/play). A new game starts on
   the hole and tee the link names (main.js reads them; play-mode.mjs takes h.hole()
   and h.tee()), so a switch from another mode keeps the golfer's place. */
export function playUrl(slug, context) {
  return `${detailedUrl(slug, { ...context, preview: false })}&spela=1`;
}

/* Återupplev: a round the map kept, replayed on the detailed course */
export const EXAMPLE_PREFIX = 'exempel-';
export const SHARED_PREFIX = 'delad-';
export const LIVE_PREFIX = 'live-';
export function reliveUrl(slug, roundId, { example = false, fromStats = false, fromMap = null } = {}) {
  const id = example ? EXAMPLE_PREFIX + roundId : roundId;
  const source = fromMap ? '&fran=karta&kartbana=' + encodeURIComponent(fromMap) : fromStats ? '&fran=statistik' : '';
  return `${detailedUrl(slug)}&aterupplev=${encodeURIComponent(id)}${source}`;
}

export function sharedReliveUrl(slug, token, { hole = null } = {}) {
  return `${detailedUrl(slug, { hole })}&aterupplev=${encodeURIComponent(SHARED_PREFIX + token)}`;
}

export function liveReliveUrl(slug, userId, roundId, { hole = null } = {}) {
  return `${detailedUrl(slug, { hole })}&aterupplev=${encodeURIComponent(LIVE_PREFIX + roundId)}&spelare=${encodeURIComponent(userId)}`;
}

export function reliveId(value) {
  const key = String(value ?? '');
  if (key.startsWith(EXAMPLE_PREFIX)) return { example: true, shared: false, live: false, id: key.slice(EXAMPLE_PREFIX.length) };
  if (key.startsWith(SHARED_PREFIX)) return { example: false, shared: true, live: false, id: key.slice(SHARED_PREFIX.length) };
  if (key.startsWith(LIVE_PREFIX)) return { example: false, shared: false, live: true, id: key.slice(LIVE_PREFIX.length) };
  return { example: false, shared: false, live: false, id: key };
}

export function roundStatsRoute(slug, id, example = false) {
  return `statistik/${encodeURIComponent(slug)}/${encodeURIComponent(id)}${example ? '?exempel=1' : ''}`;
}

export function reliveStatsUrl(slug, roundId) {
  const { id, example, shared, live } = reliveId(roundId);
  if (live) return hubUrl('vanner');
  if (shared) return hubUrl(id ? `delad/${encodeURIComponent(id)}` : '');
  return hubUrl(id ? roundStatsRoute(slug, id, example) : 'statistik');
}

/* A map can show a saved round from a different course. A shared replay
   returns to that card in preview mode without starting a GPS round. */
export function reliveMapUrl(slug, roundId, params) {
  if (params.get('fran') !== 'karta') return null;
  const mapCourse = params.get('kartbana') || slug;
  const card = new URLSearchParams({ kort: roundId, kortbana: slug });
  return BASE + mapUrl(mapCourse, { preview: true }) + '&' + card;
}

export function previousMapEntry({ href, referrer, previousUrl, historyLength, base = BASE }) {
  if (historyLength < 2) return false;
  try {
    const current = new URL(href), scope = new URL(base, href);
    const from = new URL(previousUrl === undefined ? referrer : previousUrl);
    const params = current.searchParams;
    return params.get('fran') === 'karta' && from.origin === scope.origin
      && [scope.pathname, scope.pathname + 'index.html'].includes(from.pathname)
      && from.searchParams.get('bana') === (params.get('kartbana') || params.get('bana'))
      && opensMap(from.search, true);
  } catch { return false; }
}

/* A native traversal restores the hub's saved filters, open cards, focus and
   scroll. Older browsers strip the fragment from the referrer, so also check
   that Statistik marked the launch. A shared link has its scorecard as href. */
export function previousStatsEntry({ href, referrer, previousUrl, historyLength, base = BASE }) {
  if (historyLength < 2) return false;
  try {
    const scope = new URL(base, href);
    const from = new URL(previousUrl === undefined ? referrer : previousUrl);
    if (from.origin !== scope.origin || ![scope.pathname, scope.pathname + 'index.html'].includes(from.pathname)
        || navigationParams(from.search).size) return false;
    return previousUrl === undefined ? new URL(href).searchParams.get('fran') === 'statistik'
      : /^#\/?statistik(?:[/?]|$)/.test(from.hash);
  } catch { return false; }
}

/* The start menu's settings ride along where the running link says nothing:
   the next course opens in the light and view the player chose there. */
export function goToCourse(slug) {
  let storage = null;
  try { storage = localStorage; } catch { /* the plain link is still right */ }
  location.search = withSettings(courseUrl(slug, location.search), readSettings(storage));
}

/* The start menu, and the mode or settings page inside it, from anywhere. */
export function hubUrl(route = '') {
  return `${BASE}${route ? `#${route}` : ''}`;
}

/* A visit opened by a bookmark has no in-app history to go back through.
   Remove one layer of its address, including a dialog on a round detail. */
export function parentHubRoute(hash) {
  const [path, search] = hash.replace(/^#\/?/, '').split('?');
  const query = new URLSearchParams(search);
  if (path.split('/')[0] === 'statistik' && query.get('filter') === '1') {
    query.delete('filter');
    return path + (query.size ? '?' + query : '');
  }
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'klubb' && parts.length >= 2) return '';
  if (parts[1] === 'klubb' && parts.length === 3) return parts[0];
  if (parts[0] === 'statistik' && parts[1] === 'banor') return '';
  if (parts[0] === 'installningar' && parts.length === 2 && parts[1] !== 'bag') return '';
  parts.pop();
  const parent = parts.join('/');
  return (parts[0] === 'statistik' || parts[0] === 'vanner') && query.get('exempel') === '1' ? parent + '?exempel=1' : parent;
}

/* Only offer browser Back across documents for a course within this app's
   mount. A link opened in a new tab may have a referrer but no prior entry. */
export function previousCourseEntry({ href, referrer, historyLength, previousUrl, base = BASE }) {
  if (!referrer || historyLength < 2) return false;
  try {
    const scope = new URL(base, href);
    const from = new URL(referrer);
    if (from.origin !== scope.origin || ![scope.pathname, scope.pathname + 'index.html'].includes(from.pathname)
        || !from.searchParams.get('bana') || from.searchParams.has('aterupplev')) return false;
    if (previousUrl !== undefined) {
      if (!previousUrl) return false;
      const previous = new URL(previousUrl);
      previous.hash = '';
      from.hash = '';
      return previous.href === from.href;
    }
    return true;
  } catch { return false; }
}
