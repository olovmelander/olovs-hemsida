import '../styles/hub.css';
import '../styles/shell.css';
import { isPhone } from './map-default.mjs';
import { parseRounds } from '../map/map-rounds.mjs';
import { LAST_MODE_KEY, MAP_KEYS, MODES, courseSessions, lastLaunch, readFavoriteClubs, recentLaunches, sessionBadge, sessionPosition, readText, writeText } from './settings-store.mjs';
import { clubIdFor, clubLayouts, groupCourses, layoutLabel } from './course-clubs.mjs';
import { COURSE_LOCATIONS } from './course-places.mjs';
import { coursesByDistance, distanceText } from './nearest-course.mjs';
import { CATEGORIES, COURSE_LINES } from './club-search.mjs';
import { sortClubs } from './club-sort.mjs';
import { LOBBY_SHORT_LIST, LOBBY_SHORT_LIST_PHONE, catalogueIsLarge, dayText, lobbyClubs, recentCourses, searchClubs } from './lobby-model.mjs';
import { ICONS } from './icons.js';
import { subscribeCloud, toggleFavoriteClub } from './cloud.mjs';
import { showLiveRounds } from './live-round-panel.mjs';
import { discardLocalRound, dismissLive, localRoundId } from './live-rounds.mjs';
import { MORE_ICON, bindRoundActions, openRoundSheet, removalPending, removeWithUndo, roundsChanged } from './round-actions.mjs';

const NEAR_METRES = 5000;
const DIRECTORY_BATCH = 24;
const SORT_KEY = 'banvy-club-sort-v1';
const BASE = import.meta.env.BASE_URL;
const poster = (slug, n = 1) => `${BASE}courses/${slug}/hero-${n}.webp`;
const backdrop = slug => `${BASE}courses/${slug}/backdrop.webp`;
const thumbnail = slug => `${BASE}courses/${slug}/thumb.webp`;
const DEFAULT_BACKDROP = 'veckefjarden';

const storage = () => { try { return localStorage; } catch { return null; } };
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

const ARROW = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';
const FILTER_ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>';
const INSTALL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 19h14"/></svg>';
const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s6.5-5.9 6.5-11.2a6.5 6.5 0 1 0-13 0C5.5 15.1 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/></svg>';
const USER_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c1-3.8 3.6-5.6 7-5.6s6 1.8 7 5.6"/></svg>';

const SORT_LABELS = { name: 'A–Ö', distance: 'Närmast', recent: 'Senast' };
const FILTER_LABELS = { all: 'Alla', favorites: 'Favoriter', kust: 'Kust & Hav', skog: 'Skog & Park', slott: 'Slott & Herrgård' };

/* Short label for inline multi-course pills on club cards (e.g. "Stadium", "Castle") */
function pillLabel(course) {
  const full = layoutLabel(course);
  return full.replace(/^The\s+/i, '').replace(/\s+Course$/i, '').trim() || full;
}

export function buildHome({ courses, onMode, onSettings, onAccount = null, onStats, onFriends = null, onResume, onPlan = null, onNearby = null, onClub = null, onLayout = null, onFiltersOpen, onFiltersClose }) {
  const phone = isPhone();
  let playable = [];

  const el = document.createElement('div');
  el.id = 'home';
  el.className = 'hub-screen';
  el.setAttribute('role', 'main');
  el.setAttribute('aria-labelledby', 'homeTitle');

  el.innerHTML = `
    <div class="home-backdrop" aria-hidden="true"><i class="home-bg"></i></div>
    <div class="home-inner">
      <header class="hub-top lobby-top">
        <a class="hub-brand" href="#" aria-label="Banvy, klubblobby">
          <span class="crest-dot"></span><span class="wordmark">Ban<i>v</i>y</span>
        </a>

        <div class="lobby-top-search" data-top-search>
          <div class="home-club-search">
            ${ICONS.search(17)}
            <input type="search" id="homeClubQuery" data-club-query placeholder="Sök klubb, bana eller ort"
              aria-label="Sök klubbar efter namn, bana, ort eller par" aria-controls="homeClubList" aria-keyshortcuts="/"
              autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
            <kbd class="lobby-search-key" aria-hidden="true">/</kbd>
            <button class="hcs-clear" type="button" data-club-query-clear aria-label="Töm sökningen" hidden>${ICONS.close(14)}</button>
          </div>
          <button class="lobby-filter-btn" type="button" id="lobbyFilterBtn" aria-expanded="false" aria-haspopup="dialog" aria-controls="lobbyFilterPop" aria-label="Filtrera och sortera">
            ${FILTER_ICON}
            <span class="lobby-filter-text" data-filter-label>Sortera &amp; filter</span>
            <span class="lobby-filter-dot" data-filter-dot hidden aria-hidden="true"></span>
          </button>
        </div>

        <div class="lobby-top-end">
          <nav class="lobby-top-nav" aria-label="Huvudnavigering">
            <a class="lobby-nav-link" href="#statistik" data-nav="stats">Statistik</a>
            <a class="lobby-nav-link" href="#vanner" data-nav="friends">Vänner</a>
            <a class="lobby-nav-link" href="#installningar" data-nav="settings">Inställningar</a>
          </nav>

          <span class="hub-top-actions">
            <button class="hub-icon-btn lobby-map-quick" type="button" data-view-quick aria-pressed="false" aria-label="Visa Sverigekarta">
              <span class="lobby-map-quick-icon" data-view-quick-icon aria-hidden="true">${ICONS.map(16)}</span><span data-view-quick-label>Karta</span>
            </button>
            <button class="hub-icon-btn hub-install" type="button" data-install hidden>${INSTALL}<span>Installera</span></button>
            <button class="hub-icon-btn hub-account" type="button" data-account hidden></button>
          </span>
        </div>
      </header>

      <dialog class="bv-popover lobby-filter-pop" id="lobbyFilterPop" role="dialog" aria-label="Sortera och filtrera klubbar" hidden>
        <div class="lfp-options">
          <div class="lfp-group">
            <p class="lfp-title">Sortera</p>
            <div class="lfp-pills" role="radiogroup" aria-label="Sortering">
              <button type="button" class="lfp-chip" role="radio" data-sort="name" aria-checked="true">Klubbnamn A–Ö</button>
              <button type="button" class="lfp-chip" role="radio" data-sort="distance" aria-checked="false">Närmast mig</button>
              <button type="button" class="lfp-chip" role="radio" data-sort="recent" aria-checked="false">Senast öppnad</button>
            </div>
          </div>
          <div class="lfp-group">
            <p class="lfp-title">Bantyp</p>
            <div class="lfp-pills" role="group" aria-label="Bantyp">
              <button type="button" class="lfp-chip" data-filter="all" aria-pressed="true">Alla</button>
              <button type="button" class="lfp-chip is-fav-chip" data-filter="favorites" aria-pressed="false">${ICONS.star(13, true)}<span>Favoriter</span><em class="lobby-fav-count" data-fav-count hidden></em></button>
              <button type="button" class="lfp-chip" data-filter="kust" aria-pressed="false">${ICONS.wave(13)} Kust &amp; Hav</button>
              <button type="button" class="lfp-chip" data-filter="skog" aria-pressed="false">${ICONS.tree(13)} Skog &amp; Park</button>
              <button type="button" class="lfp-chip" data-filter="slott" aria-pressed="false">${ICONS.castle(13)} Slott &amp; Herrgård</button>
            </div>
          </div>
          <p class="lfp-status" data-sort-status role="status" hidden></p>
        </div>
        <div class="lfp-foot">
          <button type="button" class="bv-btn-ghost lfp-retry" data-sort-retry hidden>Försök igen</button>
          <button type="button" class="bv-btn-ghost lfp-reset" data-filter-reset hidden>Återställ</button>
          <button type="button" class="bv-btn-secondary lfp-done" data-filter-done>Klar</button>
        </div>
      </dialog>

      <div class="lobby-masthead" data-masthead>
        <div class="lm-copy">
          <p class="lm-eyebrow">Svenska golfbanor i realtid</p>
          <h1 class="lm-title" id="homeTitle" tabindex="-1">Välj bana och spela</h1>
        </div>
        <p class="lm-modes" aria-label="Lägen i Banvy">
          <span>Lätt 3D &amp; GPS</span><span class="lm-sep" aria-hidden="true">·</span><span>Detaljerad 3D</span><span class="lm-sep" aria-hidden="true">·</span><span>Simulator</span>
        </p>
      </div>

      <div class="home-resume-slot"></div>
      <section class="home-live-transfer" data-live-rounds aria-label="Rundor mellan enheter" hidden></section>

      <section class="home-clubs" aria-labelledby="homeClubsTitle" data-home-clubs>
        <div class="lobby-toolbar">
          <div class="lobby-toolbar-left">
            <h2 id="homeClubsTitle" data-clubs-heading>Klubbar</h2>
            <span class="lobby-count" data-clubs-count role="status" aria-live="polite"></span>
          </div>
          <div class="lobby-cat-rail" data-cat-rail role="group" aria-label="Filtrera på bantyp">
            <button type="button" class="lobby-cat-chip" data-cat-chip="all" aria-pressed="true">Alla</button>
            <button type="button" class="lobby-cat-chip is-fav-chip" data-cat-chip="favorites" aria-pressed="false">${ICONS.star(14, true)}<span>Favoriter</span><em class="lobby-fav-count" data-fav-count hidden></em></button>
            <button type="button" class="lobby-cat-chip" data-cat-chip="kust" aria-pressed="false">${ICONS.wave(14)}<span>Kust &amp; Hav</span></button>
            <button type="button" class="lobby-cat-chip" data-cat-chip="skog" aria-pressed="false">${ICONS.tree(14)}<span>Skog &amp; Park</span></button>
            <button type="button" class="lobby-cat-chip" data-cat-chip="slott" aria-pressed="false">${ICONS.castle(14)}<span>Slott &amp; Herrgård</span></button>
          </div>
          <div class="lobby-toolbar-actions">
            <button class="lobby-near-quick" type="button" data-near-quick aria-pressed="false">
              <span class="lnq-icon" aria-hidden="true">${PIN}</span>
              <span data-near-quick-label>Närmast</span>
            </button>
            <div class="lobby-toolbar-right">
              <button class="lobby-filter-desktop" type="button" data-filter-trigger aria-expanded="false" aria-haspopup="dialog" aria-controls="lobbyFilterPop">
                ${FILTER_ICON}<span data-filter-summary>Sortera: A–Ö</span>
              </button>
              <div class="bv-seg lobby-view-seg" role="group" aria-label="Klubbvisning">
                <button type="button" id="lobbyViewList" data-lobby-view="list" aria-pressed="true">${ICONS.gridCards(15)}<span>Lista</span></button>
                <button type="button" id="lobbyViewMap" data-lobby-view="map" aria-pressed="false">${ICONS.map(15)}<span>Karta</span></button>
              </div>
            </div>
          </div>
        </div>

        <div class="lobby-location" data-location hidden>
          <span data-location-message role="status"></span>
          <button type="button" class="bv-btn-ghost" data-location-retry>Försök igen</button>
        </div>
        <p class="home-clubs-note" id="homeClubsNote" data-clubs-note role="status" hidden></p>

        <div id="lobbyListWrap" class="lobby-list-wrap">
          <ul class="home-club-list" id="homeClubList" data-club-list aria-labelledby="homeClubsTitle"></ul>
          <div class="lobby-empty" data-lobby-empty hidden>
            <p data-empty-msg>Inga klubbar matchar sökningen eller filtret.</p>
            <button type="button" class="bv-btn-primary" data-empty-reset>Visa alla klubbar</button>
          </div>
          <div class="home-clubs-more" data-clubs-more hidden>
            <button class="bv-btn-secondary lobby-show-all" type="button" data-show-all hidden><span data-show-all-label></span></button>
          </div>
        </div>

        <div id="lobbyMapWrap" class="lobby-map-wrap" hidden></div>
      </section>

      <footer class="home-legal">
        <a href="${BASE}integritet.html">Integritetspolicy</a>
        <span aria-hidden="true">·</span>
        <a href="${BASE}villkor.html">Villkor</a>
      </footer>
    </div>`;

  const bg = el.querySelector('.home-bg');
  const resumeSlot = el.querySelector('.home-resume-slot');
  const transfers = showLiveRounds(el.querySelector('[data-live-rounds]'), courses);
  const clubsSection = el.querySelector('[data-home-clubs]');
  const clubsHeading = el.querySelector('[data-clubs-heading]');
  const clubsCount = el.querySelector('[data-clubs-count]');
  const clubList = el.querySelector('[data-club-list]');
  const listWrap = el.querySelector('#lobbyListWrap');
  const mapWrap = el.querySelector('#lobbyMapWrap');
  const emptyBox = el.querySelector('[data-lobby-empty]');
  const emptyMsg = el.querySelector('[data-empty-msg]');
  const queryInput = el.querySelector('[data-club-query]');
  const queryClear = el.querySelector('[data-club-query-clear]');
  const clubsNote = el.querySelector('[data-clubs-note]');
  const clubsMore = el.querySelector('[data-clubs-more]');
  const locationRow = el.querySelector('[data-location]');
  const locationMessage = el.querySelector('[data-location-message]');
  const locationRetry = el.querySelector('[data-location-retry]');
  const nearQuickBtn = el.querySelector('[data-near-quick]');
  const nearQuickLabel = el.querySelector('[data-near-quick-label]');
  const catRail = el.querySelector('[data-cat-rail]');
  const showAllBtn = el.querySelector('[data-show-all]');
  const showAllLabel = el.querySelector('[data-show-all-label]');
  const filterBtn = el.querySelector('#lobbyFilterBtn');
  const filterDesktopBtn = el.querySelector('[data-filter-trigger]');
  const filterSummary = el.querySelector('[data-filter-summary]');
  const filterDot = el.querySelector('[data-filter-dot]');
  const filterPop = el.querySelector('#lobbyFilterPop');
  const filterReset = el.querySelector('[data-filter-reset]');
  const sortStatus = el.querySelector('[data-sort-status]');
  const sortRetry = el.querySelector('[data-sort-retry]');
  const viewListBtn = el.querySelector('#lobbyViewList');
  const viewMapBtn = el.querySelector('#lobbyViewMap');
  const viewQuickBtn = el.querySelector('[data-view-quick]');
  const viewQuickIcon = el.querySelector('[data-view-quick-icon]');
  const viewQuickLabel = el.querySelector('[data-view-quick-label]');

  const preferredMode = () => {
    const last = readText(storage(), LAST_MODE_KEY, null);
    return MODES[last] ? last : phone ? 'map' : 'detailed';
  };

  let lobby = { clubs: [], sessions: [], recent: [], lastSlug: null };
  let place = null;
  let gpsRequestId = 0;
  let shownClubs = '';
  let activeFilter = 'all';
  const savedSort = readText(storage(), SORT_KEY, null);
  let explicitSort = ['name', 'recent', 'distance'].includes(savedSort) ? savedSort : null;
  let sortOrder = explicitSort === 'recent' ? 'recent' : 'name';
  let expandedLimit = 0;
  let directoryRows = [];
  let viewMode = 'list';
  let swedenMapInstance = null, mapVersion = 0, mapKey = '';
  let currentFilteredClubs = [];
  let favoriteIds = new Set(readFavoriteClubs(storage()));
  let togglingLocalFavorite = false;

  function syncFavoriteChips() {
    const validCount = lobby.clubs.length
      ? lobby.clubs.filter(club => favoriteIds.has(club.id)).length
      : favoriteIds.size;
    for (const badge of el.querySelectorAll('[data-fav-count]')) {
      badge.hidden = validCount === 0;
      badge.textContent = validCount ? String(validCount) : '';
    }
  }

  let shownBackdrop = null;
  function paintBackdrop(slug) {
    if (shownBackdrop === slug) return;
    shownBackdrop = slug;
    const tryUrl = urls => {
      if (!urls.length) return;
      const img = new Image();
      img.onload = () => {
        if (shownBackdrop !== slug) return;
        bg.style.backgroundImage = `url('${urls[0]}')`;
        bg.classList.add('is-on');
      };
      img.onerror = () => tryUrl(urls.slice(1));
      img.src = urls[0];
    };
    bg.classList.remove('is-on');
    tryUrl([backdrop(slug), poster(slug)]);
  }

  function updateFilterIndicators() {
    const sortText = SORT_LABELS[sortOrder] || 'A–Ö';
    const filterText = activeFilter === 'all' ? '' : ` · ${FILTER_LABELS[activeFilter]}`;
    filterSummary.textContent = `Sortera: ${sortText}${filterText}`;
    const hasCustom = sortOrder !== 'name' || activeFilter !== 'all';
    filterDot.hidden = !hasCustom;
    filterReset.hidden = !hasCustom;
    for (const btn of filterPop.querySelectorAll('[data-sort]')) {
      btn.setAttribute('aria-checked', String(btn.dataset.sort === sortOrder));
      btn.tabIndex = btn.dataset.sort === sortOrder ? 0 : -1;
    }
    for (const btn of filterPop.querySelectorAll('[data-filter]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.filter === activeFilter));
    }
    for (const chip of catRail.querySelectorAll('[data-cat-chip]')) {
      chip.setAttribute('aria-pressed', String(chip.dataset.catChip === activeFilter));
    }
    if (nearQuickBtn) {
      nearQuickBtn.setAttribute('aria-pressed', String(sortOrder === 'distance'));
      nearQuickBtn.classList.toggle('is-active', sortOrder === 'distance');
    }
  }

  function positionFilterPopover() {
    if (filterPop.hidden) return;
    const rect = filterTrigger().getBoundingClientRect();
    const { width, height } = filterPop.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
    const top = Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - height - 12));
    filterPop.style.left = `${Math.round(left)}px`;
    filterPop.style.top = `${Math.round(top)}px`;
  }
  new ResizeObserver(positionFilterPopover).observe(filterPop);
  window.addEventListener('resize', positionFilterPopover);

  const filterTrigger = () => filterDesktopBtn.offsetParent ? filterDesktopBtn : filterBtn;
  el.setFiltersOpen = open => {
    if (filterPop.open === open) return;
    filterBtn.setAttribute('aria-expanded', String(open));
    filterDesktopBtn.setAttribute('aria-expanded', String(open));
    if (!open) {
      filterPop.close();
      filterPop.hidden = true;
      return;
    }
    filterPop.hidden = false;
    if (phone) filterPop.showModal();
    else filterPop.show();
    positionFilterPopover();
    filterPop.querySelector('[aria-checked="true"]:enabled')?.focus({ preventScroll: true });
  };
  el.focusFilter = () => filterTrigger().focus({ preventScroll: true });
  function closeFilterPopover(returnFocus = false) {
    if (!filterPop.open) return;
    if (phone) return onFiltersClose();
    el.setFiltersOpen(false);
    if (returnFocus) el.focusFilter();
  }
  for (const trigger of [filterBtn, filterDesktopBtn]) trigger.addEventListener('click', () => {
    if (filterPop.open) closeFilterPopover(true);
    else if (phone) onFiltersOpen();
    else el.setFiltersOpen(true);
  });
  filterPop.addEventListener('cancel', e => { e.preventDefault(); closeFilterPopover(true); });
  filterPop.querySelector('[data-filter-done]').addEventListener('click', () => closeFilterPopover(true));
  filterReset.addEventListener('click', () => {
    activeFilter = 'all';
    filterPop.querySelector('[data-sort="name"]').focus();
    selectSort('name');
  });
  sortRetry.addEventListener('click', () => {
    filterPop.querySelector('[data-sort="distance"]').focus();
    requestPosition('filter');
  });
  locationRetry.addEventListener('click', () => requestPosition('quick'));
  const outsideFilter = target => !filterPop.contains(target) && !filterTrigger().contains(target);
  document.addEventListener('click', e => {
    if (filterPop.open && outsideFilter(e.target)) closeFilterPopover();
  });
  filterPop.addEventListener('focusout', e => {
    if (!phone && e.relatedTarget && outsideFilter(e.relatedTarget)) closeFilterPopover();
  });
  filterPop.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeFilterPopover(true);
      return;
    }
    const radio = e.target.closest('[data-sort]');
    if (!radio || !['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const options = [...filterPop.querySelectorAll('[data-sort]:enabled')];
    const step = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1;
    const next = options[(options.indexOf(radio) + step + options.length) % options.length];
    next.focus();
    next.click();
  });
  filterPop.addEventListener('click', e => {
    if (e.target === filterPop) {
      const box = filterPop.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) closeFilterPopover(true);
      return;
    }
    const sortBtn = e.target.closest('[data-sort]');
    if (sortBtn) {
      selectSort(sortBtn.dataset.sort, 'filter');
      return;
    }
    const catBtn = e.target.closest('[data-filter]');
    if (catBtn) {
      activeFilter = catBtn.dataset.filter;
      expandedLimit = 0;
      updateFilterIndicators();
      renderClubList();
    }
  });

  function locationFeedback(source, message = '', busy = false) {
    nearQuickBtn.disabled = busy;
    nearQuickBtn.setAttribute('aria-busy', String(busy));
    nearQuickLabel.textContent = busy ? 'Söker…' : 'Närmast';
    const inFilter = source === 'filter';
    sortStatus.hidden = !inFilter || !message;
    sortStatus.textContent = inFilter ? message : '';
    sortRetry.hidden = sortStatus.hidden || busy;
    locationRow.hidden = inFilter || !message;
    locationMessage.textContent = inFilter ? '' : message;
  }

  function selectSort(next, source) {
    if (next === 'distance' && !place) {
      requestPosition(source);
      return;
    }
    gpsRequestId++;
    locationFeedback();
    expandedLimit = 0;
    sortOrder = explicitSort = next;
    writeText(storage(), SORT_KEY, next);
    updateFilterIndicators();
    renderClubList();
  }

  function requestPosition(source) {
    const reqId = ++gpsRequestId;
    if (!navigator.geolocation) {
      locationFeedback(source, 'Platsåtkomst saknas i webbläsaren.');
      return;
    }
    locationFeedback(source, source === 'filter' ? 'Hämtar din position…' : '', true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (reqId !== gpsRequestId) return;
      place = coords;
      offerNear(coords);
      selectSort('distance');
    }, error => {
      if (reqId !== gpsRequestId) return;
      locationFeedback(source, error.code === 1
        ? 'Tillåt platsåtkomst för avstånd.'
        : 'Banvy fick ingen position.');
    }, { timeout: 15000, maximumAge: 120000 });
  }
  nearQuickBtn.addEventListener('click', () => selectSort(sortOrder === 'distance' ? 'name' : 'distance', 'quick'));
  catRail?.addEventListener('click', e => {
    const chip = e.target.closest('[data-cat-chip]');
    if (!chip) return;
    activeFilter = chip.dataset.catChip;
    expandedLimit = 0;
    updateFilterIndicators();
    renderClubList();
  });

  function clubRow({ club, why, session = null, at = null, metres = null, matchedLayouts = null }, sessions) {
    const cover = club.cover;
    const live = session ?? sessions.find(entry => club.courses.some(course => course.slug === entry.course.slug));
    const orderedLayouts = clubLayouts(club.courses, cover.slug);
    const multi = orderedLayouts.length > 1;
    const town = COURSE_LOCATIONS[cover.slug]?.city;
    const cat = CATEGORIES[cover.slug] || null;
    const catIcon = cat?.iconName && ICONS[cat.iconName] ? ICONS[cat.iconName](12) : '';
    const charTag = cat?.label?.includes('·') ? cat.label.split('·')[1].trim() : (cat?.label || '');
    const heroImg = cover.photos ? poster(cover.slug, 1) : cover.overviewUrl ? `${BASE}${cover.overviewUrl}` : '';
    const thumbImg = cover.photos ? thumbnail(cover.slug) : heroImg;
    const distLabel = Number.isFinite(metres) ? distanceText(metres) : '';
    const note = why === 'opened' ? (Number.isFinite(at) ? `Öppnad ${dayText(at)}` : 'Senast öppnad')
      : why === 'played' ? `Spelad ${dayText(at)}`
      : why === 'near' && distLabel ? `${distLabel} bort`
      : distLabel ? `${distLabel} bort` : '';
    const singleMeta = `${cover.holes} hål · Par ${cover.par}`;
    const directHitSlug = matchedLayouts && matchedLayouts.length === 1 && multi ? matchedLayouts[0].slug : '';
    const metaText = [town, multi ? `${orderedLayouts.length} banor` : singleMeta].filter(Boolean).join(' · ');

    const rightBadge = live
      ? `<span class="hc-photo-pill is-live"><i class="bv-live-dot" aria-hidden="true"></i>Pågår</span>`
      : distLabel
        ? `<span class="hc-photo-pill">${esc(distLabel)}</span>`
        : multi
          ? `<span class="hc-photo-pill">${orderedLayouts.length} banor</span>`
          : '';
    const leftBadge = charTag
      ? `<span class="hc-photo-pill">${catIcon}<span>${esc(charTag)}</span></span>`
      : '';
    const photoBadges = (leftBadge || rightBadge)
      ? `<span class="hc-photo-badges" aria-hidden="true">${leftBadge}${rightBadge}</span>`
      : '';

    const pills = multi ? `<div class="hc-layouts" role="group" aria-label="Banor på ${esc(club.name)}">${orderedLayouts.map(layout => {
      const matched = matchedLayouts ? matchedLayouts.some(m => m.slug === layout.slug) : false;
      const layoutLive = sessions.find(entry => entry.course.slug === layout.slug);
      return `<button type="button" id="homeLayout-${esc(layout.slug)}" class="hc-layout-pill${matched ? ' is-hit' : ''}${layoutLive ? ' is-live' : ''}" data-club-layout="${esc(layout.slug)}" data-club-id="${esc(club.id)}">
        <span class="hcl-lead">${layoutLive ? '<span class="bv-live-dot" aria-hidden="true"></span>' : ''}<span class="hcl-name">${esc(pillLabel(layout))}</span></span><small>${layout.holes}</small>
      </button>`;
    }).join('')}</div>` : '';

    const courseLine = (COURSE_LINES[cover.slug] || '').split(/[:.]/)[0].trim();
    const singleFoot = !multi
      ? `<span class="hc-single-foot" aria-hidden="true"><span class="hcsf-tag">${esc(courseLine || singleMeta)}</span><span class="hcsf-cta">Utforska${ARROW}</span></span>`
      : '';

    const isFav = favoriteIds.has(club.id);
    return `<li class="home-club-card${multi ? ' is-multi' : ''}${isFav ? ' is-favorite' : ''}">
      <button type="button" class="home-club" id="homeClub-${esc(club.id)}" data-club="${esc(club.id)}"${directHitSlug ? ` data-direct-slug="${esc(directHitSlug)}"` : ''}>
        <span class="hc-media">
          ${heroImg ? `<span class="hc-poster" style="background-image:url('${esc(heroImg)}')" aria-hidden="true"></span>` : '<span class="hc-poster" aria-hidden="true"></span>'}
          ${photoBadges}
        </span>
        ${thumbImg ? `<img class="hc-thumb" src="${esc(thumbImg)}" alt="" width="72" height="52" loading="lazy" decoding="async">` : '<span class="hc-thumb" aria-hidden="true"></span>'}
        <span class="hc-text">
          <strong>${esc(club.name)}</strong>
          <small>${esc(metaText)}</small>
          ${live ? `<span class="hc-live"><i class="bv-live-dot" aria-hidden="true"></i>${esc([sessionBadge(live), multi ? pillLabel(live.course) : ''].filter(Boolean).join(' · '))}</span>`
            : note ? `<span class="hc-note">${esc(note)}</span>` : ''}
        </span>
        <span class="hc-go" aria-hidden="true">${ARROW}</span>
        ${singleFoot}
      </button>
      <button type="button" class="bv-icon-btn hc-fav${isFav ? ' is-on' : ''}" id="homeFav-${esc(club.id)}" data-fav-club="${esc(club.id)}" aria-pressed="${isFav}" aria-label="${esc(isFav ? `Ta bort ${club.name} från favoriter` : `Spara ${club.name} som favorit`)}" title="${esc(isFav ? 'Ta bort favorit' : 'Spara som favorit')}">${ICONS.star(15, isFav)}</button>
      ${pills}
    </li>`;
  }

  function renderClubList() {
    const { clubs, sessions, recent, lastSlug } = lobby;
    if (!onClub || !clubs.length) { clubsSection.hidden = true; return; }
    const large = catalogueIsLarge(clubs);
    const catOf = course => CATEGORIES[course.slug]?.id || 'all';
    const filteredClubs = activeFilter === 'all'
      ? clubs
      : activeFilter === 'favorites'
        ? clubs.filter(club => favoriteIds.has(club.id))
        : clubs.filter(club => club.courses.some(course => catOf(course) === activeFilter));
    const query = queryInput.value.trim();
    el.classList.toggle('is-searching', Boolean(query));
    queryClear.hidden = !query;
    const limit = expandedLimit || (phone ? LOBBY_SHORT_LIST_PHONE : LOBBY_SHORT_LIST);
    currentFilteredClubs = filteredClubs;

    let rows = [];
    let totalFound = filteredClubs.length;
    let heading = 'Alla klubbar';
    let note = '';

    if (query) {
      const searchPool = activeFilter === 'favorites' ? filteredClubs : clubs;
      const searchFilter = activeFilter === 'favorites' ? 'all' : activeFilter;
      const found = searchClubs(searchPool, query, { limit: clubs.length, filter: searchFilter });
      const allHits = found?.rows ?? [];
      totalFound = found?.total ?? 0;
      currentFilteredClubs = allHits.map(hit => hit.club);
      if (sortOrder !== 'name' && allHits.length > 1) {
        const byId = new Map(allHits.map(row => [row.club.id, row]));
        const ordered = sortClubs(allHits.map(row => row.club), sortOrder, { recentSlug: lastSlug, coords: place });
        rows = ordered
          .map(({ club, metres }) => ({ ...byId.get(club.id), metres }));
      } else {
        rows = allHits;
      }
      heading = 'Sökresultat';
      note = totalFound ? '' : `Ingen klubb matchar ”${query}”`;
    } else if (large && !expandedLimit && explicitSort !== 'name' && sortOrder === 'name' && activeFilter === 'all') {
      const shown = [...resumeSlot.querySelectorAll('[data-club-id]')].map(card => card.dataset.clubId);
      const personal = lobbyClubs(clubs, { sessions, recent, coords: place, exclude: shown, limit });
      rows = personal.rows;
      if (rows[0]?.why !== 'all') heading = rows.every(row => row.why === 'near') ? 'Närmast dig' : 'Dina klubbar';
    } else {
      const sorted = sortClubs(filteredClubs, sortOrder, { recentSlug: lastSlug, coords: place });
      rows = sorted.map(({ club, metres }) => ({ club, why: sortOrder === 'distance' ? 'near' : 'all', metres }));
      heading = activeFilter === 'all' ? 'Alla klubbar' : FILTER_LABELS[activeFilter];
      if (large && activeFilter === 'all' && sortOrder === 'distance') heading = 'Närmast dig';
      totalFound = sorted.length;
    }

    directoryRows = rows;
    if (large || query) rows = rows.slice(0, limit);
    clubsHeading.textContent = heading;
    clubsCount.textContent = `${totalFound} ${totalFound === 1 ? 'klubb' : 'klubbar'}`;
    clubsNote.textContent = note;
    clubsNote.hidden = !note;

    const showEmpty = rows.length === 0 && Boolean(query || activeFilter !== 'all');
    if (emptyMsg) {
      emptyMsg.textContent = activeFilter === 'favorites' && !query
        ? 'Inga favoritklubbar än. Tryck på stjärnan på en klubb för att spara den här.'
        : 'Inga klubbar matchar sökningen eller filtret.';
    }
    emptyBox.hidden = !showEmpty;
    clubList.hidden = showEmpty;

    nearQuickBtn.hidden = !navigator.geolocation;
    clubsMore.hidden = showAllBtn.hidden = totalFound <= rows.length;
    showAllLabel.textContent = expandedLimit ? 'Visa fler'
      : query ? `Visa alla ${totalFound} träffar` : `Visa alla ${totalFound} klubbar`;
    clubsSection.hidden = false;

    const html = rows.map(row => clubRow(row, sessions)).join('');
    if (html !== shownClubs) {
      const focusId = clubList.contains(document.activeElement) ? document.activeElement.id : null;
      if (shownClubs && html.startsWith(shownClubs)) clubList.insertAdjacentHTML('beforeend', html.slice(shownClubs.length));
      else clubList.innerHTML = html;
      shownClubs = html;
      if (focusId) clubList.querySelector('#' + CSS.escape(focusId))?.focus({ preventScroll: true });
    }
    if (viewMode === 'map') renderMap();
  }

  async function setViewMode(next) {
    viewMode = next === 'map' ? 'map' : 'list';
    const isMap = viewMode === 'map';
    el.classList.toggle('is-map-view', isMap);
    viewListBtn.setAttribute('aria-pressed', String(!isMap));
    viewMapBtn.setAttribute('aria-pressed', String(isMap));
    viewQuickBtn.setAttribute('aria-pressed', String(isMap));
    viewQuickBtn.setAttribute('aria-label', isMap ? 'Visa klubblista' : 'Visa Sverigekarta');
    if (viewQuickIcon) viewQuickIcon.innerHTML = isMap ? ICONS.gridCards(16) : ICONS.map(16);
    viewQuickLabel.textContent = isMap ? 'Lista' : 'Karta';
    listWrap.hidden = isMap;
    mapWrap.hidden = !isMap;
    if (isMap) await renderMap();
  }

  async function renderMap() {
    const version = ++mapVersion;
    const groups = (activeFilter !== 'all' || queryInput.value.trim()) ? currentFilteredClubs : lobby.clubs;
    const key = groups.map(g => g.id).sort().join(',');
    if (!swedenMapInstance || mapKey !== key) {
      swedenMapInstance?.map.remove();
      swedenMapInstance?.el.remove();
      swedenMapInstance = null;
      mapWrap.replaceChildren();
      if (!groups.length) {
        const none = document.createElement('p');
        none.className = 'lobby-empty';
        none.textContent = 'Ingen klubb matchar din sökning.';
        mapWrap.append(none);
        return;
      }
      mapKey = key;
      const { createSwedenMap } = await import('./map.js');
      if (version !== mapVersion) return;
      swedenMapInstance = createSwedenMap({
        container: mapWrap,
        groups,
        current: null,
        lead: lobby.lastSlug ? clubIdFor(lobby.lastSlug) : null,
        onPickClub: id => onClub?.(id, preferredMode()),
      });
    }
    requestAnimationFrame(() => swedenMapInstance?.invalidateSize());
  }

  viewListBtn.addEventListener('click', () => setViewMode('list'));
  viewMapBtn.addEventListener('click', () => setViewMode('map'));
  viewQuickBtn.addEventListener('click', () => setViewMode(viewMode === 'map' ? 'list' : 'map'));

  clubList.addEventListener('click', e => {
    const favBtn = e.target.closest('[data-fav-club]');
    if (favBtn) {
      e.stopPropagation();
      const clubId = favBtn.dataset.favClub;
      togglingLocalFavorite = true;
      const { favorites, active } = toggleFavoriteClub(clubId);
      togglingLocalFavorite = false;
      favoriteIds = new Set(favorites);
      syncFavoriteChips();
      if (activeFilter === 'favorites') {
        renderClubList();
      } else {
        const club = lobby.clubs.find(c => c.id === clubId);
        const name = club?.name || 'klubben';
        favBtn.classList.toggle('is-on', active);
        favBtn.classList.remove('is-pop');
        if (active) { void favBtn.offsetWidth; favBtn.classList.add('is-pop'); }
        favBtn.setAttribute('aria-pressed', String(active));
        favBtn.setAttribute('aria-label', active ? `Ta bort ${name} från favoriter` : `Spara ${name} som favorit`);
        favBtn.title = active ? 'Ta bort favorit' : 'Spara som favorit';
        favBtn.innerHTML = ICONS.star(15, active);
        favBtn.closest('.home-club-card')?.classList.toggle('is-favorite', active);
        shownClubs = clubList.innerHTML;
      }
      return;
    }
    const pill = e.target.closest('[data-club-layout]');
    if (pill) {
      pill.focus({ preventScroll: true });
      const slug = pill.dataset.clubLayout;
      if (onLayout) onLayout(slug, preferredMode());
      else onPlan?.(slug, preferredMode());
      return;
    }
    const row = e.target.closest('[data-club]');
    if (!row) return;
    if (row.dataset.directSlug && (onLayout || onPlan)) {
      (onLayout || onPlan)(row.dataset.directSlug, preferredMode());
      return;
    }
    onClub?.(row.dataset.club, preferredMode());
  });

  const clearQuery = () => { queryInput.value = ''; expandedLimit = 0; renderClubList(); };
  queryInput.addEventListener('input', () => { expandedLimit = 0; renderClubList(); });
  queryInput.addEventListener('keydown', e => {
    if (e.key === 'Escape' && queryInput.value) { e.stopPropagation(); clearQuery(); }
    if (e.key === 'Enter') queryInput.blur();
  });
  queryClear.addEventListener('click', () => { clearQuery(); queryInput.focus(); });
  el.querySelector('[data-empty-reset]').addEventListener('click', () => {
    queryInput.value = '';
    activeFilter = 'all';
    expandedLimit = 0;
    updateFilterIndicators();
    renderClubList();
  });
  function showNextBatch(event) {
    const from = expandedLimit;
    expandedLimit += DIRECTORY_BATCH;
    if (!from) {
      // The short list may be personal. The expanded list uses the full sort order.
      renderClubList();
    } else {
      const batch = directoryRows.slice(from, expandedLimit).map(row => clubRow(row, lobby.sessions)).join('');
      clubList.insertAdjacentHTML('beforeend', batch);
      shownClubs += batch;
      clubsMore.hidden = showAllBtn.hidden = expandedLimit >= directoryRows.length;
    }
    if (event?.detail === 0) clubList.children[from]?.querySelector('.home-club')?.focus();
  }
  showAllBtn.addEventListener('click', showNextBatch);
  // A fast scroll can keep the end button in view between two batches.
  // Check remaining distance directly, leaving a focused keyboard button in place.
  el.addEventListener('scroll', () => {
    if (!expandedLimit || viewMode !== 'list' || showAllBtn.hidden || showAllBtn.matches(':focus-visible')) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 360) showNextBatch();
  }, { passive: true });

  for (const navLink of el.querySelectorAll('[data-nav]')) {
    navLink.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      if (navLink.dataset.nav === 'stats') onStats?.();
      else if (navLink.dataset.nav === 'friends') onFriends?.();
      else if (navLink.dataset.nav === 'settings') onSettings?.();
    });
  }

  function refresh() {
    playable = courses.filter(c => c.status !== 'mapping');
    const clubs = groupCourses(playable);
    requestAnimationFrame(() => transfers.refresh());
    const last = lastLaunch(storage(), playable);
    const sessions = courseSessions(storage(), playable);
    lobby = {
      clubs,
      sessions,
      lastSlug: last?.course.slug ?? null,
      recent: recentCourses({
        lastSlug: last?.course.slug ?? null,
        launches: recentLaunches(storage()),
        rounds: parseRounds(readText(storage(), MAP_KEYS.rounds, null)),
      }),
    };
    const recentBtn = filterPop.querySelector('[data-sort="recent"]');
    if (recentBtn) recentBtn.disabled = !lobby.lastSlug;
    if (explicitSort === 'recent') sortOrder = lobby.lastSlug ? 'recent' : 'name';
    favoriteIds = new Set(readFavoriteClubs(storage()));
    syncFavoriteChips();
    updateFilterIndicators();
    renderResume(clubs, sessions, last);
    renderClubList();
    lookNear();
  }

  const refreshFavorites = () => {
    if (togglingLocalFavorite) return;
    favoriteIds = new Set(readFavoriteClubs(storage()));
    syncFavoriteChips();
    if (lobby.clubs.length) renderClubList();
  };
  window.addEventListener('banvy-favorites-changed', refreshFavorites);
  window.addEventListener('banvy-sync-changed', refreshFavorites);
  window.addEventListener('banvy-account-changed', refreshFavorites);

  function renderResume(clubs, sessions, last) {
    /* A GPS round on its way out (its undo still showing) is not drawn again. */
    const leaving = session => session.mode === 'map' && removalPending(`${session.course.slug}/${localRoundId(session.course.slug)}`);
    const featured = (phone ? ['map', 'play'] : ['play', 'map']).map(mode => sessions.find(s => s.mode === mode && !leaving(s))).filter(Boolean);
    const courseCaption = course => {
      const title = layoutLabel(course);
      const club = clubs.find(group => group.id === clubIdFor(course.slug));
      return club?.courses.length > 1 ? `${club.name} · ${title}` : title;
    };
    paintBackdrop(featured[0]?.course.slug || last?.course.slug || DEFAULT_BACKDROP);
    resumeSlot.classList.toggle('has-multiple', featured.length > 1);
    if (featured.length) {
      const focusId = resumeSlot.contains(document.activeElement) ? document.activeElement.id : null;
      resumeSlot.innerHTML = featured.map(session => {
        const gps = session.mode === 'map';
        const action = gps ? 'Fortsätt GPS-rundan' : 'Fortsätt simuleringen';
        const completed = gps ? (session.holes === 1 ? '1 spelat hål' : `${session.holes} spelade hål`) : '';
        const where = [sessionPosition(session), completed, session.strokes ? `${session.strokes} slag` : ''].filter(Boolean).join(' · ');
        const card = `<button class="home-resume${gps ? ' is-live' : ''}" id="homeResume-${session.mode}" type="button" data-resume="${session.mode}" data-club-id="${esc(clubIdFor(session.course.slug))}"${gps ? '' : ' data-simulation'}>
          <span class="hr-thumb" style="background-image:url('${poster(session.course.slug)}')" aria-hidden="true"></span>
          <span class="hr-text"><span class="hr-kicker"><i class="hr-live" aria-hidden="true"></i>${action}</span>
            <span class="hr-name">${esc(courseCaption(session.course))}</span><span class="hr-sub">${esc(where)}</span></span>
          <span class="hr-go" aria-hidden="true">${ARROW}</span></button>`;
        /* A GPS round has its own actions beside it (round-actions.mjs): end and keep it, or remove it. */
        const more = gps ? `<button class="hr-more" type="button" id="homeResumeMore-map" data-round-more aria-haspopup="dialog" aria-label="Val för rundan på ${esc(courseCaption(session.course))}">${MORE_ICON}</button>` : '';
        return `<div class="home-resume-item${gps ? ' is-live' : ''}">${card}${more}</div>`;
      }).join('');
      for (const session of featured) {
        const card = resumeSlot.querySelector(`[data-resume="${session.mode}"]`);
        card.onclick = () => onResume(session.course.slug, session.mode,
          session.mode === 'map' ? { round: 'resume' } : { sim: 'fortsatt', tee: session.tee, hole: session.hole });
        if (session.mode !== 'map') continue;
        const more = resumeSlot.querySelector('[data-round-more]');
        const open = () => openLocalRound(session, courseCaption(session.course), more);
        more.onclick = open;
        bindRoundActions(card, open);
      }
      if (focusId) resumeSlot.querySelector('#' + CSS.escape(focusId))?.focus({ preventScroll: true });
      return;
    }
    if (resumeSlot.querySelector('[data-near]')) return;
    resumeSlot.innerHTML = '';
  }

  /* The sheet of this device's own GPS round: end it and keep it (when holes are played), or remove it. */
  function openLocalRound(session, name, returnFocus) {
    const slug = session.course.slug, id = localRoundId(slug);
    if (id == null) return;
    const holes = session.holes;
    const played = holes === 1 ? '1 spelat hål' : `${holes} spelade hål`;
    const actions = [];
    if (holes > 0) actions.push({ label: 'Avsluta och spara rundan', note: `${played} sparas i statistiken`, run: () => onResume(slug, 'map', { round: 'end' }) });
    actions.push({
      label: 'Ta bort rundan', danger: true,
      note: holes > 0 ? `${played} och scorekortet tas bort` : 'Inga hål är spelade',
      run: () => removeWithUndo({
        key: `${slug}/${id}`,
        message: `Rundan på ${name} är borttagen`,
        hide: roundsChanged,
        restore: roundsChanged,
        commit: async () => {
          discardLocalRound(slug, id);
          await dismissLive({ course: slug, id });
          roundsChanged();
        },
      }),
    });
    openRoundSheet({ title: name, detail: [sessionPosition(session), played].filter(Boolean).join(' · '), actions, returnFocus });
  }

  let nearAsked = false;
  function lookNear() {
    if (!playable.length || nearAsked || explicitSort === 'name' || explicitSort === 'recent' || !navigator.permissions || !navigator.geolocation) return;
    nearAsked = true;
    const reqId = ++gpsRequestId;
    navigator.permissions.query({ name: 'geolocation' }).then(answer => {
      if (answer.state !== 'granted' || reqId !== gpsRequestId) return;
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        if (reqId !== gpsRequestId) return;
        if (!explicitSort || explicitSort === 'distance') {
          sortOrder = 'distance';
          updateFilterIndicators();
        }
        placed(coords);
      }, () => {}, { timeout: 10000, maximumAge: 120000 });
    }).catch(() => {});
  }
  function placed(coords) {
    place = coords;
    offerNear(coords);
    renderClubList();
  }
  function offerNear(coords) {
    if (!onPlan) return;
    const nearest = coursesByDistance(coords, COURSE_LOCATIONS).find(({ slug }) => playable.some(c => c.slug === slug));
    if (!nearest || nearest.metres > NEAR_METRES || resumeSlot.querySelector('.is-live, [data-simulation]')) return;
    const course = playable.find(c => c.slug === nearest.slug);
    const club = groupCourses(playable).find(group => group.id === clubIdFor(course.slug));
    const multiple = club?.courses.length > 1;
    const name = multiple ? club.name : course.name;
    resumeSlot.innerHTML = `
      <button class="home-resume is-near" type="button" data-near data-slug="${esc(course.slug)}" data-club-id="${esc(club?.id ?? clubIdFor(course.slug))}">
        <span class="hr-thumb" style="background-image:url('${poster(course.slug)}')" aria-hidden="true"></span>
        <span class="hr-text">
          <span class="hr-kicker">${PIN}${nearest.metres < 1500 ? 'Du är vid banan' : 'Nära dig'}</span>
          <span class="hr-name">${esc(name)}</span>
          <span class="hr-sub">${distanceText(nearest.metres)} bort · ${multiple ? 'välj bana för GPS-rundan' : 'starta rundan med GPS'}</span>
        </span>
        <span class="hr-go" aria-hidden="true">${ARROW}</span>
      </button>`;
    const btn = resumeSlot.querySelector('[data-near]');
    btn.setAttribute('aria-label', `Välj bana för en runda på ${name}, ${distanceText(nearest.metres)} bort`);
    btn.addEventListener('click', () => multiple && onNearby ? onNearby(club.id) : onPlan(course.slug, 'map'));
  }

  const accountBtn = el.querySelector('[data-account]');
  accountBtn.addEventListener('click', () => (onAccount ? onAccount() : onSettings()));
  subscribeCloud(cloud => {
    const showAccount = cloud.available || Boolean(cloud.user);
    accountBtn.hidden = !showAccount;
    if (!showAccount) return;
    if (cloud.user) {
      const firstName = (cloud.user.name || cloud.user.email || 'Konto').trim().split(/\s+/)[0];
      const initial = firstName.charAt(0).toUpperCase() || 'G';
      const avatar = cloud.user.image
        ? `<img class="hub-account-avatar" src="${esc(cloud.user.image)}" alt="" referrerpolicy="no-referrer">`
        : `<span class="hub-account-avatar" aria-hidden="true">${esc(initial)}</span>`;
      const dotClass = cloud.syncing ? ' is-syncing' : (cloud.offline || cloud.dirty) ? ' is-pending' : '';
      accountBtn.innerHTML = `${avatar}<span class="hub-account-name">${esc(firstName)}</span><span class="hub-sync-dot${dotClass}" aria-hidden="true"></span>`;
      accountBtn.setAttribute('aria-label', `Konto: ${cloud.user.name || cloud.user.email}`);
      accountBtn.title = cloud.syncing ? 'Synkar…' : cloud.offline ? 'Offline — väntar på nät' : 'Synkat konto';
    } else {
      accountBtn.innerHTML = `${USER_ICON}<span>Logga in</span>`;
      accountBtn.setAttribute('aria-label', 'Logga in för att synka dina rundor');
      accountBtn.title = 'Logga in';
    }
  });
  addEventListener('banvy-sync-changed', () => refresh());
  addEventListener('banvy-rounds-changed', () => refresh());

  const installBtn = el.querySelector('[data-install]');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const offerInstall = () => { installBtn.hidden = standalone || !globalThis.__banvyInstall; };
  offerInstall();
  addEventListener('banvy-installable', offerInstall);
  addEventListener('appinstalled', () => { globalThis.__banvyInstall = null; offerInstall(); });
  installBtn.addEventListener('click', async () => {
    const prompt = globalThis.__banvyInstall;
    if (!prompt) return;
    globalThis.__banvyInstall = null;
    offerInstall();
    try { await prompt.prompt(); await prompt.userChoice; } catch { /* declined */ }
  });

  addEventListener('keydown', e => {
    if (el.hidden || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('input, textarea, select, [contenteditable], dialog')) return;
    if (e.key === '/' && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      queryInput.focus();
      queryInput.select();
      return;
    }
    if (e.key === '1') onMode?.('detailed');
    else if (e.key === '2') onMode?.('map');
    else if (e.key === '3') onMode?.('play');
    else if (e.key === '4') onStats?.();
    else if (e.key === '5') onSettings?.();
  });

  refresh();
  el.snapshot = () => ({ query: queryInput.value, filter: activeFilter, expandedLimit, view: viewMode });
  el.restoreLobby = saved => {
    queryInput.value = saved.query ?? '';
    activeFilter = Object.hasOwn(FILTER_LABELS, saved.filter) ? saved.filter : 'all';
    expandedLimit = saved.expandedLimit ?? (saved.expanded ? DIRECTORY_BATCH : 0);
    if (saved.view !== viewMode) setViewMode(saved.view);
  };
  el.refresh = refresh;
  el.setViewMode = setViewMode;
  el.focusClub = id => {
    if (viewMode === 'map') swedenMapInstance?.focusClub(id);
    else clubList.querySelector(`#homeClub-${CSS.escape(id)}`)?.focus({ preventScroll: true });
  };
  return el;
}
