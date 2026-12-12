/* Lätt 3D's caddie, brought to Detaljerad 3D (7 December). Everything here reads
   and draws through window.V3D and the page's own elements, outside the hashed
   folders, so no course's prepared data changes with it:

   - the green's slope legend over the camera bar while Greengrid is on, with the
     green's mean and steepest slope; #facts keeps none of main.js's own line of
     them (it appends one each time it builds, with a point for a comma), since
     the legend says it beside the green;
   - the hole's height profile in the hole guide, above its words;
   - the hazards ahead in the rail ("Hinder · tryck för att mäta"): a tap
     measures to one with Kikaren's numbers and the bag's club, and draws the
     shot's arc and a ring round the hazard; a second tap clears it;
   - Avståndscirklar: 100, 150 and 200 m arcs on the ground ahead of the player,
     off until turned on (kept in banvy-det-rings-v1);
   - Lätt 3D's green card in the top right corner (detailed-green-card.mjs). */
import '../styles/detailed-caddie.css';
import * as THREE from 'three/webgpu';
import { nearestPointOnLine, pointAlongLine, recommendClub } from '../engine/caddie.js';
import { playedPath } from '../map/map-measure.mjs';
import { createSlopeLegend } from './green-slope-legend.mjs';
import { buildProfileViewModel, createElevationProfile } from './elevation-profile.mjs';
import { bunkerGroupsFrom, corridorHazards, formatHazardRow, waterShapesFrom } from './course-hazards.mjs';
import { cardWind, createGreenCard, greenCardView, viewBearingDeg, windTurnDeg } from './detailed-green-card.mjs';

export const RINGS_KEY = 'banvy-det-rings-v1';
export const RING_DISTANCES = Object.freeze([100, 150, 200]);
const MEASURE_COLOUR = 0xffdf8a;      /* Kikaren's own shot colour */
const RING_COLOUR = 0xffffff;
const TICK_MS = 400;

/* main.js's line, as buildGreenGrid writes it */
const GREEN_SLOPE_LINE = /<br>Greenlutning: snitt <b>(-?[\d.]+)%<\/b> · max <b>(-?[\d.]+)%<\/b>/g;

/* #facts without main.js's slope lines, and the newest line's numbers for the
   legend, which says them in Swedish beside the green. Pure. */
export function tidyFactsHtml(html) {
  const found = [...String(html).matchAll(GREEN_SLOPE_LINE)];
  const last = found.at(-1) || null;
  return {
    html: String(html).replace(GREEN_SLOPE_LINE, ''),
    numbers: last ? { meanSlope: Number(last[1]), maxSlope: Number(last[2]) } : null,
  };
}

/* The direction a ring fan faces: along the way the hole is played, a long shot
   ahead of where the player stands (the green when it is nearer). Pure. */
export function ringBearing(origin, path, ahead = 150) {
  const hit = nearestPointOnLine(origin, path);
  const end = path.at(-1);
  const toEnd = Math.hypot(end[0] - origin[0], end[1] - origin[1]);
  const toward = toEnd <= ahead ? end : pointAlongLine(path, Math.min(hit.total, hit.along + ahead));
  return Math.atan2(toward[0] - origin[0], toward[1] - origin[1]);
}

/* A dashed arc of `radius` round `origin`, `spread` radians either side of
   `bearing` (x = sin, z = cos), as [[x, z], [x, z]] dash ends. Pure. */
export function dashedArc(origin, radius, bearing, { spread = 0.55, dash = 5, gap = 3 } = {}) {
  const length = radius * spread * 2, period = dash + gap;
  const dashes = [];
  for (let start = 0; start < length; start += period) {
    const a = bearing - spread + start / radius;
    const b = bearing - spread + Math.min(length, start + dash) / radius;
    dashes.push([[origin[0] + Math.sin(a) * radius, origin[1] + Math.cos(a) * radius],
      [origin[0] + Math.sin(b) * radius, origin[1] + Math.cos(b) * radius]]);
  }
  return dashes;
}

const round1 = point => point ? `${point[0].toFixed(1)},${point[1].toFixed(1)}` : '-';

export function installDetailedCaddieTools({ win = window, doc = document } = {}) {
  const params = new URLSearchParams(win.location.search);
  if (params.get('spela') === '1' || params.has('aterupplev')) return null;
  const V = win.V3D;
  if (!V?.HOLES?.length || typeof V.caddie !== 'function') return null;
  const body = doc.body;
  const away = () => ['hub', 'course-map', 'pl-on', 'choosing'].some(name => body.classList.contains(name));
  const store = (() => { try { return win.localStorage; } catch { return null; } })();

  /* ---- where the player is ---- */
  const holeNow = () => {
    const n = Number(V.flightState?.()?.hole) || Number(doc.getElementById('cno')?.textContent) || 1;
    return V.HOLES[n - 1] || V.HOLES[0];
  };
  const teeIndexNow = () => {
    const buttons = [...doc.querySelectorAll('#tees .tee')];
    return Math.max(0, buttons.findIndex(button => button.classList.contains('on')));
  };
  const teePointOf = (h, k) => {
    const mark = h.tees?.marks?.[k] || h.tees?.marks?.[0];
    return mark?.c ? [mark.c[0], mark.c[1]] : [h.line[0][0], h.line[0][1]];
  };
  /* Kikaren's rule (main.js kikCompute): the GPS fix, else a ball laid down, else the tee */
  const originOf = (caddie, tee) => {
    if (caddie.gps?.active && caddie.gps.point) return { point: caddie.gps.point, fromTee: false };
    if (caddie.kik?.ball) return { point: caddie.kik.ball, fromTee: false };
    return { point: tee, fromTee: true };
  };
  const heightAt = (x, z) => V.terrainH(x, z);
  const drapeAt = (x, z) => (typeof V.probeH === 'function' ? V.probeH(x, z) : V.terrainH(x, z));

  /* ---- the scene's overlay ---- */
  let group = null;
  const harness = () => V.harness?.() || {};
  const sceneGroup = () => {
    if (group) return group;
    const { scene } = harness();
    if (!scene) return null;
    group = new THREE.Group();
    group.name = 'caddie-tools';
    scene.add(group);
    return group;
  };
  const lineMaterial = (colour, opacity) => {
    const sign = harness().renderer?.reversedDepthBuffer === true ? 1 : -1;
    const material = new THREE.LineBasicNodeMaterial({ color: new THREE.Color(colour), transparent: true, opacity, depthWrite: false });
    material.polygonOffset = true;
    material.polygonOffsetFactor = sign * 6;
    material.polygonOffsetUnits = sign * 12;
    return material;
  };
  const lineOf = (points, colour, opacity, kind = THREE.Line) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(points.length * 2), 2));
    const line = new kind(geometry, lineMaterial(colour, opacity));
    line.renderOrder = 1;
    line.frustumCulled = false;
    return line;
  };
  const clearObject = object => {
    if (!object) return;
    object.removeFromParent();
    object.traverse(child => { child.geometry?.dispose(); child.material?.dispose?.(); });
  };

  /* ---- 1. the slope legend and one line of slope facts ---- */
  const gridBtn = doc.getElementById('gridBtn');
  const facts = doc.getElementById('facts');
  const legend = createSlopeLegend(doc, { className: 'det-slope-legend det-hud' });
  body.append(legend.el);
  let slope = { hole: null, numbers: null };
  const gridOn = () => Boolean(gridBtn?.classList.contains('on'));
  function syncSlope() {
    const n = holeNow().n;
    if (slope.hole !== n) slope = { hole: n, numbers: null };
    if (facts) {
      const tidy = tidyFactsHtml(facts.innerHTML);
      if (tidy.numbers) slope.numbers = tidy.numbers;
      if (facts.innerHTML !== tidy.html) facts.innerHTML = tidy.html;
    }
    if (gridOn()) legend.show(slope.numbers);
    else legend.hide();
  }
  if (facts) new MutationObserver(syncSlope).observe(facts, { childList: true, characterData: true, subtree: true });
  if (gridBtn) new MutationObserver(syncSlope).observe(gridBtn, { attributes: true, attributeFilter: ['class'] });

  /* ---- 2. the height profile in the hole guide ---- */
  const note = doc.getElementById('note'), noteText = doc.getElementById('ntx');
  const profile = createElevationProfile(doc, { className: 'det-note-profile' });
  if (note && noteText) note.insertBefore(profile.el, noteText);

  /* ---- 3. the hazards ahead ---- */
  let courseHazards = null;
  const hazardSources = () => courseHazards || (courseHazards = {
    bunkers: bunkerGroupsFrom(V.HOLES, V.M?.scenery?.bunkers || []),
    waters: waterShapesFrom({ water: V.M?.water || [], streams: V.M?.streams || [] }),
  });
  const section = doc.createElement('div');
  section.className = 'det-hazards';
  section.hidden = true;
  section.innerHTML = '<div class="lbl">Hinder · tryck för att mäta</div><ul class="det-hazard-list"></ul><div class="det-hazard-readout" role="status" hidden></div>';
  const list = section.querySelector('.det-hazard-list'), readout = section.querySelector('.det-hazard-readout');
  const toolHint = doc.getElementById('toolHint');
  if (toolHint) toolHint.after(section);
  else doc.getElementById('rail')?.append(section);
  let hazards = [], measured = null, measureGroup = null;

  function clearMeasure() {
    clearObject(measureGroup);
    measureGroup = null;
    measured = null;
    readout.hidden = true;
    readout.textContent = '';
    for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', 'false');
  }
  function drawMeasure(origin, target) {
    clearObject(measureGroup);
    const parent = sceneGroup();
    if (!parent) return;
    measureGroup = new THREE.Group();
    measureGroup.name = 'caddie-hazard-measure';
    const [ox, oz] = origin, [tx, tz] = target;
    const oy = heightAt(ox, oz), ty = heightAt(tx, tz);
    const dist = Math.hypot(tx - ox, tz - oz);
    /* the shot's arc, as Kikaren draws its own */
    const rise = Math.min(30, 4 + dist * 0.055);
    const arc = [];
    for (let i = 0; i <= 30; i++) {
      const f = i / 30;
      arc.push(new THREE.Vector3(ox + (tx - ox) * f, oy + (ty - oy) * f + Math.sin(f * Math.PI) * rise, oz + (tz - oz) * f));
    }
    measureGroup.add(lineOf(arc, MEASURE_COLOUR, 0.95));
    const ring = [];
    for (let i = 0; i <= 48; i++) {
      const angle = i / 48 * Math.PI * 2, x = tx + Math.cos(angle) * 4, z = tz + Math.sin(angle) * 4;
      ring.push(new THREE.Vector3(x, drapeAt(x, z) + 0.32, z));
    }
    measureGroup.add(lineOf(ring, MEASURE_COLOUR, 0.95));
    parent.add(measureGroup);
  }
  function measure(index) {
    const hazard = hazards[index];
    if (!hazard) return;
    if (measured === index) { clearMeasure(); return; }
    const reading = V.rangefinder?.(null, hazard.at);
    if (!reading?.shot) return;
    const dist = reading.shot.dist, plays = reading.shot.plays?.total ?? dist;
    const advice = recommendClub(plays, V.caddie().bag);
    const row = formatHazardRow(hazard);
    const words = [`${row.title}: ${Math.round(dist)} m`];
    if (Math.abs(plays - dist) >= 1) words.push(`spelas ${Math.round(plays)} m`);
    if (advice) words.push(advice.beyondBag ? `${advice.club.name} (räcker inte)` : advice.club.name);
    readout.textContent = words.join(' · ');
    readout.hidden = false;
    measured = index;
    for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', String(Number(button.dataset.hazard) === index));
    drawMeasure(reading.origin, hazard.at);
  }
  list.addEventListener('click', event => {
    const button = event.target.closest('button[data-hazard]');
    if (button) measure(Number(button.dataset.hazard));
  });
  function renderHazards(h, tee, origin) {
    clearMeasure();
    const { bunkers, waters } = hazardSources();
    hazards = corridorHazards({ hole: h, teePoint: tee, origin, bunkers, waters, limit: 5 });
    list.replaceChildren(...hazards.map((hazard, index) => {
      const row = formatHazardRow(hazard);
      const item = doc.createElement('li');
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = `det-hazard-btn is-${hazard.kind}`;
      button.dataset.hazard = String(index);
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', row.aria);
      button.innerHTML = '<i></i><span></span><b></b><small></small>';
      button.querySelector('span').textContent = row.title;
      button.querySelector('b').textContent = row.front;
      const far = button.querySelector('small');
      far.textContent = row.far;
      far.hidden = !row.far;
      item.append(button);
      return item;
    }));
    section.hidden = !hazards.length;
  }

  /* ---- 4. the distance rings ---- */
  const toolsGroup = gridBtn?.closest('.grp');
  const ringsGroup = doc.createElement('div');
  ringsGroup.className = 'grp';
  ringsGroup.innerHTML = '<button class="btn btn-toggle" id="ringsBtn" type="button" aria-pressed="false" title="Avståndscirklar 100, 150 och 200 m framför bollen"><span class="btn-toggle-dot"></span> Avståndscirklar</button>';
  const ringsBtn = ringsGroup.querySelector('button');
  if (toolsGroup) toolsGroup.after(ringsGroup);
  const labelLayer = doc.createElement('div');
  labelLayer.className = 'det-ring-labels det-hud';
  body.append(labelLayer);
  let ringsOn = store?.getItem(RINGS_KEY) === '1', ringGroup = null, ringLabels = [], labelFrame = 0;
  function clearRings() {
    clearObject(ringGroup);
    ringGroup = null;
    ringLabels = [];
    labelLayer.replaceChildren();
    if (labelFrame) win.cancelAnimationFrame(labelFrame);
    labelFrame = 0;
  }
  function drawRings(h, tee, origin) {
    clearRings();
    if (!ringsOn) return;
    const parent = sceneGroup();
    if (!parent) return;
    const path = playedPath(h, tee);
    const bearing = ringBearing(origin, path);
    const green = h.green.c, toGreen = Math.hypot(green[0] - origin[0], green[1] - origin[1]);
    ringGroup = new THREE.Group();
    ringGroup.name = 'caddie-distance-rings';
    /* Each label stands off the line by its own angle, one side then the other, so
       from the tee the three do not stack on the line of play. */
    const LABEL_TURN = [0.3, -0.3, 0.42];
    for (const [index, radius] of RING_DISTANCES.entries()) {
      if (radius > toGreen + 25) continue;
      const points = [];
      for (const [a, b] of dashedArc(origin, radius, bearing)) {
        for (const [x, z] of [a, b]) points.push(new THREE.Vector3(x, drapeAt(x, z) + 0.35, z));
      }
      ringGroup.add(lineOf(points, RING_COLOUR, 0.85, THREE.LineSegments));
      const turn = bearing + LABEL_TURN[index % LABEL_TURN.length];
      const lx = origin[0] + Math.sin(turn) * radius, lz = origin[1] + Math.cos(turn) * radius;
      const label = doc.createElement('span');
      label.className = 'det-ring-label';
      label.textContent = `${radius} m`;
      labelLayer.append(label);
      ringLabels.push({ el: label, at: new THREE.Vector3(lx, drapeAt(lx, lz) + 1, lz) });
    }
    parent.add(ringGroup);
    if (ringLabels.length) labelFrame = win.requestAnimationFrame(placeLabels);
  }
  const scratch = new THREE.Vector3();
  function placeLabels() {
    labelFrame = 0;
    if (!ringsOn || !ringLabels.length) return;
    const { camera } = harness();
    if (camera && !away()) {
      for (const label of ringLabels) {
        scratch.copy(label.at).applyMatrix4(camera.matrixWorldInverse);
        const ahead = scratch.z < 0;
        scratch.copy(label.at).project(camera);
        const shown = ahead && Math.abs(scratch.x) <= 1.05 && Math.abs(scratch.y) <= 1.05;
        label.el.hidden = !shown;
        if (shown) label.el.style.transform = `translate(${((scratch.x + 1) / 2 * win.innerWidth).toFixed(1)}px, ${((1 - scratch.y) / 2 * win.innerHeight).toFixed(1)}px) translate(-50%, -50%)`;
      }
    }
    labelFrame = win.requestAnimationFrame(placeLabels);
  }
  const syncRingsButton = () => {
    ringsBtn.classList.toggle('on', ringsOn);
    ringsBtn.setAttribute('aria-pressed', String(ringsOn));
  };
  syncRingsButton();
  ringsBtn.addEventListener('click', () => {
    ringsOn = !ringsOn;
    try { store?.setItem(RINGS_KEY, ringsOn ? '1' : '0'); } catch { /* the choice lasts the visit */ }
    syncRingsButton();
    lastKey = '';
    tick();
  });

  /* ---- 5. the green card ---- */
  const card = createGreenCard(doc);
  body.append(card.el);
  const camButtons = () => [...doc.querySelectorAll('#rail .btn[data-cam]')];
  const camNow = () => camButtons().find(button => button.classList.contains('on'))?.dataset.cam || 'orbit';
  /* the view Tillbaka returns to: the last one before the green's */
  let cameFrom = camNow() === 'green' ? 'tee' : camNow();
  const camWatch = new MutationObserver(() => { const mode = camNow(); if (mode !== 'green') cameFrom = mode; });
  for (const button of camButtons()) camWatch.observe(button, { attributes: true, attributeFilter: ['class'] });
  let cardKey = '', cardView = null, cardWindNow = null, arrowFrame = 0;
  function turnArrow() {
    arrowFrame = win.requestAnimationFrame(turnArrow);
    const { camera } = harness();
    if (cardWindNow && camera && !card.el.hidden) card.turn(windTurnDeg(cardWindNow.fromDeg, viewBearingDeg(camera.matrixWorld.elements)));
  }
  /* A reading is some 0.04 ms, so every beat takes a fresh one: the card then follows
     the weather the moment Kikaren's arrives, as Kikaren's own numbers do. */
  function syncCard() {
    const reading = V.rangefinder?.() || null;
    cardWindNow = cardWind(reading?.weather, V.flags?.() || null);
    const view = greenCardView(reading, { wind: cardWindNow, inGreenView: gridOn() });
    const key = JSON.stringify(view);
    if (key === cardKey) return reading;
    cardKey = key;
    cardView = view;
    card.render(cardView);
    body.classList.toggle('det-green-card-on', Boolean(cardView));
    if (cardWindNow && !arrowFrame) arrowFrame = win.requestAnimationFrame(turnArrow);
    else if (!cardWindNow && arrowFrame) { win.cancelAnimationFrame(arrowFrame); arrowFrame = 0; }
    return reading;
  }
  /* Greenvy is Lätt's: the green near with its read (Greengrid); Tillbaka puts the
     grid away and, from the green's view, returns to the view before it */
  card.el.addEventListener('click', () => {
    if (!gridBtn) return;
    const leaving = gridOn();
    gridBtn.click();
    if (leaving && camNow() === 'green') camButtons().find(button => button.dataset.cam === cameFrom)?.click();
  });
  if (gridBtn) new MutationObserver(() => { cardKey = ''; tick(); }).observe(gridBtn, { attributes: true, attributeFilter: ['class'] });

  /* ---- the one heartbeat: redraw only when the hole, tee, player or aim moved ---- */
  let lastKey = '', lastHole = null;
  function tick() {
    if (away()) return;
    const h = holeNow();
    if (!h?.line?.length || !h.green?.c) return;
    const k = teeIndexNow(), tee = teePointOf(h, k);
    const caddie = V.caddie();
    const { point: origin, fromTee } = originOf(caddie, tee);
    const reading = syncCard();
    const weather = reading?.weather || null;
    const aim = caddie.kik?.point || caddie.strategy?.primary || null;
    /* the weather's reading too: the profile's "Spelas" is Kikaren's, wind and warmth included */
    const key = [h.n, k, round1(origin), round1(aim), ringsOn, weather?.fetchedAt ?? '-'].join('|');
    if (key === lastKey) return;
    const moved = lastKey.split('|').slice(0, 3).join('|') !== [h.n, k, round1(origin)].join('|');
    lastKey = key;
    if (lastHole !== h.n) { lastHole = h.n; syncSlope(); }
    profile.update(buildProfileViewModel({
      path: playedPath(h, tee), heightAt, from: fromTee ? null : origin, target: aim, green: h.green.c, weather,
    }));
    if (moved) renderHazards(h, tee, origin);
    drawRings(h, tee, origin);
  }
  tick();
  const timer = win.setInterval(tick, TICK_MS);
  syncSlope();

  const api = {
    state: () => ({ hazards: hazards.map(hazard => ({ ...formatHazardRow(hazard), at: [...hazard.at] })), measured,
      rings: ringsOn, ringLabels: ringLabels.length, legend: legend.visible, slope: slope.numbers,
      card: { shown: !card.el.hidden, view: cardView, cameFrom } }),
    measure, clearMeasure, refresh: () => { lastKey = ''; tick(); },
    dispose() {
      win.clearInterval(timer);
      if (arrowFrame) win.cancelAnimationFrame(arrowFrame);
      camWatch.disconnect();
      body.classList.remove('det-green-card-on');
      clearMeasure();
      clearRings();
      clearObject(group);
      legend.el.remove(); labelLayer.remove(); section.remove(); ringsGroup.remove(); profile.el.remove(); card.el.remove();
    },
  };
  win.BANVY_CADDIE_TOOLS = api;
  return api;
}
