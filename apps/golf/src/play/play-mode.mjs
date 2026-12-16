/* Spela: the detailed course played as a game, one shot at a time.

   main.js hands over the world (the end of main.js); this module owns the
   golfer, the ball, the camera and the screen while a round is on. A shot is
   simulated whole the moment the club meets the ball (ball-physics.mjs) and
   then played back in real time, so the camera knows where it lands and the
   same swing always gives the same shot.

   Around the shot, as in the tour games: the hole is flown over before its
   first shot, the shot is set up (type, shape, height, spin) against a lie
   that is read (lie %, slope), the aim shows where it lands and how far it may
   stray, the green's slope is drawn for a putt, the swing's tempo counts, and
   after it come its numbers, its sound and an instant replay. A game
   controller plays it as well as the keys, the mouse or a finger.

   From the course's other modes it takes their best, made for a game:
   - the lights (all eleven, Nu with the real sun and weather), which set the
     day's conditions too: a storm's wet turf, summer's firm ground, winter's snow
     and the air's temperature (conditions.mjs);
   - the course guide's page for each hole, during the flyover and behind the
     hole card;
   - the minimap, as a hole map with the ball, the aim, the spread and the pin,
     where a tap aims and measures;
   - the rangefinder's green (front, middle and back), the hazards on the line
     and a tapped point's distance as it plays;
   - the map's handicap scoring (strokes given by index, Stableford points) and
     its round figures (fairways, greens, putts);
   - the course's camera views (the green, a free look round) and its clean view. */
import * as THREE from 'three/webgpu';
import { loadGolfer, GOLF_SWINGS, GOLFER_CHARACTERS } from '../engine/golfer.mjs';
import { playsLike, greenDistances } from '../engine/rangefinder.js';
import { nearestPointOnLine } from '../engine/caddie.js';
import { GROUND_WETNESS } from '../engine/painted-world-lighting.mjs';
import { LIGHTS, NOW_LIGHT, MAP_KEYS, PLAY_PALETTES, readText } from '../shell/settings-store.mjs';
import { clubIdFor, clubLayouts, layoutLabel } from '../shell/course-clubs.mjs';
import { detailedUrl, hubUrl, mapUrl, playUrl } from '../shell/router.js';
import { launchState, simulateShot, seeded, BALL } from './ball-physics.mjs';
import {
  playBag, launchFor, puttRangeFor, planPower, LIE_NAME, DIFFICULTY, SHOT_TYPES, SHAPES, HEIGHTS, SPINS, STOCK_SETUP,
  shotTypesFor, shapeable, swingFor, fitSetup, lieQuality, slopeLie, slopeWords, suggestShot, puttPlaysLike, clubReach, setupForClub, caddieAdvice,
} from './shot-model.mjs';
import {
  createRound, addStroke, addPenalty, undoLastStroke, selectRoundHole, resetHoleCard, holeCard, roundTotals, nextHole, scoreName, dropPoint, PLAY_KEYS,
  receivedOn, pointsOn, roundStats, getPlayStorage, readPlayCheckpoint, parseHolesParam, formatLabel, readNtpBest, saveNtpBest,
  playShotBreakdown, playRoundToCardRecord,
} from './play-rules.mjs';
import { buildProfileViewModel } from '../ui/elevation-profile.mjs';
import { bunkerGroupsFrom, corridorHazards, formatHazardRow, waterShapesFrom } from '../ui/course-hazards.mjs';
import { playedPath } from '../map/map-measure.mjs';
import { createPanelHistory } from '../ui/panel-history.mjs';
import { afterPlayerPanels, PLAY_MENU_KEY, syncPlayerEntry } from '../ui/player-navigation.mjs';
import { createPlayPersistence, recoverPlayWrites } from './play-persistence.mjs';
import { conditionsFor, groundWith, strokeWind, GREEN_SPEEDS, GIMME_RANGES } from './conditions.mjs';
import { createHoleMap } from './hole-map.mjs';
import { createPlayWorld } from './play-world.mjs';
import { createPlayCamera } from './play-camera.mjs';
import { standAtBall, fitFeet, restoreLegs } from './golfer-rig.mjs';
import { enhanceGolferMaterials, applyGolferPalette } from './golfer-look.mjs';
import { createGolferMood, swingClipFor, selectHoleReaction, selectShotReaction, applyMoodLayer, restoreMoodLayer } from './golfer-mood.mjs';
import { createSwingPad, SWING_METHODS, tempoOf } from './swing-input.mjs';
import { createPlayHud, scorecardHtml } from './play-hud.mjs';
import { createGamepadInput } from './gamepad-input.mjs';
import { createPlayAudio } from './play-audio.mjs';
import { createRibbonTracer } from './ribbon-tracer.mjs';
import { createGreenRead } from './green-read.mjs';
import { createPlayFx } from './play-fx.mjs';
import { flyoverPose, flyoverSeconds, lineLength } from './flyover.mjs';

export async function mountPlay(handle) {
  const query = new URLSearchParams(location.search);
  if (query.has('aterupplev')) {
    const { mountRelive } = await import('./relive.mjs');
    return mountRelive(handle, query.get('aterupplev'));
  }
  return startPlay(handle, query);
}

const ON_OFF = Object.freeze({ on: 'På', off: 'Av' });
const HANDED_OPTS = Object.freeze({ right: 'Höger', left: 'Vänster' });
/* The player's handicap where the course page and the map keep it (read, never written here). */
function mapHandicap() {
  const text = readText(getPlayStorage(), MAP_KEYS.handicap, '');
  return text !== '' && Number.isFinite(Number(text)) ? Number(text) : null;
}
function readSettings() {
  let s = {};
  const store = getPlayStorage();
  try { s = JSON.parse(store?.getItem(PLAY_KEYS.settings) || '{}') || {}; } catch { s = {}; }
  let savedPal = s.palette, savedHand = s.handed;
  try {
    if (!savedPal) savedPal = store?.getItem('banvy-play-palette');
    if (!savedHand) savedHand = store?.getItem('banvy-play-handed');
  } catch {}
  return {
    difficulty: DIFFICULTY[s.difficulty] ? s.difficulty : 'normal',
    method: SWING_METHODS[s.method] ? s.method : 'drag',
    sound: s.sound !== false,
    gallery: s.gallery !== false,
    flyover: s.flyover !== false,
    bigMap: s.bigMap,
    palette: PLAY_PALETTES.some(p => p.id === savedPal) ? savedPal : 'default',
    handed: savedHand === 'left' ? 'left' : 'right',
    greenSpeed: GREEN_SPEEDS[s.greenSpeed] ? s.greenSpeed : 'standard',
    gimme: GIMME_RANGES[s.gimme] ? s.gimme : 'short',
    greenGrid: s.greenGrid !== false,
  };
}
function saveSettings({ difficulty, method, sound, gallery, flyover, bigMap, palette, handed, greenSpeed, gimme, greenGrid }) {
  try {
    const store = getPlayStorage();
    store?.setItem(PLAY_KEYS.settings, JSON.stringify({ difficulty, method, sound, gallery, flyover, bigMap, palette, handed, greenSpeed, gimme, greenGrid }));
    if (palette) store?.setItem('banvy-play-palette', palette);
    if (handed) store?.setItem('banvy-play-handed', handed);
  } catch {}
}

const KEY_HELP = 'Trycksving: mellanslag · Sikta ← → · Klubba/längd ↑ ↓ · Slag T · Form Q E · Höjd W S · Spinn Z X · Målvy F · Greengrid Y · Övningssving V · Byt hål K · Repris R · Kamera C · Green G';
const PAD_HELP = 'Vänster spak siktar · höger spak svingar · LB RB klubba · X slag · ←→ form · ↑↓ höjd · LT RT spinn · Y kamera · Back repris';
/* The lights, as the course's drawer shows them: Nu first, each as its own sky. */
const NOW_SKY = 'conic-gradient(from 200deg, #294885, #8295ba, #d3b89a, #568bc6, #294885)';
const LIGHT_LABEL = Object.freeze({ nu: NOW_LIGHT.label, ...Object.fromEntries(LIGHTS.map(l => [l.preset, l.label])) });
const VIEWS_FULL = Object.freeze([['bakom', 'Bakom'], ['mal', 'Målvy'], ['oversikt', 'Översikt'], ['ovan', 'Ovanifrån'], ['green', 'Greenen'], ['fri', 'Fri']]);
const VIEWS_PUTT = Object.freeze([['bakom', 'Bakom'], ['lagputt', 'Låg putt'], ['bakomhal', 'Bakom hål'], ['green', 'Greenen'], ['fri', 'Fri']]);
const VIEW_LABELS = Object.freeze({ bakom: 'Bakom', mal: 'Målvy', oversikt: 'Översikt', ovan: 'Ovanifrån', green: 'Greenen', lagputt: 'Låg putt', bakomhal: 'Bakom hål', fri: 'Fri' });
/* the views a compact height profile rides under the distances in */
const PROFILE_VIEWS = new Set(['mal', 'oversikt', 'ovan']);
const TYPE_LABELS = Object.freeze(Object.fromEntries(Object.entries(SHOT_TYPES).map(([k, v]) => [k, v.label])));
const SETUP_LABELS = Object.freeze({ type: TYPE_LABELS, shape: SHAPES, height: HEIGHTS, spin: SPINS });

/** Where a swing clip's backswing tops out: a third of a second before impact. */
const topOf = clip => Math.max(.35, clip.impact - .34);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const metres = d => (d < 10 ? d.toFixed(1).replace('.', ',') : String(Math.round(d)));
const escapeHtml = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const signed = d => `${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d))}`;
/** The time and position along a recorded path (binary search). */
function sample(path, t) {
  let lo = 0, hi = path.length - 1;
  if (t >= path[hi][0]) return { p: path[hi], v: [0, 0, 0], done: true };
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (path[mid][0] <= t) lo = mid; else hi = mid; }
  const a = path[lo], b = path[hi], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
  const dt = Math.max(1e-6, b[0] - a[0]);
  return { p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u, a[4]],
    v: [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt, (b[3] - a[3]) / dt], done: false };
}

async function loadPlayGolfer(hud, characterId) {
  const clubUrl = document.getElementById('bootReturn')?.href || hubUrl();
  const exits = `<a class="pl-btn pl-ghost" data-course-exit="club" href="${clubUrl}">Till klubbsidan</a>
    <a class="pl-btn pl-ghost" data-course-exit="home" href="${hubUrl()}">Alla klubbar</a>`;
  for (;;) {
    const loading = hud.openSheet(`<section><h2 tabindex="-1">Laddar golfaren…</h2></section><div class="pl-actions">${exits}</div>`);
    loading.querySelector('h2').focus({ preventScroll: true });
    try {
      return await loadGolfer(import.meta.env.BASE_URL, characterId);
    } catch {
      const box = hud.openSheet(`<section><h2>Golfaren kunde inte laddas</h2>
        <p class="pl-sub">Kontrollera anslutningen och försök igen.</p></section>
        <div class="pl-actions"><button type="button" class="pl-btn pl-primary" data-retry-golfer>Försök igen</button>${exits}</div>`);
      const retry = box.querySelector('[data-retry-golfer]');
      retry.focus();
      await new Promise(resolve => retry.addEventListener('click', resolve, { once: true }));
    }
  }
}

async function startPlay(h, query) {
  const slug = h.slug || window.V3D.course().slug;
  syncPlayerEntry(slug);
  const abort = new AbortController();
  let detached = false;
  addEventListener('banvy-account-changed', event => {
    const { previousUserId, userId, cacheReplaced } = event.detail || {};
    if (cacheReplaced || (previousUserId && previousUserId !== userId)) detached = true;
  }, { signal: abort.signal });
  const settings = readSettings();
  const intent = query.get('sim');
  const ownsAccount = () => !detached;
  await recoverPlayWrites(slug, { ownsAccount });
  const initialCheckpoint = readPlayCheckpoint(getPlayStorage(), slug, h.holes.length);
  const saved = (intent === 'ny' || intent === 'utmaning') ? null : initialCheckpoint;
  let directPractice = intent === 'traning';
  const startChallenge = intent === 'utmaning';
  const persistence = createPlayPersistence({ revision: initialCheckpoint?.revision, ownsAccount });
  let leaving = false, savingExit = false, saveWarning = false, inputSave = 0;
  const wanted = saved?.round.character || query.get('golfare');
  const characterId = Object.hasOwn(GOLFER_CHARACTERS, wanted) ? wanted : 'female';
  if (PLAY_PALETTES.some(p => p.id === query.get('palett'))) settings.palette = query.get('palett');
  if (query.get('hand') === 'v') settings.handed = 'left';
  if (saved && DIFFICULTY[saved.round.difficulty]) settings.difficulty = saved.round.difficulty;
  const world = createPlayWorld(h);
  const bag = playBag(h.bag());
  const heightAt = world.heightAt;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const narrow = () => globalThis.matchMedia?.('(max-width: 640px), (max-height: 500px)').matches ?? false;
  h.releaseCamera();
  h.quietCourse?.();
  h.controls.enabled = false;
  document.body.classList.add('pl-on');

  const hud = createPlayHud({
    onMenu: () => openMenu(),
    onResult: () => panels.open({ name: 'result' }),
    onCloseResult: () => panels.back(),
    onCleanExit: () => setClean(false),
    onPracticeExit: () => (ntp ? endNtp() : endPractice()),
    onClub: d => changeClub(d),
    onView: () => cycleView(),
    onSetup: (key, value) => changeSetup(key, value),
    onSetupReset: () => resetSetup(),
    onReplay: () => startReplay(),
    onSkip: () => { if (state === 'flyover') endFlyover(); else if (state === 'replay') endReplay(); },
    onClearTarget: () => clearTarget(),
    onHolePicker: () => openMenu('holes'),
    onTargetZoom: () => toggleTargetZoom(),
    onGridToggle: () => toggleGreenGrid(),
    onPracticeSwing: () => startPracticeSwing(),
    onMulligan: () => takeMulligan(),
    onPinToggle: () => togglePin(),
    onDropToggle: () => toggleDropMode(),
    onSpinNudge: dir => nudgeFlightSpin(dir),
    onHazard: index => aimAtHazard(index),
    onClubGrid: () => openClubGrid(),
    onClubPick: index => pickClub(index),
  });
  hud.root.classList.add('is-loading');
  const golfer = await loadPlayGolfer(hud, characterId);
  enhanceGolferMaterials(golfer);
  applyGolferPalette(golfer, settings.palette);
  const mood = createGolferMood();
  hud.closeSheet();
  h.scene.add(golfer.root);
  const updateContact = h.lieContact?.bind(golfer.root);
  hud.hideBanner();
  hud.root.classList.remove('is-loading');
  const audio = createPlayAudio({ enabled: settings.sound, gallery: settings.gallery });
  const fx = createPlayFx({ scene: h.scene, heightAt });
  const pads = createGamepadInput({
    onConnect: on => {
      hud.help(on ? PAD_HELP : KEY_HELP);
      if (on) hud.banner('Handkontroll ansluten', 'Höger spak svingar · vänster spak siktar', '', 2400);
    },
  });

  const ballMaterial = new THREE.MeshStandardNodeMaterial({ color: '#fbfaf3', roughness: .42, emissive: '#5a5a52' });
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL.radius, 20, 14), ballMaterial);
  ballMesh.renderOrder = 0;
  h.scene.add(ballMesh);
  // A soft round glow (a small data texture; the sprite's quad is otherwise a square).
  const glowSize = 32, glowData = new Uint8Array(glowSize * glowSize * 4);
  for (let y = 0; y < glowSize; y++) for (let x = 0; x < glowSize; x++) {
    const r = Math.hypot(x + .5 - glowSize / 2, y + .5 - glowSize / 2) / (glowSize / 2);
    const i = (y * glowSize + x) * 4;
    glowData[i] = 255; glowData[i + 1] = 251; glowData[i + 2] = 232;
    glowData[i + 3] = Math.round(255 * Math.max(0, 1 - r) ** 1.8);
  }
  const glow = new THREE.DataTexture(glowData, glowSize, glowSize, THREE.RGBAFormat);
  glow.needsUpdate = true; glow.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Sprite(new THREE.SpriteNodeMaterial({ map: glow, transparent: true, opacity: .8, depthWrite: false }));
  halo.renderOrder = 3; halo.visible = false; h.scene.add(halo);
  const depthSign = h.renderer?.reversedDepthBuffer === true ? 1 : -1;
  const makeTerrainLoop = (segments, color, opacity) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((segments + 1) * 3), 3));
    const mat = new THREE.LineBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = depthSign * 6;
    mat.polygonOffsetUnits = depthSign * 12;
    const line = new THREE.Line(geo, mat);
    line.renderOrder = 4; line.visible = false; line.frustumCulled = false;
    h.scene.add(line);
    return line;
  };
  const makeTerrainSegments = (segmentCount, color, opacity) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segmentCount * 2 * 3), 3));
    const mat = new THREE.LineBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = depthSign * 7;
    mat.polygonOffsetUnits = depthSign * 14;
    const line = new THREE.LineSegments(geo, mat);
    line.renderOrder = 4; line.visible = false; line.frustumCulled = false;
    h.scene.add(line);
    return line;
  };
  const updateTerrainLoop = (line, cx, cz, rx, rz, yawAngle = 0, lift = 0.065) => {
    const pos = line.geometry.attributes.position;
    const arr = pos.array;
    const segs = pos.count - 1;
    const cy = heightAt(cx, cz);
    const sinY = Math.sin(yawAngle), cosY = Math.cos(yawAngle);
    line.position.set(cx, cy, cz);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const lx = Math.cos(a) * rx, lz = Math.sin(a) * rz;
      const wx = cx + lx * cosY + lz * sinY;
      const wz = cz - lx * sinY + lz * cosY;
      const k = i * 3;
      arr[k] = wx - cx;
      arr[k + 1] = heightAt(wx, wz) - cy + lift;
      arr[k + 2] = wz - cz;
    }
    pos.needsUpdate = true;
  };
  const updateMarkerCross = (line, cx, cz, radius, lift = 0.065) => {
    const pos = line.geometry.attributes.position;
    const arr = pos.array;
    const cy = heightAt(cx, cz);
    line.position.set(cx, cy, cz);
    const inner = radius * 0.62, outer = radius * 1.24;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const x1 = cx + ca * inner, z1 = cz + sa * inner;
      const x2 = cx + ca * outer, z2 = cz + sa * outer;
      const k = i * 6;
      arr[k] = x1 - cx; arr[k + 1] = heightAt(x1, z1) - cy + lift; arr[k + 2] = z1 - cz;
      arr[k + 3] = x2 - cx; arr[k + 4] = heightAt(x2, z2) - cy + lift; arr[k + 5] = z2 - cz;
    }
    pos.needsUpdate = true;
  };
  const updateWindArrow = (line, x0, z0, x1, z1) => {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (len < 1.5) { line.visible = false; return; }
    const ux = dx / len, uz = dz / len, rx = -uz, rz = ux;
    const head = Math.min(2.6, Math.max(0.9, len * 0.24));
    const bx = x1 - ux * head, bz = z1 - uz * head;
    const lx = bx + rx * head * 0.52, lz = bz + rz * head * 0.52;
    const rxp = bx - rx * head * 0.52, rzp = bz - rz * head * 0.52;
    const pos = line.geometry.attributes.position;
    const arr = pos.array;
    const y0 = heightAt(x0, z0) + 0.14, y1 = heightAt(x1, z1) + 0.14;
    const yL = heightAt(lx, lz) + 0.14, yR = heightAt(rxp, rzp) + 0.14;
    arr[0] = x0; arr[1] = y0; arr[2] = z0; arr[3] = x1; arr[4] = y1; arr[5] = z1;
    arr[6] = x1; arr[7] = y1; arr[8] = z1; arr[9] = lx; arr[10] = yL; arr[11] = lz;
    arr[12] = x1; arr[13] = y1; arr[14] = z1; arr[15] = rxp; arr[16] = yR; arr[17] = rzp;
    pos.needsUpdate = true;
    line.visible = true;
  };
  // Open terrain-conforming target reticle + crosshairs + dispersion contour (never covers the Detailed 3D green grid).
  const marker = makeTerrainLoop(48, '#f6b654', 0.96);
  const markerCross = makeTerrainSegments(4, '#ffe1a8', 0.88);
  const spread = makeTerrainLoop(64, '#ffd28a', 0.68);
  const windArrow = makeTerrainSegments(3, '#8de2ff', 0.85);
  const DOTS = 60;
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(.022, 8, 6), new THREE.MeshBasicNodeMaterial({ color: '#ffffff', transparent: true, opacity: .85, depthWrite: false }), DOTS);
  dots.renderOrder = 3; dots.count = 0; dots.frustumCulled = false; h.scene.add(dots);
  /* The run after the landing ring: flat discs along the ground to where the planned swing
     stops, and a small terrain-conforming ring there. */
  const RUN_DOTS = 40;
  const runMaterial = new THREE.MeshBasicNodeMaterial({ color: '#ffffff', transparent: true, opacity: .78, depthTest: false, depthWrite: false });
  const runDots = new THREE.InstancedMesh(new THREE.CircleGeometry(.14, 16).rotateX(-Math.PI / 2), runMaterial, RUN_DOTS);
  runDots.renderOrder = 3; runDots.count = 0; runDots.frustumCulled = false; h.scene.add(runDots);
  const restMark = makeTerrainLoop(36, '#ffffff', 0.8);
  const tracer = createRibbonTracer({ scene: h.scene, camera: h.camera });
  const greenRead = createGreenRead({ scene: h.scene, heightAt, depthSign });
  hud.help(KEY_HELP);
  const holeMap = createHoleMap({
    parent: hud.mapSlot, surfaceAt: world.surfaceAt, heightAt, trees: world.trees,
    onAim: (x, z) => setTarget(x, z),
    onDrop: (x, z) => dropBallAt(x, z),
    small: settings.bigMap === undefined ? narrow() : !settings.bigMap,
  });

  const cam = createPlayCamera({ camera: h.camera, heightAt });
  const reqFormat = startChallenge ? 'ntp' : (query.get('format') || 'full');
  const reqCustom = parseHolesParam(query.get('halval'), h.holes.length);
  const round = saved?.round ?? createRound({
    slug, courseName: h.courseName, holes: h.holes, startHole: h.hole(),
    holeOrder: reqFormat === 'custom' && reqCustom.length ? reqCustom : null,
    format: reqFormat, tee: h.tee(), character: characterId, difficulty: settings.difficulty,
    mulligans: query.get('mulligan') === '1',
  });
  // The handicap the course page set (the map's own key); the menu changes it for this round only.
  if (!saved) round.handicap = mapHandicap();
  const ball = new THREE.Vector3();
  let state = 'loading', lie = 'tee', yaw = 0, clubIndex = 0, cup = [0, 0, 0], puttRange = 10;
  let shot = null, flightT = 0, fast = 1, airTime = 1, waitFor = 0, after = null;
  let strokeFrom = [0, 0], pending = null, planned = 1, eventIdx = 0, clock = 0, teeSpot = null;
  let setup = { ...STOCK_SETUP }, quality = null, slope = null, nextPlugged = false;
  let backTween = null, last = null, replay = null, fly = null, bestShotReplay = null;
  let targetDist = null, puttAimDist = null, view = 'bakom', flightCamMode = 'broadcast', conditions = null, clean = false, mapMarks = null, flightMarks = [], mapClock = 0, menuTab = 'game';
  let practice = null, pluggedLie = false, pinIn = true, dropMode = false, practiceSwing = false;
  let heartbeatInfo = null, heartbeatPulseAt = 0, apexTime = 0, spinNudges = 0;
  let ntp = null;
  const seenFlyovers = new Set();
  const _proj = new THREE.Vector3();
  let initializingPractice = directPractice || startChallenge;
  const club = () => bag[clubIndex];
  const hole = () => h.holes[round.current - 1];
  const toCup = () => Math.hypot(cup[0] - ball.x, cup[1] - ball.z);
  const putting = () => club().cat === 'putter';
  const swingName = () => swingFor(club(), setup.type);
  const swingClip = (name = swingName(), type = setup.type) => golfer.clips.get(swingClipFor(golfer, name, type)) || golfer.clips.get(GOLF_SWINGS[name]);

  const pad = createSwingPad({
    parent: hud.root, method: settings.method,
    onMethod: value => { settings.method = value; saveSettings(settings); },
    onBack: (power, source) => {
      if (state !== 'address') return;
      hud.toggleSetup(false);
      hud.power(putting() ? `≈ ${metres(Math.min(power, 1.1) * puttRange)} m` : `${Math.round(power * 100)} %`);
      if (source === 'drag' || source === 'stick') {
        // The golfer's backswing follows the finger (or the stick).
        const clip = swingClip();
        if (golfer.current !== clip.name) golfer.play(clip.name, { fade: .12 });
        golfer.paused = true; golfer.seek(topOf(clip) * Math.min(1, power));
      }
    },
    onStrike: input => strike(input),
    onCancel: () => { if (state === 'address') { golfer.paused = false; golfer.rate = 1; golfer.play(`Address${swingName()}`, { fade: .2 }); hud.power(''); } },
    onTargetCross: () => { if (state === 'address') { audio.ui('tick'); pads.rumble(.16, 35); } },
  });

  golfer.onImpact = () => {
    if (state === 'swinging') {
      if (practiceSwing) {
        practiceSwing = false;
        golfer.rate = 1;
        state = 'address';
        pad.setEnabled(true);
        hud.flash('Övningssving · redo att slå', 'good', 1400);
        setTimeout(() => { if (state === 'address') golfer.play(`Address${swingName()}`, { fade: .28 }); }, 850);
        return;
      }
      launch();
    } else if (state === 'replay' && replay?.phase === 'swing') replayLaunch();
  };

  /* -- the light and the day's conditions --------------------------------------- */
  /** The light on the course (Nu's own choice when Nu is on) and, under Nu, its weather. */
  function lightNow() {
    const nu = globalThis.V3D?.nu?.();
    if (!nu) return { choice: null, preset: 'golden', weather: null };
    return { choice: nu.choice, preset: nu.choice === 'nu' ? nu.light?.preset || 'golden' : nu.choice, weather: nu.weather, summary: nu.summary };
  }
  function refreshConditions() {
    const light = lightNow();
    conditions = conditionsFor({ preset: light.preset, wetness: GROUND_WETNESS[light.preset] ?? null,
      snow: Boolean(globalThis.V3D?.winter?.().snow), weather: light.choice === 'nu' ? light.weather : null,
      greenSpeed: settings.greenSpeed });
    conditions.gustMs = Number.isFinite(light.weather?.gustMs) ? light.weather.gustMs : null;
    world.setGround(groundWith(conditions), conditions.plug);
    ballMaterial.color.set(conditions.ball);
    audio.wind(Math.hypot(...wind()));
    audio.setAmbience({ preset: light.preset });
  }
  function chooseLight(name) {
    if (!globalThis.V3D?.chooseLight) return;
    const entry = history.state?.[PLAY_MENU_KEY];
    globalThis.V3D.chooseLight(name);
    syncPlayerEntry(slug, entry);
    // The light's snow and Nu's choice settle within a frame.
    setTimeout(() => {
      refreshConditions();
      const light = lightNow();
      hud.banner(LIGHT_LABEL[name] || name, name === 'nu' && light.summary ? light.summary.replace(/^Nu · /, '') : conditions.label, '', 2200);
      if (state === 'address') { plan(); showHud(); preview(); }
    }, 60);
  }
  function cycleLight() {
    const order = [...document.querySelectorAll('#rail [data-preset]')].map(b => b.dataset.preset);
    const list = order.length ? order : [...LIGHTS.map(l => l.preset), 'nu'];
    const current = lightNow().choice;
    chooseLight(list[(list.indexOf(current) + 1) % list.length]);
  }

  /* -- the course guide ----------------------------------------------------------- */
  const holeLength = H => H.t?.[Math.min(round.tee, (H.t?.length || 1) - 1)] ?? Math.round(H.lineLen || 0);
  function fillGuide() {
    const n = round.current, H = hole(), received = receivedOn(round, h.holes, n);
    const elev = H.elev && Number.isFinite(H.elev.tee) && Number.isFinite(H.elev.green)
      ? ` · tee ${Math.round(H.elev.tee)} m, green ${Math.round(H.elev.green)} m ö.h.` : '';
    hud.guide({
      title: `Hål ${n}${H.name ? ` · ${H.name}` : ''}`,
      sub: `Par ${H.par} · ${holeLength(H)} m${Number.isFinite(H.idx) ? ` · index ${H.idx}` : ''}${received ? ` · ${received} extraslag` : ''}`,
      note: H.note || H.shape || '',
      facts: `Banguide från ${h.courseName}${elev}`,
    });
  }

  /* -- a target: a tapped point on the course or the map (the rangefinder's) --------- */
  const targetPoint = () => (targetDist == null ? null : [ball.x + Math.sin(yaw) * targetDist, ball.z + Math.cos(yaw) * targetDist]);
  function playsTo(point) {
    const d = Math.hypot(point[0] - ball.x, point[1] - ball.z), dh = heightAt(point[0], point[1]) - (ball.y - BALL.radius);
    if (putting()) return { dist: d, total: puttPlaysLike(d, dh, conditions.greenRoll) };
    const [wx, wz] = wind(), bearing = Math.atan2(point[0] - ball.x, point[1] - ball.z);
    return { dist: d, ...playsLike({ dist: d, dh, head: -(wx * Math.sin(bearing) + wz * Math.cos(bearing)), tempC: conditions.tempC }) };
  }
  function setTarget(x, z) {
    if (state !== 'address') return;
    const d = Math.hypot(x - ball.x, z - ball.z);
    if (!(d > 1)) return;
    yaw = Math.atan2(x - ball.x, z - ball.z);
    mood.nudgeGlance(.22);
    targetDist = d;
    puttAimDist = null;
    if (!putting() && lie !== 'green') {
      // The caddie's club for the target, as it plays from this lie.
      const pick = suggestShot(bag, playsTo([x, z]).total / Math.max(.6, quality?.speed ?? 1), lie);
      clubIndex = Math.max(0, bag.indexOf(pick.club));
      setup = fitSetup(club(), { ...STOCK_SETUP, type: pick.type }, lie);
    }
    reAddress();
  }
  function clearTarget() {
    if (targetDist == null && puttAimDist == null) return;
    targetDist = null;
    puttAimDist = null;
    if (state === 'address') { plan(); showHud(); preview(); scheduleInputSave(); }
  }
  /** Adjust planned putt pace on the green (↑/↓) or target landing distance in Målvy (↑/↓). */
  function adjustPuttDistance(deltaM) {
    if (state !== 'address' || !putting()) return;
    const base = puttAimDist ?? (planned * puttRange);
    puttAimDist = clamp(Math.round((base + deltaM) * 10) / 10, 0.4, 42);
    puttRange = puttRangeFor(Math.max(toCup(), puttAimDist));
    audio.ui('tick');
    plan(); showHud(); preview();
  }
  function adjustTargetDistance(deltaM) {
    if (state !== 'address' || putting()) return;
    const base = targetDist ?? Math.min(toCup(), reachOf());
    const maxD = Math.max(toCup() + 30, (bag[0]?.carry || 240) * 1.15);
    targetDist = clamp(Math.round(base + deltaM), 12, maxD);
    // Automatically step club if target moves well outside the current club's natural window
    const curReach = reachOf();
    if (targetDist > curReach * 1.06 || targetDist < curReach * 0.48) {
      const aimAt = targetPoint();
      const pick = suggestShot(bag, playsTo(aimAt).total / Math.max(.6, quality?.speed ?? 1), lie);
      const nextIdx = bag.indexOf(pick.club);
      if (nextIdx >= 0 && nextIdx !== clubIndex) {
        clubIndex = nextIdx;
        setup = fitSetup(club(), { ...STOCK_SETUP, type: pick.type }, lie);
        audio.ui('club');
      } else {
        audio.ui('tick');
      }
    } else {
      audio.ui('tick');
    }
    stand();
    frameView();
    plan(); showHud(); preview(); showGreenRead(); scheduleInputSave();
  }

  /* -- the camera's views (Bakom, Målvy/Låg putt/Bakom hål, Översikt, Greenen, Fri) -- */
  const activeViews = () => (putting() ? VIEWS_PUTT : VIEWS_FULL);
  function frameView() {
    const pin = new THREE.Vector3(cup[0], cup[2], cup[1]);
    if (view === 'mal') cam.targetZoom(ball, aimPoint(), yaw);
    else if (view === 'lagputt') cam.puttLow(ball, pin);
    else if (view === 'bakomhal') cam.puttReverse(ball, pin);
    else if (view === 'oversikt') cam.overview(ball, aimPoint(), yaw);
    else if (view === 'ovan') cam.topDown(lineAhead());
    else if (view === 'green') cam.greenView(ball, pin);
    else if (view !== 'fri') cam.address(ball, yaw, { putt: putting(), distance: Math.min(toCup(), club().carry || toCup()), handed: settings.handed });
  }
  function setView(next) {
    if (state !== 'address' || next === view) return;
    const leaving = view;
    view = next;
    hud.view(VIEW_LABELS[view] || 'Bakom');
    audio.ui('tick');
    if (view === 'fri') {
      // The course's own orbit controls, round the ball: main.js runs them while the game lets go of the camera.
      h.controls.target?.copy(ball);
      h.controls.enabled = true;
      hud.flash('Fri kamera · dra för att se dig om', '', 1800);
    } else if (leaving === 'fri') {
      h.controls.enabled = false;
      cam.adopt();
    }
    frameView();
    showGreenRead();
    syncQuickBar();
    syncProfiles();
  }
  const cycleView = () => {
    const list = activeViews();
    const idx = list.findIndex(v => v[0] === view);
    setView(list[(idx + 1 + list.length) % list.length][0]);
  };
  function toggleTargetZoom() {
    if (state !== 'address') return;
    if (putting()) setView(view === 'lagputt' ? 'bakom' : 'lagputt');
    else setView(view === 'mal' ? 'bakom' : 'mal');
  }
  function toggleGreenGrid() {
    if (state !== 'address') return;
    if (!gridInReach()) {
      /* far from the green: show it, with the grid drawn */
      if (!settings.greenGrid) { settings.greenGrid = true; saveSettings(settings); }
      setView('green');
      showGreenRead();
      syncQuickBar();
      return;
    }
    settings.greenGrid = !settings.greenGrid;
    saveSettings(settings);
    audio.ui('tick');
    showGreenRead();
    syncQuickBar();
    hud.flash(settings.greenGrid ? 'Greengrid på' : 'Greengrid av', '', 1200);
  }
  function startPracticeSwing() {
    if (state !== 'address') return;
    if (view !== 'bakom') { setView('bakom'); cam.snap(); }
    practiceSwing = true;
    state = 'swinging';
    hud.closeClubGrid();
    pad.setEnabled(false);
    hud.toggleSetup(false);
    const clip = swingClip();
    swingFrom(clip, clamp(planned, .35, 1));
  }
  function togglePin() {
    if (state !== 'address' || !putting()) return;
    pinIn = !pinIn;
    audio.ui('tick');
    hud.flash(pinIn ? 'Flaggan i hålet' : 'Flaggan urdragen', '', 1400);
    syncQuickBar();
  }
  function toggleDropMode() {
    if (!practice || state !== 'address') return;
    dropMode = !dropMode;
    holeMap.setDropMode(dropMode);
    if (dropMode && holeMap.small) holeMap.setSmall(false);
    hud.flash(dropMode ? 'Tryck på kartan eller marken för att släppa bollen' : 'Sikteläge återställt', '', 2000);
    syncQuickBar();
  }
  function dropBallAt(x, z) {
    if (!practice || state !== 'address') return;
    const surf = world.surfaceAt(x, z);
    if (surf === 'water') { hud.flash('Kan inte släppa i vatten', 'bad', 1500); return; }
    if (world.forStroke(strokeFrom, cup, hole()).isOut?.(x, z)) { hud.flash('Utanför banan (OB)', 'bad', 1500); return; }
    dropMode = false;
    holeMap.setDropMode(false);
    setBall(x, z);
    address(true);
    practice.origin = position();
    practice.attempt = position();
    practice.hits = [];
    hud.practiceLab(null);
    audio.ui('tick');
    hud.banner('Ny träningspunkt', `${LIE_NAME[lie] || lie} · ${metres(toCup())} m till hål`, '', 2000);
  }
  function updatePracticeLab() {
    if (!practice || !practice.hits.length) { hud.practiceLab(null); return; }
    const hits = practice.hits;
    const avgCarry = hits.reduce((s, x) => s + x.carry, 0) / hits.length;
    const valid = hits.filter(x => x.miss != null);
    let spreadR = null;
    if (valid.length >= 2) {
      const cx = valid.reduce((s, x) => s + x.pos[0], 0) / valid.length;
      const cz = valid.reduce((s, x) => s + x.pos[1], 0) / valid.length;
      spreadR = valid.reduce((s, x) => s + Math.hypot(x.pos[0] - cx, x.pos[1] - cz), 0) / valid.length;
    }
    const bestMiss = valid.length ? Math.min(...valid.map(x => x.miss)) : null;
    hud.practiceLab({ count: practice.count, avgCarry, spreadR, bestMiss });
  }
  function takeMulligan() {
    if (!round.mulligans || practice || ntp || state !== 'address' || !last) return;
    const removed = undoLastStroke(round);
    if (!removed) return;
    const prev = last;
    last = null;
    nextPlugged = Boolean(prev.pluggedBefore);
    setBall(prev.from[0], prev.from[1]);
    tracer.reset();
    address(true);
    checkpoint();
    audio.ui('tick');
    hud.banner('Mulligan', 'Slaget ogiltigförklarat · slå om', '', 2000);
  }
  /** Where the green grid is drawn: near the green, or with the green in view. */
  function gridInReach() {
    if (toCup() <= 32) return true;
    if (view === 'mal' || view === 'green' || view === 'ovan') {
      const pt = view === 'mal' ? aimPoint() : new THREE.Vector3(cup[0], cup[2], cup[1]);
      return Math.hypot(pt.x - cup[0], pt.z - cup[1]) <= 34 || world.surfaceAt(pt.x, pt.z) === 'green';
    }
    return false;
  }
  /* The Grid button is there at every address: far from the green it takes the player to it. */
  const gridAvailableNow = () => state === 'address' && !clean;
  function syncQuickBar() {
    const canMulligan = Boolean(round.mulligans && !practice && !ntp && state === 'address' && last && holeCard(round, round.current).shots.length > 0);
    hud.quick({
      putting: putting(),
      zoomActive: putting() ? view === 'lagputt' : view === 'mal',
      gridAvailable: gridAvailableNow(),
      gridOn: settings.greenGrid,
      gridAway: !gridInReach(),
      pinIn,
      dropAvailable: Boolean(practice && !ntp && state === 'address'),
      dropActive: dropMode,
      mulliganAvailable: canMulligan,
    });
  }
  function setClean(on) {
    clean = on;
    hud.clean(on);
    if (on) { hideAids(); hud.toggleSetup(false); hud.toggleGuide(false); } else if (state === 'address') { preview(); showGreenRead(); }
  }

  /* -- the hole map's marks ------------------------------------------------------------ */
  function updateMap(extra = {}) {
    mapMarks = {
      ball: [ball.x, ball.z], pin: [cup[0], cup[1]], strokes: holeCard(round, round.current).shots, target: targetPoint(),
      carryRadius: putting() ? null : reachOf(),
      practiceHits: practice?.hits?.length ? practice.hits.map(x => x.pos) : null,
      ...extra,
    };
    holeMap.marks(mapMarks);
  }

  /* -- the hole and the lie ------------------------------------------------- */
  function aimYaw(distance) {
    const d = toCup();
    if (putting() || d <= distance * 1.12) return Math.atan2(cup[0] - ball.x, cup[1] - ball.z);
    // Along the hole's line: the point a club's distance away, never past the green.
    const line = hole().line;
    let best = null;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      for (let s = 0; s <= 1; s += .05) {
        const x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s;
        const reach = Math.hypot(x - ball.x, z - ball.z), left = Math.hypot(cup[0] - x, cup[1] - z);
        if (left >= d) continue;
        const score = Math.abs(reach - distance);
        if (!best || score < best.score) best = { x, z, score };
      }
    }
    const target = best || { x: cup[0], z: cup[1] };
    return Math.atan2(target.x - ball.x, target.z - ball.z);
  }
  function setBall(x, z) {
    ball.set(x, heightAt(x, z) + BALL.radius, z);
    ballMesh.position.copy(ball); ballMesh.visible = true;
  }
  function wind() {
    const w = h.wind();
    return [Number(w.x) || 0, Number(w.z) || 0];
  }
  /** The pin's distance as it plays: the rise, the wind along it (and for a putt, the rise on the green's pace). */
  function playsNow(putt = putting()) {
    const d = toCup(), dh = cup[2] - (ball.y - BALL.radius);
    if (putt) return { total: puttPlaysLike(d, dh, conditions.greenRoll), dh, wind: 0 };
    const [wx, wz] = wind(), bearing = Math.atan2(cup[0] - ball.x, cup[1] - ball.z);
    const head = -(wx * Math.sin(bearing) + wz * Math.cos(bearing));
    return { ...playsLike({ dist: d, dh, head, tempC: conditions.tempC }), dh };
  }
  /** How the ball lies here: its surface, how it sits (seeded per stroke) and a plugged ball in sand. */
  function readLie() {
    // A ball on its own tee marker is teed up (again after a ball out of bounds from it),
    // whatever the drawn ground under the marker reads: at Ängsö's 1st it read as rough,
    // and every drive flew as from the rough, 15% short.
    const teed = teeSpot && Math.hypot(ball.x - teeSpot[0], ball.z - teeSpot[1]) < .5;
    lie = teed ? 'tee' : world.surfaceAt(ball.x, ball.z);
    if (lie === 'water') lie = 'rough';
    const stroke = holeCard(round, round.current).strokes + 1;
    const rand = seeded(round.id % 1e9 + round.current * 977 + stroke * 7919);
    rand();                                     // a small seed's first draw is small too
    pluggedLie = nextPlugged && lie === 'sand';
    quality = lieQuality(lie, rand, { plugged: pluggedLie });
    nextPlugged = false;
  }
  const readSlope = () => { slope = putting() ? null : slopeLie(heightAt, ball.x, ball.z, yaw, settings.handed); };
  /** How far this club and shot type go at full power from this lie, as set up: its carry for a full
      swing, its whole run otherwise (clubReach; the bag's carry only from a clean fairway lie). */
  const reachOf = () => (putting() ? toCup() : clubReach(club(), lie, setup, quality) ?? club().carry);
  /** The share of a full swing that reaches the target (the pin, or the club's lay-up point). */
  function plan() {
    const c = club(), easy = settings.difficulty === 'latt', aimAt = targetPoint();
    // The goal: a set target, or the pin. Lätt plans for how it plays; otherwise the line is the flat distance and the chips say the rest.
    const goal = aimAt ? (easy ? playsTo(aimAt).total : targetDist) : (easy ? playsNow().total : toCup());
    if (c.cat === 'putter') {
      const puttGoal = puttAimDist ?? goal;
      planned = clamp(puttGoal / puttRange, .04, 1.1);
    } else {
      const reach = Math.min(goal, c.carry * 1.3);
      const end = aimAt || [cup[0], cup[1]];
      const landOn = (aimAt || reach >= toCup() * .85) && world.surfaceAt(end[0], end[1]) === 'green' ? 'green' : 'fairway';
      planned = planPower(c, reach, lie, setup, quality, landOn) ?? 1;
    }
    pad.target(planned);
  }
  function showHud() {
    const n = round.current, card = holeCard(round, n), H = hole();
    const totals = roundTotals(round), points = roundStats(round, h.holes).points;
    hud.hole({ n, par: H.par, length: holeLength(H), strokes: card.strokes, name: H.name || '', index: Number.isFinite(H.idx) ? H.idx : null,
      received: receivedOn(round, h.holes, n) || 0, toPar: totals.played ? totals.toPar : null, points });
    const [wx, wz] = wind(), ms = Math.hypot(wx, wz);
    // The arrow points where the wind blows, relative to the aim (up = with you).
    const rel = (Math.atan2(wx, wz) - yaw) * 180 / Math.PI;
    const along = ms > .2 ? (Math.cos(rel * Math.PI / 180) > .5 ? 'medvind' : Math.cos(rel * Math.PI / 180) < -.5 ? 'motvind' : 'sidvind') : 'stilla';
    const pl = playsNow(), putt = putting();
    let plays = '', playsTitle = '';
    if (putt) {
      const cm = Math.round(Math.abs(pl.dh) * 100);
      plays = cm >= 2 ? `${pl.dh > 0 ? 'Uppför' : 'Nedför'} <b>${cm} cm</b> · spelas <b>${metres(pl.total)} m</b>` : 'Plant till hålet';
      playsTitle = 'Höjdskillnaden till hålet, och puttens längd som den spelar på en plan green';
    } else if (toCup() > 15) {
      plays = `Spelas som <b>${Math.round(pl.total)}</b> m`;
      playsTitle = `Höjd ${signed(pl.slope)} m · vind ${signed(pl.wind)} m${Number.isFinite(conditions.tempC) ? ` · ${Math.round(conditions.tempC)} °C ${signed(pl.temp || 0)} m` : ''}`;
    }
    const words = putt ? '' : slopeWords(slope || {});
    // The rangefinder's green (front, middle, back), from off it.
    const green = !putt && H.green && toCup() > 25 ? greenDistances([ball.x, ball.z], H.green) : null;
    // A set target, and the water and sand on the line to where the shot is going.
    const aimAt = targetPoint();
    const target = aimAt ? (() => { const t = playsTo(aimAt); return { dist: t.dist, plays: putt ? null : t.total }; })() : null;
    // The water and sand ahead on the way the hole is played (Lätt 3D's list); a tap aims there.
    const hazards = !putt && state === 'address' ? hazardsAhead().map(formatHazardRow) : [];
    const gust = conditions.gustMs ?? ms * conditions.gust;
    const windWord = ms > .2 ? `${along[0].toUpperCase()}${along.slice(1)}${gust > ms + 1.5 ? ` · byar ${Math.round(gust)}` : ''}` : 'Stilla';
    // Quick cross-slope read on the green for the caddie line
    let sideSlopeCm = 0;
    if (putt && toCup() > 0.5) {
      const mx = (ball.x + cup[0]) * 0.5, mz = (ball.z + cup[1]) * 0.5;
      const rx = -Math.cos(yaw), rz = Math.sin(yaw); // right of putt line
      sideSlopeCm = (heightAt(mx - rx * 0.6, mz - rz * 0.6) - heightAt(mx + rx * 0.6, mz + rz * 0.6)) / 1.2 * toCup() * 55;
    }
    const caddie = state === 'address' ? caddieAdvice({
      plays: pl, lie, quality, putt, sideSlopeCm, stimp: conditions.stimp,
    }) : '';
    hud.shot({ toPin: toCup(), lie: LIE_NAME[lie] || lie, liePct: putt ? null : quality?.pct, slope: words,
      lieTitle: [quality?.label, words].filter(Boolean).join(' · '), plays, playsTitle, green, target, hazards,
      cond: { label: conditions.label, note: conditions.note }, caddie, stimpLabel: conditions.stimpLabel,
      windMs: ms, windDeg: -rel, windWord,
      windLabel: `Vind ${ms.toFixed(1)} m/s, ${along}${gust > ms + 1.5 ? `, byar till ${Math.round(gust)} m/s` : ''}. Pilen visar vart vinden blåser; upp är mot målet.` });
    const shotType = fitSetup(club(), setup, lie).type;
    hud.club({ name: club().name, carry: reachOf(), putt, range: puttRange, stock: club().carry,
      full: shotType === 'full', type: shotType === 'full' ? null : SHOT_TYPES[shotType]?.label });
    hud.setup({ types: shotTypesFor(club(), lie), labels: SETUP_LABELS, current: setup, shapeable: shapeable(setup.type), putt });
    syncQuickBar();
    syncProfiles();
  }

  /* -- Lätt 3D's caddie: the hazards ahead, the hole's height profile, the whole bag -- */
  const teePoint = () => {
    const marks = hole().tees?.marks || [];
    const mark = marks[Math.min(round.tee, marks.length - 1)] || marks[0];
    return mark?.c ? [mark.c[0], mark.c[1]] : [hole().line[0][0], hole().line[0][1]];
  };
  let courseHazards = null, hazardCache = { key: '', list: [] };
  function hazardsAhead() {
    const key = `${round.current}|${ball.x.toFixed(1)}|${ball.z.toFixed(1)}`;
    if (hazardCache.key === key) return hazardCache.list;
    courseHazards ||= {
      bunkers: bunkerGroupsFrom(h.holes, globalThis.V3D?.M?.scenery?.bunkers || []),
      waters: waterShapesFrom({ water: h.water?.() || [], streams: globalThis.V3D?.M?.streams || [] }),
    };
    const H = hole();
    const list = H?.line?.length && H.green?.c
      ? corridorHazards({ hole: H, teePoint: teePoint(), origin: [ball.x, ball.z], ...courseHazards, limit: 5 }) : [];
    hazardCache = { key, list };
    return list;
  }
  function aimAtHazard(index) {
    const hazard = hazardsAhead()[index];
    if (!hazard || state !== 'address' || putting()) return;
    audio.ui('tick');
    setTarget(hazard.at[0], hazard.at[1]);
  }
  /** The rest of the hole from the ball: its line ahead, then the green. */
  function lineAhead() {
    const H = hole(), at = [ball.x, ball.z];
    const { segment = 0 } = nearestPointOnLine(at, H.line);
    const line = [at, ...H.line.slice(segment + 1).map(p => [p[0], p[1]])];
    const green = H.green?.c ? [H.green.c[0], H.green.c[1]] : [cup[0], cup[1]];
    if (Math.hypot(line.at(-1)[0] - green[0], line.at(-1)[1] - green[1]) > 1) line.push(green);
    return line.length >= 2 ? line : [at, [cup[0], cup[1]]];
  }
  let profileKey = '', slopeLegendKey = '';
  function syncProfiles() {
    const H = hole();
    if (!H?.line?.length || !H.green?.c || state !== 'address') { hud.distProfile(null); profileKey = ''; return; }
    const aim = putting() ? null : targetPoint() || [aimPoint().x, aimPoint().z];
    const compact = PROFILE_VIEWS.has(view) && !putting();
    /* The words measure to the cup and say the card's own "Spelas som" (the game's
       wind and air), so the two never disagree. */
    const plays = putting() ? null : playsNow(false).total;
    const key = [round.current, ball.x.toFixed(1), ball.z.toFixed(1), aim ? `${aim[0].toFixed(1)},${aim[1].toFixed(1)}` : '-', compact,
      Number.isFinite(plays) ? Math.round(plays) : '-'].join('|');
    if (key === profileKey) return;
    profileKey = key;
    const path = playedPath(H, teePoint()), pin = [cup[0], cup[1]];
    hud.guideProfile(buildProfileViewModel({ path, heightAt, from: [ball.x, ball.z], target: aim, green: pin, plays }));
    hud.distProfile(compact ? buildProfileViewModel({ path, heightAt, from: [ball.x, ball.z], target: aim, green: pin, plays, height: 32 }) : null);
  }
  function openClubGrid() {
    if (state !== 'address') return;
    const aimAt = targetPoint();
    const asPlays = lie === 'green' ? toCup() : aimAt ? playsTo(aimAt).total : playsNow(false).total;
    const suggested = suggestShot(bag, asPlays / Math.max(.6, quality?.speed ?? 1), lie).club;
    audio.ui('tick');
    hud.clubGrid({ clubs: bag.map((c, index) => ({
      index, name: c.name, selected: index === clubIndex, suggested: c === suggested,
      reach: c.cat === 'putter' ? null : clubReach(c, lie, fitSetup(c, STOCK_SETUP, lie), quality),
    })) });
  }
  function pickClub(index) {
    if (state !== 'address' || !Number.isInteger(index) || !bag[index]) return;
    changeClub(index - clubIndex);
  }
  function showGreenRead() {
    if (state !== 'address' || clean || !settings.greenGrid) { greenRead.hide(); return; }
    const isGreen = (x, z) => world.surfaceAt(x, z) === 'green';
    const ring = hole().green?.ring || null;
    const pin = [cup[0], cup[1]];
    const cacheKey = ring ? round.current : null;
    if (toCup() <= 32) {
      greenRead.show({ from: [ball.x, ball.z], to: pin, isGreen, ring, pin, cacheKey });
      return;
    }
    // In Target Zoom (Målvy), Green view or Ovanifrån, show the exact Detailed 3D green grid around the green/pin!
    if (view === 'mal' || view === 'green' || view === 'ovan') {
      const pt = view === 'mal' ? aimPoint() : new THREE.Vector3(cup[0], cup[2], cup[1]);
      if (Math.hypot(pt.x - cup[0], pt.z - cup[1]) <= 34 || isGreen(pt.x, pt.z)) {
        greenRead.show({ from: [pt.x, pt.z], to: pin, isGreen, ring, pin, cacheKey, margin: 7 });
        return;
      }
    }
    greenRead.hide();
  }

  function position() {
    return { phase: 'address', ball: [ball.x, ball.z], plugged: pluggedLie,
      club: club().id, setup: { ...setup }, yaw, targetDist };
  }
  async function checkpoint(next = position(), options) {
    clearTimeout(inputSave);
    if (leaving || practice || initializingPractice) return;
    const result = await persistence.save(round, next, options);
    if (result === 'saved') { saveWarning = false; return; }
    if (!saveWarning) hud.banner('Rundan kunde inte sparas', 'Kontrollera lagringen och om rundan är öppen i en annan flik.', '', 4500);
    saveWarning = true;
  }
  function scheduleInputSave() {
    clearTimeout(inputSave);
    if (!practice) inputSave = setTimeout(() => { if (state === 'address') checkpoint(); }, 250);
  }
  function settled(phase = 'address', options) {
    return checkpoint({ phase, ball: [ball.x, ball.z], plugged: nextPlugged }, options);
  }
  function address(snap = false, savedPosition = null) {
    refreshConditions();
    targetDist = null;
    puttAimDist = null;
    if (view === 'fri') h.controls.enabled = false;
    view = 'bakom'; hud.view('Bakom');
    if (savedPosition) nextPlugged = savedPosition.plugged === true;
    readLie();
    // The caddie's choice: the club and shot for the distance as it plays, from this lie.
    const asPlays = lie === 'green' ? toCup() : playsNow(false).total;
    const pick = suggestShot(bag, asPlays / Math.max(.6, quality?.speed ?? 1), lie);
    clubIndex = Math.max(0, bag.indexOf(pick.club));
    setup = fitSetup(club(), { ...STOCK_SETUP, type: pick.type }, lie);
    puttRange = puttRangeFor(putting() ? Math.max(toCup(), playsNow().total) : toCup());
    yaw = aimYaw(reachOf());
    if (savedPosition && Number.isFinite(savedPosition.yaw)) {
      const savedClub = bag.findIndex(c => c.id === savedPosition.club);
      if (savedClub >= 0) {
        clubIndex = savedClub;
        setup = fitSetup(club(), savedPosition.setup || STOCK_SETUP, lie);
      }
      yaw = savedPosition.yaw;
      targetDist = Number.isFinite(savedPosition.targetDist) && savedPosition.targetDist > 0 ? savedPosition.targetDist : null;
      puttRange = puttRangeFor(putting() ? Math.max(toCup(), playsNow().total) : toCup());
    }
    readSlope();
    stand(true);
    state = 'address';
    frameView();
    if (snap) cam.snap();
    pad.setEnabled(true);
    plan(); showHud(); preview(); showGreenRead();
    hud.replay(Boolean(last));
  }
  /** Back at the ball after a flyover or a replay, the shot as it was set up. */
  function restoreAddress() {
    state = 'address';
    ballMesh.position.copy(ball); ballMesh.visible = true;
    stand(true);
    frameView();
    cam.snap();
    pad.setEnabled(true);
    plan(); showHud(); preview(); showGreenRead();
    hud.replay(Boolean(last));
  }
  function stand(replayClip = false) {
    golfer.paused = false; golfer.rate = 1;
    const swing = swingName();
    golfer.selectClub(swing, false);
    standAtBall(golfer, ball, yaw, swing, heightAt, swingClip(swing).name, settings.handed);
    if (replayClip || golfer.current !== `Address${swing}`) golfer.play(`Address${swing}`, { fade: .2 });
    const teed = lie === 'tee' && !putting();
    if (teed) {
      ballMesh.position.set(ball.x, heightAt(ball.x, ball.z) + BALL.radius + 0.025, ball.z);
      fx.showTee(ball.x, heightAt(ball.x, ball.z), ball.z, 0.025);
    } else {
      ballMesh.position.copy(ball);
      fx.hideTee();
    }
  }
  function reAddress() {
    puttRange = puttRangeFor(putting() ? Math.max(toCup(), playsNow().total) : toCup());
    readSlope();
    stand();
    frameView();
    plan(); showHud(); preview(); showGreenRead(); scheduleInputSave();
  }
  /** Another club, with the set-up it starts with (setupForClub). */
  function changeClub(d, from = club()) {
    if (state !== 'address') return;
    hud.closeClubGrid();
    const prev = clubIndex;
    clubIndex = Math.max(0, Math.min(bag.length - 1, clubIndex + d));
    if (clubIndex !== prev) {
      audio.ui('club');
      puttAimDist = null;
      if (practice?.hits?.length) { practice.hits = []; hud.practiceLab(null); }
    }
    setup = setupForClub(setup, from, club(), lie);
    reAddress();
  }
  function changeSetup(key, value) {
    if (state !== 'address' || putting()) return;
    audio.ui('tick');
    if (key === 'type') setup = fitSetup(club(), { ...setup, type: value }, lie);
    else setup = fitSetup(club(), { ...setup, [key]: Number(value) }, lie);
    reAddress();
  }
  function resetSetup() {
    if (state !== 'address' || putting()) return;
    audio.ui('tick');
    setup = fitSetup(club(), { ...STOCK_SETUP }, lie);
    reAddress();
  }
  function stepSetup(key, d) {
    if (state !== 'address' || putting()) return;
    if (key === 'shape' && !shapeable(setup.type)) { hud.flash('Kortspel slås rakt', '', 1200); return; }
    changeSetup(key, (setup[key] || 0) + d);
  }
  function cycleType() {
    if (state !== 'address' || putting()) return;
    const types = shotTypesFor(club(), lie);
    changeSetup('type', types[(types.indexOf(setup.type) + 1) % types.length]);
    hud.flash(TYPE_LABELS[setup.type], '', 1000);
  }
  function turn(degrees) {
    if (state !== 'address') return;
    const rad = degrees * Math.PI / 180;
    yaw -= rad;                                // positive turns the aim to the right
    mood.nudgeGlance(-rad);
    standAtBall(golfer, ball, yaw, swingName(), heightAt, swingClip().name, settings.handed);
    readSlope();
    frameView();
    plan(); showHud(); preview(); if (view === 'mal') showGreenRead(); scheduleInputSave();
  }
  function aimPoint() {
    const reach = targetDist ?? (putting() ? Math.min(toCup(), puttRange) : Math.min(toCup() + 5, reachOf()));
    return new THREE.Vector3(ball.x + Math.sin(yaw) * reach, 0, ball.z + Math.cos(yaw) * reach).setY(heightAt(ball.x + Math.sin(yaw) * reach, ball.z + Math.cos(yaw) * reach));
  }
  const setOverview = on => setView(on ? 'oversikt' : 'bakom');

  /* -- what the aid shows ahead (by difficulty) ------------------------------ */
  function simulateLaunch(L, windNow) {
    const { velocity, spin } = launchState({ speed: L.speed, launchDeg: L.launchDeg, yaw: L.yaw, spinRpm: L.spinRpm, axisDeg: L.axisDeg });
    return simulateShot(world.forStroke([ball.x, ball.z], cup, hole()), { start: [ball.x, ball.y, ball.z], velocity, spin, wind: windNow, roll: L.roll, rho: conditions.rho }, { every: 6 });
  }
  function preview() {
    const level = DIFFICULTY[settings.difficulty] || DIFFICULTY.normal;
    marker.visible = false; markerCross.visible = false; dots.count = 0; spread.visible = false; windArrow.visible = false; runDots.count = 0; restMark.visible = false;
    if (state !== 'address') { hud.targetTag(null); return; }
    const putt = putting();
    // Svår shows nothing ahead: the map has only the aim line.
    const aimEnd = targetPoint() || [ball.x + Math.sin(yaw) * Math.min(toCup(), putt ? toCup() : reachOf()), ball.z + Math.cos(yaw) * Math.min(toCup(), putt ? toCup() : reachOf())];
    if (level.preview === 'none' || clean) { hud.targetTag(null); updateMap({ aim: aimEnd }); return; }
    const base = { club: club(), power: planned, yaw, lie, difficulty: settings.difficulty, puttRange, setup, quality, slope, greenRoll: conditions.greenRoll };
    const windNow = level.preview === 'full' ? wind() : [0, 0];
    const result = simulateLaunch(launchFor(base), windNow);
    const m = new THREE.Matrix4();
    if (putt) {
      // The green's read: the whole roll on Lätt, the start line on Normal.
      const path = level.preview === 'full' ? result.path : result.path.slice(0, Math.ceil(result.path.length * .4));
      // A dot every 25 cm along the roll (a putt's read), never on top of each other.
      let k = 0, lastDot = null;
      for (const q of path) {
        if (k >= DOTS) break;
        if (lastDot && Math.hypot(q[1] - lastDot[1], q[3] - lastDot[3]) < .25) continue;
        lastDot = q; m.makeTranslation(q[1], heightAt(q[1], q[3]) + .02, q[3]); dots.setMatrixAt(k++, m);
      }
      dots.count = k; dots.instanceMatrix.needsUpdate = true;
      // Show a crisp open terrain-conforming putt aim ring when the player dials putt pace with ↑/↓.
      if (puttAimDist != null) {
        const px = ball.x + Math.sin(yaw) * puttAimDist, pz = ball.z + Math.cos(yaw) * puttAimDist;
        marker.material.color.set('#8ff2b0');
        markerCross.material.color.set('#d8ffe5');
        updateTerrainLoop(marker, px, pz, 0.28, 0.28, yaw, 0.05);
        updateMarkerCross(markerCross, px, pz, 0.28, 0.05);
        marker.visible = true;
        markerCross.visible = true;
      }
      updateMap({ aim: [result.rest[0], result.rest[2]], landing: [result.rest[0], result.rest[2]] });
      return;
    }
    const land = result.landing || result.rest;
    const carry = Math.hypot(land[0] - ball.x, land[2] - ball.z);
    const ringR = Math.max(0.85, carry / 56);
    marker.material.color.set('#f6b654');
    markerCross.material.color.set('#ffe1a8');
    updateTerrainLoop(marker, land[0], land[2], ringR, ringR, yaw, 0.07);
    updateMarkerCross(markerCross, land[0], land[2], ringR, 0.07);
    marker.visible = true;
    markerCross.visible = true;
    // On Normal difficulty (where landing ring ignores wind), show a subtle wind-drift vector arrow!
    const wVec = wind();
    if (level.preview === 'carry' && Math.hypot(wVec[0], wVec[1]) > 0.6) {
      const withWind = simulateLaunch(launchFor(base), wVec);
      const lw = withWind.landing || withWind.rest;
      updateWindArrow(windArrow, land[0], land[2], lw[0], lw[2]);
    }
    showRun(result, land, carry, m);
    // The spread: an open terrain-conforming dispersion ellipse (never obscures the Detailed 3D green grid underneath).
    const sigma = .3;
    const a = simulateLaunch(launchFor({ ...base, face: sigma, path: sigma }), windNow);
    const b = simulateLaunch(launchFor({ ...base, face: -sigma, path: -sigma }), windNow);
    const la = a.landing || a.rest, lb = b.landing || b.rest;
    const half = Math.max(1.2, Math.hypot(la[0] - lb[0], la[2] - lb[2]) / 2 + .6);
    const depth = Math.max(1.5, carry * .03 * (1 + (launchFor(base).error ?? .75)));
    const scx = (la[0] + lb[0] + land[0]) / 3, scz = (la[2] + lb[2] + land[2]) / 3;
    const sYaw = Math.atan2(land[0] - ball.x, land[2] - ball.z);
    updateTerrainLoop(spread, scx, scz, half, depth, sYaw, 0.055);
    spread.visible = true;
    updateMap({ aim: [land[0], land[2]], landing: [land[0], land[2]],
      spread: { centre: [scx, scz], dir: [Math.sin(sYaw), Math.cos(sYaw)], half, depth } });
    if (level.preview === 'full') {
      const air = result.path.filter(p => p[4] === 'air');
      const step = Math.max(1, Math.floor(air.length / DOTS));
      let k = 0;
      for (let i = 0; i < air.length && k < DOTS; i += step) { m.makeTranslation(air[i][1], air[i][2], air[i][3]); dots.setMatrixAt(k++, m); }
      dots.count = k; dots.instanceMatrix.needsUpdate = true;
    }
  }
  /** The run from the landing ring to where the planned swing stops: a disc every few metres
      along the ball's own ground path (it follows the slopes), and a small terrain-conforming ring at the stop. */
  function showRun(result, land, carry, m) {
    const rest = result.rest;
    if (Math.hypot(rest[0] - land[0], rest[2] - land[2]) < 2.5) return;
    const size = Math.max(1, carry / 60), gap = 2.6 * size;
    // the path beyond the landing (its hops and its roll), then the stop
    const ground = result.path.filter(q => Math.hypot(q[1] - ball.x, q[3] - ball.z) > carry + .5)
      .map(q => [q[1], q[3]]).concat([[rest[0], rest[2]]]);
    let k = 0, since = 0, prev = [land[0], land[2]];
    for (const q of ground) {
      since += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q;
      if (since < gap || k >= RUN_DOTS) continue;
      if (Math.hypot(q[0] - rest[0], q[1] - rest[2]) < gap * .6) break;      // the stop's own ring
      since = 0;
      m.makeScale(size, 1, size); m.setPosition(q[0], heightAt(q[0], q[1]) + .07, q[1]);
      runDots.setMatrixAt(k++, m);
    }
    runDots.count = k; runDots.instanceMatrix.needsUpdate = true;
    updateTerrainLoop(restMark, rest[0], rest[2], 0.52 * size, 0.52 * size, 0, 0.065);
    restMark.visible = true;
  }
  function hideAids() { marker.visible = false; markerCross.visible = false; dots.count = 0; spread.visible = false; windArrow.visible = false; runDots.count = 0; restMark.visible = false; greenRead.hide(); hud.targetTag(null); }

  /* -- the swing and the ball ----------------------------------------------- */
  /** From the backswing's top (or as far as it went) down through the ball. */
  function downswing(clip, f) {
    golfer.seek(clip.impact - (clip.impact - topOf(clip)) * f);
    golfer.impactFired = false; golfer.paused = false;
  }
  /** A backswing played to `f` of the top, then the downswing (the tap meter, a replay, a harness). */
  function swingFrom(clip, f, duration = .3 + .55 * f) {
    golfer.play(clip.name, { fade: .1 });
    golfer.paused = true; golfer.seek(0);
    backTween = { t: 0, dur: duration, f, clip };
    audio.whoosh(duration + (clip.impact - topOf(clip)) * f, f);
  }
  function strike(input) {
    if (state !== 'address') return;
    if (view !== 'bakom') { setView('bakom'); cam.snap(); }
    if (clean) setClean(false);
    hud.toggleSetup(false); hud.toggleGuide(false);
    if (practice) { practice.attempt = position(); hud.root.querySelector('[data-practice-exit]').disabled = true; }
    else checkpoint();
    pending = input;
    state = 'swinging';
    hud.closeClubGrid();
    pad.setEnabled(false); hud.power(''); hideAids(); hud.stats(null); hud.replay(false);
    const clip = swingClip(), f = clamp(input.power, .12, 1), tempo = input.tempo;
    if (tempo && tempo.grade !== 'none') {
      hud.flash(`${tempo.label} · ${tempo.ratio.toFixed(1).replace('.', ',')}:1`, tempo.grade === 'perfect' || tempo.grade === 'good' ? 'good' : 'bad');
      // The downswing on the screen keeps the player's own pace.
      golfer.rate = tempo.down ? clamp((clip.impact - topOf(clip)) * f / tempo.down, .6, 1.6) : 1;
    }
    if (golfer.current === clip.name && golfer.paused) {
      downswing(clip, f);
      audio.whoosh((clip.impact - topOf(clip)) * f / golfer.rate, f);
    } else swingFrom(clip, f);
  }
  const soundKind = (c, type = setup.type) => (c.cat === 'putter' ? 'putter' : c.cat === 'driver' ? 'driver' : c.cat === 'wood' || c.cat === 'hybrid' ? 'wood'
    : SHOT_TYPES[type].swing === 'Wedge' || /^(pw|gw|sw|lw)$/.test(c.cat) ? 'wedge' : 'iron');
  function launch() {
    golfer.rate = 1;
    const c = club(), input = pending || { power: 1, face: 0, path: 0 };
    const L = launchFor({ club: c, power: input.power, face: input.face, path: input.path, lie, yaw, difficulty: settings.difficulty, puttRange,
      setup, quality, slope, tempo: input.tempo, greenRoll: conditions.greenRoll });
    const { velocity, spin } = launchState({ speed: L.speed, launchDeg: L.launchDeg, yaw: L.yaw, spinRpm: L.spinRpm, axisDeg: L.axisDeg });
    const teed = lie === 'tee' && c.cat !== 'putter' ? .025 : 0;
    const start = [ball.x, ball.y + teed, ball.z];
    strokeFrom = [ball.x, ball.z];
    const seed = round.id + (holeCard(round, round.current).strokes + 1) * 7919 + round.current * 104729;
    // The shot meets the wind as it is at that moment: the mean, or a gust.
    const gustRand = seeded(seed + 17); gustRand();
    const met = strokeWind(wind(), { gustMs: conditions.gustMs, share: conditions.gust }, gustRand);
    shot = simulateShot(world.forStroke(strokeFrom, cup, hole()), { start, velocity, spin, wind: met.wind, roll: L.roll, rho: conditions.rho, seed, pinIn });
    shot.windMs = met.ms; shot.gust = met.gust;
    const distFrom = toCup();
    const toPinAfter = Math.hypot(shot.rest[0] - cup[0], shot.rest[2] - cup[1]);
    if (!practice && !ntp) addStroke(round, { club: c.id, putt: c.cat === 'putter', from: strokeFrom, to: [shot.rest[0], shot.rest[2]], lie,
      result: shot.outcome, distance: Math.round(shot.total * 10) / 10,
      carry: Math.round(shot.carry * 10) / 10, distFrom: Math.round(distFrom * 10) / 10, toPin: Math.round(toPinAfter * 100) / 100 });
    const tempo = input.tempo;
    const pure = (tempo?.grade === 'perfect' ? 1 : tempo?.grade === 'good' ? .8 : tempo && tempo.grade !== 'none' ? .45 : .7) * (1 - Math.min(.6, Math.abs(input.face) + Math.abs(input.path) * .5));
    audio.strike(soundKind(c), { pure, power: input.power, lie });
    if (tempo?.grade === 'perfect') audio.ui('sweet');
    if (pure > .85 && c.cat !== 'putter') pads.rumble(.55, 110); else pads.rumble(.3, 80);
    // 3D Impact FX (physical tee launch, turf divot burst, bunker explosion, pure impact puff & micro camera shake)
    if (c.cat !== 'putter') {
      if (lie === 'tee') fx.launchTee(yaw, input.power);
      else if (lie === 'sand' || lie === 'waste') fx.sandBurst(start, yaw, input.power);
      else fx.divotBurst(start, yaw, lie, input.power);
      if (pure > .82) {
        fx.impactFlash(start, pure);
        if (!still) cam.impactShake(c.cat === 'driver' ? .042 : .024);
      }
    }
    // Dynamic EA-style shot tracer coloring by quality/spin/power
    const tracerStyle = (pure >= .86 || tempo?.grade === 'perfect') ? { color: '#ffd97d', widthPx: 5.8 }
      : L.spinRpm >= 8200 ? { color: '#9ae8ff', widthPx: 5.0 }
      : (input.power > 1.02 || Math.abs(input.face) > .55) ? { color: '#ff9d6e', widthPx: 4.8 }
      : { color: '#fff2c4', widthPx: 5.0 };
    tracer.setStyle(tracerStyle);
    last = { shot, from: strokeFrom.slice(), fromY: start[1], yaw, swing: swingName(), power: input.power, putt: c.cat === 'putter',
      club: c, setup: { ...setup }, L, input, plays: playsNow(), cup: cup.slice(), lie, pure, distFrom, pluggedBefore: pluggedLie,
      tracerStyle, metWind: met.wind, seed, spinVec: spin.slice() };
    // Save best approach/holed shot of the round for one-click replay on the summary card
    if (!practice && !ntp && !last.putt && distFrom >= 35 && (shot.outcome === 'holed' || toPinAfter <= 8)) {
      const score = shot.outcome === 'holed' ? -1 : toPinAfter;
      if (!bestShotReplay || score < bestShotReplay.score) bestShotReplay = { score, snapshot: last, hole: round.current };
    }
    const firstGround = shot.path.find(p => p[4] !== 'air');
    airTime = firstGround ? firstGround[0] : shot.time;
    const apexSample = shot.path.reduce((best, p) => (p[2] > best[2] ? p : best), shot.path[0]);
    apexTime = apexSample ? apexSample[0] : 0;
    // EA Heartbeat Moment: slow-motion dramatic zoom when tracking right at the cup for a hole-out or tap-in approach
    const cardNow = holeCard(round, round.current);
    const bigScore = shot.outcome === 'holed' && (distFrom >= 4.5 || !last.putt || cardNow.strokes <= hole().par);
    const tightApproach = !last.putt && distFrom >= 28 && shot.minPinDist <= 1.25 && shot.outcome !== 'water' && shot.outcome !== 'out';
    heartbeatInfo = (!still && !practice && (bigScore || tightApproach))
      ? { start: Math.max(.35, shot.minPinT - 1.35), end: shot.minPinT + .4 }
      : null;
    heartbeatPulseAt = 0;
    spinNudges = 0;
    flightT = 0; fast = 1; eventIdx = 0;
    tracer.reset(); flightMarks = []; targetDist = null;
    cam.launch();
    state = 'flight';
    showHud();
  }
  /** Arcade in-flight spin boost on Lätt difficulty while the ball is still airborne. */
  function nudgeFlightSpin(dir) {
    if (state !== 'flight' || !shot || !last || last.putt || settings.difficulty !== 'latt' || spinNudges >= 3) return;
    const cur = sample(shot.path, flightT);
    if (cur.done || cur.p[4] !== 'air') return;
    spinNudges++;
    const fwd = new THREE.Vector3(cur.v[0], 0, cur.v[2]);
    if (fwd.lengthSq() < 1e-4) return;
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const spin = last.spinVec.slice();
    const delta = 115; // rad/s (~1100 rpm)
    let label = 'Extra spinn';
    if (dir === 'up') { spin[0] += right.x * delta; spin[2] += right.z * delta; label = 'Extra bakspinn!'; }
    else if (dir === 'down') { spin[0] -= right.x * delta; spin[2] -= right.z * delta; label = 'Extra toppspinn!'; }
    else if (dir === 'left') { spin[1] += delta * 0.75; label = 'Skruv vänster!'; }
    else if (dir === 'right') { spin[1] -= delta * 0.75; label = 'Skruv höger!'; }
    last.spinVec = spin;
    const rem = simulateShot(world.forStroke(strokeFrom, cup, hole()), {
      start: [cur.p[1], cur.p[2], cur.p[3]], velocity: cur.v, spin, wind: last.metWind || wind(),
      roll: false, rho: conditions.rho, seed: last.seed + spinNudges * 31, pinIn,
    }, { every: 6 });
    const keptPath = shot.path.filter(q => q[0] <= flightT);
    const shiftedPath = rem.path.slice(1).map(q => [q[0] + flightT, q[1], q[2], q[3], q[4]]);
    const keptEvents = shot.events.slice(0, eventIdx);
    const shiftedEvents = rem.events.map(e => ({ ...e, t: e.t + flightT }));
    shot = {
      ...rem,
      path: [...keptPath, ...shiftedPath],
      events: [...keptEvents, ...shiftedEvents],
      carry: rem.landing ? Math.hypot(rem.landing[0] - strokeFrom[0], rem.landing[2] - strokeFrom[1]) : Math.hypot(rem.rest[0] - strokeFrom[0], rem.rest[2] - strokeFrom[1]),
      total: Math.hypot(rem.rest[0] - strokeFrom[0], rem.rest[2] - strokeFrom[1]),
      apex: Math.max(shot.apex, rem.apex + (cur.p[2] - last.fromY)),
      time: flightT + rem.time,
    };
    last.shot = shot;
    if (!practice && !ntp) {
      const card = holeCard(round, round.current);
      const sh = card.shots.at(-1);
      if (sh) {
        sh.to = [shot.rest[0], shot.rest[2]];
        sh.result = shot.outcome;
        sh.distance = Math.round(shot.total * 10) / 10;
      }
    }
    audio.ui('tick');
    hud.flash(label, 'good', 900);
  }
  function panFor(pos) {
    if (!pos) return 0;
    _proj.set(pos[0], pos[1] ?? ball.y, pos[2] ?? pos[1]).project(h.camera);
    return clamp(_proj.x * 0.75, -0.85, 0.85);
  }
  function playEvent(e) {
    const pan = panFor(e.pos);
    if (e.type === 'bounce') {
      audio.bounce(e.surface, e.speed, pan);
      if (e.pos && (e.surface === 'sand' || e.surface === 'waste')) fx.sandBurst(e.pos, yaw, e.speed / 11, { landing: true, plugged: e.plugged });
      else if (e.pos && e.surface === 'green' && e.speed > 4.5) fx.pitchMark(e.pos, e.speed);
    } else if (e.type === 'trunk') {
      audio.trunk(pan);
      if (e.pos) fx.leafBurst(e.pos);
      if (!still) cam.impactShake(.032);
    } else if (e.type === 'bulkhead') {
      audio.bulkhead(e.kind, e.speed, pan);
    } else if (e.type === 'leaves') {
      audio.leaves(pan);
      if (e.pos) fx.leafBurst(e.pos);
    } else if (e.type === 'pin') {
      audio.pin(e.speed, pan);
      audio.gallery('pin');
      hud.flash('Träff på flaggan!', 'good', 1700);
    } else if (e.type === 'lipout') {
      audio.lipout(e.speed, pan);
      audio.gallery('lipout');
      hud.flash('Hålkant ut!', 'bad', 1800);
    } else if (e.type === 'cup') {
      audio.cup(pan);
      const card = holeCard(round, round.current);
      if (e.pos) fx.cupSparkle(e.pos, card.strokes <= hole().par - 1);
    } else if (e.type === 'water') {
      audio.splash(pan);
      if (e.pos) fx.waterSplash(e.pos, 10);
    }
  }
  /** One frame of a shot's playback: the ball, its trace and its sounds. Returns the sample. */
  function playback(dt, played) {
    flightT += dt * fast;
    const s = sample(played.path, flightT), p = s.p;
    ballMesh.position.set(p[1], p[2], p[3]);
    if (p[4] === 'air' || tracer.count < 2) tracer.push(p[1], p[2], p[3]);
    while (eventIdx < played.events.length && played.events[eventIdx].t <= flightT) playEvent(played.events[eventIdx++]);
    audio.roll(p[4] === 'roll' && !s.done ? Math.hypot(s.v[0], s.v[2]) : 0);
    // The hole map follows the ball, a few times a second.
    mapClock += dt;
    if (mapClock > .12 || s.done) {
      mapClock = 0;
      const lastMark = flightMarks.at(-1);
      if (!lastMark || Math.hypot(p[1] - lastMark[0], p[3] - lastMark[1]) > 1) flightMarks.push([p[1], p[3]]);
      holeMap.marks({ ...mapMarks, ball: [p[1], p[3]], aim: null, landing: null, spread: null, target: null, flight: flightMarks });
    }
    return s;
  }

  /* -- where it came to rest ------------------------------------------------- */
  function settle() {
    audio.roll(0);
    hud.telemetry(null);
    hud.apexTag(null);
    hud.heartbeat(false);
    hud.spinPad(false);
    heartbeatInfo = null;
    const card = holeCard(round, round.current), par = hole().par;
    const restXZ = [shot.rest[0], shot.rest[2]];
    if (ntp) {
      settleNtp(restXZ);
      return;
    }
    if (practice) {
      practice.count++;
      const target = practice.attempt.targetDist;
      const aim = target != null
        ? [strokeFrom[0] + Math.sin(last.yaw) * target, strokeFrom[1] + Math.cos(last.yaw) * target] : cup;
      const miss = Math.hypot(restXZ[0] - aim[0], restXZ[1] - aim[1]);
      const valid = shot.outcome !== 'water' && shot.outcome !== 'out';
      practice.hits.push({ pos: restXZ, carry: shot.carry, miss: valid ? miss : null });
      if (practice.hits.length > 10) practice.hits.shift();
      const outcome = { water: 'Vatten', out: 'Out of bounds', holed: 'I hål' }[shot.outcome] || `${metres(miss)} m från målet`;
      showStats(`Försök ${practice.count} · ${outcome}`);
      hud.banner(`Försök ${practice.count} · ${outcome}`, `Carry ${metres(shot.carry)} m · totalt ${metres(shot.total)} m`, '', 2600);
      setBall(...practice.attempt.ball);
      tracer.reset();
      address(true, practice.attempt);
      hud.practice(practice.count);
      updatePracticeLab();
      return;
    }
    nextPlugged = Boolean(shot.plugged);
    showStats();
    if (shot.outcome === 'holed') {
      ballMesh.visible = false;
      return finishHole(true);
    }
    if (shot.outcome === 'water') {
      addPenalty(round, 1);
      const entry = shot.entry || strokeFrom;
      const drop = dropPoint({ entry, cup, isDry: (x, z) => world.surfaceAt(x, z) !== 'water', isOut: world.forStroke(strokeFrom, cup, hole()).isOut });
      mood.recordShot({ outcome: 'water' });
      const react = selectShotReaction(golfer, { outcome: 'water' });
      if (react) golfer.play(react, { fade: .2 });
      hud.banner('I vattnet', 'Pliktslag · droppa vid inträdet', 'bad');
      setBall(drop[0], drop[1]); settled(); ballMesh.visible = false;
      pause(2.2, () => { ballMesh.visible = true; nextShot(); });
      if (react && !still) cam.reaction(golfer.root.position, golfer.root.rotation.y);
      return;
    }
    if (shot.outcome === 'out') {
      addPenalty(round, 1);
      mood.recordShot({ outcome: 'out' });
      const react = selectShotReaction(golfer, { outcome: 'out' });
      if (react) golfer.play(react, { fade: .2 });
      hud.banner('Out of bounds', 'Pliktslag · slå om från samma plats', 'bad');
      setBall(...strokeFrom); settled();
      pause(2.2, nextShot);
      if (react && !still) cam.reaction(golfer.root.position, golfer.root.rotation.y);
      return;
    }
    setBall(restXZ[0], restXZ[1]);
    updateMap({ flight: flightMarks });
    const surface = shot.surface || world.surfaceAt(ball.x, ball.z);
    const putt = putting();
    const left = toCup();
    const shotCtx = {
      outcome: shot.outcome, pure: last?.pure ?? 0.7, surface, plugged: Boolean(shot.plugged),
      toPinAfter: left, distFrom: last?.distFrom ?? shot.total, putt, fromLie: last?.fromLie ?? last?.lie ?? '',
      lippedOut: Boolean(shot.lippedOut), pinHits: shot.pinHits || 0,
    };
    mood.recordShot(shotCtx);
    if (!putt && surface === 'green' && left <= 4.5 && (last?.distFrom ?? 0) >= 35) audio.gallery('approach');
    const gimmeM = GIMME_RANGES[settings.gimme]?.m ?? 0.5;
    if (gimmeM > 0 && surface === 'green' && left <= gimmeM) {
      // A tap-in / gimme: it counts, and it goes in.
      addStroke(round, { club: bag.at(-1).id, putt: true, from: restXZ, to: [cup[0], cup[1]], lie: 'green', result: 'holed', distance: left });
      hud.banner(left <= 0.55 ? 'Inspel' : 'Gimme', left < 1 ? `${Math.round(left * 100)} cm` : `${metres(left)} m`, 'good', 1400);
      card.holed = true; settled('holed');
      return pause(1.0, () => { ballMesh.visible = false; finishHole(true); });
    }
    if (card.strokes >= par + 5) {
      card.picked = true; settled('holed');
      hud.banner('Struket', `${card.strokes} slag – nästa hål`, 'bad');
      return pause(1.8, () => finishHole(false));
    }
    const name = shot.plugged ? 'Pluggad i bunkern' : LIE_NAME[surface] || surface;
    hud.banner(name, putt ? `${metres(left)} m kvar` : `${Math.round(shot.carry)} m i luften · ${Math.round(shot.total)} m totalt`,
      surface === 'fairway' || surface === 'green' ? 'good' : shot.plugged ? 'bad' : '');
    const shotReaction = selectShotReaction(golfer, shotCtx);
    if (shotReaction) golfer.play(shotReaction, { fade: .22 });
    settled();
    pause(shotReaction ? 1.9 : 1.35, nextShot);
    if (shotReaction && !still && (shot.plugged || shotReaction === 'FistPump' || shotReaction === 'ReactRelieved')) {
      cam.reaction(golfer.root.position, golfer.root.rotation.y);
    }
  }
  /** The last shot's numbers and the swing's verdict. */
  function showStats(practiceOutcome = '') {
    if (!last) return;
    const { L, input, shot: s } = last;
    const tempo = input.tempo;
    const dx = s.rest[0] - last.from[0], dz = s.rest[2] - last.from[1];
    const right = dx * -Math.cos(last.yaw) + dz * Math.sin(last.yaw);
    const side = Math.abs(right) < .5 ? 'rakt' : `${metres(Math.abs(right))} m ${right > 0 ? 'hö' : 'vä'}`;
    const faceTotal = input.face * (tempo?.errorMul ?? 1) + (tempo?.faceAdd ?? 0), pathTotal = input.path * (tempo?.errorMul ?? 1) + (tempo?.pathAdd ?? 0);
    const faceWord = Math.abs(faceTotal) < .12 ? 'rak' : faceTotal > 0 ? 'öppen' : 'stängd';
    const pathWord = Math.abs(pathTotal) < .12 ? 'neutral' : pathTotal > 0 ? 'utifrån-in' : 'inifrån-ut';
    const graded = tempo && tempo.grade !== 'none';
    const title = graded ? `${tempo.label} · ${tempo.ratio.toFixed(1).replace('.', ',')}:1` : '';
    const rows = last.putt
      ? [['Längd', `${metres(s.total)} m`], ['Bollfart', `${(L.speed * 3.6).toFixed(1).replace('.', ',')} km/h`], ['Spelades', `${metres(last.plays.total)} m`], ['Sida', side]]
      : [['Carry', `${Math.round(s.carry)} m`], ['Totalt', `${Math.round(s.total)} m`], ['Bollfart', `${Math.round(L.speed * 3.6)} km/h`],
        ['Utgång', `${L.launchDeg.toFixed(1).replace('.', ',')}°`], ['Spinn', `${Math.round(L.spinRpm / 50) * 50} rpm`],
        ['Höjd', `${Math.round(s.apex)} m`], ['Sida', side],
        ...(s.windMs > .5 ? [[s.gust > 1 ? 'Vind (by)' : 'Vind', `${s.windMs.toFixed(1).replace('.', ',')} m/s`]] : [])];
    const surface = s.surface || world.surfaceAt(s.rest[0], s.rest[2]);
    const outcome = practiceOutcome || { water: 'Vatten · pliktslag', out: 'Out of bounds · pliktslag', holed: 'I hål' }[s.outcome]
      || (s.plugged ? 'Pluggad i bunkern' : LIE_NAME[surface] || surface);
    const summary = last.putt ? `Längd ${metres(s.total)} m` : `Carry ${Math.round(s.carry)} m · Totalt ${Math.round(s.total)} m`;
    hud.stats({ title, outcome, summary, note: `${last.club.name}${last.putt ? '' : ` · ${TYPE_LABELS[last.setup.type]}`} · kraft ${Math.round(input.power * 100)} % · träff ${faceWord} · bana ${pathWord}`, rows });
  }
  function pause(seconds, then) { state = 'rest'; waitFor = seconds; after = then; cam.rest(ball, new THREE.Vector3(cup[0], cup[2], cup[1])); }
  function nextShot() {
    hud.fade(true);
    setTimeout(() => {
      tracer.reset();
      address(true);
      hud.fade(false);
    }, 340);
  }

  /* -- the instant replay ----------------------------------------------------- */
  function startReplay(then = null, customShot = null) {
    const targetShot = customShot || last;
    if (!targetShot || (state !== 'address' && state !== 'holed')) return;
    const prevLast = last;
    last = targetShot;
    hud.toggleSetup(false); hud.replay(false); hud.power('');
    hideAids(); pad.setEnabled(false);
    replay = { then, prevLast, phase: 'address', wait: .7 };
    state = 'replay';
    hud.hideBanner();
    hud.cinema('replay', { live: 'Repris' });
    if (last.tracerStyle) tracer.setStyle(last.tracerStyle);
    const shotNo = holeCard(round, round.current).shots.findIndex(x => x.from?.[0] === last.from[0] && x.from?.[1] === last.from[1]) + 1;
    hud.third({ kicker: `Slag ${shotNo || ''} · ${last.club.name}${last.putt ? '' : ` · ${TYPE_LABELS[last.setup.type]}`}`.replace('Slag  · ', ''),
      title: last.putt ? `${metres(last.shot.total)} m putt` : `${Math.round(last.shot.carry)} m i luften · ${Math.round(last.shot.total)} m totalt`,
      sub: last.input.tempo && last.input.tempo.grade !== 'none' ? `${last.input.tempo.label} · ${last.input.tempo.ratio.toFixed(1).replace('.', ',')}:1` : '' });
    const from = new THREE.Vector3(last.from[0], last.fromY, last.from[1]);
    ballMesh.position.copy(from); ballMesh.visible = true;
    if (last.lie === 'tee' && !last.putt) fx.showTee(last.from[0], heightAt(last.from[0], last.from[1]), last.from[1], 0.025);
    else fx.hideTee();
    tracer.reset();
    golfer.paused = false; golfer.rate = 1;
    golfer.selectClub(last.swing, false);
    standAtBall(golfer, from, last.yaw, last.swing, heightAt, swingClip(last.swing, last.setup?.type).name, settings.handed);
    golfer.play(`Address${last.swing}`, { fade: 0 });
    cam.replaySwing(from, last.yaw, { putt: last.putt }); cam.snap();
  }
  function replayLaunch() {
    replay.phase = 'flight';
    flightT = 0; fast = 1; eventIdx = 0;
    const tempo = last.input.tempo;
    audio.strike(soundKind(last.club, last.setup.type), { pure: tempo?.grade === 'perfect' ? 1 : .7, power: last.power, lie: last.lie });
    if (!last.putt) {
      const start = [last.from[0], last.fromY, last.from[1]];
      if (last.lie === 'tee') fx.launchTee(last.yaw, last.power);
      else if (last.lie === 'sand' || last.lie === 'waste') fx.sandBurst(start, last.yaw, last.power);
      else fx.divotBurst(start, last.yaw, last.lie, last.power);
    }
  }
  function endReplay() {
    if (state !== 'replay') return;
    const { then, prevLast } = replay;
    last = prevLast;
    replay = null; backTween = null; state = 'loading';
    audio.roll(0);
    hud.cinema(null);
    hud.fade(true);
    setTimeout(() => {
      tracer.reset(); golfer.rate = 1;
      if (then) then(); else restoreAddress();
      hud.fade(false);
    }, 340);
  }

  /* -- the flyover ------------------------------------------------------------ */
  function startFlyover(n) {
    seenFlyovers.add(n);
    const H = hole(), line = H.line || [[ball.x, ball.z], [cup[0], cup[1]]];
    fly = { t: 0, dur: flyoverSeconds(lineLength(line)), line, pin: cup.slice() };
    state = 'flyover';
    pad.setEnabled(false); hideAids();
    hud.hideBanner();
    hud.cinema('flyover');
    const received = receivedOn(round, h.holes, n);
    hud.third({ kicker: `Hål ${n} · par ${H.par} · ${holeLength(H)} m${Number.isFinite(H.idx) ? ` · index ${H.idx}` : ''}${received ? ` · ${received} extraslag` : ''}`,
      title: H.name || `Hål ${n}`, sub: h.courseName, body: H.note || H.shape || '' });
    const pose = flyoverPose(fly.line, fly.pin, 0, heightAt);
    cam.frame(new THREE.Vector3(...pose.eye), new THREE.Vector3(...pose.look), 10); cam.snap();
  }
  function endFlyover() {
    if (state !== 'flyover') return;
    fly = null; state = 'loading';
    hud.cinema(null);
    hud.fade(true);
    setTimeout(() => { restoreAddress(); hud.fade(false); }, 340);
  }

  /* -- the end of a hole ------------------------------------------------------ */
  function finishHole(holed) {
    const card = holeCard(round, round.current), par = hole().par;
    if (holed) card.holed = true;
    settled('holed', { publish: true });
    state = 'holed';
    hud.finishResults();
    hud.replay(false); hideAids();
    if (holed) {
      const name = scoreName(card.strokes, par);
      hud.banner(name, `${card.strokes} slag på hål ${round.current}`, card.strokes <= par ? 'good' : '', 2600);
      const hadHazard = mood.state.hadHazardOnHole;
      mood.recordHole({ strokes: card.strokes, par, picked: false, hadHazard });
      const reaction = selectHoleReaction(golfer, { strokes: card.strokes, par, picked: false, hadHazard });
      if (reaction) {
        golfer.play(reaction, { fade: .2 });
        if (!still) cam.reaction(golfer.root.position, golfer.root.rotation.y);
      }
      if (card.strokes <= par) {
        audio.chime(card.strokes < par);
        audio.gallery(card.strokes <= par - 2 ? 'eagle' : card.strokes === par - 1 ? 'birdie' : 'approach');
      }
    } else {
      mood.recordHole({ strokes: card.strokes, par, picked: Boolean(card.picked) });
    }
    setTimeout(() => { if (!panels.current && state === 'holed') holeSheet(); }, holed ? 2700 : 400);
  }
  function holeSheet() {
    const card = holeCard(round, round.current), par = hole().par, next = nextHole(round);
    const totals = roundTotals(round), stats = roundStats(round, h.holes), points = pointsOn(round, h.holes, round.current);
    const toPar = totals.toPar === 0 ? 'E' : totals.toPar > 0 ? `+${totals.toPar}` : `−${-totals.toPar}`;
    const tone = card.picked ? 'bad' : card.strokes < par ? 'good' : card.strokes > par ? 'bad' : '';
    const H = hole();
    const tile = (label, value, unit = '') => `<div class="pl-tile"><span class="pl-k">${label}</span><b>${value}${unit ? `<small> ${unit}</small>` : ''}</b></div>`;
    const box = hud.openSheet(`
      <header class="pl-hero ${tone}">
        <span class="pl-k">Hål ${round.current}${H.name ? ` · ${H.name}` : ''} · par ${par} · ${formatLabel(round)}</span>
        <h2>${card.picked ? 'Struket' : scoreName(card.strokes, par)}</h2>
        <p>${card.picked ? 'Bollen togs upp' : `<b>${card.strokes}</b> slag · <b>${card.putts}</b> ${card.putts === 1 ? 'putt' : 'puttar'}`}${card.penalties ? ` · ${card.penalties} pliktslag` : ''}${points != null ? ` · <b>${points}</b> poäng` : ''}</p>
      </header>
      <section>
        <div class="pl-tiles">${tile('Totalt', toPar, `${totals.strokes} slag`)}${stats.points != null ? tile('Poäng', stats.points) : ''}
          ${stats.fairwaysTried ? tile('Fairway', `${stats.fairways}/${stats.fairwaysTried}`, `${Math.round(100 * stats.fairways / stats.fairwaysTried)}%`) : ''}
          ${stats.greensTried ? tile('GIR', `${stats.greens}/${stats.greensTried}`, `${Math.round(100 * stats.greens / stats.greensTried)}%`) : ''}
          ${stats.scramblingTried ? tile('Scrambling', `${stats.scrambling}/${stats.scramblingTried}`) : ''}
          ${stats.greensTried ? tile('Puttar', stats.putts) : ''}
          ${stats.longestDrive >= 80 ? tile('Längsta drive', `${Math.round(stats.longestDrive)} m`) : ''}
          ${stats.bestApproach ? tile('Bästa inspel', stats.bestApproach.holed ? 'I hål!' : `${metres(stats.bestApproach.toPin)} m`, `Hål ${stats.bestApproach.hole}`) : ''}</div>
        ${scorecardHtml(round, h.holes, n => pointsOn(round, h.holes, n))}
        ${hud.scorecardResult()}
        ${shotLogHtml()}
      </section>
      <div class="pl-actions">${next ? `<button class="pl-btn pl-primary" data-next type="button">Nästa hål · ${next}</button>` : ''}
      ${last && card.holed ? `<button class="pl-btn pl-ghost" data-replay-last type="button">Se sista slaget igen</button>` : ''}
      ${bestShotReplay && !next && bestShotReplay.hole === round.current ? `<button class="pl-btn pl-ghost" data-replay-best type="button">Se rundans bästa slag</button>` : ''}
      ${next ? '<button class="pl-btn pl-ghost" data-leave type="button">Spara och lämna</button>' : ''}
      ${shareButtonHtml()}
      <button class="pl-btn ${next ? 'pl-ghost' : 'pl-primary'}" data-end type="button">Avsluta rundan</button>
      <p class="pl-save-error" role="alert" data-save-error></p></div>`);
    box.querySelector('[data-next]')?.addEventListener('click', () => { hud.closeSheet(); startHole(next); });
    box.querySelector('[data-replay-last]')?.addEventListener('click', () => {
      hud.closeSheet();
      startReplay(() => { ballMesh.visible = false; state = 'holed'; holeSheet(); });
    });
    box.querySelector('[data-replay-best]')?.addEventListener('click', () => {
      hud.closeSheet();
      startReplay(() => { ballMesh.visible = false; state = 'holed'; holeSheet(); }, bestShotReplay.snapshot);
    });
    wireRoundActions(box);
    (box.querySelector('[data-next]') || box.querySelector('[data-end]')).focus();
  }
  function explainSaveError(box, reason) {
    const message = reason === 'conflict' ? 'Rundan har ändrats i en annan flik. Dina ändringar här kunde inte sparas.'
      : reason === 'account' ? 'Kontot har bytts. Öppna Simulator från rätt konto för att fortsätta.'
      : 'Rundan kunde inte sparas. Kontrollera webbläsarens lagring och försök igen.';
    const status = box.querySelector('[data-save-error]');
    status.textContent = message;
    if (reason === 'conflict' || reason === 'account') {
      const latest = reason === 'conflict' && readPlayCheckpoint(getPlayStorage(), round.slug, h.holes.length);
      const action = document.createElement('button');
      action.type = 'button'; action.className = 'pl-btn pl-ghost';
      action.textContent = latest ? 'Öppna senast sparade rundan' : 'Till banans inställningar';
      action.onclick = () => {
        if (!latest) { leaveToSetup(); return; }
        const url = new URL(location.href);
        url.searchParams.set('sim', 'fortsatt');
        leaving = true;
        afterPlayerPanels(() => location.replace(url.href));
      };
      status.append(document.createElement('br'), action);
    }
  }
  let siblingLayouts = [];
  fetch(`${import.meta.env.BASE_URL}courses/index.json`).then(r => r.ok ? r.json() : null).then(data => {
    const list = Array.isArray(data) ? data : data?.courses;
    if (Array.isArray(list)) siblingLayouts = clubLayouts(list, round.slug).filter(c => c.slug !== round.slug);
  }).catch(() => {});

  function leaveToSetup(target = 'club') {
    leaving = true;
    const url = target === 'lobby' ? hubUrl() : hubUrl(`klubb/${encodeURIComponent(clubIdFor(round.slug))}?bana=${encodeURIComponent(round.slug)}&lage=spela`);
    afterPlayerPanels(() => location.replace(url));
  }
  /* The other two modes open on this hole and tee once the game is saved, and the
     checkpoint brings the golfer back to the same ball (docs/ui-redesign-2026-11-25.md). */
  function leaveToMode(mode) {
    leaving = true;
    if (typeof mode === 'object' && mode?.hub) {
      afterPlayerPanels(() => location.assign(hubUrl(mode.hub)));
      return;
    }
    if (typeof mode === 'object' && mode?.sibling) {
      afterPlayerPanels(() => location.assign(`${import.meta.env.BASE_URL}${playUrl(mode.sibling)}`));
      return;
    }
    const place = { hole: round.current, tee: Number.isInteger(round.tee) ? round.tee + 1 : undefined };
    afterPlayerPanels(() => location.assign(`${import.meta.env.BASE_URL}${mode === 'map' ? mapUrl(round.slug, { ...place, preview: true }) : detailedUrl(round.slug, place)}`));
  }
  async function saveAndExit(box, finish, mode = null) {
    if (leaving || savingExit || practice) return;
    clearTimeout(inputSave);
    savingExit = true;
    box.inert = true;
    const next = state === 'holed' ? { phase: 'holed', ball: [ball.x, ball.z], plugged: nextPlugged } : position();
    const result = await (finish ? persistence.finish(round, next) : persistence.save(round, next));
    savingExit = false;
    box.inert = false;
    if ((result === 'saved' || result === 'finished') && !detached) {
      if (mode === 'lobby') leaveToSetup('lobby');
      else if (mode) leaveToMode(mode);
      else leaveToSetup('club');
    } else {
      if (!hud.sheetOpen) openMenu();
      box = hud.sheet.querySelector('.pl-sheet-box');
      explainSaveError(box, detached ? 'account' : result);
      box.querySelector('[data-save-error] button, [data-confirm-end], [data-leave]')?.focus();
    }
  }
  /** Every stroke so far, hole by hole, folded away under the card. */
  function shotLogHtml() {
    if (practice || ntp) return '';
    const holes = playShotBreakdown(round, bag);
    if (!holes.length) return '';
    const shotRow = sh => {
      const after = sh.finish ? ` → ${escapeHtml(sh.finish.toLowerCase())}` : '';
      const left = sh.toPin != null && !sh.putt && sh.finish && !['Vatten', 'Out of bounds'].includes(sh.finish) ? ` · ${metres(sh.toPin)} m kvar` : '';
      const penalty = sh.penalty ? ` <em>+${sh.penalty} plikt</em>` : '';
      return `<li><span>${sh.stroke}</span><span><b>${escapeHtml(sh.club)}</b> från ${escapeHtml(sh.from.toLowerCase())}${after}${left}${penalty}</span><span>${sh.distance != null ? `${metres(sh.distance)} m` : ''}</span></li>`;
    };
    return `<details class="pl-shotlog"><summary>Slag för slag</summary>${holes.map(hl => `<h4>Hål ${hl.n}${hl.par != null ? ` · par ${hl.par}` : ''} · ${hl.picked ? 'struket' : `${hl.strokes} slag`}</h4><ol>${hl.shots.map(shotRow).join('')}</ol>`).join('')}</details>`;
  }
  /** The round as a picture to send (shell/round-card.mjs), once a hole is finished. Never
      written to the map's records: the record is made for the picture alone. */
  const shareButtonHtml = () => (Object.values(round.holes).some(card => card.holed || card.picked)
    ? '<button class="pl-btn pl-ghost" data-share-round type="button">Dela rundan</button>' : '');
  function wireShare(box) {
    const button = box.querySelector('[data-share-round]');
    if (!button) return;
    button.addEventListener('click', async () => {
      const label = button.textContent;
      button.disabled = true;
      const record = playRoundToCardRecord(round, h.holes, h.courseName);
      const totals = roundTotals(round);
      const toPar = totals.toPar === 0 ? '±0' : totals.toPar > 0 ? `+${totals.toPar}` : `−${-totals.toPar}`;
      const text = `${h.courseName}: ${totals.strokes} slag (${toPar}) i Banvys simulator`;
      let done = 'failed';
      try {
        const { shareRoundCard } = await import('../shell/round-card.mjs');
        done = await shareRoundCard(record, { poster: `${import.meta.env.BASE_URL}courses/${round.slug}/hero-1.webp`, text, courseName: h.courseName });
      } catch { /* said below */ }
      button.disabled = false;
      button.textContent = { shared: 'Delad ✓', saved: 'Bilden sparad ✓', failed: 'Kunde inte delas' }[done] || label;
    });
  }
  function wireRoundActions(box) {
    wireShare(box);
    const standalone = (practice && directPractice && !saved) || (ntp && ntp.fromStandalone);
    box.querySelector('[data-leave]')?.addEventListener('click', () => saveAndExit(box, false));
    box.querySelector('[data-leave-lobby]')?.addEventListener('click', () => {
      if (standalone) leaveToSetup('lobby');
      else saveAndExit(box, false, 'lobby');
    });
    for (const button of box.querySelectorAll('[data-open-hub]')) {
      button.addEventListener('click', () => {
        if (standalone) leaveToMode({ hub: button.dataset.openHub });
        else saveAndExit(box, false, { hub: button.dataset.openHub });
      });
    }
    for (const button of box.querySelectorAll('[data-switch-mode]')) button.addEventListener('click', () => saveAndExit(box, false, button.dataset.switchMode));
    for (const button of box.querySelectorAll('[data-switch-sibling]')) button.addEventListener('click', () => saveAndExit(box, false, { sibling: button.dataset.switchSibling }));
    box.querySelector('[data-end]')?.addEventListener('click', () => {
      if (!leaving && !practice) panels.open({ name: 'end' });
    });
  }
  function showEndConfirmation() {
    const confirm = hud.openSheet(`<header class="pl-hero"><span class="pl-k">Simulator · hål ${round.current}</span>
        <h2>Avsluta rundan?</h2><p>Ditt resultat sparas. Efteråt kan du inte fortsätta spela den här rundan.</p></header>
        <div class="pl-actions"><button type="button" class="pl-btn pl-primary" data-cancel-end>Tillbaka</button>
        <button type="button" class="pl-btn pl-ghost" data-confirm-end>Avsluta rundan</button>
        <p class="pl-save-error" role="alert" data-save-error></p></div>`);
    const cancel = confirm.querySelector('[data-cancel-end]');
    cancel.addEventListener('click', () => panels.back());
    confirm.querySelector('[data-confirm-end]').addEventListener('click', () => saveAndExit(confirm, true));
    cancel.focus();
  }
  function backFromSheet() {
    if (panels.current && !savingExit) panels.back();
  }
  const practiceExitLabel = () => directPractice && !saved ? 'Avsluta träningen' : 'Till rundan';
  function startPractice() {
    if (state !== 'address' || practice) return;
    panels.close();
    if (!initializingPractice) checkpoint();
    practice = { origin: position(), last, difficulty: settings.difficulty, count: 0, attempt: null, hits: [] };
    last = null;
    dropMode = false; holeMap.setDropMode(false);
    hud.replay(false); hud.stats(null); hud.practiceLab(null); hud.practice(0, practiceExitLabel());
    syncQuickBar();
    hud.banner('Träning från detta läge', 'Bollen återställs efter varje försök · använd Släpp boll för valfri punkt.', '', 3200);
  }
  function endPractice() {
    if (!practice || state !== 'address') return;
    dropMode = false; holeMap.setDropMode(false);
    if (directPractice && !saved) {
      leaveToSetup('club');
      return;
    }
    if (directPractice) {
      // Consume the practice intent on both the menu and the game entry it
      // returns to, so refresh or Forward continues from the saved ball.
      continueOnReload();
      if (history.state?.[PLAY_MENU_KEY]?.path?.length) {
        addEventListener('popstate', continueOnReload, { once: true, signal: abort.signal });
      }
    }
    panels.close();
    const origin = practice.origin;
    last = practice.last;
    settings.difficulty = practice.difficulty;
    practice = null;
    hud.practice(null); hud.practiceLab(null); hud.stats(null); hud.hideBanner();
    if (directPractice && saved?.position.phase === 'holed') startHole(round.current, saved.position);
    else {
      setBall(...origin.ball);
      address(true, origin);
      if (last) showStats();
      checkpoint();
    }
    directPractice = false;
  }

  /* -- Nearest-to-Pin (Närmast hål) quick challenge ------------------------- */
  function startNtp() {
    if (state !== 'address' && !initializingPractice) return;
    panels.close();
    const par3s = h.holes.filter(x => x.par === 3).map(x => x.n);
    const holesList = par3s.length ? par3s : h.holes.slice(0, Math.min(3, h.holes.length)).map(x => x.n);
    const record = readNtpBest(getPlayStorage(), slug);
    ntp = {
      holes: holesList, holeIdx: 0, attemptsPerHole: 3, attempt: 0,
      results: [], record, fromStandalone: startChallenge && !saved,
      originHole: round.current, originPos: position(),
    };
    hud.practice(0, ntp.fromStandalone ? 'Avsluta utmaningen' : 'Till rundan');
    updateNtpBar();
    startHole(holesList[0]);
    hud.banner('Närmast hål', `${holesList.length} par 3-hål · 3 försök per hål`, 'good', 2800);
  }
  function updateNtpBar() {
    if (!ntp) { hud.ntp(''); return; }
    const holeNo = ntp.holes[ntp.holeIdx];
    const valid = ntp.results.filter(r => Number.isFinite(r.dist));
    const best = valid.length ? Math.min(...valid.map(r => r.dist)) : null;
    const rec = ntp.record?.bestDist;
    const fmt = d => (d < 1 ? `${Math.round(d * 100)} cm` : `${metres(d)} m`);
    hud.ntp(`<span>Närmast hål · Hål <b>${holeNo}</b> (${ntp.attempt + 1}/${ntp.attemptsPerHole})</span>`
      + (best != null ? `<span>Bäst: <b>${fmt(best)}</b></span>` : '')
      + (rec != null ? `<span>Banrekord: <b>${fmt(rec)}</b></span>` : ''));
  }
  function settleNtp(restXZ) {
    const holeNo = ntp.holes[ntp.holeIdx];
    const dist = shot.outcome === 'holed' ? 0
      : (shot.outcome === 'water' || shot.outcome === 'out') ? Infinity
      : Math.hypot(restXZ[0] - cup[0], restXZ[1] - cup[1]);
    ntp.results.push({ hole: holeNo, dist, outcome: shot.outcome });
    ntp.attempt++;
    const fmt = d => (d === 0 ? 'HOLE IN ONE!' : !Number.isFinite(d) ? (shot.outcome === 'water' ? 'Vatten' : 'OB') : d < 1 ? `${Math.round(d * 100)} cm` : `${metres(d)} m`);
    const label = fmt(dist);
    showStats(`Närmast hål · ${label}`);
    hud.banner(label, `Hål ${holeNo} · försök ${ntp.attempt}/${ntp.attemptsPerHole}`, dist <= 4 ? 'good' : !Number.isFinite(dist) ? 'bad' : '', 2400);
    if (dist === 0) audio.gallery('eagle');
    else if (dist <= 3.5) audio.gallery('approach');
    const doneHole = ntp.attempt >= ntp.attemptsPerHole;
    const doneAll = doneHole && ntp.holeIdx + 1 >= ntp.holes.length;
    pause(2.1, () => {
      if (doneAll) { ntp.finished = true; panels.open({ name: 'ntp-summary' }); return; }
      if (doneHole) {
        ntp.holeIdx++;
        ntp.attempt = 0;
        updateNtpBar();
        startHole(ntp.holes[ntp.holeIdx]);
      } else {
        updateNtpBar();
        const H = hole();
        const mark = H.tees.marks[Math.min(round.tee, H.tees.marks.length - 1)] || H.tees.marks[0];
        setBall(mark.c[0], mark.c[1]);
        tracer.reset();
        address(true);
      }
      hud.practice(ntp.results.length);
    });
  }
  function showNtpSummary() {
    const valid = ntp.results.filter(r => Number.isFinite(r.dist));
    const best = valid.length ? valid.reduce((a, b) => (a.dist <= b.dist ? a : b)) : null;
    const avg = valid.length ? valid.reduce((s, r) => s + r.dist, 0) / valid.length : null;
    const rec = best ? saveNtpBest(getPlayStorage(), slug, { bestDist: best.dist, avgDist: avg ?? best.dist, hole: best.hole, attempts: ntp.results.length }) : ntp.record;
    const fmt = d => (d == null ? '–' : d === 0 ? 'Hole in one!' : d < 1 ? `${Math.round(d * 100)} cm` : `${metres(d)} m`);
    const isNewRecord = best && (!ntp.record || best.dist < ntp.record.bestDist);
    const tile = (k, v) => `<div class="pl-tile"><span class="pl-k">${k}</span><b>${v}</b></div>`;
    const box = hud.openSheet(`
      <header class="pl-hero ${best && best.dist <= 4 ? 'good' : ''}">
        <span class="pl-k">Närmast hål · ${h.courseName}</span>
        <h2>${isNewRecord ? 'Nytt banrekord!' : best ? fmt(best.dist) : 'Utmaningen klar'}</h2>
        <p>${valid.length} av ${ntp.results.length} slag i spel${best ? ` · bästa slag på hål ${best.hole}` : ''}</p>
        <button type="button" class="pl-sheet-close" data-ntp-exit aria-label="Stäng">×</button>
      </header>
      <section>
        <div class="pl-tiles">
          ${tile('Bästa slag', fmt(best?.dist))}
          ${tile('Snittavstånd', fmt(avg))}
          ${tile('Banrekord', fmt(rec?.bestDist))}
        </div>
      </section>
      <div class="pl-actions">
        <button type="button" class="pl-btn pl-primary" data-ntp-again>Spela igen</button>
        <button type="button" class="pl-btn pl-ghost" data-ntp-exit>${ntp.fromStandalone ? 'Till klubbsidan' : 'Tillbaka till rundan'}</button>
      </div>`);
    box.querySelector('[data-ntp-again]')?.addEventListener('click', () => {
      if (ntp) ntp.finished = false;
      panels.close();
      startNtp();
    });
    for (const exitBtn of box.querySelectorAll('[data-ntp-exit]')) {
      exitBtn.addEventListener('click', () => {
        if (ntp) ntp.finished = false;
        panels.close();
        endNtp();
      });
    }
    box.querySelector('[data-ntp-again]')?.focus();
  }
  function endNtp() {
    if (!ntp) return;
    const standalone = ntp.fromStandalone;
    const backHole = ntp.originHole, backPos = ntp.originPos;
    ntp = null;
    hud.ntp('');
    hud.practice(null);
    if (standalone) { leaveToSetup('club'); return; }
    startHole(backHole, backPos);
  }
  function continueOnReload() {
    const url = new URL(location.href);
    url.searchParams.set('sim', 'fortsatt');
    history.replaceState(history.state, '', url);
  }
  function startHole(n, savedPosition = null) {
    round.current = n;
    mood.startHole();
    holeCard(round, n);
    if (h.hole() !== n) h.goHole(n, false, true);
    syncPlayerEntry(slug);
    h.releaseCamera(); h.quietCourse?.();
    const H = hole();
    const marks = H.tees.marks;
    const mark = marks[Math.min(round.tee, marks.length - 1)] || marks[0];
    cup = world.cupOf(n);
    setBall(mark.c[0], mark.c[1]);
    strokeFrom = mark.c.slice();
    teeSpot = mark.c.slice();
    last = null; nextPlugged = false; hud.stats(null); hud.toggleGuide(false);
    hud.telemetry(null); hud.apexTag(null); hud.targetTag(null); hud.heartbeat(false); hud.spinPad(false);
    if (practice) { practice.hits = []; hud.practiceLab(null); }
    fx.clearMarks();
    tracer.reset(); flightMarks = [];
    audio.wind(Math.hypot(...wind()));
    holeMap.setHole({ line: H.line || [mark.c, [cup[0], cup[1]]], boundaries: world.boundaries });
    if (savedPosition) setBall(...savedPosition.ball);
    address(true, savedPosition);
    fillGuide();
    if (savedPosition?.phase === 'holed') {
      state = 'holed'; ballMesh.visible = false; pad.setEnabled(false); hideAids(); holeSheet();
      return;
    }
    if (!ntp) checkpoint();
    if (initializingPractice || ntp) return;
    if (savedPosition) {
      hud.banner('Rundan fortsätter', `Hål ${n} · slag ${holeCard(round, n).strokes + 1}`, '', 2200);
      return;
    }
    if (settings.flyover && !still && !seenFlyovers.has(n)) startFlyover(n);
    else hud.banner(`Hål ${n}`, `Par ${H.par}${H.name ? ` · ${H.name}` : ''}`, '', 2200);
  }

  /* -- the menu ------------------------------------------------------------- */
  const menuButton = hud.root.querySelector('[data-menu]');
  menuButton.setAttribute('aria-haspopup', 'dialog');
  const panels = createPanelHistory({ history, key: PLAY_MENU_KEY, course: slug, render(path, previous) {
    const panel = path.at(-1);
    if (panel?.name === 'end') showEndConfirmation();
    else if (panel?.name === 'ntp-summary') {
      if (!ntp) { panels.back(); return; }
      showNtpSummary();
    } else if (panel?.name === 'result') {
      if (!hud.openResult()) { panels.back(); return; }
    } else if (panel?.name === 'menu') {
      menuTab = panel.tab;
      showMenu();
    } else if (state === 'holed') holeSheet();
    else {
      hud.closeSheet();
      if (previous.at(-1)?.name === 'ntp-summary' && ntp?.finished) {
        ntp.finished = false;
        endNtp();
      }
    }
    if (previous.at(-1)?.name === 'end' && panel?.name !== 'end') hud.sheet.querySelector('[data-end]')?.focus();
    menuButton.setAttribute('aria-expanded', String(path.some(layer => layer.name === 'menu')));
  } });
  function openMenu(nextTab = null) {
    if (nextTab) menuTab = nextTab;
    if (!panels.current) panels.open({ name: 'menu', tab: menuTab });
  }
  function showMenu() {
    hud.toggleSetup(false);
    const seg = (key, label, options, current) => `<div class="pl-seg" role="group" aria-label="${label}" data-seg="${key}">${Object.entries(options).map(([id, o]) =>
      `<button type="button" data-v="${id}" aria-pressed="${id === current}">${o.label || o}</button>`).join('')}</div>`;
    const tab = menuTab;
    const holeCards = h.holes.map(H => {
      const card = round.holes[H.n];
      const badge = card?.holed ? `${card.strokes}` : card?.picked ? '–' : '';
      return `<button type="button" class="pl-hole-card${H.n === round.current ? ' current' : ''}" data-jump-hole="${H.n}" ${state === 'address' ? '' : 'disabled'}>
        <b>${H.n}</b><small>Par ${H.par} · ${holeLength(H)} m</small>${badge ? `<em>${badge} slag</em>` : ''}</button>`;
    }).join('');
    const palButtons = PLAY_PALETTES.map(p =>
      `<button type="button" class="pl-pal-btn" data-palette="${p.id}" aria-pressed="${p.id === settings.palette}"><i style="background:${p.swatch}"></i>${p.label}</button>`).join('');
    const box = hud.openSheet(`
      <header class="pl-hero"><span class="pl-k">Simulator · hål ${round.current} · ${formatLabel(round)}</span><h2>${h.courseName}</h2><button type="button" class="pl-sheet-close" data-sheet-close aria-label="Stäng meny">×</button></header>
      <div class="pl-tabs" role="tablist" aria-label="Menyns delar">
        <button type="button" role="tab" id="pl-tab-game" aria-controls="pl-panel-game" tabindex="${tab === 'game' ? '0' : '-1'}" data-tab="game" aria-selected="${tab === 'game'}">Spelet</button>
        <button type="button" role="tab" id="pl-tab-holes" aria-controls="pl-panel-holes" tabindex="${tab === 'holes' ? '0' : '-1'}" data-tab="holes" aria-selected="${tab === 'holes'}">Hål</button>
        <button type="button" role="tab" id="pl-tab-light" aria-controls="pl-panel-light" tabindex="${tab === 'light' ? '0' : '-1'}" data-tab="light" aria-selected="${tab === 'light'}">Ljus</button>
        <button type="button" role="tab" id="pl-tab-card" aria-controls="pl-panel-card" tabindex="${tab === 'card' ? '0' : '-1'}" data-tab="card" aria-selected="${tab === 'card'}">Scorekort</button>
      </div>
      <section class="pl-menu" id="pl-panel-holes" role="tabpanel" aria-labelledby="pl-tab-holes" data-panel="holes" ${tab === 'holes' ? '' : 'hidden'}>
        <p class="pl-note">Hoppa direkt till valfritt hål, starta om nuvarande hål eller utmana dig själv i Närmast hål.</p>
        <div class="pl-hole-grid">${holeCards}</div>
        <div class="pl-row"><span>Nuvarande hål</span><button type="button" class="pl-btn pl-ghost" data-restart-hole ${state === 'address' && !ntp ? '' : 'disabled'}>Starta om hål ${round.current}</button></div>
        <div class="pl-row"><span>Utmaning</span><button type="button" class="pl-btn pl-ghost" data-start-ntp ${state === 'address' ? '' : 'disabled'}>${ntp ? 'Avsluta Närmast hål' : 'Närmast hål (Par 3)'}</button></div>
      </section>
      <section class="pl-menu" id="pl-panel-light" role="tabpanel" aria-labelledby="pl-tab-light" data-panel="light" ${tab === 'light' ? '' : 'hidden'}>
        <div class="pl-lights" role="group" aria-label="Ljus">${[['nu', NOW_SKY], ...LIGHTS.map(l => [l.preset, `linear-gradient(180deg, ${l.sky[0]} 0%, ${l.sky[1]} 64%, ${l.sky[2]} 100%)`])].map(([id, sky]) =>
          `<button class="pl-light" type="button" data-light="${id}" aria-pressed="${id === lightNow().choice}" title="${id === 'nu' ? 'Solen och vädret just nu' : LIGHT_LABEL[id]}"><i style="background:${sky}"></i>${LIGHT_LABEL[id]}</button>`).join('')}</div>
        <p class="pl-note" data-cond-note>${conditions.note}</p>
      </section>
      <section class="pl-menu" id="pl-panel-game" role="tabpanel" aria-labelledby="pl-tab-game" data-panel="game" ${tab === 'game' ? '' : 'hidden'}>
        <div class="pl-row"><span>Svårighet</span>${seg('difficulty', 'Svårighet', DIFFICULTY, settings.difficulty)}</div>
        <div class="pl-row"><span>Sving</span>${seg('method', 'Sving', SWING_METHODS, settings.method)}</div>
        <div class="pl-row"><span>Greenhastighet</span>${seg('greenSpeed', 'Greenhastighet', GREEN_SPEEDS, settings.greenSpeed)}</div>
        <div class="pl-row"><span>Gimme-cirkel</span>${seg('gimme', 'Gimme-cirkel', GIMME_RANGES, settings.gimme)}</div>
        <div class="pl-row"><span>Klädpalett</span><div class="pl-pal-row" role="group" aria-label="Klädpalett">${palButtons}</div></div>
        <div class="pl-row"><span>Spelhand</span>${seg('handed', 'Spelhand', HANDED_OPTS, settings.handed)}</div>
        <div class="pl-row"><span>Mulligan</span>${seg('mulligans', 'Mulligan', ON_OFF, round.mulligans ? 'on' : 'off')}</div>
        <div class="pl-row"><span>Spelhandicap</span><div class="pl-stepper" role="group" aria-label="Spelhandicap">
          <button type="button" data-hcp="-1" ${practice ? 'disabled' : ''} aria-label="Sänk spelhandicap">−</button><output data-hcp-value>${round.handicap ?? 'Ingen'}</output>
          <button type="button" data-hcp="1" ${practice ? 'disabled' : ''} aria-label="Höj spelhandicap">+</button></div></div>
        <div class="pl-row"><span>Ljud</span>${seg('sound', 'Ljud', ON_OFF, settings.sound ? 'on' : 'off')}</div>
        <div class="pl-row"><span>Tour-publik</span>${seg('gallery', 'Tour-publik', ON_OFF, settings.gallery ? 'on' : 'off')}</div>
        <div class="pl-row"><span>Hålöverflygning</span>${seg('flyover', 'Hålöverflygning', ON_OFF, settings.flyover ? 'on' : 'off')}</div>
        <div class="pl-row"><span>Träning</span><button type="button" class="pl-btn pl-ghost" data-practice ${state === 'address' && !ntp ? '' : 'disabled'}>${practice ? practiceExitLabel() : 'Öva slag här'}</button></div>
        <div class="pl-row"><span>Ren vy</span><button class="pl-btn pl-ghost" type="button" data-clean>Dölj panelerna (H)</button></div>
        <div class="pl-row"><span>Visa hålet i</span><div class="pl-switch">
          <button class="pl-btn pl-ghost" type="button" data-switch-mode="detailed" ${practice || ntp || state !== 'address' ? 'disabled' : ''}>Detaljerad 3D</button>
          <button class="pl-btn pl-ghost" type="button" data-switch-mode="map" ${practice || ntp || state !== 'address' ? 'disabled' : ''}>Lätt 3D</button></div></div>
        ${siblingLayouts.length ? `<div class="pl-row"><span>Byt bana på klubben</span><div class="pl-switch">${siblingLayouts.map(other =>
          `<button class="pl-btn pl-ghost" type="button" data-switch-sibling="${other.slug}" ${practice || ntp || state !== 'address' ? 'disabled' : ''}>${layoutLabel(other)}</button>`).join('')}</div></div>` : ''}
        <div class="pl-row"><span>Klubblobby</span><button class="pl-btn pl-ghost" type="button" data-leave-lobby ${(practice && (!directPractice || saved)) || (ntp && !ntp.fromStandalone) || state !== 'address' ? 'disabled' : ''}>Alla klubbar</button></div>
        <div class="pl-row"><span>Appen</span><div class="pl-switch">
          <button class="pl-btn pl-ghost" type="button" data-open-hub="statistik" ${(practice && (!directPractice || saved)) || (ntp && !ntp.fromStandalone) || state !== 'address' ? 'disabled' : ''}>Statistik</button>
          <button class="pl-btn pl-ghost" type="button" data-open-hub="vanner" ${(practice && (!directPractice || saved)) || (ntp && !ntp.fromStandalone) || state !== 'address' ? 'disabled' : ''}>Vänner</button>
          <button class="pl-btn pl-ghost" type="button" data-open-hub="installningar" ${(practice && (!directPractice || saved)) || (ntp && !ntp.fromStandalone) || state !== 'address' ? 'disabled' : ''}>Inställningar</button></div></div>
      </section>
      <section class="pl-menu" id="pl-panel-card" role="tabpanel" aria-labelledby="pl-tab-card" data-panel="card" ${tab === 'card' ? '' : 'hidden'}>
        ${scorecardHtml(round, h.holes, n => pointsOn(round, h.holes, n))}
        ${shotLogHtml()}
        ${practice || ntp ? '' : shareButtonHtml()}
      </section>
      <div class="pl-actions"><button class="pl-btn pl-primary" data-resume type="button">${practice ? 'Fortsätt träna' : ntp ? 'Fortsätt utmaningen' : 'Fortsätt spela'}</button>
      ${practice || ntp
        ? `<button class="pl-btn pl-ghost" data-exit-submode type="button" ${state !== 'address' ? 'disabled' : ''}>${practice ? practiceExitLabel() : (ntp.fromStandalone ? 'Avsluta utmaningen' : 'Tillbaka till rundan')}</button>`
        : `<button class="pl-btn pl-ghost" data-leave type="button" ${state !== 'address' ? 'disabled' : ''}>Spara och lämna</button>
      <button class="pl-btn pl-ghost" data-end type="button" ${state !== 'address' ? 'disabled' : ''}>Avsluta rundan</button>`}
      <p class="pl-save-error" role="alert" data-save-error></p></div>`);
    for (const group of box.querySelectorAll('[data-seg]')) {
      group.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        const key = group.dataset.seg, value = b.dataset.v;
        if (key === 'mulligans') {
          round.mulligans = value === 'on';
          for (const x of group.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
          if (!practice && !ntp && state === 'address') checkpoint();
          syncQuickBar();
          return;
        }
        if (key === 'sound' || key === 'flyover' || key === 'gallery') settings[key] = value === 'on';
        else settings[key] = value;
        saveSettings(settings);
        for (const x of group.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
        if (key === 'method') pad.setMethod(value);
        if (key === 'sound') { audio.setEnabled(settings.sound); audio.wind(Math.hypot(...wind())); }
        if (key === 'gallery') audio.setGallery(settings.gallery);
        if (key === 'greenSpeed') { refreshConditions(); if (state === 'address') { plan(); showHud(); preview(); } }
        if (key === 'handed' && state === 'address') reAddress();
        if (!practice && !ntp) { round.difficulty = settings.difficulty; if (state === 'address') checkpoint(); }
        if (state === 'address') { plan(); preview(); }
      });
    }
    for (const b of box.querySelectorAll('[data-palette]')) b.addEventListener('click', () => {
      settings.palette = b.dataset.palette;
      saveSettings(settings);
      applyGolferPalette(golfer, settings.palette);
      for (const x of box.querySelectorAll('[data-palette]')) x.setAttribute('aria-pressed', String(x === b));
      audio.ui('tick');
    });
    for (const b of box.querySelectorAll('[data-jump-hole]')) b.addEventListener('click', () => {
      const targetHole = Number(b.dataset.jumpHole);
      if (state !== 'address') return;
      panels.close();
      if (ntp) { ntp = null; hud.ntp(''); hud.practice(null); }
      if (practice) {
        startHole(targetHole);
        practice.origin = position();
        practice.attempt = position();
        practice.hits = [];
        hud.practiceLab(null);
      } else {
        selectRoundHole(round, targetHole, h.holes.length);
        startHole(targetHole);
      }
    });
    box.querySelector('[data-restart-hole]')?.addEventListener('click', () => {
      if (state !== 'address' || ntp) return;
      panels.close();
      if (!practice) resetHoleCard(round, round.current);
      startHole(round.current);
      if (practice) { practice.origin = position(); practice.attempt = position(); }
    });
    box.querySelector('[data-start-ntp]')?.addEventListener('click', () => {
      if (ntp) { panels.close(); endNtp(); }
      else startNtp();
    });
    for (const t of box.querySelectorAll('[data-tab]')) t.addEventListener('click', () => {
      menuTab = t.dataset.tab;
      panels.update({ tab: menuTab });
      for (const x of box.querySelectorAll('[data-tab]')) {
        x.setAttribute('aria-selected', String(x === t));
        x.tabIndex = x === t ? 0 : -1;
      }
      for (const panel of box.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== menuTab;
    });
    for (const b of box.querySelectorAll('[data-light]')) b.addEventListener('click', () => {
      for (const x of box.querySelectorAll('[data-light]')) x.setAttribute('aria-pressed', String(x === b));
      chooseLight(b.dataset.light);
      setTimeout(() => { const note = box.querySelector('[data-cond-note]'); if (note) note.textContent = conditions.note; }, 120);
    });
    for (const b of box.querySelectorAll('[data-hcp]')) b.addEventListener('click', () => {
      const next = Math.max(-10, Math.min(54, (round.handicap ?? 18) + Number(b.dataset.hcp)));
      if (practice) return;
      round.handicap = next;
      if (state === 'address') checkpoint();
      box.querySelector('[data-hcp-value]').textContent = String(next);
      showHud(); fillGuide();
    });
    box.querySelector('[data-practice]').addEventListener('click', () => practice ? endPractice() : startPractice());
    box.querySelector('[data-exit-submode]')?.addEventListener('click', () => {
      if (practice) endPractice();
      else if (ntp) { panels.close(); endNtp(); }
    });
    box.querySelector('[data-clean]').addEventListener('click', () => { panels.close(); setClean(true); });
    box.querySelector('[data-resume]').addEventListener('click', () => panels.close());
    box.querySelector('[data-sheet-close]')?.addEventListener('click', () => panels.close());
    wireRoundActions(box);
    const focus = tab === 'game' ? '[data-resume]' : '[data-tab][aria-selected="true"]';
    box.querySelector(focus).focus({ preventScroll: true });
    box.scrollTop = 0;
  }

  /* -- input: keys first in line, a drag on the course to aim, a controller -- */
  hud.sheet.addEventListener('click', e => { if (e.target === hud.sheet) backFromSheet(); }, { signal: abort.signal });
  const wake = () => audio.unlock();
  addEventListener('pointerdown', wake, { capture: true, signal: abort.signal });
  addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    // While a game is on the course's own shortcuts (holes, views, tools) stay out of it.
    e.stopImmediatePropagation();
    wake();
    const key = e.key, lower = key.length === 1 ? key.toLowerCase() : key;
    if (hud.sheetOpen) {
      hud.trapTab(e);
      if (key === 'Escape') { backFromSheet(); e.preventDefault(); }
      if (e.target.matches?.('[data-tab]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) {
        const tabs = [...hud.sheet.querySelectorAll('[data-tab]')];
        const i = tabs.indexOf(e.target) + (key === 'ArrowLeft' ? -1 : 1);
        const next = key === 'Home' ? tabs[0] : key === 'End' ? tabs.at(-1) : tabs[(i + tabs.length) % tabs.length];
        e.preventDefault(); next.click(); next.focus();
      }
      return;
    }
    if (state === 'flyover') { if (key === ' ' || key === 'Enter' || key === 'Escape') { e.preventDefault(); endFlyover(); } return; }
    if (state === 'replay') { if (key === ' ' || key === 'Enter' || key === 'Escape' || lower === 'r') { e.preventDefault(); endReplay(); } return; }
    if (clean) { if (key === 'Escape' || lower === 'h') { setClean(false); e.preventDefault(); } return; }
    if (e.repeat && (key === ' ' || key === 'Enter') && (e.target.closest?.('.pl-swing') || (state === 'address' && key === ' '))) { e.preventDefault(); return; }
    if (key === ' ' && (state === 'flight' || state === 'rest')) {
      e.preventDefault();
      if (state === 'flight') fast = fast > 1 ? 1 : 4;
      else waitFor = 0;
      return;
    }
    if ((key === ' ' || key === 'Enter') && e.target.closest?.('button,a')) return;
    if (key === 'Escape' && hud.clubGridOpen) { hud.closeClubGrid({ focus: true }); e.preventDefault(); return; }
    if (key === 'Escape' && hud.helpOpen) { hud.toggleHelp(false); e.preventDefault(); return; }
    if (key === 'Escape' && hud.setupOpen) { hud.toggleSetup(false); e.preventDefault(); return; }
    if (key === 'Escape' && hud.guideOpen) { hud.toggleGuide(false); e.preventDefault(); return; }
    if (key === 'Backspace' && targetDist != null) { clearTarget(); e.preventDefault(); return; }
    if (key === '?') { hud.toggleHelp(); e.preventDefault(); return; }
    if (state === 'flight' && settings.difficulty === 'latt') {
      if (key === 'ArrowUp') { nudgeFlightSpin('up'); e.preventDefault(); return; }
      if (key === 'ArrowDown') { nudgeFlightSpin('down'); e.preventDefault(); return; }
      if (key === 'ArrowLeft') { nudgeFlightSpin('left'); e.preventDefault(); return; }
      if (key === 'ArrowRight') { nudgeFlightSpin('right'); e.preventDefault(); return; }
    }
    if (state === 'flight' && lower === 'c') {
      flightCamMode = flightCamMode === 'broadcast' ? 'follow' : 'broadcast';
      audio.ui('tick');
      hud.flash(flightCamMode === 'follow' ? 'Flyktkamera: Följ boll' : 'Flyktkamera: Broadcast', '', 1300);
      e.preventDefault();
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') { turn((key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? .2 : 1)); e.preventDefault(); }
    else if (key === 'ArrowUp' || key === 'ArrowDown') {
      if (state === 'address' && putting()) adjustPuttDistance((key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? .25 : .75));
      else if (state === 'address' && view === 'mal') adjustTargetDistance((key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 1 : 5));
      else changeClub(key === 'ArrowUp' ? -1 : 1);
      e.preventDefault();
    }
    else if (key === ' ') {
      e.preventDefault();
      if (state === 'flight') fast = fast > 1 ? 1 : 4;
      else if (state === 'rest') { waitFor = 0; }
      else pad.key();
    } else if (lower === 'o') setOverview(view !== 'oversikt');
    else if (lower === 'f') toggleTargetZoom();
    else if (lower === 'y') toggleGreenGrid();
    else if (lower === 'v') startPracticeSwing();
    else if (lower === 'i') togglePin();
    else if (lower === 'u') takeMulligan();
    else if (lower === 'k') openMenu('holes');
    else if (lower === 't') cycleType();
    else if (lower === 'q') stepSetup('shape', -1);
    else if (lower === 'e') stepSetup('shape', 1);
    else if (lower === 'w') stepSetup('height', 1);
    else if (lower === 's') stepSetup('height', -1);
    else if (lower === 'z') stepSetup('spin', -1);
    else if (lower === 'x') stepSetup('spin', 1);
    else if (lower === 'r') startReplay();
    else if (lower === 'c') cycleView();
    else if (lower === 'g') setView(view === 'green' ? 'bakom' : 'green');
    else if (lower === 'b') hud.toggleGuide();
    else if (lower === 'l') cycleLight();
    else if (lower === 'm') {
      const toggle = hud.root.querySelector('[data-map-toggle]');
      if (toggle?.getClientRects().length) toggle.click();
      else { holeMap.setSmall(!holeMap.small); settings.bigMap = !holeMap.small; saveSettings(settings); }
    }
    else if (lower === 'p' && practice && state === 'address') { startHole(((round.current - 2 + h.holes.length) % h.holes.length) + 1); }
    else if (lower === 'n' && practice && state === 'address') { startHole((round.current % h.holes.length) + 1); }
    else if (lower === 'h') setClean(true);
    else if (key === 'Escape') openMenu();
  }, { capture: true, signal: abort.signal });
  const canvas = h.renderer.domElement;
  let aiming = null;
  canvas.addEventListener('pointerdown', e => {
    if (state === 'flyover') { endFlyover(); return; }
    if (state === 'replay') { endReplay(); return; }
    if (state === 'flight') { fast = fast > 1 ? 1 : 4; return; }
    if (state === 'rest') { waitFor = 0; return; }
    if (clean || state !== 'address' || view === 'fri') return;
    hud.toggleSetup(false);
    aiming = { id: e.pointerId, x: e.clientX, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false }; canvas.setPointerCapture(e.pointerId);
  }, { signal: abort.signal });
  canvas.addEventListener('pointermove', e => {
    if (!aiming || e.pointerId !== aiming.id) return;
    if (!aiming.moved && Math.hypot(e.clientX - aiming.x0, e.clientY - aiming.y0) < 6) return;
    aiming.moved = true;
    const dx = e.clientX - aiming.x; aiming.x = e.clientX;
    if (dx) turn(dx * (putting() ? .05 : .12));
  }, { signal: abort.signal });
  const stopAim = e => { if (aiming && e.pointerId === aiming.id) aiming = null; };
  canvas.addEventListener('pointerup', e => {
    // A tap (no drag) on the ground sets a target there — or drops the ball in practice drop mode.
    if (aiming && e.pointerId === aiming.id && !aiming.moved && performance.now() - aiming.t0 < 450 && state === 'address') {
      const hit = h.groundHit?.(e.clientX, e.clientY);
      if (hit && Number.isFinite(hit[0])) {
        if (practice && (dropMode || e.shiftKey)) dropBallAt(hit[0], hit[1]);
        else setTarget(hit[0], hit[1]);
      }
    }
    stopAim(e);
  }, { signal: abort.signal });
  canvas.addEventListener('pointercancel', stopAim, { signal: abort.signal });

  function moveFocus(d) {
    const buttons = [...hud.sheet.querySelectorAll('button:enabled,summary')].filter(b => b.getClientRects().length);
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement);
    buttons[(i + d + buttons.length) % buttons.length].focus();
  }
  function controllerInput(g, dt) {
    const p = g.pressed;
    if (p.size) wake();
    if (hud.sheetOpen) {
      if (p.has('a')) document.activeElement?.click?.();
      if (p.has('b')) backFromSheet();
      if (p.has('left') || p.has('up')) moveFocus(-1);
      if (p.has('right') || p.has('down')) moveFocus(1);
      return;
    }
    if (state === 'flyover') { if (p.has('a') || p.has('b')) endFlyover(); return; }
    if (state === 'replay') { if (p.has('a') || p.has('b') || p.has('back')) endReplay(); return; }
    if (state === 'flight') { if (p.has('a')) fast = fast > 1 ? 1 : 4; return; }
    if (state === 'rest') { if (p.has('a')) waitFor = 0; return; }
    if (state !== 'address') return;
    if (p.has('start')) { openMenu(); return; }
    if (p.has('b') && hud.setupOpen) hud.toggleSetup(false);
    if (p.has('b') && hud.guideOpen) hud.toggleGuide(false);
    if (p.has('b') && clean) { setClean(false); return; }
    if (p.has('b') && targetDist != null) clearTarget();
    if (g.lx) turn(g.lx * Math.abs(g.lx) * dt * (putting() ? 9 : 35));
    pad.stick(g.rx, g.ry);
    if (state !== 'address') return;            // the stick may have struck
    if (p.has('lb')) changeClub(-1);
    if (p.has('rb')) changeClub(1);
    if (p.has('x')) cycleType();
    if (p.has('y')) cycleView();
    if (p.has('ls')) hud.toggleGuide();
    if (p.has('rs')) holeMap.setSmall(!holeMap.small);
    if (p.has('left')) stepSetup('shape', -1);
    if (p.has('right')) stepSetup('shape', 1);
    if (p.has('up')) stepSetup('height', 1);
    if (p.has('down')) stepSetup('height', -1);
    if (p.has('lt')) stepSetup('spin', -1);
    if (p.has('rt')) stepSetup('spin', 1);
    if (p.has('a')) pad.key();
    if (p.has('back')) startReplay();
  }

  startHole(round.current, directPractice && saved?.position.phase === 'holed' ? null : saved?.position);
  if (startChallenge) { startNtp(); initializingPractice = false; }
  else if (directPractice) { startPractice(); initializingPractice = false; }
  if (intent === 'ny') continueOnReload();
  panels.restore(history.state);
  addEventListener('popstate', e => { if (!leaving) panels.restore(e.state); }, { signal: abort.signal });
  addEventListener('pageshow', event => {
    if (event.persisted) { leaving = false; panels.restore(history.state); }
  }, { signal: abort.signal });
  function preserveOnHide() {
    if (leaving || detached) return;
    if (!savingExit && state === 'address' && !round.endedAt) checkpoint();
    persistence.preservePending();
  }
  addEventListener('pagehide', preserveOnHide, { signal: abort.signal });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') preserveOnHide();
  }, { signal: abort.signal });

  const controller = {
    /** The free view hands the camera to the course's own orbit controls. */
    get ownsCamera() { return !(view === 'fri' && state === 'address'); },
    /** For harnesses: the ground the map records in (to build a recorded round). */
    get ground() { return h.ground; },
    update(dt) {
      clock += dt;
      const g = pads.poll();
      if (g.connected) controllerInput(g, dt);
      if (hud.sheetOpen) return;
      restoreLegs(golfer);
      restoreMoodLayer(golfer);
      if (backTween) {
        backTween.t += dt;
        const u = Math.min(1, backTween.t / backTween.dur);
        golfer.seek(topOf(backTween.clip) * backTween.f * (1 - (1 - u) * (1 - u)));
        if (u >= 1) { const { clip, f } = backTween; backTween = null; downswing(clip, f); }
      }
      golfer.update(dt);
      fitFeet(golfer.root, heightAt);
      applyMoodLayer(golfer, mood, dt, { wind: wind(), allowFace: !still, allowGlance: !still });
      pad.step(dt);
      greenRead.update(clock, still, h.camera);
      /* the slope legend follows the grid: drawn, hidden with the aids, cleared in a clean view */
      const legendKey = greenRead.visible && !clean
        ? `${greenRead.summary.count}|${greenRead.summary.meanSlope}|${greenRead.summary.maxSlope}` : '';
      if (legendKey !== slopeLegendKey) { slopeLegendKey = legendKey; hud.slopeLegend(legendKey ? greenRead.summary : null); }
      fx.update(dt);
      if (!holeMap.ready) holeMap.step(state === 'flyover' ? 6 : 2.5);
      // In the free view the orbit controls hold the camera; the trace still turns to it.
      if (view === 'fri' && state === 'address') tracer.update(h.renderer.domElement.clientHeight || innerHeight);
      if (state === 'flight' && shot) {
        const inHeartbeat = Boolean(heartbeatInfo && fast === 1 && flightT >= heartbeatInfo.start && flightT <= heartbeatInfo.end);
        const simDt = inHeartbeat ? dt * 0.34 : dt;
        const s = playback(simDt, shot);
        const landing = shot.landing ? new THREE.Vector3(shot.landing[0], shot.landing[1], shot.landing[2]) : new THREE.Vector3(shot.rest[0], shot.rest[1], shot.rest[2]);
        const startVec = new THREE.Vector3(strokeFrom[0], ball.y, strokeFrom[1]);
        const pinVec = new THREE.Vector3(cup[0], cup[2], cup[1]);
        hud.heartbeat(inHeartbeat);
        if (inHeartbeat) {
          cam.heartbeat(ballMesh.position, pinVec, startVec);
          if (clock - heartbeatPulseAt >= 0.85) { heartbeatPulseAt = clock; audio.heartbeat(); }
        } else {
          cam.flight(ballMesh.position, new THREE.Vector3(...s.v), {
            landing, start: startVec, progress: flightT / Math.max(.1, airTime),
            putt: putting(), trees: world.trees, mode: flightCamMode,
          });
        }
        // Live TrackMan telemetry pill + projected Apex tag + Lätt arcade spin pad
        const liveDist = Math.hypot(s.p[1] - strokeFrom[0], s.p[3] - strokeFrom[1]);
        const liveToPin = Math.hypot(s.p[1] - cup[0], s.p[3] - cup[1]);
        const liveHeight = Math.max(0, s.p[2] - heightAt(s.p[1], s.p[3]));
        hud.telemetry({
          dist: liveDist,
          height: s.p[4] === 'air' ? liveHeight : shot.apex,
          speedKmh: (last?.L?.speed ?? Math.hypot(...s.v)) * 3.6,
          spinRpm: last?.L?.spinRpm ?? 0,
          toPin: liveToPin,
        });
        hud.spinPad(settings.difficulty === 'latt' && !putting() && s.p[4] === 'air' && spinNudges < 3);
        if (!putting() && shot.apex >= 8 && shot.apexPos && flightT >= apexTime && flightT <= apexTime + 2.8) {
          _proj.set(shot.apexPos[0], shot.apexPos[1], shot.apexPos[2]).project(h.camera);
          if (_proj.z > -1 && _proj.z < 1) {
            hud.apexTag({
              x: (_proj.x * 0.5 + 0.5) * (h.renderer.domElement.clientWidth || innerWidth),
              y: (-_proj.y * 0.5 + 0.5) * (h.renderer.domElement.clientHeight || innerHeight),
              height: shot.apex,
            });
          } else hud.apexTag(null);
        } else hud.apexTag(null);
        if (s.done) settle();
      } else if (state === 'rest') {
        waitFor -= dt;
        if (waitFor <= 0 && after) { const then = after; after = null; then(); }
      } else if (state === 'replay' && replay) {
        if (replay.phase === 'address') {
          replay.wait -= dt;
          if (replay.wait <= 0) { replay.phase = 'swing'; swingFrom(swingClip(last.swing, last.setup?.type), clamp(last.power, .12, 1)); }
        } else if (replay.phase === 'flight') {
          const played = last.shot;
          const s = playback(dt, played);
          const first = played.path.find(p => p[4] !== 'air');
          const landing = played.landing ? new THREE.Vector3(played.landing[0], played.landing[1], played.landing[2]) : new THREE.Vector3(played.rest[0], played.rest[1], played.rest[2]);
          cam.replay(ballMesh.position, { start: new THREE.Vector3(last.from[0], last.fromY, last.from[1]), landing,
            progress: flightT / Math.max(.1, first ? first[0] : played.time), putt: last.putt, cup: new THREE.Vector3(last.cup[0], last.cup[2], last.cup[1]) });
          if (s.done) { replay.phase = 'hold'; replay.wait = 1.4; audio.roll(0); }
        } else if (replay.phase === 'hold') {
          replay.wait -= dt;
          if (replay.wait <= 0) endReplay();
        }
      } else if (state === 'flyover' && fly) {
        fly.t += dt;
        const pose = flyoverPose(fly.line, fly.pin, fly.t / fly.dur, heightAt);
        cam.frame(new THREE.Vector3(...pose.eye), new THREE.Vector3(...pose.look), 10);
        if (fly.t >= fly.dur + .5) endFlyover();
      }
      // A ball is a few millimetres of white: grow it with distance so it stays a dot,
      // with a soft halo in flight so the eye can follow it against the sky.
      const d = h.camera.position.distanceTo(ballMesh.position);
      ballMesh.scale.setScalar(Math.max(1, d * .085));
      updateContact?.(ballMesh);
      const flying = state === 'flight' || (state === 'replay' && replay?.phase === 'flight');
      halo.visible = flying && !(state === 'flight' ? putting() : last?.putt) && d > 6;
      if (halo.visible) { halo.position.copy(ballMesh.position); halo.scale.setScalar(d * .016); }
      if (!(view === 'fri' && state === 'address')) {
        cam.update(dt);
        tracer.update(h.renderer.domElement.clientHeight || innerHeight);
      }
      // Floating projected yardage/elevation badge above landing ring in Målvy or when fine-tuning putt pace.
      if (state === 'address' && !clean && marker.visible && (view === 'mal' || (putting() && puttAimDist != null))) {
        const mx = marker.position.x, my = marker.position.y + (putting() ? 0.35 : 1.1), mz = marker.position.z;
        _proj.set(mx, my, mz).project(h.camera);
        if (_proj.z > -1 && _proj.z < 1) {
          const dist = Math.hypot(mx - ball.x, mz - ball.z);
          const dh = heightAt(mx, mz) - (ball.y - BALL.radius);
          const pl = playsTo([mx, mz]);
          const text = putting() ? `Puttmål ${metres(dist)} m` : `${Math.round(dist)} m`;
          const sub = putting()
            ? (Math.abs(dh) >= 0.02 ? `${dh > 0 ? '+' : '−'}${Math.round(Math.abs(dh) * 100)} cm · ↑↓` : 'Plant · ↑↓')
            : `spelas ${Math.round(pl.total)} m · ${signed(dh)} m höjd · ↑↓`;
          hud.targetTag({
            x: (_proj.x * 0.5 + 0.5) * (h.renderer.domElement.clientWidth || innerWidth),
            y: (-_proj.y * 0.5 + 0.5) * (h.renderer.domElement.clientHeight || innerHeight),
            text, sub,
          });
        } else hud.targetTag(null);
      } else hud.targetTag(null);
    },
    state: () => ({ state, hole: round.current, strokes: holeCard(round, round.current).strokes, ball: ball.toArray(), lie,
      club: club().id, yaw, toCup: toCup(), planned, setup: { ...setup }, quality, slope, plays: state === 'address' ? playsNow() : null,
      shot: shot ? { outcome: shot.outcome, carry: shot.carry, total: shot.total, plugged: shot.plugged, events: shot.events.map(e => e.surface || e.type) } : null,
      greenArrows: greenRead.visible, greenGridOn: settings.greenGrid, greenSpeed: settings.greenSpeed, gimme: settings.gimme, flightCamMode,
      round, view, targetDist, puttAimDist, conditions, light: lightNow(), mapReady: holeMap.ready,
      guideOpen: hud.guideOpen, clean, practice: practice ? { attempts: practice.count, hits: practice.hits.length } : null,
      ntp: ntp ? { hole: ntp.holes[ntp.holeIdx], attempt: ntp.attempt, results: ntp.results.length } : null,
      palette: settings.palette, handed: settings.handed, pinIn, mulligans: Boolean(round.mulligans),
      // the landing ring where it stands (null when not drawn): for a harness
      ring: marker.visible ? [marker.position.x, marker.position.z] : null,
      run: restMark.visible ? [restMark.position.x, restMark.position.z] : null }),
    jumpHole(n) { if (state === 'address' && selectRoundHole(round, n, h.holes.length)) startHole(n); },
    setPalette(id) { settings.palette = id; applyGolferPalette(golfer, id); },
    setHanded(handed) { settings.handed = handed === 'left' ? 'left' : 'right'; if (state === 'address') reAddress(); },
    toggleGreenGrid() { toggleGreenGrid(); },
    setGreenSpeed(speed) { if (GREEN_SPEEDS[speed]) { settings.greenSpeed = speed; saveSettings(settings); refreshConditions(); if (state === 'address') { plan(); showHud(); preview(); } } },
    setGimme(range) { if (GIMME_RANGES[range]) { settings.gimme = range; saveSettings(settings); } },
    practiceSwing() { startPracticeSwing(); },
    /** For a harness: swing without the pad. back/down (seconds) time the tempo. */
    swing(input = { power: 1, face: 0, path: 0 }) {
      const tempo = input.back && input.down ? tempoOf({ back: input.back, down: input.down, power: input.power }) : input.tempo;
      strike({ face: 0, path: 0, ...input, tempo });
    },
    aim(degrees) { turn(degrees); },
    /** For a harness: the shot's setup (type, shape, height, spin). */
    setup(key, value) { changeSetup(key, value); },
    light(name) { chooseLight(name); },
    view(name) { setView(name); },
    target(x, z) { setTarget(x, z); },
    replay() { startReplay(); },
    /** For a harness: skip a flyover or a replay. */
    skip() { if (state === 'flyover') endFlyover(); else if (state === 'replay') endReplay(); },
    /** For a harness: the surface the ball would find at a point. */
    probe: (x, z) => world.surfaceAt(x, z),
    /** For a harness or the card art: put the camera at eye looking at target ([x, y, z] each), at once. */
    look(eye, target) { cam.frame(new THREE.Vector3(...eye), new THREE.Vector3(...target)); cam.snap(); },
    club(id) { const i = bag.findIndex(c => c.id === id); if (i >= 0 && state === 'address') { const from = club(); clubIndex = i; changeClub(0, from); } },
    dispose() {
      updateContact?.(null);
      clearTimeout(inputSave);
      abort.abort(); pad.dispose(); holeMap.dispose(); hud.dispose(); golfer.dispose(); audio.dispose(); tracer.dispose(); greenRead.dispose();
      fx.dispose();
      glow.dispose();
      for (const o of [ballMesh, marker, markerCross, dots, halo, spread, windArrow, runDots, restMark]) { o.parent?.remove(o); o.geometry.dispose(); o.material.dispose(); }
      document.body.classList.remove('pl-on', 'pl-cinema'); h.controls.enabled = true;
    },
  };
  return controller;
}
