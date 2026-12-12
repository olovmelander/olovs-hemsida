import { getCloudState, savePlayerProfile, toggleFavoriteClub } from './cloud.mjs';
import { fetchCourseLeaderboard, fetchCourseStats } from './social-api.mjs';
import { readPlayCheckpoint } from '../play/play-rules.mjs';
import { ICONS } from './icons.js';
/* ===========================================================================
   Club & Course View (shell/course-sheet.js).
   A native <dialog>: desktop two-column split (poster gallery + details tabs
   on left, setup & primary CTA on right) and mobile full-height sheet with
   sticky layout switcher, live weather in hero, neutral segmented controls,
   compact horizontal setup row, and sticky Flag-Yellow primary CTA.
   =========================================================================== */
import '../styles/hub.css';
import '../styles/course-sheet.css';
import { MAX_HANDICAP, MIN_HANDICAP } from '../map/map-score.mjs';
import { savedCourseStatus } from '../map/map-offline-status.mjs';
import { parseRounds } from '../map/map-rounds.mjs';
import {
  LIGHTS, MAP_KEYS, MODES, NOW_LIGHT, PLAYER_DEFAULT_LIGHT, PLAY_CHARACTERS, PLAY_PALETTES, TEE_KEY, courseSessions, liveRound, offlineCourses, readFavoriteClubs, readSettings, readText, savedTee,
  sessionBadge, sessionPosition, teeColour, writeText,
} from './settings-store.mjs';
import { bestScorecard, perEighteen, perHole } from './stats-model.mjs';
import { COURSE_LOCATIONS } from './course-places.mjs';
import { loadScorecard } from './course-scorecard.mjs';
import { hubUrl } from './router.js';
import { clubIdFor, clubLayouts, layoutLabel } from './course-clubs.mjs';
import { formatExactHcp, formatRating, parseHcpProfile, resolvePlayingHandicap } from './course-ratings.mjs';
import { courseWeather, weatherLine } from './course-weather.mjs';

const BASE = import.meta.env.BASE_URL;
const storage = () => { try { return localStorage; } catch { return null; } };
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CLOSE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const PREV = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';
const NEXT = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const ICON = {
  play: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20.5c3.2-1.6 10.8-1.6 14 0"/><path d="M15.5 3.5v13"/><path d="M15.5 3.8l4.6 1.9-4.6 1.9"/><circle cx="8.5" cy="16.6" r="1.6"/></svg>',
  detailed: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9z"/><path d="M3.8 7.6 12 12.2l8.2-4.6M12 12.2v8.8"/></svg>',
  map: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s6.5-5.9 6.5-11.2a6.5 6.5 0 1 0-13 0C5.5 15.1 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/></svg>',
};
const MODE_SHORT = { detailed: 'Detaljerad 3D', map: 'Lätt 3D', play: 'Simulator' };
const SUB = { detailed: 'Full 3D-grafik', map: 'GPS & score', play: 'Spela slag för slag' };
const CHARACTER_KEY = 'banvy-play-character';
const PALETTE_KEY = 'banvy-play-palette';
const HANDED_KEY = 'banvy-play-handed';
const WIND = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4M6 10l6-6 6 6"/></svg>';

const signed = value => (Math.abs(value) < 0.05 ? '±0' : `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(1).replace('.', ',')}`);

export function createCourseSheet({ courses, lines = {}, onLaunch, onDismiss = null, onEdit = null, onLayout = null, lobby = false }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'courseSheet';
  dialog.className = 'cs';
  dialog.classList.toggle('cs-lobby', lobby);
  dialog.setAttribute('aria-labelledby', 'csTitle');
  document.body.append(dialog);

  let restoreScroll = 0, restoreFocus = '';
  let layoutDrafts = new Map(), hcpManualOverride = false;
  let expanded = [];
  let activeTab = 'card';
  let boardState = { scope: 'public', metric: 'stroke', period: 'season', holes: 'full' };
  let boardSeq = 0;
  let course = null, plan = null, card = null, guideShown = false, mine = null, activeRound = null, checkpoint = null, guideHole = 1;

  function history(slug) {
    const rounds = parseRounds(readText(storage(), MAP_KEYS.rounds, null)).filter(r => r.course === slug);
    if (!rounds.length) return null;
    const scores = rounds.map(perEighteen).filter(Number.isFinite);
    return {
      rounds: rounds.length,
      average: scores.length ? scores.reduce((s, v) => s + v, 0) / scores.length : null,
      best: bestScorecard(rounds),
      last: rounds.map(r => r.date).sort().at(-1),
      holes: perHole(rounds),
    };
  }

  function selectTab(nextTab, notify = true) {
    const tabs = [...dialog.querySelectorAll('[data-cs-tab]')];
    const target = tabs.find(btn => btn.dataset.csTab === nextTab && !btn.hidden) ?? tabs.find(btn => !btn.hidden);
    if (!target) return;
    activeTab = target.dataset.csTab;
    for (const btn of tabs) {
      const selected = btn.dataset.csTab === activeTab;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    }
    for (const pane of dialog.querySelectorAll('[data-cs-pane]')) {
      pane.hidden = pane.dataset.csPane !== activeTab;
    }
    if (activeTab === 'guide') showHole(guideHole, false);
    if (activeTab === 'board') loadCourseBoard();
    if (notify) onEdit?.();
  }

  async function loadCourseBoard() {
    const pane = dialog.querySelector('[data-cs-board]');
    if (!pane || !course) return;
    const cloud = getCloudState();
    const slug = course.slug;
    const seq = ++boardSeq;
    const isEighteen = (course.holes || 18) >= 18;
    if (!isEighteen && boardState.holes === '9') boardState.holes = 'full';
    if (!cloud.user && boardState.scope === 'friends') boardState.scope = 'public';

    const dec1 = (v, d = 1) => v.toFixed(d).replace('.', ',');
    const sgn = (v, d = 1) => (Math.abs(v) < 0.5 * 10 ** -d ? '±0' : `${v > 0 ? '+' : '−'}${dec1(Math.abs(v), d)}`);
    const sgnInt = v => (v === 0 ? '±0' : `${v > 0 ? '+' : '−'}${Math.abs(v)}`);
    const pct = v => (v == null ? '–' : `${Math.round(v * 100)}\u00a0%`);

    pane.innerHTML = `<div class="cs-board-controls">
      <div class="seg cs-board-seg" role="radiogroup" aria-label="Urval">
        <label class="seg-opt"><input type="radio" name="cs-lb-scope" value="friends"${boardState.scope === 'friends' ? ' checked' : ''}><span>Vänner</span></label>
        <label class="seg-opt"><input type="radio" name="cs-lb-scope" value="public"${boardState.scope === 'public' ? ' checked' : ''}><span>Publik</span></label>
      </div>
      <div class="seg cs-board-seg" role="radiogroup" aria-label="Poängform">
        <label class="seg-opt"><input type="radio" name="cs-lb-metric" value="stroke"${boardState.metric === 'stroke' ? ' checked' : ''}><span>Mot par</span></label>
        <label class="seg-opt"><input type="radio" name="cs-lb-metric" value="stableford"${boardState.metric === 'stableford' ? ' checked' : ''}><span>Poäng</span></label>
      </div>
      <div class="seg cs-board-seg" role="radiogroup" aria-label="Period">
        <label class="seg-opt"><input type="radio" name="cs-lb-period" value="season"${boardState.period === 'season' ? ' checked' : ''}><span>I år</span></label>
        <label class="seg-opt"><input type="radio" name="cs-lb-period" value="all"${boardState.period === 'all' ? ' checked' : ''}><span>Allt</span></label>
      </div>
      ${isEighteen ? `<div class="seg cs-board-seg" role="radiogroup" aria-label="Antal hål">
        <label class="seg-opt"><input type="radio" name="cs-lb-holes" value="full"${boardState.holes === 'full' ? ' checked' : ''}><span>18 hål</span></label>
        <label class="seg-opt"><input type="radio" name="cs-lb-holes" value="9"${boardState.holes === '9' ? ' checked' : ''}><span>9 hål</span></label>
      </div>` : ''}
    </div>
    <div class="cs-board-body" data-cs-board-body><p class="cs-card-note">Hämtar topplista och banstatistik…</p></div>`;

    for (const input of pane.querySelectorAll('input[type="radio"]')) {
      input.addEventListener('change', () => {
        if (input.name === 'cs-lb-scope') boardState.scope = input.value;
        else if (input.name === 'cs-lb-metric') boardState.metric = input.value;
        else if (input.name === 'cs-lb-period') boardState.period = input.value;
        else if (input.name === 'cs-lb-holes') boardState.holes = input.value;
        loadCourseBoard();
      });
    }

    const target = pane.querySelector('[data-cs-board-body]');
    if (!cloud.available || cloud.offline) {
      target.innerHTML = `<p class="cs-card-note">${cloud.offline ? 'Anslut till nätet för att se topplistor och banstatistik.' : 'Topplistor och banstatistik kräver Banvys molntjänst.'}</p>`;
      return;
    }

    const [lbRes, stRes] = await Promise.all([
      boardState.scope === 'friends' && !cloud.user
        ? Promise.resolve({ ok: false, status: 401, error: 'Logga in för att se vänners topplista.' })
        : fetchCourseLeaderboard(slug, boardState),
      fetchCourseStats(slug, { period: boardState.period }),
    ]);
    if (seq !== boardSeq || course?.slug !== slug) return;

    const lbHtml = (() => {
      if (!lbRes.ok) {
        const loginLink = lbRes.status === 401 ? ` <a class="cs-past-more" href="${hubUrl('installningar/konto')}">Logga in →</a>` : '';
        return `<p class="cs-card-note">${esc(lbRes.error || 'Kunde inte hämta topplistan.')}${loginLink}</p>`;
      }
      const { entries = [], myEntry = null, metric } = lbRes.data;
      const fmtScore = e => (metric === 'stableford'
        ? `<b>${e.points} p</b><small>${e.strokes} slag</small>`
        : `<b>${sgnInt(e.toPar)}</b><small>${e.strokes} slag</small>`);
      const rowHtml = (e, extra = '') => `<li class="cs-lb-row${e.isSelf ? ' is-self' : ''}${extra ? ` ${extra}` : ''}">
        <span class="cs-lb-rank">#${e.rank}</span>
        <span class="cs-lb-who"><b>${esc(e.displayName)}</b><small>${e.handle ? `@${esc(e.handle)}` : ''}${e.playedDate ? ` · ${esc(e.playedDate)}` : ''}${e.tee ? ` · Tee ${esc(e.tee)}` : ''}</small></span>
        <span class="cs-lb-score">${fmtScore(e)}</span>
      </li>`;
      const topEntries = entries.slice(0, 5);
      const list = topEntries.length
        ? `<ol class="cs-lb-list">${topEntries.map(e => rowHtml(e)).join('')}</ol>${entries.length > 5 ? `<p class="cs-card-note">Visar topp 5 av ${entries.length} spelare.</p>` : ''}`
        : `<p class="cs-card-note">${boardState.scope === 'friends'
          ? 'Inga kvalificerade vänrundor här än. <a class="cs-past-more" href="' + hubUrl('vanner') + '">Bjud in vänner →</a>'
          : 'Inga publika kvalificerade rundor här ännu.'}</p>`;
      const myBelowTop = myEntry && !topEntries.some(e => e.isSelf) && (boardState.scope === 'friends' || myEntry.isPublic);
      const privateNote = boardState.scope === 'public' && myEntry && !myEntry.isPublic
        ? `<div class="cs-lb-private">
            <span class="cs-lb-private-lbl">Din bästa runda (endast synlig för dig)</span>
            <ol class="cs-lb-list">${rowHtml(myEntry)}</ol>
            <a class="cs-past-more" href="${hubUrl('installningar/konto')}">Aktivera publika topplistor i Inställningar →</a>
          </div>`
        : myBelowTop
          ? `<div class="cs-lb-private"><span class="cs-lb-private-lbl">Din placering</span><ol class="cs-lb-list">${rowHtml(myEntry)}</ol></div>`
          : (boardState.scope === 'public' && cloud.user && !entries.some(e => e.isSelf) && !myEntry
            ? `<p class="cs-card-note">Spela en komplett runda utan strukna hål (eller med handicap för poäng) för att kvala in.</p>`
            : '');
      return `${list}${privateNote}`;
    })();

    const statsHtml = (() => {
      if (!stRes.ok) return '';
      const d = stRes.data;
      if (!d.enoughData || !d.summary) {
        return `<div class="cs-cstats">
          <h3>Anonym banstatistik</h3>
          <p class="cs-card-note">Bansnitt visas när minst ${d.minPlayers} spelare registrerat rundor här (${d.uniquePlayers} av ${d.minPlayers} hittills).</p>
        </div>`;
      }
      const s = d.summary;
      return `<div class="cs-cstats">
        <h3>Anonym banstatistik <small>· ${d.totalRounds} rundor · ${d.uniquePlayers} spelare</small></h3>
        <div class="cs-past">
          <div><span>Snitt / 18</span><b>${s.avgToParPer18 != null ? sgn(s.avgToParPer18) : '–'}</b></div>
          <div><span>Fairway</span><b>${pct(s.fairwayRate)}</b></div>
          <div><span>GIR</span><b>${pct(s.girRate)}</b></div>
          <div><span>Puttar / gr</span><b>${s.puttsPerGreen != null ? dec1(s.puttsPerGreen, 2) : '–'}</b></div>
        </div>
        ${s.hardestHole ? `<p class="cs-card-note">Svåraste hål: <b>Hål ${s.hardestHole.holeN}</b> (par ${s.hardestHole.par}, ${sgn(s.hardestHole.avgToPar, 2)})${s.easiestHole && s.easiestHole.holeN !== s.hardestHole.holeN ? ` · Snällast: <b>Hål ${s.easiestHole.holeN}</b> (${sgn(s.easiestHole.avgToPar, 2)})` : ''}</p>` : ''}
      </div>`;
    })();

    const fullBoardLink = `<div class="cs-board-foot">
      <a class="cs-ghost cs-board-more" href="${hubUrl(`statistik/banor/${encodeURIComponent(slug)}`)}">Öppna full banstatistik &amp; topplista →</a>
    </div>`;

    target.innerHTML = `${lbHtml}${statsHtml}${fullBoardLink}`;
  }

  function render() {
    const c = course;
    const place = COURSE_LOCATIONS[c.slug];
    const tees = c.tees?.names ?? [];
    const photos = Math.max(1, c.photos || 1);
    const startingHoles = [...new Set([1, ...(c.holes >= 18 ? [10] : []), plan.hole])].sort((a, b) => a - b);
    const simFormats = [
      { id: 'full', label: `${c.holes} hål` },
      ...(c.holes >= 18 ? [{ id: 'front9', label: 'Första 9' }, { id: 'back9', label: 'Sista 9' }] : []),
      { id: 'quick3', label: 'Snabb 3' },
      { id: 'single', label: 'Enskilt hål' },
      { id: 'custom', label: 'Välj hål' },
      { id: 'par3', label: 'Par 3' },
    ];
    if (!simFormats.some(f => f.id === plan.format)) plan.format = 'full';
    const holeButtons = Array.from({ length: c.holes }, (_, idx) => {
      const n = idx + 1;
      const selected = plan.format === 'custom' ? plan.customHoles.includes(n) : plan.hole === n;
      return `<button type="button" class="cs-hole-chip" data-sim-hole="${n}" aria-pressed="${selected}"><span>${n}</span><small data-hole-par="${n}"></small></button>`;
    }).join('');
    const openIf = name => expanded.includes(name) ? ' open' : '';
    const layouts = clubLayouts(courses, c.slug).filter(layout => layout.status !== 'mapping' || layout.slug === c.slug);
    const past = history(c.slug);
    mine = past?.holes?.length ? { holes: new Map(past.holes.map(h => [h.n, h])), rounds: past.rounds } : null;
    const settings = readSettings(storage());
    const hcpProfile = parseHcpProfile(readText(storage(), MAP_KEYS.hcpProfile, ''));
    const hcpText = readText(storage(), MAP_KEYS.handicap, '');
    const storedFallbackHcp = hcpText !== '' && Number.isFinite(Number(hcpText)) ? Number(hcpText) : null;
    const resolvedInitial = resolvePlayingHandicap({
      slug: c.slug,
      teeName: tees[plan.tee],
      hcpProfile,
      fallbackHandicap: storedFallbackHcp,
      holesToPlay: c.holes === 9 ? 9 : 18,
    });
    if (!lobby) hcpManualOverride = false;
    if (plan.handicap === undefined) plan.handicap = resolvedInitial.handicap;
    else if (resolvedInitial.auto && !hcpManualOverride) plan.handicap = resolvedInitial.handicap;
    plan.light = plan.light ?? settings.light;
    const lightTile = (key, label, sky) => `<label class="cs-light${key === NOW_LIGHT.player ? ' is-now' : ''}">
      <input type="radio" id="csLight-${key}" name="cs-light" value="${key}"${plan.light === key ? ' checked' : ''}>
      <span class="cs-light-sky" aria-hidden="true"${sky ? ` style="--z:${sky[0]};--h:${sky[1]};--g:${sky[2]}"` : ''}></span><span>${label}</span></label>`;

    dialog.innerHTML = `
      <form method="dialog" class="cs-shell">
        <div class="cs-media">
          <div class="cs-slides" aria-hidden="true">${Array.from({ length: photos }, (_, i) =>
            `<i class="${i === 0 ? 'is-on' : ''}" data-src="${BASE}courses/${c.slug}/hero-${i + 1}.webp"></i>`).join('')}</div>
          <div class="cs-media-shade" aria-hidden="true"></div>
          <div class="cs-media-top">
            <button type="button" class="cs-close" data-close aria-label="Stäng och återvänd till klubbar">
              <span class="cs-close-back">${PREV}<span>Klubbar</span></span>
              <span class="cs-close-x">${CLOSE}</span>
            </button>
            <button type="button" class="cs-round-btn cs-fav${readFavoriteClubs(storage()).includes(clubIdFor(c.slug)) ? ' is-on' : ''}" data-cs-fav aria-pressed="${readFavoriteClubs(storage()).includes(clubIdFor(c.slug))}" aria-label="${esc(readFavoriteClubs(storage()).includes(clubIdFor(c.slug)) ? `Ta bort ${c.club || layoutLabel(c)} från favoriter` : `Spara ${c.club || layoutLabel(c)} som favorit`)}" title="${esc(readFavoriteClubs(storage()).includes(clubIdFor(c.slug)) ? 'Ta bort favorit' : 'Spara som favorit')}">${ICONS.star(18, readFavoriteClubs(storage()).includes(clubIdFor(c.slug)))}</button>
            ${photos > 1 ? `<div class="cs-slide-nav">
              <button type="button" class="cs-round-btn" data-slide="-1" aria-label="Föregående bild">${PREV}</button>
              <span class="cs-sr" aria-live="polite" data-photo-count>Bild 1 av ${photos}</span>
              <span class="cs-dots" aria-hidden="true">${Array.from({ length: photos }, (_, i) => `<i class="${i === 0 ? 'is-on' : ''}"></i>`).join('')}</span>
              <button type="button" class="cs-round-btn" data-slide="1" aria-label="Nästa bild">${NEXT}</button>
            </div>` : ''}
          </div>
          <div class="cs-media-text">
            <div class="cs-where-row">
              <p class="cs-where">${esc(c.club)}${place?.city ? ` · ${esc(place.city)}` : ''}</p>
              <p class="cs-hero-weather" data-weather hidden></p>
            </div>
            <h2 class="cs-title" id="csTitle">${esc(layoutLabel(c))}</h2>
            <dl class="cs-facts">
              <div><dt>Par</dt><dd>${c.par}</dd></div>
              <div><dt>Hål</dt><dd>${c.holes}</dd></div>
              <div><dt>Meter</dt><dd class="is-wait" data-length>····</dd></div>
            </dl>
          </div>
        </div>

        <div class="cs-form">
          ${layouts.length > 1 ? `<div class="cs-layouts-sticky" data-layouts>
            <fieldset class="cs-field cs-layouts-field">
              <legend class="cs-sr">Bana på ${esc(c.club)}</legend>
              <div class="cs-layouts">${layouts.map(layout => `
                <label class="cs-layout"><input type="radio" id="csLayout-${esc(layout.slug)}" name="cs-layout" value="${esc(layout.slug)}"${layout.slug === c.slug ? ' checked' : ''}>
                  <span><b>${esc(layoutLabel(layout))}</b><small data-layout-state="${esc(layout.slug)}"></small></span></label>`).join('')}
              </div>
            </fieldset>
          </div>` : ''}

          <div class="cs-scroll">
            <fieldset class="cs-field cs-mode-field">
              <legend id="csModeTitle">Spela i</legend>
              <div class="cs-modes">${Object.entries(MODES).map(([key]) => `
                <label class="cs-mode"><input type="radio" id="csMode-${key}" name="cs-mode" value="${key}"${plan.mode === key ? ' checked' : ''}>
                  <span class="cs-mode-icon">${ICON[key]}</span><span class="cs-mode-text"><b>${MODE_SHORT[key]}</b><small>${SUB[key]}</small></span></label>`).join('')}
              </div>
            </fieldset>

            ${tees.length ? `<fieldset class="cs-field">
              <legend data-tee-legend>Tee</legend>
              <div class="cs-tees">${tees.map((name, i) => `
                <label class="cs-tee"><input type="radio" id="csTee-${i}" name="cs-tee" value="${i}"${plan.tee === i ? ' checked' : ''}>
                  <span class="cs-tee-option"><b><i style="background:${teeColour(c.tees.cols?.[i])}"></i>${esc(name)}</b>
                    <small data-tee-metres></small></span></label>`).join('')}
              </div>
            </fieldset>` : ''}

            <div class="cs-setup-row" data-round-setup>
              <fieldset class="cs-field cs-start-field" data-only="detailed map">
                <legend>Starta på</legend>
                <div class="seg cs-seg">${startingHoles.map(n => `<label class="seg-opt"><input type="radio" id="csStart-${n}" name="cs-hole" value="${n}"${plan.hole === n ? ' checked' : ''}><span>Hål ${n}</span></label>`).join('')}</div>
              </fieldset>

              <fieldset class="cs-field" data-only="play">
                <legend>Spelformat</legend>
                <div class="cs-formats">${simFormats.map(f => `<label class="cs-format"><input type="radio" id="csFormat-${f.id}" name="cs-format" value="${f.id}"${plan.format === f.id ? ' checked' : ''}><span>${f.label}</span></label>`).join('')}</div>
              </fieldset>

              <fieldset class="cs-field cs-hcp-field" data-only="map play">
                <legend>Spelhandicap</legend>
                <div class="stepper cs-stepper-compact" role="group" aria-label="Spelhandicap">
                  <button type="button" data-hcp-step="-1" aria-label="Sänk spelhandicap">−</button>
                  <input type="number" id="csHandicap" inputmode="numeric" min="${MIN_HANDICAP}" max="${MAX_HANDICAP}" step="1" data-hcp aria-label="Spelhandicap" placeholder="–" value="${plan.handicap ?? ''}">
                  <button type="button" data-hcp-step="1" aria-label="Höj spelhandicap">+</button>
                </div>
                <p class="cs-hcp-note" data-hcp-note></p>
              </fieldset>
            </div>

            <fieldset class="cs-field cs-hole-picker" data-only="play" data-hole-picker>
              <div class="cs-hole-meta"><legend style="margin:0" data-hole-picker-legend>Välj hål</legend><button type="button" data-hole-clear hidden>Rensa urval</button></div>
              <div class="cs-hole-grid" data-hole-grid>${holeButtons}</div>
            </fieldset>

            <details class="cs-collapse" data-disclosure="options" data-only="detailed play"${openIf('options')}>
              <summary id="csOptionsTitle"><b data-options-label></b><span data-light-label></span></summary>
              <div class="cs-section-body">
                <fieldset class="cs-field" data-only="play">
                  <legend>Golfare</legend>
                  <div class="seg cs-seg">${PLAY_CHARACTERS.map(ch => `<label class="seg-opt"><input type="radio" id="csGolfer-${ch.id}" name="cs-character" value="${ch.id}"${plan.character === ch.id ? ' checked' : ''}><span>${ch.label}</span></label>`).join('')}</div>
                </fieldset>

                <fieldset class="cs-field" data-only="play">
                  <legend>Klädpalett</legend>
                  <div class="cs-palettes">${PLAY_PALETTES.map(p => `<label class="cs-palette"><input type="radio" id="csPalette-${p.id}" name="cs-palette" value="${p.id}"${plan.palette === p.id ? ' checked' : ''}><span><i style="background:${p.swatch}"></i>${p.label}</span></label>`).join('')}</div>
                </fieldset>

                <div class="cs-setup-row" data-only="play">
                  <fieldset class="cs-field">
                    <legend>Spelhand</legend>
                    <div class="seg cs-seg">
                      <label class="seg-opt"><input type="radio" name="cs-handed" value="right"${plan.handed !== 'left' ? ' checked' : ''}><span>Höger</span></label>
                      <label class="seg-opt"><input type="radio" name="cs-handed" value="left"${plan.handed === 'left' ? ' checked' : ''}><span>Vänster</span></label>
                    </div>
                  </fieldset>
                  <fieldset class="cs-field">
                    <legend>Mulligan</legend>
                    <div class="seg cs-seg">
                      <label class="seg-opt"><input type="radio" name="cs-mulligan" value="off"${!plan.mulligans ? ' checked' : ''}><span>Av</span></label>
                      <label class="seg-opt"><input type="radio" name="cs-mulligan" value="on"${plan.mulligans ? ' checked' : ''}><span>På</span></label>
                    </div>
                  </fieldset>
                </div>

                <fieldset class="cs-field" data-only="detailed play">
                  <legend>Ljus</legend>
                  <div class="cs-lights">
                    ${lightTile(NOW_LIGHT.player, 'Nu', null)}
                    ${LIGHTS.map(light => lightTile(light.player, light.label, light.sky)).join('')}
                  </div>
                </fieldset>
              </div>
            </details>

            <section class="cs-offline-tools" data-only="map" aria-label="Offlinebana">
              <p class="cs-hint" role="status" data-offline-status></p>
              <button type="button" class="cs-ghost" id="csOffline" data-offline-action hidden>Kontrollera offlinebanan</button>
            </section>

            <section class="cs-details" aria-label="Bandetaljer">
              <div class="cs-tabs" role="tablist" aria-label="Visa om banan">
                <button type="button" role="tab" id="csCardTitle" data-cs-tab="card" aria-controls="csPaneCard" aria-selected="true">Scorekort</button>
                <button type="button" role="tab" id="csGuideTitle" data-cs-tab="guide" aria-controls="csPaneGuide" aria-selected="false" data-guide-wrap hidden>Banguide</button>
                <button type="button" role="tab" id="csBoardTitle" data-cs-tab="board" aria-controls="csPaneBoard" aria-selected="false">Topplista</button>
                <button type="button" role="tab" id="csInfoTitle" data-cs-tab="info" aria-controls="csPaneInfo" aria-selected="false">Om &amp; historik</button>
              </div>

              <div class="cs-pane" id="csPaneCard" role="tabpanel" aria-labelledby="csCardTitle" data-cs-pane="card">
                <div class="cs-card" data-card><p class="cs-card-note">Hämtar scorekortet …</p></div>
              </div>

              <div class="cs-pane" id="csPaneGuide" role="tabpanel" aria-labelledby="csGuideTitle" data-cs-pane="guide" hidden>
                <div class="cs-guide-head">
                  <span class="cs-legend">Hål för hål</span>
                  <div class="cs-guide-nav">
                    <button type="button" class="cs-round-btn" data-guide-step="-1" aria-label="Föregående hål">${PREV}</button>
                    <button type="button" class="cs-round-btn" data-guide-step="1" aria-label="Nästa hål">${NEXT}</button>
                  </div>
                </div>
                <ol class="cs-guide" data-guide tabindex="0" aria-label="Hålen ett i taget"></ol>
              </div>

              <div class="cs-pane" id="csPaneBoard" role="tabpanel" aria-labelledby="csBoardTitle" data-cs-pane="board" hidden>
                <div class="cs-section-body" data-cs-board></div>
              </div>

              <div class="cs-pane" id="csPaneInfo" role="tabpanel" aria-labelledby="csInfoTitle" data-cs-pane="info" hidden>
                <div class="cs-section-body">
                  ${lines[c.slug] || c.description || c.boot ? `<p class="cs-line">${esc(c.description || lines[c.slug] || c.boot)}</p>` : ''}
                  ${past ? `<div class="cs-past" aria-label="Dina rundor här">
                    <div><span>Rundor här</span><b>${past.rounds}</b></div>
                    <div><span>Bästa / 18</span><b>${past.best ? signed(past.best.perEighteen) : '–'}</b>${past.best ? `<small>${past.best.strokes} slag på ${past.best.holes} hål</small>` : ''}</div>
                    <div><span>Snitt / 18</span><b>${past.average !== null ? signed(past.average) : '–'}</b></div>
                    <a id="csPastStats" class="cs-past-more" href="${hubUrl(`statistik/${encodeURIComponent(c.slug)}`)}">Hål för hål i Statistik<span aria-hidden="true">→</span></a>
                  </div>` : '<p class="cs-card-note">Inga sparade rundor på banan ännu.</p>'}
                </div>
              </div>
            </section>
            <p class="cs-hint" role="status" data-hint></p>
          </div>

          <div class="cs-actions">
            <button type="button" class="cs-go" id="csLaunch" data-go></button>
            <button type="button" class="cs-ghost" id="csNewSimulator" data-new-sim hidden>Starta ny simulering</button>
            <div class="cs-actions-row" data-only="play">
              <button type="button" class="cs-ghost" id="csPractice" data-practice>Träna slag</button>
              <button type="button" class="cs-ghost" id="csNtp" data-ntp>Närmast hål</button>
            </div>
            <button type="button" class="cs-ghost" id="csPreview" data-look data-only="map">Bara titta på banan</button>
          </div>
        </div>
      </form>`;

    let slide = 0;
    const slides = [...dialog.querySelectorAll('.cs-slides i')];
    const dots = [...dialog.querySelectorAll('.cs-dots i')];
    const paint = i => { const s = slides[i]; if (s?.dataset.src) { s.style.backgroundImage = `url('${s.dataset.src}')`; delete s.dataset.src; } };
    paint(0);
    const show = i => {
      slide = (i + slides.length) % slides.length;
      paint(slide);
      slides.forEach((s, k) => s.classList.toggle('is-on', k === slide));
      dots.forEach((d, k) => d.classList.toggle('is-on', k === slide));
      const count = dialog.querySelector('[data-photo-count]');
      if (count) count.textContent = `Bild ${slide + 1} av ${photos}`;
    };
    for (const btn of dialog.querySelectorAll('[data-slide]')) {
      btn.addEventListener('click', () => show(slide + Number(btn.dataset.slide)));
    }

    for (const disclosure of dialog.querySelectorAll('[data-disclosure]')) {
      disclosure.addEventListener('toggle', () => {
        if (!dialog.open) return;
        onEdit?.();
      });
    }

    const favBtn = dialog.querySelector('[data-cs-fav]');
    if (favBtn) {
      const clubKey = clubIdFor(c.slug);
      const clubLabel = c.club || layoutLabel(c);
      favBtn.addEventListener('click', () => {
        const { active } = toggleFavoriteClub(clubKey);
        favBtn.classList.toggle('is-on', active);
        favBtn.classList.remove('is-pop');
        if (active) { void favBtn.offsetWidth; favBtn.classList.add('is-pop'); }
        favBtn.setAttribute('aria-pressed', String(active));
        favBtn.setAttribute('aria-label', active ? `Ta bort ${clubLabel} från favoriter` : `Spara ${clubLabel} som favorit`);
        favBtn.title = active ? 'Ta bort favorit' : 'Spara som favorit';
        favBtn.innerHTML = ICONS.star(18, active);
      });
    }

    const tabList = dialog.querySelector('.cs-tabs');
    for (const tabBtn of dialog.querySelectorAll('[data-cs-tab]')) {
      tabBtn.addEventListener('click', () => selectTab(tabBtn.dataset.csTab));
    }
    tabList?.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const visible = [...dialog.querySelectorAll('[data-cs-tab]:not([hidden])')];
      const idx = visible.findIndex(b => b.dataset.csTab === activeTab);
      if (idx < 0) return;
      e.preventDefault();
      const next = visible[(idx + (e.key === 'ArrowRight' ? 1 : visible.length - 1)) % visible.length];
      selectTab(next.dataset.csTab);
      next.focus();
    });

    const hcp = dialog.querySelector('[data-hcp]');
    const hcpNote = dialog.querySelector('[data-hcp-note]');
    if (lobby) {
      // The note spans both fields so its intrinsic width cannot squeeze the hole selector.
      hcpNote.dataset.only = 'map play';
      hcpNote.id = 'csHandicapNote';
      hcp.setAttribute('aria-describedby', hcpNote.id);
      dialog.querySelector('[data-round-setup]').append(hcpNote);
    }
    const clampHcp = n => Math.max(MIN_HANDICAP, Math.min(MAX_HANDICAP, Math.round(n)));
    function syncAutoHandicap(force = false) {
      const freshProfile = parseHcpProfile(readText(storage(), MAP_KEYS.hcpProfile, ''));
      const res = resolvePlayingHandicap({
        slug: c.slug,
        teeName: tees[plan.tee],
        hcpProfile: freshProfile,
        fallbackHandicap: storedFallbackHcp,
        holesToPlay: c.holes === 9 ? 9 : 18,
      });
      if ((force || !hcpManualOverride) && res.auto) {
        plan.handicap = res.handicap;
        hcp.value = res.handicap ?? '';
      }
      if (!hcpNote) return;
      if (res.auto && !hcpManualOverride) {
        hcpNote.textContent = `Auto från HCP ${formatExactHcp(res.exact)} · ${formatRating(res.rating)}`;
      } else if (res.rating) {
        hcpNote.textContent = `${formatRating(res.rating)}${freshProfile.exact === null ? ' · ange exakt HCP i Inställningar för auto' : ''}`;
      } else {
        hcpNote.textContent = '';
      }
    }
    syncAutoHandicap(false);
    for (const btn of dialog.querySelectorAll('[data-hcp-step]')) btn.addEventListener('click', () => {
      hcpManualOverride = true;
      plan.handicap = clampHcp((plan.handicap ?? 18) + Number(btn.dataset.hcpStep));
      hcp.value = String(plan.handicap);
      syncAutoHandicap(false);
      onEdit?.();
    });
    hcp.addEventListener('change', () => {
      hcpManualOverride = true;
      plan.handicap = hcp.value.trim() === '' ? null : clampHcp(Number(hcp.value));
      hcp.value = plan.handicap ?? '';
      syncAutoHandicap(false);
    });
    dialog.querySelector('form').addEventListener('submit', e => e.preventDefault());
    dialog.querySelector('form').addEventListener('change', e => {
      const { name, value } = e.target;
      if (name === 'cs-layout') { switchLayout(value); return; }
      if (name === 'cs-mode') {
        plan.mode = value;
        reflect();
        paintCard();
      }
      if (name === 'cs-tee') { plan.tee = Number(value); hcpManualOverride = false; syncAutoHandicap(true); paintCard(); }
      if (name === 'cs-hole') { plan.hole = Number(value); showHole(plan.hole); reflectHolePicker(); }
      if (name === 'cs-format') {
        plan.format = value;
        if (value === 'front9') plan.hole = 1;
        else if (value === 'back9' && course.holes >= 10) plan.hole = 10;
        else if (value === 'custom' && !plan.customHoles.length) plan.customHoles = [plan.hole];
        reflect();
      }
      if (name === 'cs-light') { plan.light = value; updateLightLabel(); }
      if (name === 'cs-character') plan.character = value;
      if (name === 'cs-palette') plan.palette = value;
      if (name === 'cs-handed') plan.handed = value === 'left' ? 'left' : 'right';
      if (name === 'cs-mulligan') plan.mulligans = value === 'on';
      onEdit?.();
    });
    dialog.querySelector('[data-hole-grid]')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-sim-hole]');
      if (!btn) return;
      const n = Number(btn.dataset.simHole);
      if (plan.format === 'custom') {
        if (plan.customHoles.includes(n)) {
          if (plan.customHoles.length > 1) plan.customHoles = plan.customHoles.filter(x => x !== n);
        } else {
          plan.customHoles = [...plan.customHoles, n];
        }
        plan.hole = plan.customHoles[0] ?? 1;
      } else {
        plan.hole = n;
        if (plan.format === 'front9' || plan.format === 'back9' || plan.format === 'par3') plan.format = 'single';
      }
      showHole(n);
      reflect();
      onEdit?.();
    });
    dialog.querySelector('[data-hole-clear]')?.addEventListener('click', () => {
      plan.customHoles = [plan.hole];
      reflect();
      onEdit?.();
    });
    for (const closer of dialog.querySelectorAll('[data-close]')) closer.addEventListener('click', dismiss);
    dialog.querySelector('[data-go]').addEventListener('click', () => {
      if (plan.mode === 'play' && checkpoint) { onEdit?.(); close(); onLaunch(course.slug, 'play', { sim: 'fortsatt' }); }
      else launch(true);
    });
    dialog.querySelector('[data-new-sim]').onclick = () => launch(true);
    dialog.querySelector('[data-practice]').onclick = () => {
      onEdit?.();
      close();
      onLaunch(course.slug, 'play', { ...plan, sim: 'traning', format: 'single' });
    };
    dialog.querySelector('[data-ntp]')?.addEventListener('click', () => {
      onEdit?.();
      close();
      onLaunch(course.slug, 'play', { ...plan, sim: 'utmaning', format: 'par3' });
    });
    dialog.querySelector('[data-look]').addEventListener('click', () => launch(false));
    dialog.querySelector('[data-offline-action]').addEventListener('click', () => launch(false, true));
    const scroller = dialog.querySelector('.cs-scroll');
    scroller.addEventListener('scrollend', () => { if (dialog.open) onEdit?.(); });
    for (const btn of dialog.querySelectorAll('[data-guide-step]')) btn.addEventListener('click', () => {
      const list = dialog.querySelector('[data-guide]');
      const step = (list.firstElementChild?.offsetWidth ?? 260) + 10;
      const nearest = Math.round(list.scrollLeft / step) + 1;
      showHole(Math.min(course.holes, Math.max(1, nearest + Number(btn.dataset.guideStep))));
    });
    dialog.querySelector('[data-guide]').onscrollend = e => {
      const list = e.currentTarget;
      const nearest = [...list.children].reduce((best, item) =>
        !best || Math.abs(item.offsetLeft - list.scrollLeft) < Math.abs(best.offsetLeft - list.scrollLeft) ? item : best, null);
      if (nearest) { guideHole = Number(nearest.dataset.hole); onEdit?.(); }
    };
    reflect();
    selectTab(activeTab, false);

    /* Live weather lifted into the hero strip so golfers see wind & temp before teeing off. */
    courseWeather(place).then(reading => {
      const line = course === c ? weatherLine(reading) : null;
      const el = dialog.querySelector('[data-weather]');
      if (!line || !el) return;
      el.innerHTML = `<span class="cs-w-arrow" style="--to:${line.towardDeg}deg" aria-hidden="true">${WIND}</span>
        <span class="cs-sr">Vädret på banan ${line.stale ? 'vid senaste avläsningen' : 'nu'}: ${esc(line.sky)}, </span>
        <span class="cs-w-text">${line.wind ? `<span>${esc(line.wind)}</span>` : ''}${line.temp ? `<b>${line.temp}</b>` : ''}</span>`;
      el.title = [line.temp, line.sky, line.wind].filter(Boolean).join(' · ');
      el.hidden = false;
    });

    card = null;
    guideShown = false;
    fetchCard(c);
  }

  function fetchCard(c) {
    const cardEl = dialog.querySelector('[data-card]');
    cardEl.innerHTML = '<p class="cs-card-note">Hämtar scorekortet …</p>';
    loadScorecard(c).then(
      loaded => {
        if (course !== c) return;
        card = loaded;
        const teeOptions = dialog.querySelectorAll('[data-tee-metres]');
        teeOptions.forEach((option, i) => {
          const distance = loaded.lengths[i];
          option.textContent = Number.isFinite(distance) ? `${distance.toLocaleString('sv-SE')} m` : 'Längd saknas';
        });
        paintCard();
      },
      () => {
        if (course !== c) return;
        cardEl.innerHTML = '<p class="cs-card-note">Scorekortet kunde inte hämtas just nu.</p><button type="button" class="cs-ghost" data-card-retry>Försök igen</button>';
        cardEl.querySelector('[data-card-retry]').onclick = () => fetchCard(c);
        const length = dialog.querySelector('[data-length]');
        length.textContent = '–';
        length.classList.remove('is-wait');
      },
    );
  }

  function paintCard() {
    if (!card) return;
    const c = course;
    const tee = Math.min(plan.tee, Math.max(0, (card.lengths.length || 1) - 1));
    const name = c.tees?.names?.[tee] ?? 'Meter';
    const dot = `<i style="background:${teeColour(c.tees?.cols?.[tee])}"></i>`;
    const value = v => (v === null || v === undefined ? '–' : v);
    const row = (label, cells, sum, extra = '', cell = 'td') =>
      `<tr${extra}><th scope="row">${label}</th>${cells.map(v => `<${cell}>${value(v)}</${cell}>`).join('')}<${cell} class="cs-sc-sum">${sum === '' ? '' : value(sum)}</${cell}></tr>`;
    const decimal = v => v.toFixed(1).replace('.', ',');
    const tone = d => (d <= -0.2 ? ' class="is-under"' : d >= 0.2 ? ' class="is-over"' : '');
    const mineRow = nine => {
      if (!mine) return '';
      const played = nine.holes.map(h => mine.holes.get(h.n));
      const cells = played.map(m => (m ? `<td${tone(m.toPar)}>${decimal(m.average)}</td>` : '<td>–</td>')).join('');
      const sum = played.every(Boolean) ? decimal(played.reduce((s, m) => s + m.average, 0)) : '';
      return `<tr class="cs-sc-mine"><th scope="row">Snitt</th>${cells}<td class="cs-sc-sum">${sum}</td></tr>`;
    };
    dialog.querySelector('[data-card]').innerHTML = card.nines.map(nine => `
      <table class="cs-sc" aria-label="Hål ${nine.holes[0].n}–${nine.holes.at(-1).n}, ${esc(name)} tee">
        <thead>${row('Hål', nine.holes.map(h => h.n), nine.label, '', 'th')}</thead>
        <tbody>
          ${row('Par', nine.holes.map(h => h.par), nine.par)}
          ${card.indexed ? row('Index', nine.holes.map(h => h.index), '') : ''}
          ${row(`${dot}${esc(name)}`, nine.holes.map(h => h.lengths[tee]), nine.lengths[tee], ' class="cs-sc-len"')}
          ${mineRow(nine)}
        </tbody>
      </table>`).join('') + (mine ? `<p class="cs-card-key">Snitt är dina slag per hål på ${mine.rounds} ${mine.rounds === 1 ? 'runda' : 'rundor'} här: <b class="is-under">blått</b> under par, <b class="is-over">orange</b> över.</p>` : '');
    const length = dialog.querySelector('[data-length]');
    const total = card.lengths[tee];
    length.textContent = Number.isFinite(total) ? total.toLocaleString('sv-SE') : '–';
    length.classList.remove('is-wait');
    for (const h of card.holes) {
      const parEl = dialog.querySelector(`[data-hole-par="${h.n}"]`);
      if (parEl) parEl.textContent = `P${h.par}`;
    }

    const guideTab = dialog.querySelector('[data-guide-wrap]');
    guideTab.hidden = !card.described;
    if (!card.described) {
      if (activeTab === 'guide') selectTab('card', false);
      return;
    }
    const list = dialog.querySelector('[data-guide]');
    const keep = list.scrollLeft;
    list.innerHTML = card.holes.map(h => `
      <li class="cs-hole" data-hole="${h.n}">
        <div class="cs-hole-top">
          <span class="cs-hole-n">${h.n}</span>
          <div class="cs-hole-head">
            <p class="cs-hole-name">${esc(h.name || `Hål ${h.n}`)}</p>
            <p class="cs-hole-facts">Par ${h.par}${Number.isFinite(h.lengths[tee]) ? ` · ${h.lengths[tee]} m` : ''}${h.index !== null ? ` · index ${h.index}` : ''}</p>
            ${mine?.holes.get(h.n) ? `<p class="cs-hole-mine">Ditt snitt <b${tone(mine.holes.get(h.n).toPar)}>${decimal(mine.holes.get(h.n).average)}</b></p>` : ''}
          </div>
        </div>
        ${h.note ? `<p class="cs-hole-note">${esc(h.note)}</p>` : ''}
        <button type="button" class="cs-ghost" id="csGuidePreview${h.n}" data-guide-preview="${h.n}">Visa hål ${h.n} i ${plan.mode === 'detailed' ? 'detaljerad 3D' : 'Lätt 3D'}</button>
      </li>`).join('');
    list.onclick = e => {
      const button = e.target.closest('[data-guide-preview]');
      if (!button) return;
      const hole = Number(button.dataset.guidePreview);
      guideHole = hole;
      onEdit?.();
      close();
      onLaunch(course.slug, plan.mode === 'detailed' ? 'detailed' : 'map', { round: false, tee: plan.tee, hole, light: plan.light });
    };
    list.scrollLeft = keep;
    if (!guideShown) {
      guideShown = true;
      selectTab(activeTab, false);
      showHole(guideHole, false);
      if (restoreScroll) dialog.querySelector('.cs-scroll').scrollTop = restoreScroll;
      if (restoreFocus && document.activeElement === dialog.querySelector('[data-go]')) {
        dialog.querySelector('#' + CSS.escape(restoreFocus))?.focus({ preventScroll: true });
      }
      restoreScroll = 0;
      restoreFocus = '';
    }
  }

  function showHole(n, smooth = true) {
    const list = dialog.querySelector('[data-guide]');
    const item = list?.querySelector(`[data-hole="${n}"]`);
    guideHole = n;
    if (!item || activeTab !== 'guide' || !list.clientWidth) return;
    onEdit?.();
    list.scrollTo({ left: item.offsetLeft, behavior: smooth && !REDUCED ? 'smooth' : 'auto' });
  }

  let offlineCheck = 0;
  async function checkOffline() {
    const current = ++offlineCheck;
    if (plan?.mode !== 'map') return;
    const status = dialog.querySelector('[data-offline-status]');
    const button = dialog.querySelector('[data-offline-action]');
    if (!status || !button) return;
    status.textContent = 'Kontrollerar offlinefiler …';
    button.hidden = true;
    const saved = await savedCourseStatus(course.slug, { catalogue: course }).catch(() => 'unavailable');
    if (current !== offlineCheck) return;
    const labels = {
      ready: ['Banan är klar för spel offline.', ''],
      repair: ['Offlinebanan behöver repareras.', 'Reparera offlinebanan'],
      unsaved: ['Banan är inte sparad för offline.', 'Spara för offline'],
      unavailable: ['Offlinefilerna kunde inte kontrolleras.', 'Kontrollera offlinebanan'],
    };
    const [message, action] = labels[saved] ?? labels.unavailable;
    status.textContent = message;
    button.hidden = !action;
    if (action) button.textContent = action;
  }
  window.addEventListener('pageshow', () => { if (dialog.open) checkOffline(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && dialog.open) checkOffline(); });

  function updateLightLabel() {
    const light = plan.light === NOW_LIGHT.player ? 'Nu' : LIGHTS.find(item => item.player === plan.light)?.label;
    dialog.querySelector('[data-light-label]').textContent = light || '';
  }

  function paintLayouts() {
    const states = dialog.querySelectorAll('[data-layout-state]');
    if (!states.length) return;
    const layouts = clubLayouts(courses, course.slug);
    const sessions = courseSessions(storage(), layouts).filter(session => session.mode === plan.mode);
    const kept = plan.mode === 'map' ? offlineCourses(storage()) : [];
    for (const state of states) {
      const layout = layouts.find(item => item.slug === state.dataset.layoutState);
      const session = sessions.find(item => item.course.slug === layout?.slug);
      state.textContent = session ? [sessionBadge(session), sessionPosition(session)].filter(Boolean).join(' · ')
        : layout ? [`${layout.holes} hål · Par ${layout.par}`, kept.includes(layout.slug) ? 'Offline klar' : ''].filter(Boolean).join(' · ') : '';
      state.classList.toggle('is-live', Boolean(session));
    }
  }

  function switchLayout(slug) {
    const next = courses.find(item => item.slug === slug);
    if (!next || next === course) return;
    const previousSlug = course.slug;
    const teeName = course.tees?.names?.[plan.tee];
    expanded = [...dialog.querySelectorAll('[data-disclosure][open]')].map(item => item.dataset.disclosure);
    course = next;
    activeRound = liveRound(storage(), [course]);
    checkpoint = readPlayCheckpoint(storage(), slug, course.holes);
    // Keep in-progress setup local to this club visit. Never write these drafts
    // to the active round, the player's bag or a sibling layout's saved tee.
    let targetTee = teeName;
    if (lobby) {
      const { hole, format, customHoles, handicap } = plan;
      layoutDrafts.set(previousSlug, { teeName, hole, format, customHoles, guideHole, handicap, hcpManualOverride });
      const draft = layoutDrafts.get(slug);
      targetTee = draft?.teeName;
      plan.hole = draft?.hole ?? 1;
      plan.format = draft?.format ?? 'full';
      plan.customHoles = draft?.customHoles ?? [plan.hole];
      guideHole = draft?.guideHole ?? plan.hole;
      hcpManualOverride = Boolean(draft?.hcpManualOverride);
      plan.handicap = hcpManualOverride ? draft.handicap : undefined;
    }
    const named = targetTee ? (course.tees?.names ?? []).indexOf(targetTee) : -1;
    plan.tee = named >= 0 ? named : savedTee(storage(), course);
    if (!(plan.hole >= 1 && plan.hole <= course.holes)) plan.hole = 1;
    plan.customHoles = (plan.customHoles || []).filter(n => n >= 1 && n <= course.holes);
    if (!plan.customHoles.length) plan.customHoles = [plan.hole];
    if (!(guideHole >= 1 && guideHole <= course.holes)) guideHole = plan.hole;
    restoreScroll = 0;
    restoreFocus = '';
    render();
    onEdit?.();
    onLayout?.(slug);
    dialog.querySelector('input[name="cs-layout"]:checked')?.focus({ preventScroll: true });
  }

  function reflectHolePicker() {
    const picker = dialog.querySelector('[data-hole-picker]');
    if (!picker) return;
    const showPicker = plan.mode === 'play' && ['single', 'custom', 'quick3', 'full'].includes(plan.format);
    picker.hidden = !showPicker;
    if (!showPicker) return;
    const legend = dialog.querySelector('[data-hole-picker-legend]');
    const clearBtn = dialog.querySelector('[data-hole-clear]');
    const labels = {
      single: `Välj hål att spela (Hål ${plan.hole})`,
      custom: `Valda hål (${plan.customHoles.length} st): ${plan.customHoles.join(', ')}`,
      quick3: `Starta 3-hålsrundan på hål ${plan.hole}`,
      full: `Starthål för rundan (Hål ${plan.hole})`,
    };
    if (legend) legend.textContent = labels[plan.format] || 'Välj hål';
    if (clearBtn) clearBtn.hidden = !(plan.format === 'custom' && plan.customHoles.length > 1);
    for (const btn of dialog.querySelectorAll('[data-sim-hole]')) {
      const n = Number(btn.dataset.simHole);
      const on = plan.format === 'custom'
        ? plan.customHoles.includes(n)
        : plan.format === 'quick3'
          ? [0, 1, 2].map(i => ((plan.hole - 1 + i) % course.holes) + 1).includes(n)
          : plan.hole === n;
      btn.setAttribute('aria-pressed', String(on));
    }
    const fmtRadio = dialog.querySelector(`input[name="cs-format"][value="${plan.format}"]`);
    if (fmtRadio) fmtRadio.checked = true;
  }

  function simCtaLabel() {
    if (plan.format === 'single') return `Spela hål ${plan.hole}`;
    if (plan.format === 'front9') return 'Spela Första 9';
    if (plan.format === 'back9') return 'Spela Sista 9';
    if (plan.format === 'quick3') return `Snabbrunda · 3 hål från hål ${plan.hole}`;
    if (plan.format === 'par3') return 'Spela Par 3-runda';
    if (plan.format === 'custom') return `Spela ${plan.customHoles.length} valda hål`;
    return plan.hole > 1 ? `Starta simuleringen · hål ${plan.hole}` : 'Starta simuleringen';
  }

  function reflect() {
    dialog.dataset.mode = plan.mode;
    paintLayouts();
    dialog.querySelector('[data-options-label]').textContent = plan.mode === 'play' ? 'Golfare, kläder och ljus' : 'Ljus';
    updateLightLabel();
    const resume = plan.mode === 'map' && Boolean(activeRound);
    const teeLegend = dialog.querySelector('[data-tee-legend]');
    if (teeLegend) teeLegend.textContent = resume ? 'Tee för förhandsvisning' : 'Tee';
    for (const el of dialog.querySelectorAll('[data-only], [data-round-setup]')) {
      el.hidden = (el.dataset.only && !el.dataset.only.split(' ').includes(plan.mode))
        || (resume && el.hasAttribute('data-round-setup'));
    }
    reflectHolePicker();
    checkOffline();
    const go = dialog.querySelector('[data-go]');
    const newSim = dialog.querySelector('[data-new-sim]');
    newSim.hidden = !(plan.mode === 'play' && checkpoint);
    if (!newSim.hidden) newSim.textContent = `Ny simulering · ${simCtaLabel().replace(/^Starta simuleringen/, 'Full runda')}`;
    go.innerHTML = plan.mode === 'map'
      ? `${ICON.map}<span>${resume ? 'Fortsätt rundan' : 'Starta GPS-runda'}</span>`
      : plan.mode === 'play' ? `${ICON.play}<span>${checkpoint ? `Fortsätt simuleringen · hål ${checkpoint.round.current}` : simCtaLabel()}</span>`
      : `${ICON.detailed}<span>Utforska i 3D</span>`;
    dialog.querySelector('[data-hint]').textContent = resume
      ? `GPS-rundan pågår${activeRound.hole ? ` på hål ${activeRound.hole}` : ''}.`
      : plan.mode === 'map' ? 'GPS aktiveras när du startar rundan.' : '';
  }

  function launch(round, offline = false) {
    onEdit?.();
    if (plan.mode === 'map' && (!round || activeRound)) {
      close();
      onLaunch(course.slug, 'map', round ? { round: 'resume' } : { round: false, tee: plan.tee, hole: activeRound?.hole ?? plan.hole, offline });
      return;
    }
    writeText(storage(), `${TEE_KEY}:${course.slug}`, plan.tee);
    if ((plan.mode === 'map' || plan.mode === 'play') && !savePlayerProfile('handicap', plan.handicap ?? null)) {
      const hint = dialog.querySelector('[data-hint]');
      hint.textContent = 'Handicap kunde inte sparas på enheten. Kontrollera webbläsarens lagring och försök igen.';
      hint.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (plan.mode === 'play') {
      try {
        storage()?.setItem(CHARACTER_KEY, plan.character);
        storage()?.setItem(PALETTE_KEY, plan.palette || 'default');
        storage()?.setItem(HANDED_KEY, plan.handed || 'right');
      } catch {}
    }
    close();
    const launchHole = plan.format === 'custom' ? (plan.customHoles[0] ?? plan.hole)
      : plan.format === 'front9' ? 1 : plan.format === 'back9' && course.holes >= 10 ? 10 : plan.hole;
    onLaunch(course.slug, plan.mode, {
      tee: plan.tee, hole: launchHole, light: plan.light,
      sim: plan.mode === 'play' ? 'ny' : undefined,
      character: plan.character,
      format: plan.mode === 'play' ? plan.format : undefined,
      customHoles: plan.mode === 'play' && plan.format === 'custom' ? plan.customHoles : undefined,
      palette: plan.mode === 'play' ? plan.palette : undefined,
      handed: plan.mode === 'play' ? plan.handed : undefined,
      mulligans: plan.mode === 'play' ? plan.mulligans : undefined,
      round: plan.mode === 'map' && round,
    });
  }

  function dismiss() { if (onDismiss) onDismiss(); else close(); }
  function close() {
    if (dialog.open) dialog.close();
  }
  let downOutside = false;
  const outside = e => e.target === dialog;
  dialog.addEventListener('pointerdown', e => { downOutside = outside(e); });
  dialog.addEventListener('click', e => { if (downOutside && outside(e)) dismiss(); downOutside = false; });
  dialog.addEventListener('keydown', e => e.stopPropagation());

  dialog.addEventListener('cancel', e => { e.preventDefault(); dismiss(); });
  return {
    snapshot: () => ({ ...plan, slug: course?.slug, guideHole, tab: activeTab,
      ...(lobby && { layoutDrafts: Object.fromEntries(layoutDrafts), hcpManualOverride }),
      expanded: [...dialog.querySelectorAll('[data-disclosure][open]')].map(item => item.dataset.disclosure),
      scroll: dialog.querySelector('.cs-scroll')?.scrollTop ?? 0,
      focusId: dialog.contains(document.activeElement) ? document.activeElement.id : null }),
    open(slug, mode = 'detailed', draft = {}) {
      course = courses.find(c => c.slug === slug);
      if (!course) return;
      layoutDrafts = new Map(Object.entries(draft.layoutDrafts ?? {}));
      hcpManualOverride = lobby && Boolean(draft.hcpManualOverride);
      activeRound = liveRound(storage(), [course]);
      checkpoint = readPlayCheckpoint(storage(), slug, course.holes);
      let character = 'female', palette = 'default', handed = 'right';
      try {
        character = PLAY_CHARACTERS.some(c => c.id === storage()?.getItem(CHARACTER_KEY)) ? storage().getItem(CHARACTER_KEY) : 'female';
        palette = PLAY_PALETTES.some(p => p.id === storage()?.getItem(PALETTE_KEY)) ? storage().getItem(PALETTE_KEY) : 'default';
        handed = storage()?.getItem(HANDED_KEY) === 'left' ? 'left' : 'right';
      } catch {}
      plan = { mode: MODES[mode] ? mode : 'detailed', tee: savedTee(storage(), course), hole: 1, light: null, character, format: 'full', customHoles: [1], palette, handed, mulligans: false };
      if (!readSettings(storage()).light) plan.light = PLAYER_DEFAULT_LIGHT;
      const validHole = n => Number.isInteger(n) && n > 0 && n <= course.holes;
      if (validHole(draft.hole)) plan.hole = draft.hole;
      if (Number.isInteger(draft.tee) && course.tees?.names?.[draft.tee]) plan.tee = draft.tee;
      if (MODES[draft.mode]) plan.mode = draft.mode;
      if (draft.handicap === null || Number.isFinite(draft.handicap)) plan.handicap = draft.handicap;
      if (PLAY_CHARACTERS.some(c => c.id === draft.character)) plan.character = draft.character;
      if (PLAY_PALETTES.some(p => p.id === draft.palette)) plan.palette = draft.palette;
      if (draft.handed === 'left' || draft.handed === 'right') plan.handed = draft.handed;
      if (typeof draft.mulligans === 'boolean') plan.mulligans = draft.mulligans;
      if (['full', 'front9', 'back9', 'quick3', 'single', 'par3', 'custom'].includes(draft.format)) plan.format = draft.format;
      if (Array.isArray(draft.customHoles) && draft.customHoles.length) {
        const clean = draft.customHoles.filter(validHole);
        if (clean.length) plan.customHoles = clean;
      } else {
        plan.customHoles = [plan.hole];
      }
      if (draft.light === NOW_LIGHT.player || LIGHTS.some(l => l.player === draft.light)) plan.light = draft.light;
      guideHole = validHole(draft.guideHole) ? draft.guideHole : plan.hole;
      restoreScroll = Math.max(0, Number(draft.scroll) || 0);
      restoreFocus = draft.focusId || '';
      expanded = Array.isArray(draft.expanded) ? draft.expanded : [];
      activeTab = ['card', 'guide', 'info', 'board'].includes(draft.tab) ? draft.tab : draft.guideHole ? 'guide' : 'card';
      render();
      dialog.showModal();
      const opener = draft.focusId ? dialog.querySelector('#' + CSS.escape(draft.focusId)) : null;
      (opener || dialog.querySelector('[data-go]')).focus({ preventScroll: true });
      if (restoreScroll) dialog.querySelector('.cs-scroll').scrollTop = restoreScroll;
    },
    close,
    isOpen: () => dialog.open,
  };
}
