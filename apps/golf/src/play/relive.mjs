/* Återupplev: a round recorded with the map, replayed on the detailed course.

   Every measured shot starts and ends exactly where the phone locked it; the
   flight between is the club's own (ball-physics.mjs), turned and stretched
   onto the line the ball really travelled. Putts are counted, not positioned,
   and are shown rolling from the first putt's spot -- and said to be. Nothing
   here writes anything: a relived round changes no record and no statistic. */
import * as THREE from 'three/webgpu';
import { loadGolfer, GOLF_SWINGS, GOLFER_CHARACTERS } from '../engine/golfer.mjs';
import { DEFAULT_BAG, parseBag } from '../engine/caddie.js';
import { compassName as windCompass, weatherWord } from '../engine/weather.js';
import { exampleData } from '../shell/stats-model.mjs';
import { createMapFrame } from '../map/map-frames.mjs';
import { shotReviewText } from '../map/map-shots.mjs';
import { BALL, launchState, simulateShot, puttSpeedFor, SURFACES, CLUB_LAUNCH } from './ball-physics.mjs';
import { clubCategory, launchFor, powerFor, LIE_NAME } from './shot-model.mjs';
import { reliveFromLiveSnapshot, reliveFromRecord, reliveRound, exampleRound } from './relive-model.mjs';
import { hubUrl, reliveId, reliveMapUrl, reliveStatsUrl } from '../shell/router.js';
import { fetchFriendLiveRound } from '../shell/social-api.mjs';
import { ICONS } from '../shell/icons.js';
import { createPanelHistory } from '../ui/panel-history.mjs';
import { RELIVE_MENU_KEY, syncPlayerEntry } from '../ui/player-navigation.mjs';
import { createPlayCamera } from './play-camera.mjs';
import { standAtBall, fitFeet, restoreLegs } from './golfer-rig.mjs';
import { createPlayHud, scorecardHtml } from './play-hud.mjs';
import { createRibbonTracer } from './ribbon-tracer.mjs';
import { createPlayAudio } from './play-audio.mjs';
import { createPlayWorld } from './play-world.mjs';
import { createHoleMap } from './hole-map.mjs';
import { scoreName, PLAY_KEYS } from './play-rules.mjs';
import { enhanceGolferMaterials } from './golfer-look.mjs';
import { createGolferMood, selectHoleReaction, applyMoodLayer, restoreMoodLayer } from './golfer-mood.mjs';

const MAP_LIE = { green: 'green', bunker: 'sand', tee: 'tee', fairway: 'fairway', water: 'water', rough: 'rough' };
const CSS = `
body.pl-relive .pl-dock,body.pl-relive .pl-swing,body.pl-relive .pl-help,body.pl-relive .pl-setup-panel,body.pl-relive .pl-stats,body.pl-relive .pl-cond,body.pl-relive .pl-quick-bar,body.pl-relive .pl-cam-group,body.pl-relive .pl-guide-actions,body.pl-relive [data-open-holes]{display:none!important}
body.pl-relive .pl-live{top:max(14px,env(safe-area-inset-top));background:rgba(9,18,14,.78);border:1px solid rgba(160,230,185,.15)}
body.pl-relive .pl-live.is-live-stream{border-color:rgba(111,224,138,.42)}
body.pl-relive .pl-live.is-live-stream i{background:var(--bv-turf);box-shadow:0 0 8px rgba(111,224,138,.8)}
body.pl-relive .pl-third{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 124px);border-left-color:#4bb4d8}
body.pl-relive .pl-hud:has(.pl-rv-holes:not([hidden])) .pl-third{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 168px)}
body.pl-relive .pl-third-kicker{color:#9fdcf2}
.pl-rv-back,.pl-rv-lobby{position:absolute;top:max(8px,env(safe-area-inset-top));text-decoration:none}
.pl-rv-back{left:var(--gap)}
.pl-rv-lobby{right:var(--gap)}
body.pl-relive .pl-left{top:calc(max(8px,env(safe-area-inset-top)) + 54px)}
body.pl-relive .pl-hud.is-loading>:not([data-relive-exit]):not(.pl-banner){visibility:hidden}
body.pl-relive .pl-hud.is-loading>[data-relive-exit]{opacity:1;pointer-events:auto}
body.pl-relive .pl-actions a{text-decoration:none;text-align:center}
body.pl-relive .pl-sheet .pl-sub:last-child{margin-bottom:0}
.pl-rv-bar{position:absolute;left:50%;bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%);display:grid;gap:8px;padding:10px 12px 8px;border-radius:20px;max-width:calc(100vw - 20px)}
.pl-rv-holes{display:flex;align-items:center;gap:4px;overflow-x:auto;padding:2px 2px 4px;scrollbar-width:none;border-bottom:1px solid var(--bv-hairline)}
.pl-rv-holes::-webkit-scrollbar{display:none}
.pl-rv-holes button{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:34px;height:32px;padding:0 8px;border:1px solid var(--bv-hairline);border-radius:10px;background:var(--bv-surface-2);color:var(--bv-ink-2);font:650 var(--bv-type-footnote)/1 var(--bv-font);font-variant-numeric:tabular-nums;cursor:pointer}
.pl-rv-holes button:hover{background:var(--bv-surface-3);color:var(--bv-ink-1)}
.pl-rv-holes button.is-now{background:var(--bv-action);border-color:var(--bv-action);color:var(--bv-on-action)}
.pl-rv-holes button.is-live-hole:not(.is-now){border-color:var(--bv-turf);color:var(--bv-turf-hi)}
.pl-rv-holes button.under:not(.is-now){color:var(--bv-turf-hi)}
.pl-rv-holes button.over:not(.is-now){color:var(--bv-warn)}
.pl-rv-holes .pl-rv-hdot{width:6px;height:6px;border-radius:50%;background:currentColor}
.pl-rv-line{display:flex;align-items:center;gap:8px;padding:0 4px}
.pl-rv-line .pl-k{white-space:nowrap}
.pl-rv-hole-btn{display:inline-flex;align-items:center;gap:5px;min-height:30px;padding:0 8px;border:1px solid var(--bv-hairline);border-radius:9px;background:var(--bv-surface-2);color:var(--bv-ink-1);cursor:pointer;white-space:nowrap}
.pl-rv-hole-btn:hover{background:var(--bv-surface-3)}
.pl-rv-hole-btn[aria-expanded=true]{border-color:var(--bv-selected-border);background:var(--bv-surface-3)}
.pl-rv-hole-btn .pl-k{color:var(--bv-ink-1)}
.pl-rv-hole-btn i{font-style:normal;font-size:11px;color:var(--bv-ink-3);transition:transform var(--bv-dur-state)}
.pl-rv-hole-btn[aria-expanded=true] i{transform:rotate(180deg);color:var(--bv-turf-hi)}
.pl-rv-live-jump{display:inline-flex;align-items:center;gap:5px;min-height:28px;padding:0 10px;border:1px solid var(--bv-turf);border-radius:var(--bv-radius-pill);background:rgba(111,224,138,.18);color:var(--bv-turf-hi);font:700 var(--bv-type-caption)/1 var(--bv-font);letter-spacing:.08em;text-transform:uppercase;cursor:pointer;white-space:nowrap}
.pl-rv-live-jump:hover{background:rgba(111,224,138,.3)}
.pl-rv-dots{display:flex;align-items:center;gap:6px;flex:1;min-width:0;justify-content:center;flex-wrap:wrap}
.pl-rv-dots i{width:10px;height:10px;border-radius:50%;border:1.5px solid rgba(234,243,236,.45);transition:background .25s,transform .25s}
.pl-rv-dots i.done{background:rgba(234,243,236,.55);border-color:transparent}
.pl-rv-dots i.now{background:#4bb4d8;border-color:#4bb4d8;transform:scale(1.3);box-shadow:0 0 10px rgba(75,180,216,.7)}
.pl-rv-dots i.pending{border-color:var(--bv-turf);background:rgba(111,224,138,.35)}
.pl-rv-dots i.putt{border-radius:3px}
.pl-rv-buttons{display:flex;align-items:center;justify-content:center;gap:4px}
.pl-rv-buttons button{display:inline-flex;align-items:center;justify-content:center;min-width:48px;min-height:48px;border:0;border-radius:13px;background:transparent;color:var(--ink,#eaf3ec);font:600 17px Outfit,system-ui,sans-serif;cursor:pointer}
.pl-rv-buttons button:hover{background:rgba(255,255,255,.06)}
.pl-rv-bar button:focus-visible{outline:2px solid var(--bv-focus);outline-offset:1px}
.pl-rv-buttons button[data-play]{background:var(--bv-action);color:var(--bv-on-action);font-size:15px;min-width:66px}
.pl-rv-buttons button:disabled{opacity:.4;cursor:default}
.pl-rv-buttons [data-speed]{font:600 13px var(--bv-font);font-variant-numeric:tabular-nums;min-width:52px}
.pl-rv-sc-hole{display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 5px;border:1px solid var(--bv-hairline-strong);border-radius:8px;background:var(--bv-surface-2);color:var(--bv-ink-1);font:700 var(--bv-type-footnote)/1 var(--bv-font);cursor:pointer}
.pl-rv-sc-hole:hover{background:var(--bv-surface-3);border-color:var(--bv-turf)}
.pl-rv-sc-hole.is-now{background:var(--bv-action);border-color:var(--bv-action);color:var(--bv-on-action)}
@media (max-width:640px){
  body.pl-relive .pl-live{top:auto;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 112px);font-size:10px}
  body.pl-relive .pl-third{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 156px)}
  .pl-rv-bar{width:calc(100vw - 20px)}
}
@media (max-width:640px) and (orientation:portrait){
  body.pl-relive .pl-third{top:calc(max(8px,env(safe-area-inset-top)) + 126px);bottom:auto;left:var(--gap);right:auto;width:max-content;max-width:calc(100% - 2 * var(--gap))}
  body.pl-relive .pl-hud.pl-map-open .pl-third,body.pl-relive .pl-hud:has([data-guide][aria-expanded=true]) .pl-third{visibility:hidden}
}
@media (max-width:400px){
  .pl-rv-bar{padding:8px 8px 6px}
  .pl-rv-buttons{gap:2px}
  .pl-rv-buttons button{min-width:42px;min-height:44px;padding:0 6px;font-size:var(--bv-type-footnote)}
  .pl-rv-buttons button[data-play]{min-width:54px}
  .pl-rv-buttons [data-speed]{min-width:44px}
}
@media (max-width:1000px) and (max-height:500px){
  body.pl-relive .pl-live{top:max(8px,env(safe-area-inset-top));bottom:auto}
  .pl-rv-bar{padding:6px 10px;gap:4px;bottom:max(8px,env(safe-area-inset-bottom))}
  .pl-rv-buttons button{min-width:42px;min-height:40px}
  body.pl-relive .pl-third{left:auto;right:max(10px,env(safe-area-inset-right));bottom:calc(max(8px,env(safe-area-inset-bottom)) + 96px);max-width:min(320px,46vw);padding:8px 12px}
  body.pl-relive .pl-hud.pl-map-open .pl-third,body.pl-relive .pl-hud:has([data-guide][aria-expanded=true]) .pl-third{visibility:hidden}
}
`;
/** Where a swing clip's backswing tops out. */
const lieOf = lie => MAP_LIE[lie] || 'fairway';

/** The flight of a recorded shot: the club's own, laid onto from -> to. */
export function reconstructFlight({ club, from, to, putt, heightAt, lie = 'fairway', landLie = 'fairway' }) {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const yaw = Math.atan2(to[0] - from[0], to[1] - from[1]);
  const dir = [Math.sin(yaw), Math.cos(yaw)], side = [Math.cos(yaw), -Math.sin(yaw)];
  const y0 = heightAt(from[0], from[1]), y1 = heightAt(to[0], to[1]);
  const path = [];
  if (putt || d < 1) {
    const roll = SURFACES.green.roll * BALL.g, v0 = puttSpeedFor(d), T = v0 / roll;
    for (let i = 0; i <= 60; i++) {
      const t = T * i / 60, s = v0 * t - roll * t * t / 2;
      const x = from[0] + dir[0] * s, z = from[1] + dir[1] * s;
      path.push([t, x, heightAt(x, z) + BALL.radius, z, 'roll']);
    }
    return { path, landing: null, time: T, events: [] };
  }
  const power = Math.min(1.1, powerFor(club, d, lie) ?? 1);
  const L = launchFor({ club, power, yaw: 0, lie, difficulty: 'normal' });
  const { velocity, spin } = launchState({ speed: L.speed, launchDeg: L.launchDeg, yaw: 0, spinRpm: L.spinRpm });
  const flat = simulateShot({ heightAt: () => 0, surfaceAt: () => 'fairway', cup: null }, { start: [0, BALL.radius, 0], velocity, spin }, { every: 3 });
  const restAlong = flat.rest[2] || 1, k = d / Math.hypot(flat.rest[0], flat.rest[2] || 1);
  let landing = null;
  for (const [t, lx, ly, lz, phase] of flat.path) {
    const along = lz * k, lateral = lx * k * .35;           // keep a little of the curve, mostly the line
    const u = Math.max(0, Math.min(1, lz / restAlong));
    const x = from[0] + dir[0] * along + side[0] * lateral, z = from[1] + dir[1] * along + side[1] * lateral;
    const ground = heightAt(x, z);
    const y = phase === 'air' ? Math.max(ground + BALL.radius, y0 + (y1 - y0) * u + ly) : ground + BALL.radius;
    if (!landing && phase !== 'air') landing = [x, y, z];
    path.push([t, x, y, z, phase]);
  }
  const last = path.at(-1);
  path.push([last[0] + .05, to[0], heightAt(to[0], to[1]) + BALL.radius, to[1], 'roll']);
  // Its bounces, heard on the surface the map recorded it finishing on.
  const events = flat.events.map(e => (e.type === 'bounce' ? { ...e, surface: landLie } : e));
  return { path, landing, time: last[0] + .05, events };
}

function sample(path, t) {
  let lo = 0, hi = path.length - 1;
  if (t >= path[hi][0]) return { p: path[hi], v: [0, 0, 0], done: true };
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (path[mid][0] <= t) lo = mid; else hi = mid; }
  const a = path[lo], b = path[hi], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]), dt = Math.max(1e-6, b[0] - a[0]);
  return { p: [t, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u, a[4]],
    v: [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt, (b[3] - a[3]) / dt], done: false };
}

const LIVE_POLL_MS = 15000;
const LIVE_ENDING_RETRY_MS = 3000;

export async function mountRelive(h, roundId) {
  const query = new URLSearchParams(location.search);
  const slug = h.slug || window.V3D.course().slug;
  const { id, example, shared, live } = reliveId(roundId);
  const liveUserId = live ? (query.get('spelare') || '').trim() : '';
  document.title = `${live ? 'Live 3D' : 'Återupplev'} · ${h.courseName} · Banvy`;
  const statsUrl = reliveStatsUrl(slug, roundId);
  const statsLink = primary => `<a class="pl-btn ${primary ? 'pl-primary' : 'pl-ghost'}" data-relive-exit="stats" href="${statsUrl}">${live ? 'Till vänner' : shared ? 'Till rundan' : 'Till statistiken'}</a>`;
  const mapUrl = reliveMapUrl(slug, roundId, query);
  const mapLink = primary => `<a class="pl-btn ${primary ? 'pl-primary' : 'pl-ghost'}" data-relive-exit="map" href="${mapUrl}">Tillbaka till rundan</a>`;
  const returnLinks = primary => mapUrl ? mapLink(primary) + statsLink(false) : statsLink(primary);
  const lobbyLink = `<a class="pl-btn pl-ghost" data-relive-exit="home" href="${hubUrl()}">Alla klubbar</a>`;
  document.body.classList.add('pl-on', 'pl-relive');
  const hud = createPlayHud({ onMenu: () => panels.open({ name: 'menu' }) });
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  hud.root.classList.add('is-loading');
  hud.root.insertAdjacentHTML('afterbegin', `<a class="pl-rv-back pl-btn pl-glass" data-relive-exit="${mapUrl ? 'map' : 'stats'}" href="${mapUrl || statsUrl}">${ICONS.chevronLeft(18)} ${mapUrl ? 'Tillbaka till rundan' : live ? 'Vänner' : shared ? 'Delad runda' : 'Statistik'}</a>
    <a class="pl-rv-lobby pl-btn pl-glass" data-relive-exit="home" href="${hubUrl()}">Alla klubbar</a>`);
  const menuButton = hud.root.querySelector('[data-menu]');
  menuButton.setAttribute('aria-haspopup', 'dialog');
  menuButton.setAttribute('aria-expanded', 'false');
  for (const control of hud.root.querySelectorAll('[data-view], [data-help-btn], [data-cond-toggle], [data-dist-toggle], .pl-quick-bar, .pl-cam-group, .pl-guide-actions, [data-open-holes]')) control.hidden = true;
  const fail = message => {
    syncPlayerEntry(slug);
    hud.hideBanner();
    const box = hud.openSheet(`<section><h2>${live ? 'Liverundan kunde inte öppnas' : 'Rundan kunde inte spelas upp'}</h2><p class="pl-sub"></p></section>
      <div class="pl-actions">${returnLinks(true)}${lobbyLink}</div>`);
    box.querySelector('p').textContent = message;
    box.querySelector('a').focus();
    return null;
  };
  const heightAt = (x, z) => { const y = h.heightAt(x, z); return Number.isFinite(y) ? y : 0; };
  const cupOf = n => { const cup = h.cups().find(c => c.hole === n); return cup ? [cup.x, cup.z] : h.holes[n - 1].pin.slice(); };
  const teePointOf = (n, teeIdx) => {
    const H = h.holes[n - 1];
    const marks = H?.tees?.marks ?? [];
    const idx = Number.isInteger(teeIdx) ? teeIdx : (h.tee?.() ?? 0);
    const mark = marks[Math.min(Math.max(0, idx), Math.max(0, marks.length - 1))] ?? marks[0];
    return (mark?.c ?? H?.line?.[0] ?? cupOf(n)).slice();
  };
  const teeNameOf = teeIdx => {
    if (!Number.isInteger(teeIdx)) return null;
    const marks = h.holes[0]?.tees?.marks ?? [];
    return marks[teeIdx]?.name || marks[teeIdx]?.label || null;
  };
  let round;
  let sharedPlayer = null;
  let sharedStartHole = null;
  let livePlayer = null;
  let liveFrame = null;
  let liveRevision = 0;
  let liveActive = false;
  const buildLiveRound = (payload, frame) => {
    if (payload.status === 'ended' && payload.record) {
      const built = reliveFromRecord(payload.record, Array.isArray(payload.shots) ? payload.shots : [], slug, {
        toCourse: ([x, z]) => frame.toPack(x, z),
        cupOf,
        parOf: n => h.holes[n - 1]?.par,
        holeCount: h.holes.length,
      });
      return built ? { ...built, liveEnded: true } : null;
    }
    return reliveFromLiveSnapshot(payload, {
      toCourse: ([x, z]) => frame.toPack(x, z),
      cupOf,
      teePointOf,
      parOf: n => h.holes[n - 1]?.par,
      teeNameOf,
      courseName: h.courseName,
      holeCount: h.holes.length,
    });
  };

  if (example) {
    /* Statistik's example: rebuilt from the same catalog and seed it was drawn from,
       and laid along this course's holes (relive-model.mjs exampleRound) */
    try {
      const catalog = await (await fetch(`${import.meta.env.BASE_URL}courses/index.json`)).json();
      const data = exampleData({ courses: catalog.courses || [], bag: parseBag(null) });
      round = exampleRound(data, id, { holes: h.holes, tee: h.tee() });
    } catch (error) { return fail(`Exemplet kunde inte läsas: ${error.message}`); }
    if (!round || round.slug !== slug) return fail('Exemplet hör till en annan bana.');
  } else if (live) {
    if (!liveUserId) return fail('Ogiltig länk till liverundan.');
    if (!h.ground) return fail('Den här banan saknar höjddata för att följa i 3D.');
    try { liveFrame = createMapFrame(h.ground.groundId, h.ground.frame); } catch (error) { return fail(`Kunde inte läsa banans ram: ${error.message}`); }
    let res = await fetchFriendLiveRound(liveUserId, slug, id);
    if (res.ok && res.data?.status === 'ending') {
      await new Promise(resolve => setTimeout(resolve, 1800));
      res = await fetchFriendLiveRound(liveUserId, slug, id);
    }
    if (!res.ok || !res.data || res.data.status === 'ending') {
      if (res.status === 401) return fail('Logga in på ditt Banvy-konto för att följa vänner i 3D.');
      return fail(res.error || 'Liverundan kunde inte hämtas just nu.');
    }
    livePlayer = res.data.player?.displayName || 'Vän';
    liveRevision = res.data.revision ?? 0;
    liveActive = res.data.status !== 'ended';
    round = buildLiveRound(res.data, liveFrame);
    if (!round) return fail('Liverundan kunde inte spelas upp.');
  } else if (shared) {
    if (!h.ground) return fail('Den här banan saknar höjddata att återuppleva på.');
    let frame;
    try { frame = createMapFrame(h.ground.groundId, h.ground.frame); } catch (error) { return fail(`Kunde inte läsa banans ram: ${error.message}`); }
    try {
      const res = await fetch(`/api/shared/${encodeURIComponent(id)}`, { cache: 'no-store' });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.record) return fail(payload?.error || 'Den delade rundan finns inte längre.');
      if (payload.course !== slug) return fail('Den delade rundan hör till en annan bana.');
      sharedPlayer = payload.player?.displayName || null;
      sharedStartHole = Number(payload.hole) || null;
      round = reliveFromRecord(payload.record, Array.isArray(payload.shots) ? payload.shots : [], slug, {
        toCourse: ([x, z]) => frame.toPack(x, z),
        cupOf,
        parOf: n => h.holes[n - 1]?.par,
        holeCount: h.holes.length,
      });
    } catch { return fail('Kunde inte hämta den delade rundan just nu.'); }
    if (!round) return fail('Den delade rundan kunde inte spelas upp.');
  } else {
    if (!h.ground) return fail('Den här banan saknar höjddata att återuppleva på.');
    let frame;
    try { frame = createMapFrame(h.ground.groundId, h.ground.frame); } catch (error) { return fail(`Kunde inte läsa banans ram: ${error.message}`); }
    try {
      round = reliveRound(localStorage, slug, id, { toCourse: ([x, z]) => frame.toPack(x, z), cupOf,
        parOf: n => h.holes[n - 1]?.par, holeCount: h.holes.length });
    } catch { return fail('Den sparade rundan kunde inte läsas på den här enheten.'); }
    if (!round) return fail('Rundan finns inte på den här enheten.');
  }
  let playable = round.holes.filter(hole => hole.plays.length);
  if (!playable.length) return fail('Rundan har inga inmätta slag att återuppleva.');

  const bag = (h.bag() || []).length ? h.bag() : DEFAULT_BAG;
  const clubOf = id => {
    const entry = bag.find(c => c.id === id) || DEFAULT_BAG.find(c => c.id === id) || { id, name: id, carry: 140 };
    const cat = clubCategory(entry);
    return { ...entry, cat, swing: CLUB_LAUNCH[cat]?.swing || 'Iron', carry: Number(entry.carry) || 140 };
  };
  const character = Object.hasOwn(GOLFER_CHARACTERS, query.get('golfare')) ? query.get('golfare') : 'female';

  h.releaseCamera(); h.quietCourse?.();
  h.controls.enabled = false;
  const bar = document.createElement('div'); bar.className = 'pl-rv-bar pl-glass'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Uppspelning');
  bar.innerHTML = `<div class="pl-rv-holes" data-rv-holes hidden role="group" aria-label="Hoppa till spelat hål"></div>
    <div class="pl-rv-line">
      <button type="button" class="pl-rv-hole-btn" data-rv-hole-toggle aria-expanded="false" aria-label="Välj hål"><span class="pl-k" data-rv-hole>Hål</span><i aria-hidden="true">▾</i></button>
      <span class="pl-rv-dots" data-rv-dots></span>
      <button type="button" class="pl-rv-live-jump" data-rv-live-jump hidden title="Hoppa tillbaka till live">● LIVE</button>
      <span class="pl-k" data-rv-count></span>
    </div>
    <div class="pl-rv-buttons"><button type="button" data-prev aria-label="Förra slaget" title="Förra slaget (←)">${ICONS.chevronLeft(20)}</button><button type="button" data-play title="Pausa (mellanslag)">Pausa</button>
    <button type="button" data-next aria-label="Nästa slag" title="Nästa slag (→)">${ICONS.chevronRight(20)}</button><button type="button" data-hole aria-label="Nästa hål" title="Nästa hål (N)">Hål ›</button>
    <button type="button" data-speed aria-label="Uppspelningshastighet 1×">1×</button></div>`;
  hud.root.append(bar);
  const holePickerEl = bar.querySelector('[data-rv-holes]');
  const holeToggleBtn = bar.querySelector('[data-rv-hole-toggle]');
  const liveJumpBtn = bar.querySelector('[data-rv-live-jump]');
  const date = new Date(`${round.date}T12:00:00`);
  const updateBroadcastBug = () => {
    const bug = hud.root.querySelector('[data-live]');
    if (liveActive) {
      const tp = round.totals?.toPar;
      const tpStr = tp == null ? '' : tp === 0 ? ' (±0)' : ` (${tp > 0 ? '+' : '−'}${Math.abs(tp)})`;
      hud.live(`LIVE · ${livePlayer} · Hål ${round.playingHole}${tpStr}`);
      bug?.classList.add('is-live-stream');
    } else if (live) {
      bug?.classList.remove('is-live-stream');
      hud.live(`Avslutad runda · ${livePlayer}`);
    } else {
      bug?.classList.remove('is-live-stream');
      hud.live(round.example ? 'Exempel · Återupplev'
        : sharedPlayer ? `Delad runda · ${sharedPlayer}`
        : `Återupplev · ${Number.isFinite(date.getTime()) ? date.toLocaleDateString('sv-SE', { day: 'numeric', month: 'long' }) : round.date}`);
    }
  };
  updateBroadcastBug();
  // The hole map, with the round's own shots drawn on it.
  const world = createPlayWorld(h);
  const holeMap = createHoleMap({ parent: hud.mapSlot, surfaceAt: world.surfaceAt, heightAt, trees: world.trees, small: matchMedia('(max-width: 640px)').matches });
  hud.banner('Laddar golfaren…', '', '', 0);
  let golfer;
  try { golfer = await loadGolfer(import.meta.env.BASE_URL, character); }
  catch { return fail('Golfaren kunde inte laddas.'); }
  enhanceGolferMaterials(golfer);
  const mood = createGolferMood();
  h.scene.add(golfer.root);
  hud.hideBanner();
  hud.root.querySelector('.pl-rv-lobby').remove();
  hud.root.classList.remove('is-loading');

  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL.radius, 20, 14), new THREE.MeshStandardNodeMaterial({ color: '#fbfaf3', roughness: .42, emissive: '#5a5a52' }));
  h.scene.add(ballMesh);
  const targetMark = new THREE.Mesh(new THREE.RingGeometry(1.4, 2, 48),
    new THREE.MeshBasicNodeMaterial({ color: '#f0a23a', transparent: true, opacity: .95, depthTest: false, depthWrite: false }));
  targetMark.rotation.x = -Math.PI / 2;
  targetMark.visible = false;
  targetMark.renderOrder = 3;
  h.scene.add(targetMark);
  const tracer = createRibbonTracer({ scene: h.scene, camera: h.camera });
  const audio = createPlayAudio({ enabled: (() => { try { return JSON.parse(localStorage.getItem(PLAY_KEYS.settings) || '{}').sound !== false; } catch { return true; } })() });
  const cam = createPlayCamera({ camera: h.camera, heightAt });

  // main.js writes a default &hal=1 to location.search during boot before mountRelive runs,
  // so live rounds must always prioritize playingHole and shared highlights prioritize sharedStartHole.
  const requestedHole = liveActive ? round.playingHole : (sharedStartHole || Number(query.get('hal')) || null);
  const foundInitial = requestedHole ? playable.findIndex(p => p.n === requestedHole) : 0;
  const initialHoleIndex = foundInitial >= 0 ? foundInitial : 0;
  let holeIndex = initialHoleIndex, strokeIndex = 0, state = 'idle', timer = 0, paused = false, speed = 1, flight = null, flightT = 0, eventIdx = 0;
  let followingLive = liveActive && playable[initialHoleIndex]?.n === round.playingHole;
  let holeStartTimer, pollTimer = 0, pollInFlight = false;
  const panels = createPanelHistory({ history, key: RELIVE_MENU_KEY, course: slug, render: path => {
    if (path.length) openSheet();
    else hud.closeSheet();
    menuButton.setAttribute('aria-expanded', String(hud.sheetOpen));
  } });
  const hole = () => playable[holeIndex];
  const stroke = () => hole()?.plays?.[strokeIndex];
  const cup = () => cupOf(hole().n);
  const ballAt = (x, z) => { ballMesh.position.set(x, heightAt(x, z) + BALL.radius, z); ballMesh.visible = true; };
  const isLiveUnscoredHole = (H = hole()) => liveActive && H && H.n === round.playingHole && !Number.isFinite(H.strokes) && !H.picked;

  function syncLiveJumpBtn() {
    const show = liveActive && (!followingLive || hole()?.n !== round.playingHole);
    liveJumpBtn.hidden = !show;
    if (show) liveJumpBtn.textContent = `● LIVE · H${round.playingHole}`;
  }
  function renderHolePicker() {
    holeToggleBtn.hidden = false;
    holeToggleBtn.disabled = playable.length <= 1;
    holePickerEl.innerHTML = playable.map((p, idx) => {
      const scored = Number.isFinite(p.strokes) && !p.picked;
      const diff = scored ? p.strokes - p.par : 0;
      const tone = scored ? (diff < 0 ? ' under' : diff > 0 ? ' over' : '') : '';
      const isNow = idx === holeIndex;
      const isLiveH = liveActive && p.n === round.playingHole;
      return `<button type="button" class="${isNow ? 'is-now' : ''}${isLiveH ? ' is-live-hole' : ''}${tone}" data-pick-hole="${idx}"${isNow ? ' aria-current="true"' : ''} title="Hål ${p.n}${scored ? ` · ${p.strokes} slag` : isLiveH ? ' · Live nu' : ''}">${isLiveH ? '<i class="pl-rv-hdot" aria-hidden="true"></i>' : ''}${p.n}</button>`;
    }).join('');
    for (const btn of holePickerEl.querySelectorAll('[data-pick-hole]')) {
      btn.onclick = () => {
        const idx = Number(btn.dataset.pickHole);
        holePickerEl.hidden = true;
        holeToggleBtn.setAttribute('aria-expanded', 'false');
        startHole(idx, 0);
        if (paused) setPaused(false);
      };
    }
    syncLiveJumpBtn();
  }
  function jumpToLive() {
    if (!liveActive) return;
    const idx = playable.findIndex(p => p.n === round.playingHole);
    if (idx < 0) return;
    holePickerEl.hidden = true;
    holeToggleBtn.setAttribute('aria-expanded', 'false');
    const targetPlays = playable[idx].plays;
    const latestShot = Math.max(0, targetPlays.length - 1);
    startHole(idx, latestShot);
    if (paused) setPaused(false);
  }
  holeToggleBtn.onclick = () => {
    if (playable.length <= 1) return;
    const open = holePickerEl.hidden;
    holePickerEl.hidden = !open;
    holeToggleBtn.setAttribute('aria-expanded', String(open));
    if (open) holePickerEl.querySelector('.is-now')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  };
  liveJumpBtn.onclick = jumpToLive;

  function card() {
    const H = h.holes[hole().n - 1], s = stroke();
    const length = H.t?.[0] ?? Math.round(H.lineLen || 0);
    hud.hole({ n: hole().n, par: hole().par, length, strokes: strokeIndex, name: H.name || '', index: Number.isFinite(H.idx) ? H.idx : null });
    // The course guide's page for the hole, behind the hole card as in Spela.
    hud.guide({ title: `Hål ${hole().n}${H.name ? ` · ${H.name}` : ''}`, sub: `Par ${hole().par} · ${length} m${Number.isFinite(H.idx) ? ` · index ${H.idx}` : ''}`,
      note: H.note || H.shape || '', facts: `Banguide från ${h.courseName}` });
    const from = (state === 'waiting' && s?.to) ? s.to : (s?.from || cup());
    const left = Math.hypot(cup()[0] - from[0], cup()[1] - from[1]);
    const wx = s?.weather ?? hole()?.plays?.find(p => p.weather)?.weather ?? null;
    const wxLabel = wx
      ? [wx.code != null ? weatherWord(wx.code) : null, wx.tempC != null ? `${Math.round(wx.tempC)}°` : null, `Vind ${windCompass(wx.windFromDeg)}`].filter(Boolean).join(' · ')
      : (liveActive ? 'Live på banan' : 'Inspelad runda');
    hud.shot({ toPin: left, lie: s ? LIE_NAME[lieOf(state === 'waiting' && s.to ? s.toLie : s.fromLie)] || 'Fairway' : 'Green',
      windMs: wx?.windMs ?? 0, windDeg: wx?.windFromDeg ?? 0, windLabel: wxLabel });
    // The hole's shots as the timeline's dots: played, playing, to come (a putt is square).
    const plays = hole().plays;
    bar.querySelector('[data-rv-hole]').textContent = `Hål ${hole().n}`;
    bar.querySelector('[data-rv-count]').textContent = s?.standby ? 'På tee' : `Slag ${Math.min(strokeIndex + 1, plays.length)}/${plays.length}`;
    bar.querySelector('[data-rv-dots]').innerHTML = plays.map((p, i) => `<i class="${i < strokeIndex ? 'done' : i === strokeIndex ? 'now' : ''}${p.pending ? ' pending' : ''}${p.putt ? ' putt' : ''}"></i>`).join('');
    // And on the hole map: the shots so far, and the ball.
    const done = plays.slice(0, strokeIndex).filter(p => p.to && p.measuredOutcome !== false);
    if (s?.measuredOutcome || (state === 'waiting' && s?.to)) done.push(s);
    holeMap.marks({ ball: from, pin: cup(), strokes: done, aim: s?.target ?? s?.to ?? cup(), target: s?.target });
    renderHolePicker();
  }
  function parkLiveWaitingAfterShot(s) {
    const pos = s?.to || s?.from || cup();
    const pin = cup();
    const dist = Math.hypot(pin[0] - pos[0], pin[1] - pos[1]);
    const onGreen = lieOf(s?.toLie) === 'green' || dist < 12;
    const swingKind = onGreen ? 'Putter' : 'Iron';
    const yaw = Math.atan2(pin[0] - pos[0], pin[1] - pos[1]);
    targetMark.visible = false;
    ballAt(pos[0], pos[1]);
    golfer.paused = false;
    golfer.selectClub(swingKind, false);
    standAtBall(golfer, ballMesh.position, yaw, swingKind, heightAt);
    golfer.play(`Address${swingKind}`, { fade: .25 });
    cam.address(ballMesh.position, yaw, { putt: onGreen, distance: Math.max(15, dist) });
    tracer.reset();
    state = 'waiting';
    flight = null;
    timer = 0;
    hud.third({
      kicker: `● LIVE · Hål ${hole().n} · ${livePlayer}`,
      title: `Slag ${strokeIndex + 1} klart · ${dist < 10 ? dist.toFixed(1).replace('.', ',') : Math.round(dist)} m till flagg`,
      sub: LIE_NAME[lieOf(s?.toLie)] || (onGreen ? 'Green' : 'Fairway'),
      body: 'Väntar på nästa slag…',
    });
    card();
    setPaused(paused);
  }
  function address() {
    const s = stroke();
    if (!s) {
      if (isLiveUnscoredHole()) return parkLiveWaitingAfterShot(hole().plays.at(-1));
      return endHole();
    }
    const club = clubOf(s.club);
    const to = s.to || s.target || cup();
    targetMark.visible = Boolean(s.target);
    if (s.target) targetMark.position.set(s.target[0], heightAt(...s.target) + .15, s.target[1]);
    const yaw = Math.atan2(to[0] - s.from[0], to[1] - s.from[1]);
    ballAt(s.from[0], s.from[1]);
    golfer.paused = false;
    golfer.selectClub(club.swing, false);
    standAtBall(golfer, ballMesh.position, yaw, club.swing, heightAt);
    golfer.play(`Address${club.swing}`, { fade: .2 });
    cam.address(ballMesh.position, yaw, { putt: s.putt, distance: s.distance ?? 20 });
    tracer.reset();
    const n = strokeIndex + 1;
    const length = Math.hypot(to[0] - s.from[0], to[1] - s.from[1]);
    const wx = s.weather || null;
    const wxNote = wx ? ` · ${Math.round(wx.windMs)} m/s ${windCompass(wx.windFromDeg)}${wx.tempC != null ? ` · ${Math.round(wx.tempC)}°` : ''}` : '';
    if (liveActive && s.pending) {
      const pinDist = Math.hypot(cup()[0] - s.from[0], cup()[1] - s.from[1]);
      const distStr = pinDist < 10 ? pinDist.toFixed(1).replace('.', ',') : Math.round(pinDist);
      state = 'waiting';
      flight = null;
      timer = 0;
      hud.third({
        kicker: `● LIVE · Hål ${hole().n} · ${livePlayer}`,
        title: s.standby ? `På tee · Hål ${hole().n}` : `${club.name} · ${distStr} m till flagg`,
        sub: s.standby ? `Par ${hole().par} · ${distStr} m till flagg` : `${LIE_NAME[lieOf(s.fromLie)] || 'Fairway'} · slag ${n} upplagt${wxNote}`,
        body: s.standby ? 'Väntar på utslag eller score…' : 'Väntar på nästa slag…',
      });
      card();
      setPaused(paused);
      return;
    }
    const measured = Boolean(s.to) && s.measuredOutcome !== false;
    const review = s.recordedShot ? shotReviewText(s.recordedShot, id => clubOf(id).name) : '';
    hud.third({ kicker: `${liveActive && hole().n === round.playingHole ? '● LIVE · ' : ''}Hål ${hole().n} · slag ${n} av ${hole().plays.length}`, title: s.putt ? 'Putt' : club.name,
      sub: measured ? `${length < 10 ? length.toFixed(1).replace('.', ',') : Math.round(length)} m · ${LIE_NAME[lieOf(s.fromLie)] || 'Fairway'} → ${s.holed ? 'i hålet' : LIE_NAME[lieOf(s.toLie)] || 'Green'}${wxNote}` : `Säker slutpunkt saknas${wxNote}`,
      body: review || (s.putt && !round.example && s.counted && strokeIndex === hole().plays.findIndex(p => p.putt) ? 'Puttarna är räknade. Rullningen är illustrerad.' : '') });
    card();
    if (!measured) { state = 'rest'; timer = 3; flight = null; return; }
    state = 'address'; timer = 1.1;
    flight = reconstructFlight({ club, from: s.from, to, putt: s.putt, heightAt, lie: lieOf(s.fromLie), landLie: lieOf(s.toLie) });
    setPaused(paused);
  }
  function swing() {
    const club = clubOf(stroke().club);
    state = 'swing';
    golfer.play(GOLF_SWINGS[club.swing], { fade: .1 });
  }
  golfer.onImpact = () => {
    if (state !== 'swing') return;
    state = 'flight'; flightT = 0; eventIdx = 0; cam.launch();
    const club = clubOf(stroke().club);
    audio.strike(club.cat === 'putter' || stroke().putt ? 'putter' : club.cat === 'driver' ? 'driver' : /wood|hybrid/.test(club.cat) ? 'wood' : /^(pw|gw|sw|lw)$/.test(club.cat) ? 'wedge' : 'iron',
      { pure: .7, power: .9, lie: lieOf(stroke().fromLie) });
  };
  function landed() {
    const s = stroke(), d = s.distance;
    if (s.outcome === 'out') hud.banner('Out of bounds', 'Pliktslag · slogs om från samma plats', 'bad', 2200);
    else if (s.inHazard) hud.banner('Pliktområde', `${s.penalty ? `+${s.penalty} pliktslag` : 'Plikt'}`, 'bad', 2200);
    else if (s.holed) { hud.banner('I hålet', d != null ? `${d < 10 ? d.toFixed(1).replace('.', ',') : Math.round(d)} m` : '', 'good', 1800); audio.cup(); }
    else hud.banner(d != null ? `${d < 10 ? d.toFixed(1).replace('.', ',') : Math.round(d)} m` : 'Slag', LIE_NAME[lieOf(s.toLie)] || '', '', 1600);
    if (s.holed) ballMesh.visible = false;
    cam.rest(ballMesh.position, new THREE.Vector3(cup()[0], heightAt(...cup()), cup()[1]));
    state = 'rest'; timer = s.holed ? .9 : 1.5;
  }
  function advance() {
    if (strokeIndex + 1 < hole().plays.length) { strokeIndex++; address(); }
    else if (isLiveUnscoredHole()) parkLiveWaitingAfterShot(stroke());
    else endHole();
  }
  function endHole() {
    const H = hole();
    targetMark.visible = false;
    const scored = Number.isFinite(H.strokes) && !H.picked;
    const name = H.picked ? 'Struket' : scored ? scoreName(H.strokes, H.par) : 'Score saknas';
    const detail = scored ? [`${H.strokes} slag`, Number.isFinite(H.putts) ? `${H.putts} ${H.putts === 1 ? 'putt' : 'puttar'}` : 'Puttar ej förda'].join(' · ') : '';
    hud.banner(`Hål ${H.n} · ${name}`, detail, scored && H.strokes <= H.par ? 'good' : '', 2600);
    if (scored || H.picked) {
      mood.recordHole({ strokes: H.strokes, par: H.par, picked: Boolean(H.picked) });
      const reaction = selectHoleReaction(golfer, { strokes: H.strokes, par: H.par, picked: Boolean(H.picked) });
      if (reaction) {
        golfer.play(reaction, { fade: .2 });
        cam.reaction(golfer.root.position, golfer.root.rotation.y);
      }
    }
    hud.third(null);
    holeMap.marks({ pin: cup(), strokes: H.plays.filter(p => p.to && p.measuredOutcome !== false) });
    state = 'holeEnd'; timer = 2.8;
  }
  function startHole(i, shot = 0) {
    clearTimeout(holeStartTimer);
    holeIndex = Math.max(0, Math.min(playable.length - 1, i));
    strokeIndex = Math.max(0, Math.min(shot, Math.max(0, hole().plays.length - 1)));
    followingLive = liveActive && hole()?.n === round.playingHole;
    if (h.hole() !== hole().n) h.goHole(hole().n, false, true);
    syncPlayerEntry(slug);
    h.releaseCamera(); h.quietCourse?.();
    const H = h.holes[hole().n - 1];
    holeMap.setHole({ line: H.line || [hole().plays[0].from, cup()], boundaries: world.boundaries });
    hud.fade(true);
    holeStartTimer = setTimeout(() => { address(); cam.snap(); hud.fade(false); }, 300);
    state = 'idle';
    syncLiveJumpBtn();
  }
  function nextHole() {
    if (holeIndex + 1 < playable.length) startHole(holeIndex + 1);
    else if (liveActive) {
      if (hole()?.n !== round.playingHole) jumpToLive();
      else parkLiveWaitingAfterShot(hole().plays.at(-1));
    } else {
      clearTimeout(holeStartTimer);
      hud.fade(false);
      state = 'done';
      setPaused(true);
      openSheet();
    }
  }
  function closeSheet() {
    if (panels.current) panels.back();
    else {
      hud.closeSheet();
      menuButton.setAttribute('aria-expanded', 'false');
      if (state === 'done') bar.querySelector('[data-play]').focus({ preventScroll: true });
    }
  }
  function openSheet() {
    const finished = state === 'done';
    const rec = { order: round.holes.map(x => x.n), holes: Object.fromEntries(round.holes.map(x => [x.n, { strokes: x.strokes, holed: Number.isFinite(x.strokes) && !x.picked, picked: x.picked }])) };
    const t = round.totals;
    const kicker = liveActive ? `● LIVE · ${livePlayer}`
      : live ? `Avslutad runda · ${livePlayer}`
      : finished ? 'Uppspelningen är klar' : 'Återupplev i 3D';
    const noteText = round.example
      ? 'Ett exempel från Statistik: en påhittad spelares runda, med slagen lagda längs banans hål. Det är inte dina siffror.'
      : liveActive
        ? `Följer ${livePlayer} live på hål ${round.playingHole}. Uppdateras automatiskt var 15:e sekund.`
        : `${playable.length} av ${round.holes.length} hål har inmätta slag. Puttar är räknade, inte inmätta. Inget i rundan ändras.`;
    const box = hud.openSheet(`<header class="pl-hero"><span class="pl-k" data-sheet-kicker></span>
      <h2></h2><p class="pl-sub" data-round-info></p><button type="button" class="pl-sheet-close" data-sheet-close aria-label="Stäng">×</button></header>
      <section>${rec.order.some(n => rec.holes[n].holed || rec.holes[n].picked) ? scorecardHtml(rec, h.holes) : ''}
      ${playable.length > 1 ? '<p class="pl-sub">Tryck på ett hålnummer i scorekortet eller på <b>Hål ▾</b> längst ned för att hoppa direkt till ett spelat hål.</p>' : ''}
      <p class="pl-sub" data-sheet-note></p></section>
      <div class="pl-actions">${finished ? `${returnLinks(true)}<button class="pl-btn pl-ghost" data-again type="button">Spela upp igen</button>`
        : `<button class="pl-btn pl-primary" data-resume type="button">${paused ? 'Stäng menyn' : 'Fortsätt'}</button>${liveActive && !followingLive ? '<button class="pl-btn pl-ghost" data-sheet-live type="button">● Hoppa till LIVE</button>' : ''}${returnLinks(false)}`}${lobbyLink}</div>`);
    box.querySelector('[data-sheet-kicker]').textContent = kicker;
    box.querySelector('[data-sheet-note]').textContent = noteText;
    box.querySelector('h2').textContent = round.courseName || h.courseName;
    box.querySelector('[data-round-info]').textContent = [livePlayer && !liveActive ? livePlayer : null, round.date, round.tee && `${round.tee} tee`, t?.strokes ? `${t.strokes} slag` : 'Score saknas'].filter(Boolean).join(' · ');
    // Make played hole headers inside the scorecard directly tappable to jump in 3D.
    for (const th of box.querySelectorAll('.pl-table tr:first-child th')) {
      const n = Number(th.textContent);
      const idx = Number.isInteger(n) ? playable.findIndex(p => p.n === n) : -1;
      if (idx < 0) continue;
      th.innerHTML = `<button type="button" class="pl-rv-sc-hole${idx === holeIndex ? ' is-now' : ''}" data-sheet-hole="${idx}" title="Spela hål ${n} i 3D">${n}</button>`;
    }
    for (const btn of box.querySelectorAll('[data-sheet-hole]')) {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.sheetHole);
        closeSheet();
        startHole(idx, 0);
        if (paused) setPaused(false);
      });
    }
    box.querySelector('[data-sheet-live]')?.addEventListener('click', () => { closeSheet(); jumpToLive(); });
    box.querySelector('[data-resume]')?.addEventListener('click', closeSheet);
    box.querySelector('[data-sheet-close]')?.addEventListener('click', closeSheet);
    box.querySelector('[data-again]')?.addEventListener('click', () => { closeSheet(); restart(); });
    menuButton.setAttribute('aria-expanded', 'true');
    box.querySelector('.pl-primary').focus();
  }
  function setPaused(on) {
    paused = on;
    const b = bar.querySelector('[data-play]');
    const done = state === 'done';
    const waiting = state === 'waiting';
    const label = done ? 'Spela upp igen' : on ? 'Spela' : 'Pausa';
    b.textContent = done ? 'Igen' : label;
    b.setAttribute('aria-label', label); b.title = `${label} (mellanslag)`;
    bar.querySelector('[data-next]').disabled = done || waiting;
    bar.querySelector('[data-hole]').disabled = done || (liveActive && holeIndex >= playable.length - 1);
    golfer.rate = on ? 0 : speed;
  }
  function restart() { startHole(0); setPaused(false); }
  bar.querySelector('[data-play]').onclick = () => { if (state === 'done') restart(); else setPaused(!paused); };
  bar.querySelector('[data-next]').onclick = () => { if (state === 'waiting') return; if (state === 'holeEnd') nextHole(); else advance(); };
  bar.querySelector('[data-prev]').onclick = () => {
    if (strokeIndex === 0 && holeIndex > 0 && state !== 'done' && state !== 'holeEnd') startHole(holeIndex - 1, playable[holeIndex - 1].plays.length - 1);
    else {
      if (state !== 'done' && state !== 'holeEnd') strokeIndex = Math.max(0, strokeIndex - 1);
      address();
    }
    setPaused(paused);
  };
  bar.querySelector('[data-hole]').onclick = nextHole;
  bar.querySelector('[data-speed]').onclick = e => {
    speed = speed === 1 ? 2 : speed === 2 ? .5 : 1;
    const text = `${String(speed).replace('.', ',')}×`;
    e.target.textContent = text;
    e.target.setAttribute('aria-label', `Uppspelningshastighet ${text}`);
    if (!paused) golfer.rate = speed;
  };
  const abort = new AbortController();
  addEventListener('popstate', e => panels.restore(e.state), { signal: abort.signal });
  hud.sheet.addEventListener('cancel', closeSheet, { signal: abort.signal });
  hud.sheet.addEventListener('click', e => { if (e.target === hud.sheet) closeSheet(); }, { signal: abort.signal });
  addEventListener('pointerdown', () => audio.unlock(), { capture: true, signal: abort.signal });
  addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    e.stopImmediatePropagation();
    audio.unlock();
    if (hud.sheetOpen) { hud.trapTab(e); if (e.key === 'Escape') { e.preventDefault(); closeSheet(); } return; }
    if (e.key === ' ' && e.target.closest?.('button,a')) return;
    if (e.key === ' ') { bar.querySelector('[data-play]').click(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') bar.querySelector('[data-next]').click();
    else if (e.key === 'ArrowLeft') bar.querySelector('[data-prev]').click();
    else if (e.key === 'n' || e.key === 'N') bar.querySelector('[data-hole]').click();
    else if (e.key.toLowerCase() === 'b') hud.toggleGuide();
    else if (e.key.toLowerCase() === 'm') {
      const toggle = hud.root.querySelector('[data-map-toggle]');
      if (toggle.getClientRects().length) toggle.click();
      else holeMap.setSmall(!holeMap.small);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (hud.guideOpen) hud.toggleGuide(false);
      else panels.open({ name: 'menu' });
    }
  }, { capture: true, signal: abort.signal });

  function schedulePoll(ms = LIVE_POLL_MS) {
    clearTimeout(pollTimer);
    if (!liveActive || abort.signal.aborted || document.hidden) return;
    pollTimer = setTimeout(pollLive, ms);
  }
  async function pollLive() {
    if (!liveActive || pollInFlight || abort.signal.aborted || !liveFrame) return;
    pollInFlight = true;
    try {
      const res = await fetchFriendLiveRound(liveUserId, slug, id, liveRevision);
      if (abort.signal.aborted) return;
      if (!res.ok) {
        if (res.status === 404 || res.status === 403) {
          liveActive = false;
          updateBroadcastBug();
          syncLiveJumpBtn();
          hud.banner('Livevisningen avslutades', `${livePlayer} slutade dela rundan live`, '', 3200);
          return;
        }
        schedulePoll(LIVE_POLL_MS);
        return;
      }
      if (res.data?.status === 'ending') {
        schedulePoll(LIVE_ENDING_RETRY_MS);
        return;
      }
      if (res.data?.unchanged) {
        liveRevision = res.data.revision ?? liveRevision;
        schedulePoll(LIVE_POLL_MS);
        return;
      }
      liveRevision = res.data.revision ?? liveRevision;
      const wasActive = liveActive;
      liveActive = res.data.status !== 'ended';
      const nextRound = buildLiveRound(res.data, liveFrame);
      const nextPlayable = nextRound ? nextRound.holes.filter(x => x.plays.length) : [];
      if (!nextPlayable.length) {
        updateBroadcastBug();
        syncLiveJumpBtn();
        if (liveActive) schedulePoll(LIVE_POLL_MS);
        return;
      }
      const prevHoleN = hole()?.n;
      const prevPlayCount = hole()?.plays?.length ?? 0;
      const prevStroke = stroke();
      const prevPending = Boolean(prevStroke?.pending);
      const prevStandby = Boolean(prevStroke?.standby);
      const prevPlayingHole = round.playingHole;

      round = nextRound;
      playable = nextPlayable;
      const mappedIdx = playable.findIndex(p => p.n === prevHoleN);
      holeIndex = mappedIdx >= 0 ? mappedIdx : Math.max(0, playable.length - 1);
      strokeIndex = Math.min(strokeIndex, Math.max(0, hole().plays.length - 1));
      updateBroadcastBug();
      renderHolePicker();

      if (followingLive && !paused && state === 'waiting') {
        const curHole = hole();
        const curStroke = stroke();
        if (prevStandby && curHole.plays.length > 0 && !curHole.plays[0].standby) {
          strokeIndex = 0;
          address();
        } else if (prevPending && curStroke && !curStroke.pending && curStroke.to) {
          address();
        } else if (curHole.plays.length > prevPlayCount) {
          strokeIndex = Math.min(prevPlayCount, curHole.plays.length - 1);
          address();
        } else if (liveActive && round.playingHole !== prevPlayingHole) {
          if (Number.isFinite(curHole.strokes) || curHole.picked) endHole();
          else {
            const nextIdx = playable.findIndex(p => p.n === round.playingHole);
            if (nextIdx >= 0) startHole(nextIdx, 0);
          }
        } else if (!liveActive) {
          hud.banner('Rundan avslutad!', `${livePlayer} har spelat klart`, 'good', 3200);
          if (Number.isFinite(curHole.strokes) || curHole.picked) endHole();
          else { state = 'done'; setPaused(true); openSheet(); }
        } else {
          card();
        }
      } else if (!liveActive && wasActive) {
        hud.banner('Rundan avslutad!', `${livePlayer} har spelat klart`, 'good', 3200);
      }
      if (liveActive) schedulePoll(LIVE_POLL_MS);
    } finally {
      pollInFlight = false;
    }
  }
  if (liveActive) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearTimeout(pollTimer);
      else if (liveActive) pollLive();
    }, { signal: abort.signal });
  }

  startHole(initialHoleIndex);
  if (liveActive) schedulePoll(LIVE_POLL_MS);
  if (history.state?.[RELIVE_MENU_KEY]) panels.restore(history.state);
  return {
    get ownsCamera() { return true; },
    update(dt) {
      if (hud.sheetOpen) return;
      restoreLegs(golfer);
      restoreMoodLayer(golfer);
      golfer.update(dt);
      fitFeet(golfer.root, heightAt);
      applyMoodLayer(golfer, mood, dt, { wind: [Number(h.wind?.().x) || 0, Number(h.wind?.().z) || 0], allowGlance: false });
      const step = paused ? 0 : dt * speed;
      if (!holeMap.ready) holeMap.step(3);
      if (state === 'address' || state === 'rest' || state === 'holeEnd') {
        timer -= step;
        if (timer <= 0) {
          if (state === 'address') swing();
          else if (state === 'rest') advance();
          else nextHole();
        }
      } else if (state === 'flight' && flight) {
        flightT += step;
        const s = sample(flight.path, flightT), p = s.p;
        ballMesh.position.set(p[1], p[2], p[3]);
        if (!stroke().putt && (p[4] === 'air' || tracer.count < 2)) tracer.push(p[1], p[2], p[3]);
        while (eventIdx < flight.events.length && flight.events[eventIdx].t <= flightT) {
          const e = flight.events[eventIdx++];
          if (e.type === 'bounce') audio.bounce(e.surface, e.speed);
        }
        const s0 = stroke(), to = s0.to || cup();
        const landing = flight.landing ? new THREE.Vector3(...flight.landing) : new THREE.Vector3(to[0], heightAt(to[0], to[1]), to[1]);
        cam.flight(ballMesh.position, new THREE.Vector3(...s.v), { landing, start: new THREE.Vector3(s0.from[0], heightAt(...s0.from), s0.from[1]),
          progress: flightT / Math.max(.2, flight.time * .7), putt: s0.putt });
        if (s.done) landed();
      }
      const d = h.camera.position.distanceTo(ballMesh.position);
      ballMesh.scale.setScalar(Math.max(1, d * .085));
      cam.update(dt);
      tracer.update(h.renderer.domElement.clientHeight || innerHeight);
    },
    state: () => ({ state, hole: hole()?.n, stroke: strokeIndex, holes: playable.length, paused, ball: ballMesh.position.toArray() }),
    dispose() {
      clearTimeout(holeStartTimer);
      clearTimeout(pollTimer);
      abort.abort(); holeMap.dispose(); hud.dispose(); style.remove(); golfer.dispose(); tracer.dispose(); audio.dispose();
      h.scene.remove(ballMesh); ballMesh.geometry.dispose(); ballMesh.material.dispose();
      h.scene.remove(targetMark); targetMark.geometry.dispose(); targetMark.material.dispose();
      document.body.classList.remove('pl-on', 'pl-relive'); h.controls.enabled = true;
    },
  };
}
