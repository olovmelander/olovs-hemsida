/* ===========================================================================
   Inställningar: everything a visitor can set, before a course is loaded.

   Until 7 November every setting lived inside the program it belongs to: the
   detailed course's quality, frame cap and light behind a 40-second boot, the
   map's light and looks in its own menu, the bag in both. Now they are on one
   page off the start menu, grouped by the mode they change, and each is stored
   where its program already reads it (settings-store.mjs says how), so the
   two programs and this page can never disagree.

   Every change saves at once and says so; there is no Save button to forget.
   The bag opens the same editor the detailed course uses, and the reset clears
   preferences only -- never the bag, the handicap, rounds or offline courses.
   =========================================================================== */
import '../styles/hub.css';
import {
  FRAME_CAP_CHOICES, FRAME_CAP_KEY, DEV_OVERLAY_KEY, LIGHTS, MAP_DEFAULT_LIGHT, MAP_DETAIL, MAP_KEYS,
  NOW_LIGHT, PLAYER_DEFAULT_LIGHT, PREFERENCE_KEYS, QUALITY, RENDERERS, START_VIEWS, BAG_KEY,
  mapDetail, mapLight, mapSwitch, readFrameCap, readSettings, readText, writeSettings, writeText,
  activeBackupRounds, exportBackup, readBackup, readMove, restoreBackup, undoBackup, hasBackupUndo, launchUrl, replaceStoredValues,
} from './settings-store.mjs';
import { rememberMove, takePendingMove } from './move-in.mjs';
import { restoredSyncEntries } from './sync-model.mjs';
import { prepareLiveBackup } from './live-rounds.mjs';
import { groupCourses, layoutLabel } from './course-clubs.mjs';
import { courseSearchKey, layoutMatches, parseQuery } from './club-search.mjs';
import { catalogueIsLarge } from './lobby-model.mjs';
import { savedCourseStatus } from '../map/map-offline-status.mjs';
import { displayChoices, resolveSunActive, sleepPreference, sunModeOf, systemDisplay } from '../map/map-display.mjs';
import { MAX_HANDICAP, MIN_HANDICAP } from '../map/map-score.mjs';
import { formatExactHcp, normalizeExactHandicap, parseHcpProfile } from './course-ratings.mjs';
import { parseRounds } from '../map/map-rounds.mjs';
import { parseBag } from '../engine/caddie.js';
import { clubAssetKey, clubIcon, clubKind } from '../engine/club-design.mjs';
import { deleteAccountCloud, notifyLocalChange, savePlayerProfile, signInDevLocal, signInWithGoogle, signOutCloud, subscribeCloud, syncNow } from './cloud.mjs';
import { fetchProfile, updateProfile } from './social-api.mjs';

const storage = () => { try { return localStorage; } catch { return null; } };
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const BACK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const GOOGLE_MARK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.8 12.23c0-.72-.06-1.41-.18-2.07H12v3.92h5.5a4.7 4.7 0 0 1-2.04 3.09v2.57h3.3c1.93-1.78 3.04-4.4 3.04-7.51z"/><path fill="currentColor" opacity=".82" d="M12 22c2.76 0 5.07-.91 6.76-2.46l-3.3-2.57c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.65A10.2 10.2 0 0 0 12 22z"/><path fill="currentColor" opacity=".68" d="M6.28 13.74a6.12 6.12 0 0 1 0-3.48V7.61H2.87a10.2 10.2 0 0 0 0 8.78l3.41-2.65z"/><path fill="currentColor" opacity=".92" d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.76 2 12 2A10.2 10.2 0 0 0 2.87 7.61l3.41 2.65C7.09 7.85 9.34 6.05 12 6.05z"/></svg>';

const SECTIONS = [
  { id: 'set-player', route: 'spelare', label: 'Spelare och bag', icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="7.5" r="3.6"/><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6"/></svg>' },
  { id: 'set-display', route: 'visning', label: 'Visning och tillgänglighet', icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9z"/><path d="M3.8 7.6 12 12.2l8.2-4.6M12 12.2v8.8"/></svg>' },
  { id: 'set-offline', route: 'offline', label: 'Offlinebanor', icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6.5-5.9 6.5-11.2a6.5 6.5 0 1 0-13 0C5.5 15.1 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/></svg>' },
  { id: 'set-account', route: 'konto', label: 'Konto och data', icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>' },
];

/* ------------------------------------------------------------ the controls */
let uid = 0;
const row = (label, help, control, { stack = false, id } = {}) => `
  <div class="set-row${stack ? ' is-stacked' : ''}">
    <div class="set-label"><b id="${id}">${label}</b>${help ? `<small>${help}</small>` : ''}</div>
    <div class="set-control">${control}</div>
  </div>`;

function seg(name, choices, value, labelId) {
  return `<div class="seg" role="radiogroup" aria-labelledby="${labelId}" data-name="${name}">
    ${choices.map(c => `<label class="seg-opt"><input type="radio" name="${name}" value="${c.value}"${String(c.value) === String(value) ? ' checked' : ''}><span>${c.label}</span></label>`).join('')}
  </div>`;
}

function switchRow(name, label, help, checked) {
  const id = `sw-${++uid}`;
  return `<label class="set-row set-switch" for="${id}">
    <span class="set-label"><b>${label}</b>${help ? `<small>${help}</small>` : ''}</span>
    <input id="${id}" type="checkbox" role="switch" data-switch="${name}"${checked ? ' checked' : ''}>
  </label>`;
}

/* A light as its own sky: the tile is the preset's zenith, horizon and ground. */
function swatches(name, field, value, fallback, labelId) {
  const nowTile = `<label class="swatch is-now"><input type="radio" name="${name}" value="${NOW_LIGHT[field]}"${value === NOW_LIGHT[field] ? ' checked' : ''}>
    <span class="sw-sky" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/></svg></span>
    <span class="sw-name">Nu</span><span class="sw-note">Solen och vädret just nu</span><span class="sw-check" aria-hidden="true">${CHECK}</span></label>`;
  return `<div class="swatches" role="radiogroup" aria-labelledby="${labelId}" data-name="${name}">
    ${nowTile}
    ${LIGHTS.map(light => `<label class="swatch"><input type="radio" name="${name}" value="${light[field]}"${light[field] === value ? ' checked' : ''}>
      <span class="sw-sky" aria-hidden="true" style="--z:${light.sky[0]};--h:${light.sky[1]};--g:${light.sky[2]}"></span>
      <span class="sw-name">${light.label}</span>${light[field] === fallback ? '<span class="sw-note">Standard</span>' : ''}<span class="sw-check" aria-hidden="true">${CHECK}</span></label>`).join('')}
  </div>`;
}

export function buildSettings({ courses, onBack, onBag, onBagClosed, onBagDraft, onSection }) {
  const el = document.createElement('div');
  el.id = 'settings';
  el.className = 'hub-screen';
  /* the screen on show is the page's main landmark; the hidden ones are out of the tree */
  el.setAttribute('role', 'main');
  el.setAttribute('aria-labelledby', 'settingsTitle');

  const s = readSettings(storage());
  const rawDisplay = readText(storage(), MAP_KEYS.display);
  const display = displayChoices(rawDisplay, systemDisplay());
  let sunMode = sunModeOf(rawDisplay);
  const SUN_CHOICES = [
    { value: 'dag', label: 'Dag' },
    { value: 'auto', label: 'Auto' },
    { value: 'natt', label: 'Natt' },
  ];
  const saveDisplay = () => {
    const allowSleep = sleepPreference(readText(storage(), MAP_KEYS.display));
    return writeText(storage(), MAP_KEYS.display, JSON.stringify({ ...display, sunMode, allowSleep }));
  };
  const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator;

  el.innerHTML = `
    <div class="set-top">
      <div class="hub-top set-top-in">
        <button class="hub-back" type="button" data-back aria-label="Tillbaka">${BACK}<span>Tillbaka</span></button>
        <div class="set-heading">
          <h1 class="set-title" id="settingsTitle" tabindex="-1">Inställningar</h1>
          <span class="set-saved" data-saved role="status" aria-live="polite"></span>
        </div>
        <nav class="hub-top-nav" aria-label="Huvudnavigering">
          <a class="hub-nav-link" id="settingsHome" data-hub-home href="${import.meta.env.BASE_URL}">Klubbar</a>
          <a class="hub-nav-link" data-hub-tab href="#statistik">Statistik</a>
          <a class="hub-nav-link" data-hub-tab href="#vanner">Vänner</a>
          <a class="hub-nav-link" data-hub-tab aria-current="page" href="#installningar">Inställningar</a>
        </nav>
      </div>
    </div>
    <div class="set-inner">
      <div class="set-layout">
        <nav class="set-nav" aria-label="Avsnitt">
          ${SECTIONS.map(sec => `<button type="button" id="settingsNav-${sec.route}" data-jump="${sec.id}" aria-controls="${sec.id}"><span class="sn-icon" aria-hidden="true">${sec.icon}</span>${sec.label}</button>`).join('')}
        </nav>
        <div class="set-main">

          <section class="set-section" id="set-player" aria-labelledby="set-player-h">
            <header class="set-head"><span class="sh-icon" aria-hidden="true">${SECTIONS[0].icon}</span>
              <div><h2 id="set-player-h" tabindex="-1">Spelare och bag</h2><p>Klubbråd utgår från din bag. Spelhandicapet används när du startar en runda.</p></div></header>
            <div class="set-panel">
              ${row('Exakt handicap', 'Med exakt HCP och slopetabell räknar Banvy automatiskt ut ditt spelhandicap för varje bana och tee.', `
                <div class="stepper" role="group" aria-labelledby="lbl-exact-hcp">
                  <button type="button" data-exact-step="-0.1" aria-label="Sänk exakt handicap">−</button>
                  <input type="text" inputmode="decimal" data-exact-hcp aria-labelledby="lbl-exact-hcp" aria-describedby="exactHcpError" placeholder="14,2">
                  <button type="button" data-exact-step="0.1" aria-label="Höj exakt handicap">+</button>
                </div><p id="exactHcpError" class="set-field-error" role="alert" hidden></p>`, { id: 'lbl-exact-hcp' })}
              ${row('Slopetabell', 'Välj Herr eller Dam för automatisk beräkning av spelhandicap och WHS-trend.', seg('ratingGender', [
                { value: 'men', label: 'Herr' },
                { value: 'women', label: 'Dam' },
              ], parseHcpProfile(readText(storage(), MAP_KEYS.hcpProfile, '')).gender, 'lbl-rating-gender'), { id: 'lbl-rating-gender' })}
              ${row('Spelhandicap (reserv)', 'Används när exakt HCP saknas eller på banor utan slopetabell.', `
                <div class="stepper" role="group" aria-labelledby="lbl-hcp">
                  <button type="button" data-hcp-step="-1" aria-label="Sänk spelhandicap">−</button>
                  <input type="number" inputmode="numeric" min="${MIN_HANDICAP}" max="${MAX_HANDICAP}" step="1" data-hcp aria-labelledby="lbl-hcp" aria-describedby="hcpError" placeholder="Ingen">
                  <button type="button" data-hcp-step="1" aria-label="Höj spelhandicap">+</button>
                </div><p id="hcpError" class="set-field-error" role="alert" hidden></p>`, { id: 'lbl-hcp' })}
              <div class="set-row is-stacked set-bag">
                <div class="set-bag-head">
                  <div class="set-label"><b>Min bag</b><small data-bag-summary></small></div>
                  <button class="set-primary" type="button" id="settingsBag" data-bag-edit>Redigera bagen</button>
                </div>
                <details class="set-disclosure">
                  <summary>Visa klubblängder</summary>
                  <ol class="bag-ladder" data-bag-ladder aria-label="Carry per klubba"></ol>
                </details>
              </div>
            </div>
          </section>

          <section class="set-section" id="set-display" aria-labelledby="set-display-h">
            <header class="set-head"><span class="sh-icon" aria-hidden="true">${SECTIONS[1].icon}</span>
              <div><h2 id="set-display-h" tabindex="-1">Visning och tillgänglighet</h2></div></header>
            <h3 class="set-subhead" id="set-3d" tabindex="-1">Detaljerad 3D</h3>
            <div class="set-panel">
              ${row('Grafikkvalitet', 'Auto väljer låg kvalitet på mobiler och enklare datorer, och höjer igen när bildfrekvensen räcker.', seg('quality', QUALITY, s.quality, 'lbl-quality'), { id: 'lbl-quality' })}
              <details class="set-disclosure set-preference">
                <summary><span id="lbl-light">Ljus när banan öppnas</span><span class="set-choice" data-light-choice="light"></span></summary>
                ${swatches('light', 'player', s.light, PLAYER_DEFAULT_LIGHT, 'lbl-light')}
              </details>
              ${row('Kameravy vid start', '', seg('view', START_VIEWS, s.view, 'lbl-view'), { id: 'lbl-view' })}
              <details class="set-disclosure set-advanced">
                <summary>Avancerad grafik</summary>
              ${row('Grafikmotor', webgpu ? 'Din webbläsare har WebGPU, som Auto använder. WebGL2 är reserven om något ser fel ut.' : 'WebGPU saknas i den här webbläsaren, så banan använder WebGL2 oavsett val.', seg('renderer', RENDERERS, s.renderer, 'lbl-renderer'), { id: 'lbl-renderer' })}
              ${row('Bildfrekvens', 'Ett tak ger en svalare och tystare dator och längre batteritid. Bilden blir inte sämre.', seg('fps', FRAME_CAP_CHOICES.map(c => ({ ...c, label: c.value ? `${c.label} bilder/s` : c.label })), readFrameCap(storage()), 'lbl-fps'), { id: 'lbl-fps' })}
              ${switchRow('dev', 'Utvecklarläge', 'Visar terrängpanelen: marknivå, antal tiles och grafikmotor.', readText(storage(), DEV_OVERLAY_KEY) === '1')}
              </details>
            </div>
            <h3 class="set-subhead" id="set-map" tabindex="-1">Lätt 3D</h3>
            <div class="set-panel">
              ${row('Skärmläge', 'Dag ger ljusa paneler i solljus. Auto växlar automatiskt under pågående runda i dagsljus.', seg('sunmode', SUN_CHOICES, sunMode, 'lbl-sunmode'), { id: 'lbl-sunmode' })}
              ${switchRow('large', 'Större text', '', display.large)}
              ${switchRow('left', 'Klubbhjulet till vänster', 'För dig som håller telefonen i vänster hand.', display.left)}
              <details class="set-disclosure set-preference">
                <summary><span id="lbl-maplight">Kartans ljus</span><span class="set-choice" data-light-choice="maplight"></span></summary>
                ${swatches('maplight', 'map', mapLight(storage()), MAP_DEFAULT_LIGHT, 'lbl-maplight')}
              </details>
              ${switchRow('hazards', 'Hinderavstånd', 'Avstånd till bunkrar och vatten framåt på hålet.', mapSwitch(storage(), MAP_KEYS.hazards))}
              ${switchRow('rings', 'Avståndscirklar', 'Bågar vid 100, 150, 200 och 250 m på kartan.', mapSwitch(storage(), MAP_KEYS.rings, '0'))}
              ${switchRow('contours', 'Höjdkurvor', '', mapSwitch(storage(), MAP_KEYS.contours))}
              ${row('Detaljnivå', 'Sänks av sig själv om telefonen inte hinner med, och sparas till nästa runda. Välj Full för att börja om.', seg('mapdetail', MAP_DETAIL, mapDetail(storage()), 'lbl-mapdetail'), { id: 'lbl-mapdetail' })}
            </div>
          </section>

          <section class="set-section" id="set-offline" aria-labelledby="set-offline-h">
            <header class="set-head"><span class="sh-icon" aria-hidden="true">${SECTIONS[2].icon}</span>
              <div><h2 id="set-offline-h" tabindex="-1">Offlinebanor</h2><p data-offline-names role="status">Kontrollerar filer på den här enheten…</p></div></header>
            <label class="set-field set-offline-search" hidden>
              <input type="search" id="settingsOfflineQuery" placeholder="Sök klubb, bana eller ort" aria-label="Sök klubb, bana eller ort">
              <span role="status" data-offline-results></span>
            </label>
            <div class="set-offline-list" data-offline-list></div>
          </section>

          <section class="set-section" id="set-account" aria-labelledby="set-account-h">
            <header class="set-head"><span class="sh-icon" aria-hidden="true">${SECTIONS[3].icon}</span>
              <div><h2 id="set-account-h" tabindex="-1">Konto och data</h2><p data-data-sub></p></div></header>
            <div class="set-panel" data-account-panel hidden></div>
            <h3 class="set-subhead" id="set-data" tabindex="-1">Data på enheten</h3>
            <div class="set-panel">
              <div class="set-row"><div class="set-label"><b>Sparade rundor</b><small>Allt de räknas till finns under Statistik, och varje runda under Meny, Mina rundor, i Lätt 3D.</small></div><div class="set-control set-inline"><span class="set-metric" data-rounds>0</span><a class="set-link" id="settingsStats" href="#statistik">Statistik</a></div></div>
              <div class="set-row is-stacked set-backup">
                <div class="set-label"><b>Säkerhetskopia</b><small>Spara dina rundor, slag, din bag och dina inställningar i en fil. Offlinebanor hämtas på varje enhet.</small></div>
                <div class="set-inline">
                  <button class="set-primary" type="button" data-backup-save>Spara fil</button>
                  <button class="set-link" type="button" data-backup-load>Läs in fil</button>
                  <button class="set-link" type="button" data-backup-undo hidden>Ångra senaste inläsningen</button>
                  <input type="file" accept="application/json,.json" data-backup-file hidden>
                </div>
                <div class="set-confirm" data-backup-confirm hidden role="alert">
                  <p data-backup-text></p>
                  <div class="set-inline"><button class="set-danger" type="button" data-backup-apply>Läs in och ersätt</button><a class="set-primary" data-backup-continue hidden>Fortsätt</a><button class="set-link" type="button" data-backup-cancel>Avbryt</button></div>
                </div>
              </div>
              <div class="set-row"><div class="set-label"><b>Återställ inställningar</b><small>Ställer tillbaka alla val på den här sidan. Bagen, handicapet och rundorna påverkas inte.</small></div>
                <div class="set-control set-inline"><button class="set-danger" type="button" data-reset>Återställ</button><button class="set-link" type="button" data-reset-cancel hidden>Avbryt</button></div></div>
            </div>
          </section>

        </div>
      </div>
    </div>`;

  const $ = sel => el.querySelector(sel);
  const savedEl = $('[data-saved]');
  let savedTimer = 0;
  const saved = (text = 'Sparat', ok = true) => {
    savedEl.innerHTML = `${ok ? CHECK : ''}<span>${esc(text)}</span>`;
    savedEl.classList.add('is-on');
    savedEl.classList.toggle('is-error', !ok);
    clearTimeout(savedTimer);
    if (ok) savedTimer = setTimeout(() => savedEl.classList.remove('is-on'), 1800);
  };

  /* ---------------------------------------------------------- radio groups */
  const showLightChoice = name => {
    const chosen = el.querySelector(`input[name="${name}"]:checked`);
    const caption = chosen?.closest('label')?.querySelector('.sw-name')?.textContent;
    el.querySelector(`[data-light-choice="${name}"]`).textContent = caption || '';
  };
  const onRadio = {
    quality: v => writeSettings(storage(), { quality: v }),
    renderer: v => writeSettings(storage(), { renderer: v }),
    light: v => writeSettings(storage(), { light: v }),
    view: v => writeSettings(storage(), { view: v }),
    fps: v => writeText(storage(), FRAME_CAP_KEY, Number(v)),
    sunmode: v => {
      sunMode = v;
      display.sun = resolveSunActive(sunMode, { contrast: systemDisplay().contrast });
      return saveDisplay();
    },
    maplight: v => writeText(storage(), MAP_KEYS.light, v),
    mapdetail: v => writeText(storage(), MAP_KEYS.quality, Number(v)),
  };
  el.addEventListener('change', e => {
    const input = e.target;
    const persist = input.type === 'radio' ? onRadio[input.name] : onSwitch[input.dataset.switch];
    if (!persist) return;
    if (persist(input.type === 'radio' ? input.value : input.checked)) {
      if (input.name === 'light' || input.name === 'maplight') showLightChoice(input.name);
      saved();
    } else { sync(); saved('Valet kunde inte sparas', false); }
  });

  /* ------------------------------------------------------------- switches */
  const onSwitch = {
    dev: on => writeText(storage(), DEV_OVERLAY_KEY, on ? '1' : null),
    hazards: on => writeText(storage(), MAP_KEYS.hazards, on ? '1' : '0'),
    rings: on => writeText(storage(), MAP_KEYS.rings, on ? '1' : '0'),
    contours: on => writeText(storage(), MAP_KEYS.contours, on ? '1' : '0'),
  };
  /* the map stores its looks as one choice (map-display.mjs createDisplay) */
  for (const name of ['large', 'left']) {
    onSwitch[name] = on => {
      display[name] = on;
      return saveDisplay();
    };
  }

  /* ------------------------------------------------------------- handicap */
  const exactHcpInput = $('[data-exact-hcp]');
  const readHcpProfile = () => parseHcpProfile(readText(storage(), MAP_KEYS.hcpProfile, ''));
  const showHcpProfile = () => {
    const prof = readHcpProfile();
    if (!exactHcpInput.hasAttribute('aria-invalid')) exactHcpInput.value = formatExactHcp(prof.exact);
    for (const radio of el.querySelectorAll('input[name="ratingGender"]')) {
      radio.checked = radio.value === prof.gender;
    }
  };
  const setHcpProfile = patch => {
    const prev = readHcpProfile();
    const next = {
      exact: Object.hasOwn(patch, 'exact') ? normalizeExactHandicap(patch.exact) : prev.exact,
      gender: patch.gender === 'women' ? 'women' : patch.gender === 'men' ? 'men' : prev.gender,
      targetHcp: Object.hasOwn(patch, 'targetHcp') ? patch.targetHcp : prev.targetHcp,
    };
    const ok = savePlayerProfile('hcpProfile', next);
    if (ok && next.exact !== null && readHcp() === null) {
      savePlayerProfile('handicap', Math.round(next.exact));
      showHcp();
    }
    showHcpProfile();
    if (!ok) saved('Handicap kunde inte sparas', false);
    else saved();
  };
  for (const radio of el.querySelectorAll('input[name="ratingGender"]')) {
    radio.addEventListener('change', () => {
      if (radio.checked) setHcpProfile({ gender: radio.value });
    });
  }

  const hcp = $('[data-hcp]');
  const readHcp = () => {
    const text = readText(storage(), MAP_KEYS.handicap, '');
    const n = Number(text);
    return text !== '' && Number.isFinite(n) ? n : null;
  };
  const showHcp = () => {
    if (!hcp.hasAttribute('aria-invalid')) hcp.value = readHcp() ?? '';
  };
  const setHcp = n => {
    const value = Number.isFinite(n) ? Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, Math.round(n))) : null;
    const ok = savePlayerProfile('handicap', value);
    showHcp();
    if (!ok) saved('Handicap kunde inte sparas', false);
    else saved();
  };

  // A swipe may start over a stepper. Preview a hold locally and only write
  // once the pointer is released over the original control.
  function bindHandicap(input, { read, save, next, format, example }) {
    const error = $('#' + input.getAttribute('aria-describedby'));
    let press = null;
    const valid = () => {
      error.hidden = true;
      input.removeAttribute('aria-invalid');
    };
    const commit = value => { valid(); save(value); };
    input.addEventListener('change', () => {
      const raw = input.value.trim().replace('−', '-').replace(',', '.');
      const number = Number(raw);
      if (input.validity.badInput || (raw && (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw)
          || number < MIN_HANDICAP || number > MAX_HANDICAP || input.validity.stepMismatch))) {
        input.setAttribute('aria-invalid', 'true');
        error.textContent = 'Skriv t.ex. ' + example + '. Ditt sparade värde är kvar.';
        error.hidden = false;
        savedEl.classList.remove('is-on');
        return;
      }
      commit(raw ? number : null);
    });
    input.addEventListener('input', () => {
      savedEl.classList.remove('is-on');
      savedEl.textContent = '';
    });
    input.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      valid();
      input.value = format(read());
    });

    const cancel = () => {
      if (!press) return;
      clearTimeout(press.timer);
      input.value = press.before;
      press = null;
    };
    for (const btn of input.closest('.stepper').querySelectorAll('button')) {
      const step = Number(btn.dataset.exactStep ?? btn.dataset.hcpStep);
      btn.addEventListener('pointerdown', e => {
        if (e.button || !e.isPrimary || press) return;
        btn.setPointerCapture(e.pointerId);
        const preview = () => {
          press.value = next(press.value ?? read(), step);
          input.value = format(press.value);
          press.timer = setTimeout(preview, 85);
        };
        press = { id: e.pointerId, before: input.value, timer: setTimeout(preview, 420) };
      });
      const inside = e => document.elementFromPoint(e.clientX, e.clientY) === btn;
      btn.addEventListener('pointermove', e => {
        if (press?.id === e.pointerId && !inside(e)) cancel();
      });
      btn.addEventListener('pointerup', e => {
        if (press?.id !== e.pointerId) return;
        const value = press.value ?? next(read(), step);
        cancel();
        if (inside(e)) commit(value);
      });
      for (const event of ['pointercancel', 'lostpointercapture']) btn.addEventListener(event, cancel);
      // Keyboard and assistive activation dispatch a click without a pointer.
      btn.addEventListener('click', e => { if (!e.detail) commit(next(read(), step)); });
    }
    window.addEventListener('blur', cancel);
    window.addEventListener('pagehide', cancel);
  }
  bindHandicap(exactHcpInput, {
    read: () => readHcpProfile().exact, save: exact => setHcpProfile({ exact }),
    next: (value, step) => normalizeExactHandicap((value ?? readHcp() ?? 18) + step),
    format: formatExactHcp, example: '18,7',
  });
  bindHandicap(hcp, {
    read: readHcp, save: setHcp,
    next: (value, step) => value === null ? 18 : Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, value + step)),
    format: value => value ?? '', example: '18',
  });

  /* ------------------------------------------------------------------ bag */
  const ladder = $('[data-bag-ladder]');
  const readBag = () => parseBag(readText(storage(), BAG_KEY, null));
  function showBag() {
    const bag = readBag();
    const carries = bag.filter(c => c.carry > 0).map(c => c.carry);
    const longest = Math.max(1, ...carries);
    $('[data-bag-summary]').textContent = `${bag.length} klubbor${carries.length ? ` · ${Math.min(...carries)}–${Math.max(...carries)} m carry` : ''}`;
    ladder.innerHTML = bag.map(club => {
      const putter = clubKind(club) === 'putter';
      return `<li${putter ? ' class="is-putter"' : ''}>
        <span class="bl-icon" aria-hidden="true">${clubIcon(clubAssetKey(club))}</span>
        <span class="bl-name">${esc(club.name)}</span>
        <span class="bl-bar" aria-hidden="true"><i style="width:${putter ? 0 : (100 * club.carry / longest).toFixed(1)}%"></i></span>
        <span class="bl-carry">${putter ? 'På green' : `${club.carry}<small> m</small>`}</span>
      </li>`;
    }).join('');
  }
  let editor = null;
  el.openBag = async draft => {
    try {
      if (!editor) {
        const { createBagEditor } = await import('../ui/bag-editor.mjs');
        editor = createBagEditor({
          getBag: readBag,
          persistsProfile: true,
          onClose: onBagClosed,
          onDraft: onBagDraft,
          onSave(clubs) {
            if (!savePlayerProfile('bag', clubs)) { saved('Bagen kunde inte sparas', false); return false; }
            showBag();
            saved('Bagen sparad');
          },
        });
      }
      editor.open(draft);
    } catch {
      saved('Bagen gick inte att öppna');
    }
  };
  el.leaveBag = () => editor?.leave();
  el.discardBag = () => editor?.discard();
  $('[data-bag-edit]').addEventListener('click', () => onBag ? onBag() : el.openBag());

  /* ----------------------------------------------------------------- data */
  let offlineCheck = 0;
  let offlineMenu = '';
  const offlineQuery = $('#settingsOfflineQuery');
  const offlineRows = new Map();
  function filterOffline() {
    const query = parseQuery(offlineQuery.value);
    let matches = 0;
    for (const { row, course, key } of offlineRows.values()) {
      row.hidden = !layoutMatches(course, key, query);
      if (!row.hidden) matches++;
    }
    for (const panel of el.querySelectorAll('[data-offline-club]')) {
      panel.hidden = !panel.querySelector('[data-offline-course]:not([hidden])');
    }
    $('[data-offline-results]').textContent = !query.query ? '' : !matches
      ? 'Ingen bana matchar sökningen.' : matches === 1 ? '1 bana' : matches + ' banor';
  }
  offlineQuery.addEventListener('input', filterOffline);
  offlineQuery.addEventListener('keydown', e => {
    if (e.key === 'Escape' && offlineQuery.value) {
      e.stopPropagation();
      e.preventDefault();
      offlineQuery.value = '';
      filterOffline();
    }
  });
  const transfers = new Map();
  const offlineLabels = {
    ready: ['Redo för spel offline', ''],
    repair: ['Filer saknas eller behöver uppdateras', 'Reparera'],
    unsaved: ['Finns inte på enheten', 'Spara offline'],
    unavailable: ['Kunde inte kontrollera filerna', 'Försök igen'],
  };
  function renderOfflineRow(row, state, message, action) {
    const button = row.querySelector('button'), link = row.querySelector('a');
    const focused = document.activeElement === button;
    row.dataset.state = state;
    const note = row.querySelector('small');
    if (note.textContent !== message) note.textContent = message;
    button.hidden = state === 'ready';
    button.setAttribute('aria-disabled', String(state === 'saving'));
    if (action) {
      button.textContent = action;
      button.setAttribute('aria-label', action + ' · ' + row.dataset.label);
    }
    link.hidden = state !== 'ready';
    if (focused && !link.hidden) link.focus({ preventScroll: true });
  }
  $('[data-offline-list]').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const row = button.closest('[data-offline-course]'), slug = row.dataset.offlineCourse;
    if (transfers.get(slug)?.state === 'saving') return;
    const progress = message => {
      if (transfers.get(slug)?.message === message) return;
      transfers.set(slug, { state: 'saving', message, action: 'Sparar…' });
      renderOfflineRow(row, 'saving', message, 'Sparar…');
    };
    progress('Förbereder offlinebanan…');
    try {
      const { saveOfflineLayout } = await import('../map/map-download.mjs');
      await saveOfflineLayout(slug, share => progress(`Sparar · ${Math.round(share * 100)} %`));
      transfers.delete(slug);
      renderOfflineRow(row, 'ready', ...offlineLabels.ready);
      checkOfflineCourses();
    } catch (error) {
      const message = 'Kunde inte spara banan. ' + error.message;
      transfers.set(slug, { state: 'error', message, action: 'Försök igen' });
      renderOfflineRow(row, 'error', message, 'Försök igen');
    }
  });
  async function checkOfflineCourses() {
    const check = ++offlineCheck;
    if ($('#set-offline').hidden) return;
    const available = courses.filter(course => course.status !== 'mapping');
    const clubs = groupCourses(available);
    const list = $('[data-offline-list]');
    const status = $('[data-offline-names]');
    const menu = clubs.map(club => {
      const multiple = club.courses.length > 1;
      const rows = club.courses.map(course => {
        const url = launchUrl(course.slug, 'map', { plan: { round: false } });
        const name = multiple ? layoutLabel(course) : club.name;
        const label = name === club.name ? name : club.name + ' · ' + name;
        return `<div class="set-row" data-offline-course="${esc(course.slug)}" data-label="${esc(label)}"><div class="set-label"><b>${esc(name)}</b><small role="status">Kontrollerar…</small></div>
          <button type="button" hidden class="set-link" id="settingsOffline-${esc(course.slug)}"></button>
          <a hidden class="set-link" href="${esc(url)}&amp;kopia=1" aria-label="Öppna karta · ${esc(label)}">Öppna karta</a></div>`;
      }).join('');
      return `<div class="set-panel" data-offline-club="${esc(club.id)}" role="group" aria-label="${esc(club.name)}">
        ${multiple ? `<h3 class="set-club-name">${esc(club.name)}</h3>` : ''}${rows}</div>`;
    }).join('');
    // Keep focus on a layout's action when cache verification reruns.
    if (menu !== offlineMenu) {
      offlineMenu = menu;
      list.innerHTML = menu;
      const bySlug = new Map(available.map(course => [course.slug, course]));
      offlineRows.clear();
      for (const row of list.querySelectorAll('[data-offline-course]')) {
        const course = bySlug.get(row.dataset.offlineCourse);
        offlineRows.set(course.slug, { row, course, key: courseSearchKey(course) });
      }
      offlineQuery.parentElement.hidden = !catalogueIsLarge(clubs);
      if (offlineQuery.parentElement.hidden) offlineQuery.value = '';
      if (offlineQuery.value) filterOffline();
    }
    const statuses = await Promise.all(available.map(course => savedCourseStatus(course.slug, { catalogue: course })));
    if (check !== offlineCheck) return;
    const ready = statuses.filter(value => value === 'ready').length;
    status.textContent = available.length
      ? `${ready} av ${available.length} ${available.length === 1 ? 'bana' : 'banor'} redo för spel utan täckning.`
      : 'Ingen banlista tillgänglig.';
    available.forEach((course, i) => {
      const { row } = offlineRows.get(course.slug);
      const transfer = transfers.get(course.slug);
      if (transfer && (transfer.state === 'saving' || statuses[i] !== 'ready')) {
        renderOfflineRow(row, transfer.state, transfer.message, transfer.action);
      } else {
        transfers.delete(course.slug);
        renderOfflineRow(row, statuses[i], ...(offlineLabels[statuses[i]] ?? offlineLabels.unavailable));
      }
    });
  }
  window.addEventListener('pageshow', () => { if (!el.hidden) checkOfflineCourses(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !el.hidden) checkOfflineCourses(); });
  function showData() {
    $('[data-rounds]').textContent = String(parseRounds(readText(storage(), MAP_KEYS.rounds, null)).length);
    $('[data-backup-undo]').hidden = !hasBackupUndo(storage());
    checkOfflineCourses();
  }

  /* ------------------------------------------------------------- backup
     Out as a file named by its day; in only after saying what it holds and
     what it replaces. */
  const fileInput = $('[data-backup-file]'), confirmBox = $('[data-backup-confirm]');
  const applyBackup = $('[data-backup-apply]'), backupText = $('[data-backup-text]');
  const continueLink = $('[data-backup-continue]'), cancelBackup = $('[data-backup-cancel]');
  let selection = 0, pending = null, backupOwner, moving = null;
  function closeBackup() {
    selection++;
    pending = null;
    moving = null;
    confirmBox.hidden = true;
    applyBackup.hidden = true;
    applyBackup.textContent = 'Läs in och ersätt';
    applyBackup.className = 'set-danger';
    cancelBackup.textContent = 'Avbryt';
    continueLink.hidden = true;
  }
  function backupProblem(message) {
    backupText.textContent = message;
    confirmBox.hidden = false;
    applyBackup.hidden = !pending;
  }
  $('[data-backup-save]').addEventListener('click', () => {
    closeBackup();
    try {
      const backup = exportBackup(storage());
      const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `banvy-${backup.exportedAt.slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 4000);
      saved(`Exporterade ${Object.keys(backup.data).length} poster`);
    } catch (error) { backupProblem(error.message); }
  });
  $('[data-backup-load]').addEventListener('click', () => { closeBackup(); fileInput.value = ''; fileInput.click(); });
  fileInput.addEventListener('change', async () => {
    closeBackup();
    const selected = selection, file = fileInput.files?.[0];
    if (!file) return;
    let read;
    try { read = readBackup(await file.text()); }
    catch { read = { ok: false, reason: 'Filen kunde inte läsas. Välj den igen.' }; }
    if (selected !== selection) return;
    if (!read.ok) { backupProblem(read.reason); return; }
    pending = read;
    const day = read.exportedAt ? new Date(read.exportedAt).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' }) : 'okänt datum';
    const rounds = parseRounds(read.entries.find(([key]) => key === MAP_KEYS.rounds)?.[1] ?? null).length;
    const account = backupOwner ? ' Inlästa spelaruppgifter synkas till ditt konto.' : '';
    const active = activeBackupRounds(read.entries).length > 0;
    const transfer = active && (read.accountRounds || backupOwner) ? ' En pågående kontorunda på en annan enhet tas över via startsidan.' : '';
    backupText.textContent = `Kopian från ${day} har ${rounds} ${rounds === 1 ? 'runda' : 'rundor'} och ${read.entries.length} poster. Motsvarande uppgifter på enheten ersätts. En ångerkopia sparas först.${account}${transfer}`;
    confirmBox.hidden = false;
    applyBackup.hidden = false;
  });
  cancelBackup.addEventListener('click', () => {
    const move = moving;
    closeBackup();
    if (!move) return;
    rememberMove(storage(), move.print);
    if (move.onward) location.assign(move.onward);
  });

  /* A visitor from the retired GitHub Pages address brings their data
     (shell/move-in.mjs): offered here once, with the file's checks and undo,
     before they go on to where their bookmark pointed. */
  function movedOn(move, message) {
    backupText.textContent = message;
    confirmBox.hidden = false;
    applyBackup.hidden = true;
    cancelBackup.textContent = 'Stäng';
    if (move.onward) { continueLink.href = move.onward; continueLink.hidden = false; }
  }
  function offerMove() {
    const arrival = takePendingMove();
    if (!arrival) return;
    closeBackup();
    const target = new URL(arrival.destination, location.href);
    const onward = target.pathname.replace(/index\.html$/, '') === import.meta.env.BASE_URL && !target.search && !target.hash
      ? null : arrival.destination;
    const move = { print: arrival.print, onward };
    const read = arrival.text === null ? { ok: false, reason: 'Uppgifterna från den gamla adressen kunde inte läsas.' } : readMove(arrival.text);
    if (!read.ok) {
      rememberMove(storage(), move.print);
      movedOn(move, `Banvy har flyttat hit från olovmelander.github.io. ${read.reason}`);
      return;
    }
    pending = read;
    moving = move;
    const here = storage();
    const replaces = read.entries.filter(([key, value]) => {
      const current = here?.getItem(key) ?? null;
      return current !== null && current !== value;
    }).length;
    const rounds = parseRounds(read.entries.find(([key]) => key === MAP_KEYS.rounds)?.[1] ?? null).length;
    const skipped = read.skipped.length ? ` ${read.skipped.length} skadade ${read.skipped.length === 1 ? 'post' : 'poster'} lämnades kvar.` : '';
    const account = backupOwner ? ' Inlästa spelaruppgifter synkas till ditt konto.' : '';
    backupText.textContent = `Banvy har flyttat hit från olovmelander.github.io. Därifrån kom ${rounds} ${rounds === 1 ? 'runda' : 'rundor'} och ${read.entries.length} poster.${skipped} `
      + (replaces ? `${replaces} av dem ersätter uppgifter som redan finns här. En ångerkopia sparas först.` : 'Inget här ersätts.')
      + `${account} Avbryter du erbjuds de inte igen.`;
    /* only a read-in that replaces something is the dangerous kind */
    applyBackup.textContent = replaces ? 'Läs in och ersätt' : 'Läs in';
    applyBackup.className = replaces ? 'set-danger' : 'set-primary';
    confirmBox.hidden = false;
    applyBackup.hidden = false;
  }
  const importMetadata = (changes, previous) => restoredSyncEntries(storage(), changes, previous);
  applyBackup.addEventListener('click', async () => {
    if (!pending) return;
    const selected = selection;
    applyBackup.disabled = true;
    try {
      const result = await prepareLiveBackup(pending.entries, pending.accountRounds);
      if (selected !== selection) return;
      const written = result.entries.length ? restoreBackup(storage(), result.entries, importMetadata) : 0;
      const move = moving;
      closeBackup();
      if (move) rememberMove(storage(), move.print);
      if (written) notifyLocalChange('backup-restored', { keys: result.entries.map(([key]) => key), durable: true });
      sync();
      saved(`Läste in ${written} poster`);
      if (result.courses.length) {
        const names = result.courses.map(slug => courses.find(c => c.slug === slug)?.name ?? slug).join(', ');
        backupProblem(`Läste in ${written} poster. Pågående runda på ${names} och dess slag lämnades orörda. Anslut till nätet och använd Byt enhet på startsidan för att ta över rundan.`);
        if (move?.onward) { continueLink.href = move.onward; continueLink.hidden = false; }
      } else if (move) movedOn(move, `Läste in ${written} poster från den gamla adressen. Ångra under Säkerhetskopia om något blev fel.`);
    } catch (error) { if (selected === selection) backupProblem(error.message); }
    finally { applyBackup.disabled = false; }
  });
  $('[data-backup-undo]').addEventListener('click', () => {
    closeBackup();
    try {
      const keys = undoBackup(storage(), importMetadata);
      notifyLocalChange('backup-restored', { keys, durable: true });
      sync();
      saved('Inläsningen ångrad');
    } catch (error) { backupProblem(error.message); }
  });

  const resetBtn = $('[data-reset]');
  const resetCancel = $('[data-reset-cancel]');
  const clearReset = () => {
    resetBtn.textContent = 'Återställ';
    resetBtn.classList.remove('is-armed');
    resetCancel.hidden = true;
  };
  resetCancel.addEventListener('click', () => {
    clearReset();
    resetBtn.focus();
  });
  resetBtn.addEventListener('click', () => {
    if (resetCancel.hidden) {
      resetBtn.textContent = 'Bekräfta återställning';
      resetBtn.classList.add('is-armed');
      resetCancel.hidden = false;
      return;
    }
    clearReset();
    try {
      replaceStoredValues(storage(), PREFERENCE_KEYS.map(key => [key, null]));
      saved('Återställt');
    } catch { saved('Återställningen misslyckades', false); }
    sync();
  });

  /* Back to what the page shows: after a reset, and whenever it is opened
     again (the map or the course may have changed a value meanwhile). */
  function sync() {
    const now = readSettings(storage());
    const storedDisplay = readText(storage(), MAP_KEYS.display);
    const fresh = displayChoices(storedDisplay, systemDisplay());
    Object.assign(display, fresh);
    sunMode = sunModeOf(storedDisplay);
    const values = {
      quality: now.quality, renderer: now.renderer, light: now.light, view: now.view,
      fps: readFrameCap(storage()), sunmode: sunMode, maplight: mapLight(storage()), mapdetail: mapDetail(storage()),
    };
    for (const [name, value] of Object.entries(values)) {
      for (const input of el.querySelectorAll(`input[name="${name}"]`)) input.checked = input.value === String(value);
    }
    showLightChoice('light');
    showLightChoice('maplight');
    const switches = { dev: readText(storage(), DEV_OVERLAY_KEY) === '1', large: display.large, left: display.left,
      hazards: mapSwitch(storage(), MAP_KEYS.hazards), rings: mapSwitch(storage(), MAP_KEYS.rings, '0'), contours: mapSwitch(storage(), MAP_KEYS.contours) };
    for (const [name, on] of Object.entries(switches)) { const input = el.querySelector(`[data-switch="${name}"]`); if (input) input.checked = on; }
    showHcpProfile();
    showHcp();
    showBag();
    showData();
  }

  /* ---------------------------------------------------------------- account */
  const accountPanel = $('[data-account-panel]');
  const dataSub = $('[data-data-sub]');
  let socialProfile = null;
  let profileUserId = null;
  let profileLoading = false;
  let profileError = '';
  let deleteOpen = false;

  async function loadSocialProfile(userId, force = false) {
    if (!userId) { socialProfile = null; profileUserId = null; profileError = ''; return; }
    if (!force && profileUserId === userId && (socialProfile || profileLoading)) return;
    profileUserId = userId;
    profileLoading = true;
    profileError = '';
    const res = await fetchProfile();
    if (profileUserId !== userId) return;
    profileLoading = false;
    if (res.ok && res.data?.profile) {
      socialProfile = res.data.profile;
      profileError = '';
    } else if (res.status !== 0) {
      profileError = res.error || '';
    }
    renderProfileSection();
  }

  function renderProfileSection() {
    const slot = accountPanel.querySelector('[data-social-profile]');
    if (!slot) return;
    if (profileLoading && !socialProfile) {
      slot.innerHTML = '<div class="set-row"><p class="set-account-note">Hämtar spelarprofil…</p></div>';
      return;
    }
    if (!socialProfile) {
      slot.innerHTML = profileError ? `<div class="set-row"><p class="set-account-err">${esc(profileError)}</p></div>` : '';
      return;
    }
    const p = socialProfile;
    slot.innerHTML = `
      <form class="set-row is-stacked set-profile-form" data-profile-form novalidate>
        <div class="set-label">
          <b>Spelarprofil &amp; topplistor</b>
          <small>Ditt visningsnamn och @användarnamn visas för vänner och om du väljer att synas på publika topplistor. Din e-postadress visas aldrig.</small>
        </div>
        <div class="set-profile-fields">
          <label class="set-field">
            <span>Visningsnamn</span>
            <input type="text" maxlength="32" autocomplete="nickname" data-prof-name value="${esc(p.displayName)}">
          </label>
          <label class="set-field">
            <span>Användarnamn</span>
            <span class="set-handle-wrap"><i>@</i><input type="text" maxlength="20" autocapitalize="off" autocomplete="off" spellcheck="false" data-prof-handle value="${esc(p.handle || '')}"></span>
          </label>
        </div>
        <p class="set-account-err" role="alert" data-prof-err></p>
        <div class="set-inline">
          <button class="set-primary" type="submit" data-prof-save>Spara profil</button>
          <a class="set-link" href="#vanner">Vänner &amp; inbjudningslänk →</a>
        </div>
      </form>
      <label class="set-row set-switch" for="sw-prof-public">
        <span class="set-label"><b>Visa mig på publika topplistor</b><small>Avstängt som standard. Dina vänner ser dig alltid på vänners topplistor.</small></span>
        <input id="sw-prof-public" type="checkbox" role="switch" data-prof-toggle="publicLeaderboards"${p.publicLeaderboards ? ' checked' : ''}>
      </label>
      ${p.hasGoogleImage ? `<label class="set-row set-switch" for="sw-prof-avatar">
        <span class="set-label"><b>Visa profilbild</b><small>Visar din Google-bild för vänner och på publika topplistor.</small></span>
        <input id="sw-prof-avatar" type="checkbox" role="switch" data-prof-toggle="showAvatar"${p.showAvatar ? ' checked' : ''}>
      </label>` : ''}
      <label class="set-row set-switch" for="sw-prof-stats">
        <span class="set-label"><b>Bidra till anonym banstatistik</b><small>Dina rundor ingår i bansnitt och hålsvårighet utan att ditt namn visas.</small></span>
        <input id="sw-prof-stats" type="checkbox" role="switch" data-prof-toggle="contributeCourseStats"${p.contributeCourseStats ? ' checked' : ''}>
      </label>`;

    const form = slot.querySelector('[data-profile-form]');
    const errEl = slot.querySelector('[data-prof-err]');
    const saveBtn = slot.querySelector('[data-prof-save]');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      errEl.textContent = '';
      const displayName = slot.querySelector('[data-prof-name]').value;
      const handle = slot.querySelector('[data-prof-handle]').value;
      saveBtn.disabled = true;
      const res = await updateProfile({ displayName, handle });
      saveBtn.disabled = false;
      if (!res.ok) {
        errEl.textContent = res.error || 'Kunde inte spara profilen.';
        return;
      }
      socialProfile = res.data.profile;
      renderProfileSection();
      saved('Profil sparad');
    });
    for (const toggle of slot.querySelectorAll('[data-prof-toggle]')) {
      toggle.addEventListener('change', async () => {
        const key = toggle.dataset.profToggle;
        const checked = toggle.checked;
        toggle.disabled = true;
        const res = await updateProfile({ [key]: checked });
        toggle.disabled = false;
        if (!res.ok) {
          toggle.checked = !checked;
          saved(res.error || 'Kunde inte spara valet', false);
          return;
        }
        socialProfile = res.data.profile;
        saved('Sparat');
      });
    }
  }

  function syncStatusText(cloud) {
    if (cloud.syncing) return { text: 'Synkar…', cls: ' is-syncing' };
    if (cloud.offline) return { text: cloud.dirty ? 'Offline · väntar på nät för att synka' : 'Offline · sparas lokalt', cls: ' is-pending' };
    if (cloud.dirty) return { text: 'Ändringar väntar på synk', cls: ' is-pending' };
    if (cloud.lastSyncedAt) {
      const time = new Date(cloud.lastSyncedAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
      return { text: `Synkad kl. ${time}`, cls: '' };
    }
    return { text: 'Ansluten', cls: '' };
  }

  function renderAccount(cloud) {
    const owner = cloud.user?.id ?? null;
    if (owner !== backupOwner) {
      backupOwner = owner;
      deleteOpen = false;
      socialProfile = null;
      profileUserId = null;
      closeBackup();
      $('[data-backup-undo]').hidden = !hasBackupUndo(storage());
    }
    accountPanel.hidden = !cloud.available;
    if (dataSub) {
      dataSub.textContent = cloud.user
        ? 'Rundor, slag, bag och handicap synkas med ditt konto. Säkerhetskopian nedan sparar allt lokalt.'
        : 'Allt sparas bara på den här enheten.';
    }
    if (!cloud.available) return;

    if (cloud.user) {
      const initial = (cloud.user.name || cloud.user.email || 'G').trim().charAt(0).toUpperCase();
      const avatar = cloud.user.image
        ? `<img class="set-avatar" src="${esc(cloud.user.image)}" alt="" referrerpolicy="no-referrer">`
        : `<span class="set-avatar" aria-hidden="true">${esc(initial)}</span>`;
      const status = syncStatusText(cloud);
      accountPanel.innerHTML = `
        <div class="set-row is-stacked">
          <div class="set-account-user">
            ${avatar}
            <div class="set-account-meta">
              <b>${esc(cloud.user.name || 'Golfare')}</b>
              <small>${esc(cloud.user.email)}</small>
            </div>
          </div>
          <span class="set-sync-pill${status.cls}">${esc(status.text)}</span>
          ${cloud.error ? `<p class="set-account-err" role="alert">${esc(cloud.error)}</p>` : ''}
          <div class="set-inline">
            <button class="set-primary" type="button" data-sync-now${cloud.syncing ? ' disabled' : ''}>${cloud.syncing ? 'Synkar…' : 'Synka nu'}</button>
            <button class="set-link" type="button" data-sign-out>Logga ut</button>
          </div>
        </div>
        <div data-social-profile></div>
        <div class="set-row is-stacked set-delete-row">
          <div class="set-label">
            <b>Radera konto</b>
            <small>Tar permanent bort ditt konto, alla synkade rundor, GPS-slag, din profil och dina vänskapskopplingar från Banvys databas.</small>
          </div>
          <button class="set-danger" type="button" data-delete-open${deleteOpen ? ' hidden' : ''}>Radera konto…</button>
          <div class="set-confirm set-delete-box" data-delete-box${deleteOpen ? '' : ' hidden'} role="alert">
            <p>Detta går inte att ångra. Vill du behålla en egen kopia av dina rundor och slag kan du spara en säkerhetskopia först.</p>
            <div class="set-inline">
              <button class="set-link" type="button" data-delete-backup>Spara säkerhetskopia först</button>
            </div>
            <label class="set-check">
              <input type="checkbox" data-delete-local checked>
              <span>Rensa även rundor och slag i den här webbläsaren</span>
            </label>
            <label class="set-field">
              <span>Skriv <b>RADERA</b> för att bekräfta</span>
              <input type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="RADERA" data-delete-confirm>
            </label>
            <p class="set-account-err" role="alert" data-delete-err></p>
            <div class="set-inline">
              <button class="set-danger is-armed" type="button" data-delete-submit disabled>Radera mitt konto permanent</button>
              <button class="set-link" type="button" data-delete-cancel>Avbryt</button>
            </div>
          </div>
        </div>`;
      accountPanel.querySelector('[data-sync-now]')?.addEventListener('click', async () => {
        const res = await syncNow();
        if (res.ok && !res.dirty) saved('Synkat');
      });
      accountPanel.querySelector('[data-sign-out]')?.addEventListener('click', async () => {
        const result = await signOutCloud();
        if (result.ok) saved('Utloggad');
      });

      const delOpenBtn = accountPanel.querySelector('[data-delete-open]');
      const delBox = accountPanel.querySelector('[data-delete-box]');
      const delInput = accountPanel.querySelector('[data-delete-confirm]');
      const delSubmit = accountPanel.querySelector('[data-delete-submit]');
      const delCancel = accountPanel.querySelector('[data-delete-cancel]');
      const delErr = accountPanel.querySelector('[data-delete-err]');
      const delLocal = accountPanel.querySelector('[data-delete-local]');
      accountPanel.querySelector('[data-delete-backup]')?.addEventListener('click', () => $('[data-backup-save]')?.click());
      delOpenBtn?.addEventListener('click', () => {
        deleteOpen = true;
        delOpenBtn.hidden = true;
        delBox.hidden = false;
        delInput.focus();
      });
      delCancel?.addEventListener('click', () => {
        deleteOpen = false;
        delBox.hidden = true;
        delOpenBtn.hidden = false;
        delInput.value = '';
        delSubmit.disabled = true;
        delErr.textContent = '';
      });
      delInput?.addEventListener('input', () => {
        delSubmit.disabled = delInput.value.trim().toUpperCase() !== 'RADERA';
        delErr.textContent = '';
      });
      delSubmit?.addEventListener('click', async () => {
        delSubmit.disabled = true;
        delErr.textContent = '';
        const res = await deleteAccountCloud({
          confirm: delInput.value.trim().toUpperCase(),
          clearLocalData: Boolean(delLocal?.checked),
        });
        if (!res.ok) {
          delErr.textContent = res.error || 'Kontot kunde inte raderas.';
          delSubmit.disabled = delInput.value.trim().toUpperCase() !== 'RADERA';
          return;
        }
        deleteOpen = false;
        sync();
        saved('Kontot har raderats');
      });

      renderProfileSection();
      if (!cloud.offline) loadSocialProfile(cloud.user.id);
      return;
    }

    const actions = [];
    if (cloud.google) {
      actions.push(`<button class="set-primary set-google-btn" type="button" data-google-login>${GOOGLE_MARK}<span>Logga in med Google</span></button>`);
    }
    if (cloud.devAuth) {
      actions.push(`<button class="${cloud.google ? 'set-link' : 'set-primary'}" type="button" data-dev-login>Testa lokalt konto (endast dev)</button>`);
    }
    const note = !cloud.google
      ? (cloud.devAuth
        ? '<p class="set-account-note">Google-inloggning aktiveras när GOOGLE_CLIENT_ID och GOOGLE_CLIENT_SECRET läggs till i .dev.vars eller Cloudflare. Du kan testa D1-synkning direkt med det lokala testkontot.</p>'
        : '<p class="set-account-note">Google-inloggning är inte konfigurerad på servern ännu.</p>')
      : '<p class="set-account-note">Rundor du redan spelat i den här webbläsaren slås ihop med ditt konto vid första inloggningen.</p>';

    accountPanel.innerHTML = `
      <div class="set-row is-stacked">
        <div class="set-label">
          <b>Skapa konto eller logga in</b>
          <small>Du kan alltid spela utan konto. Med konto följer rundor, statistik, klubblängder, bag och handicap med mellan mobil och dator.</small>
        </div>
        ${actions.length ? `<div class="set-inline">${actions.join('')}</div>` : ''}
        ${note}
        ${cloud.error ? `<p class="set-account-err" role="alert">${esc(cloud.error)}</p>` : ''}
      </div>`;

    accountPanel.querySelector('[data-google-login]')?.addEventListener('click', () => signInWithGoogle());
    accountPanel.querySelector('[data-dev-login]')?.addEventListener('click', async () => {
      const res = await signInDevLocal();
      if (res.ok) saved('Inloggad');
    });
  }

  subscribeCloud(renderAccount);
  addEventListener('banvy-sync-changed', () => sync());

  /* ----------------------------------------------------- nav and the way back */
  const navBtns = [...el.querySelectorAll('.set-nav [data-jump]')];
  // Apply the route before the hub restores a history entry's scroll and focus.
  el.selectSection = id => {
    clearReset();
    const section = SECTIONS.find(item => item.id === id || item.route === id) ?? SECTIONS[0];
    const openingOffline = section.id === 'set-offline' && $('#set-offline').hidden;
    for (const btn of navBtns) {
      const active = btn.dataset.jump === section.id;
      $('#' + btn.dataset.jump).hidden = !active;
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
    if (openingOffline) checkOfflineCourses();
    return $('#' + section.id);
  };
  el.focusSection = id => {
    const section = el.selectSection(id);
    el.scrollTop = 0;
    section.querySelector('h2').focus({ preventScroll: true });
  };
  for (const btn of navBtns) btn.addEventListener('click', () => {
    const section = SECTIONS.find(item => item.id === btn.dataset.jump);
    if (onSection && !btn.hasAttribute('aria-current')) onSection(section.route);
    else el.focusSection(section.id);
  });
  el.selectSection('spelare');
  $('[data-back]').addEventListener('click', () => onBack());

  sync();
  offerMove();
  el.refresh = () => { sync(); offerMove(); };
  return el;
}
