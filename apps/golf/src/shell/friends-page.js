/* ===========================================================================
   Vänner (#vanner, #vanner?bjud=<CODE>, #vanner/<handle>):
   Invite links, @handle search, friend requests, blocking, and head-to-head
   cross-player comparison.
   =========================================================================== */
import '../styles/hub.css';
import '../styles/friends.css';
import { parseBag } from '../engine/caddie.js';
import { groupCourses, layoutLabel } from './course-clubs.mjs';
import { getCloudState, signInDevLocal, signInWithGoogle, subscribeCloud } from './cloud.mjs';
import { liveReliveUrl, reliveUrl } from './router.js';
import { exampleData, exampleSocialData } from './stats-model.mjs';
import {
  acceptFriend,
  acceptInvite,
  blockPlayer,
  declineFriend,
  fetchFriendComparison,
  fetchFriends,
  fetchFriendsActivity,
  previewInvite,
  removeFriend,
  rotateInvite,
  searchPlayers,
  sendFriendRequest,
  unblockPlayer,
} from './social-api.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const BACK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';
const GOOGLE_MARK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.8 12.23c0-.72-.06-1.41-.18-2.07H12v3.92h5.5a4.7 4.7 0 0 1-2.04 3.09v2.57h3.3c1.93-1.78 3.04-4.4 3.04-7.51z"/><path fill="currentColor" opacity=".82" d="M12 22c2.76 0 5.07-.91 6.76-2.46l-3.3-2.57c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.65A10.2 10.2 0 0 0 12 22z"/><path fill="currentColor" opacity=".68" d="M6.28 13.74a6.12 6.12 0 0 1 0-3.48V7.61H2.87a10.2 10.2 0 0 0 0 8.78l3.41-2.65z"/><path fill="currentColor" opacity=".92" d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.76 2 12 2A10.2 10.2 0 0 0 2.87 7.61l3.41 2.65C7.09 7.85 9.34 6.05 12 6.05z"/></svg>';

const dec = (v, d = 1) => v.toFixed(d).replace('.', ',');
const signed = (v, d = 1) => (Math.abs(v) < 0.5 * 10 ** -d ? '±0' : `${v > 0 ? '+' : '−'}${dec(Math.abs(v), d)}`);
const pctText = v => (v == null ? '–' : `${Math.round(v * 100)}\u00a0%`);

function avatarHtml(player, cls = 'fr-avatar') {
  if (player?.image) return `<img class="${cls}" src="${esc(player.image)}" alt="" referrerpolicy="no-referrer">`;
  const ch = (player?.displayName || player?.handle || 'G').trim().charAt(0).toUpperCase() || 'G';
  return `<span class="${cls}" aria-hidden="true">${esc(ch)}</span>`;
}

function inviteUrl(code) {
  return `${location.origin}${import.meta.env.BASE_URL}#vanner?bjud=${encodeURIComponent(code)}`;
}

export function buildFriends({ courses, onBack, onCompare, onList, onToggleExample = null, onCourse }) {
  const el = document.createElement('div');
  el.id = 'friends';
  el.className = 'hub-screen';
  el.setAttribute('role', 'main');
  el.setAttribute('aria-labelledby', 'friendsTitle');

  el.innerHTML = `
    <header class="set-top">
      <div class="hub-top set-top-in">
        <button class="hub-back" type="button" data-back aria-label="Tillbaka">${BACK}<span>Tillbaka</span></button>
        <div class="fr-heading">
          <h1 class="set-title" id="friendsTitle" tabindex="-1">Vänner</h1>
          <span class="fr-ex-badge" data-ex-badge hidden>Exempel</span>
          <span class="set-saved" data-toast role="status" aria-live="polite"></span>
        </div>
        <nav class="hub-top-nav" aria-label="Huvudnavigering">
          <a class="hub-nav-link" data-hub-home href="${import.meta.env.BASE_URL}">Klubbar</a>
          <a class="hub-nav-link" data-hub-tab href="#statistik">Statistik</a>
          <a class="hub-nav-link" data-hub-tab aria-current="page" href="#vanner">Vänner</a>
          <a class="hub-nav-link" data-hub-tab href="#installningar">Inställningar</a>
        </nav>
      </div>
    </header>
    <div class="set-inner fr-inner" data-body></div>`;

  const body = el.querySelector('[data-body]');
  const toastEl = el.querySelector('[data-toast]');
  const exBadge = el.querySelector('[data-ex-badge]');
  el.querySelector('[data-back]').addEventListener('click', () => onBack());

  let toastTimer = 0;
  function toast(text, ok = true) {
    toastEl.textContent = text;
    toastEl.classList.add('is-on');
    toastEl.classList.toggle('is-error', !ok);
    clearTimeout(toastTimer);
    if (ok) toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2200);
  }

  function courseName(slug) {
    for (const club of groupCourses(courses)) {
      if (club.courses.length > 1) {
        const hit = club.courses.find(c => c.slug === slug);
        if (hit) return `${club.name} · ${layoutLabel(hit)}`;
      }
    }
    return courses.find(c => c.slug === slug)?.name || slug;
  }

  let exampleCache = null;
  function getExampleSocial() {
    const first18 = courses.find(c => c.holes === 18 && c.status !== 'mapping')?.slug ?? null;
    if (!first18) return null;
    if (!exampleCache || exampleCache.firstSlug !== first18) {
      const bag = parseBag(null);
      const ex = exampleData({ courses, bag });
      const sampleRound = ex.rounds.find(r => r.course === first18) || ex.rounds[0] || null;
      exampleCache = {
        firstSlug: first18,
        sampleRoundId: sampleRound?.id ?? null,
        social: exampleSocialData({ courses, bag, ...ex }),
      };
    }
    return exampleCache.social;
  }
  const hasDetailed3D = slug => courses.some(c => c.slug === slug && c.status !== 'mapping');
  const canShowExample = () => courses.some(c => c.holes === 18 && c.status !== 'mapping');

  const view = {
    example: false,
    inviteCode: null,
    inviteData: null,
    inviteError: '',
    compareHandle: null,
    compareCourse: 'all',
    comparePeriod: 'all',
    compareData: null,
    compareError: '',
    compareLoading: false,
    data: null,
    activity: null,
    loading: false,
    error: '',
    searchQuery: '',
    searchResults: null,
    searchBusy: false,
  };

  let loadSeq = 0;
  let searchSeq = 0;
  let searchTimer = 0;
  let compareSeq = 0;

  async function loadInvitePreview(code) {
    view.inviteCode = code;
    view.inviteData = null;
    view.inviteError = '';
    if (!code) return;
    const res = await previewInvite(code);
    if (view.inviteCode !== code) return;
    if (res.ok) view.inviteData = res.data;
    else view.inviteError = res.error || 'Inbjudningslänken är ogiltig.';
    render();
  }

  async function loadFriendsList() {
    const cloud = getCloudState();
    if (!cloud.user) {
      view.data = null;
      view.loading = false;
      view.error = '';
      render();
      return;
    }
    const seq = ++loadSeq;
    const hadData = Boolean(view.data);
    view.loading = true;
    view.error = '';
    if (!hadData) render();
    const [res, actRes] = await Promise.all([fetchFriends(), fetchFriendsActivity()]);
    if (seq !== loadSeq || view.example) return;
    view.loading = false;
    const prevJson = hadData ? JSON.stringify({ data: view.data, activity: view.activity }) : '';
    if (actRes.ok) view.activity = actRes.data;
    if (res.ok) {
      view.data = res.data;
      view.error = '';
      if (view.compareHandle) { loadComparison(); return; }
      if (!hadData || JSON.stringify({ data: res.data, activity: view.activity }) !== prevJson) render();
    } else {
      view.error = res.error || 'Kunde inte hämta vänlistan.';
      render();
    }
  }

  async function loadComparison() {
    if (!view.compareHandle || !view.data) return;
    const friend = view.data.friends.find(f => f.handle === view.compareHandle || f.userId === view.compareHandle);
    if (!friend) {
      view.compareData = null;
      view.compareError = 'Ni måste vara vänner för att jämföra statistik.';
      view.compareLoading = false;
      render();
      return;
    }
    const seq = ++compareSeq;
    view.compareLoading = true;
    view.compareError = '';
    render();
    const res = await fetchFriendComparison(friend.userId, { course: view.compareCourse, period: view.comparePeriod });
    if (seq !== compareSeq) return;
    view.compareLoading = false;
    if (res.ok) {
      view.compareData = res.data;
      view.compareError = '';
    } else {
      view.compareData = null;
      view.compareError = res.error || 'Kunde inte ladda jämförelsen.';
    }
    render();
  }

  function renderInviteBanner(cloud) {
    if (!view.inviteCode) return '';
    if (view.inviteError) {
      return `<section class="fr-card fr-invite-landing is-err">
        <h2>Inbjudningslänk</h2>
        <p>${esc(view.inviteError)}</p>
        <button class="set-link" type="button" data-dismiss-invite>Stäng</button>
      </section>`;
    }
    if (!view.inviteData) {
      return `<section class="fr-card fr-invite-landing"><p class="fr-muted">Kontrollerar inbjudningslänk…</p></section>`;
    }
    const { inviter, relation } = view.inviteData;
    const action = !cloud.user
      ? (cloud.google
        ? `<button class="set-primary set-google-btn" type="button" data-invite-google>${GOOGLE_MARK}<span>Logga in med Google och lägg till vän</span></button>`
        : cloud.devAuth
          ? `<button class="set-primary" type="button" data-invite-dev>Logga in (dev) och lägg till vän</button>`
          : `<a class="set-primary" href="#installningar/konto">Logga in för att acceptera</a>`)
      : relation === 'self'
        ? `<span class="fr-pill">Det här är din egen inbjudningslänk</span>`
        : relation === 'accepted'
          ? `<span class="fr-pill is-good">Ni är redan vänner</span>${inviter.handle ? `<button class="set-link" type="button" data-open-compare="${esc(inviter.handle)}">Jämför spel →</button>` : ''}`
          : `<button class="set-primary" type="button" data-accept-invite>Lägg till ${esc(inviter.displayName)} som vän</button>`;

    return `<section class="fr-card fr-invite-landing" aria-label="Väninbjudan">
      <div class="fr-person">
        ${avatarHtml(inviter, 'fr-avatar is-lg')}
        <div class="fr-person-meta">
          <span class="fr-eyebrow">Väninbjudan</span>
          <h2>${esc(inviter.displayName)}</h2>
          <small>${inviter.handle ? `@${esc(inviter.handle)}` : ''}${inviter.handicap != null ? ` · HCP ${esc(inviter.handicap)}` : ''}</small>
        </div>
      </div>
      <div class="fr-actions">${action}<button class="set-link" type="button" data-dismiss-invite>Avfärda</button></div>
    </section>`;
  }

  function enterExample(on) {
    if (onToggleExample) onToggleExample(on);
    else {
      view.example = on;
      if (!on) view.compareHandle = null;
      render();
    }
  }

  function renderSignedOut(cloud) {
    const inviteHtml = renderInviteBanner(cloud);
    const loginBtns = [];
    if (cloud.available && cloud.google) {
      loginBtns.push(`<button class="set-primary set-google-btn" type="button" data-friends-google>${GOOGLE_MARK}<span>Logga in med Google</span></button>`);
    }
    if (cloud.available && cloud.devAuth) {
      loginBtns.push(`<button class="${cloud.google ? 'set-link' : 'set-primary'}" type="button" data-friends-dev>Testa lokalt konto (endast dev)</button>`);
    }
    if (canShowExample()) {
      loginBtns.push('<a class="set-link" href="#vanner?exempel=1" data-hub-replace>Visa exempel på vänjämförelse →</a>');
    }
    body.innerHTML = `${inviteHtml}
      <section class="fr-card fr-empty">
        <p class="fr-eyebrow">Vänner &amp; jämförelser</p>
        <h2>Spela och jämför med vänner</h2>
        <p class="fr-muted">${cloud.available
          ? 'Logga in för att få din egen inbjudningslänk, lägga till vänner via @användarnamn, se vänners topplistor på banorna och jämföra statistik.'
          : 'Vänner och synkade topplistor kräver Banvys molntjänst.'}</p>
        ${loginBtns.length ? `<div class="fr-actions">${loginBtns.join('')}</div>` : ''}
      </section>`;
    bindInviteEvents();
    body.querySelector('[data-friends-google]')?.addEventListener('click', () => signInWithGoogle(`${location.pathname}${location.search}#vanner`));
    body.querySelector('[data-friends-dev]')?.addEventListener('click', async () => {
      const res = await signInDevLocal();
      if (res.ok) toast('Inloggad');
    });
  }

  function renderExampleList() {
    const social = getExampleSocial();
    const titleEl = el.querySelector('#friendsTitle');
    if (titleEl) titleEl.textContent = 'Vänner';
    if (!social) {
      body.innerHTML = `<section class="fr-card"><p class="fr-muted">Laddar exempelbanor…</p></section>`;
      return;
    }
    const friends = social.friends || [];
    const exCourse = social.courses?.[0];
    const exCourseName = exCourse ? courseName(exCourse.slug) : 'Ängsö GK';
    const exLive = friends[0] ? [{
      player: friends[0],
      course: exCourse?.slug || 'angso',
      roundId: exampleCache?.sampleRoundId || 1,
      playingHole: 11,
      holesPlayed: 10,
      strokes: 43,
      shotCount: 24,
      updatedAt: Date.now() - 2 * 60000,
      scores: [
        { n: 1, strokes: 4 }, { n: 2, strokes: 5 }, { n: 3, strokes: 3 }, { n: 4, strokes: 5 }, { n: 5, strokes: 4 },
        { n: 6, strokes: 4 }, { n: 7, strokes: 5 }, { n: 8, strokes: 4 }, { n: 9, strokes: 4 }, { n: 10, strokes: 5 },
      ],
    }] : [];
    const exFeed = friends.slice(0, 3).map((f, idx) => ({
      player: f,
      course: exCourse?.slug || 'angso',
      courseName: exCourseName,
      date: new Date(Date.now() - (idx + 1) * 3 * 86400000).toISOString().slice(0, 10),
      holesPlayed: 18,
      strokes: 79 + idx * 4,
      toPar: 7 + idx * 4,
      points: 37 - idx * 2,
      shareToken: null,
    }));
    body.innerHTML = `
      <div class="fr-banner" role="note">
        <span><b>Exempel.</b> Så här ser vänlistan, liveföljning, senaste rundor och head-to-head ut när du har lagt till spelkompisar.</span>
        <button class="set-link" type="button" data-hide-example>Dölj exemplet</button>
      </div>
      ${renderActivitySections({ live: exLive, feed: exFeed }, true)}
      <section class="fr-card">
        <div class="fr-card-head">
          <div>
            <h2>Mina vänner (${friends.length})</h2>
            <p class="fr-muted">Välj en vän för att öppna head-to-head med nyckeltal, gemensamma banor, klubblängder och hål för hål.</p>
          </div>
          <a class="set-link" href="#statistik/banor?exempel=1">Se topplistor →</a>
        </div>
        <ul class="fr-list">${friends.map(p => `<li class="fr-row">
          <div class="fr-person">
            ${avatarHtml(p)}
            <div class="fr-person-meta">
              <b>${esc(p.displayName)}</b>
              <small>@${esc(p.handle)} · HCP ${esc(p.handicap)} · ${p.roundsCount} rundor</small>
            </div>
          </div>
          <div class="fr-actions">
            <button class="set-primary" type="button" data-open-compare="${esc(p.handle)}">Jämför →</button>
          </div>
        </li>`).join('')}</ul>
      </section>
      <section class="fr-card fr-example-note">
        <h2>Så bjuder du in riktiga vänner</h2>
        <p class="fr-muted">När du avslutar exemplet och loggar in får du en personlig inbjudningslänk att dela via SMS eller WhatsApp, och du kan söka efter spelare på deras @användarnamn. Endast godkända vänner kan se och jämföra din statistik.</p>
        <div class="fr-actions"><button class="set-link" type="button" data-hide-example>Gå tillbaka till dina vänner</button></div>
      </section>`;
    for (const btn of body.querySelectorAll('[data-hide-example]')) {
      btn.addEventListener('click', () => enterExample(false));
    }
    for (const btn of body.querySelectorAll('[data-open-compare]')) {
      btn.addEventListener('click', () => onCompare?.(btn.dataset.openCompare, true));
    }
  }

  function renderComparisonView() {
    const titleEl = el.querySelector('#friendsTitle');
    const exSocial = view.example ? getExampleSocial() : null;
    const friendList = view.example ? (exSocial?.friends || []) : (view.data?.friends || []);
    const friend = friendList.find(f => f.handle === view.compareHandle || f.userId === view.compareHandle) || (view.example ? friendList[0] : null);
    if (titleEl) titleEl.textContent = friend ? `Jämför · ${friend.displayName}` : 'Jämför spel';

    let cmp = null;
    if (view.example) {
      if (!exSocial || !friend) {
        body.innerHTML = `<section class="fr-card"><p class="fr-muted">Laddar exempeldata…</p></section>`;
        return;
      }
      cmp = exSocial.getComparison({
        friendId: friend.userId,
        course: view.compareCourse,
        period: view.comparePeriod,
      });
    } else {
      if (view.compareLoading && !view.compareData) {
        body.innerHTML = `<section class="fr-card"><p class="fr-muted">Hämtar jämförelse…</p></section>`;
        return;
      }
      if (view.compareError || !view.compareData) {
        body.innerHTML = `<section class="fr-card">
          <p class="set-account-err">${esc(view.compareError || 'Kunde inte visa jämförelsen.')}</p>
          <div class="fr-actions"><button class="set-link" type="button" data-back-list>← Tillbaka till vänner</button></div>
        </section>`;
        body.querySelector('[data-back-list]')?.addEventListener('click', () => onList?.(false));
        return;
      }
      cmp = view.compareData;
    }

    const { me, friend: other, sharedCourses = [], holes = [], clubs = [] } = cmp;
    const activeCourse = cmp.course || 'all';
    const periods = [
      { key: 'all', label: 'Allt' },
      { key: 'season', label: 'I år' },
      { key: '90', label: '90 dagar' },
    ];
    const courseOpts = [
      '<option value="all">Alla banor</option>',
      ...sharedCourses.map(c => `<option value="${esc(c.courseSlug)}"${activeCourse === c.courseSlug ? ' selected' : ''}>${esc(courseName(c.courseSlug))}</option>`),
    ].join('');

    const fmtMetric = (val, kind) => {
      if (val == null) return '–';
      if (kind === 'score') return signed(val, 1);
      if (kind === 'pct') return pctText(val);
      if (kind === 'putts') return dec(val, 2);
      if (kind === 'points') return `${dec(val, 1)} p`;
      return String(val);
    };
    const metricRow = (label, a, b, kind, lowerBetter = false) => {
      const aWins = a != null && b != null && (lowerBetter ? a < b - 0.005 : a > b + 0.005);
      const bWins = a != null && b != null && (lowerBetter ? b < a - 0.005 : b > a + 0.005);
      return `<div class="fr-cmp-row">
        <b class="${aWins ? 'is-win' : ''}">${esc(fmtMetric(a, kind))}</b>
        <span>${esc(label)}</span>
        <b class="${bWins ? 'is-win' : ''}">${esc(fmtMetric(b, kind))}</b>
      </div>`;
    };

    const maxClubDist = clubs.length
      ? Math.max(100, ...clubs.flatMap(c => [c.myTypical || 0, c.friendTypical || 0]))
      : 240;

    const sA = me.stats, sB = other.stats;
    body.innerHTML = `
      ${view.example ? `<div class="fr-banner" role="note">
        <span><b>Exempel.</b> Head-to-head-jämförelse mot exempelvänner. Växla vän eller bana nedan.</span>
        <button class="set-link" type="button" data-hide-example>Dölj exemplet</button>
      </div>` : ''}

      <div class="fr-switcher-bar">
        <div class="fr-switcher" role="group" aria-label="Välj vän att jämföra med">
          ${friendList.map(f => `<button type="button" class="fr-chip${f.userId === friend?.userId ? ' is-on' : ''}" data-switch-friend="${esc(f.handle || f.userId)}">${esc(f.displayName)}${f.handicap != null ? ` · HCP ${f.handicap}` : ''}</button>`).join('')}
        </div>
        <button type="button" class="set-link" data-back-list>← Alla vänner</button>
      </div>

      <div class="fr-cmp-head fr-card">
        <div class="fr-cmp-players">
          <div class="fr-cmp-side">${avatarHtml(me.player, 'fr-avatar')}<div><b>${esc(me.player.displayName)}</b><small>Du${me.player.handicap != null ? ` · HCP ${me.player.handicap}` : ''}</small></div></div>
          <span class="fr-vs" aria-hidden="true">VS</span>
          <div class="fr-cmp-side is-right"><div><b>${esc(other.player.displayName)}</b><small>${other.player.handle ? `@${esc(other.player.handle)}` : ''}${other.player.handicap != null ? ` · HCP ${other.player.handicap}` : ''}</small></div>${avatarHtml(other.player, 'fr-avatar')}</div>
        </div>
        <div class="fr-cmp-filters">
          <div class="seg" role="radiogroup" aria-label="Period">
            ${periods.map(p => `<label class="seg-opt"><input type="radio" name="fr-period" value="${p.key}"${view.comparePeriod === p.key ? ' checked' : ''}><span>${p.label}</span></label>`).join('')}
          </div>
          ${sharedCourses.length ? `<label class="fr-select-wrap"><span class="fr-sr">Bana</span><select data-cmp-course>${courseOpts}</select></label>` : ''}
        </div>
      </div>

      <section class="fr-grid-2">
        <article class="fr-card">
          <div class="fr-card-head">
            <div>
              <h2>Nyckeltal</h2>
              <p class="fr-muted">${activeCourse !== 'all' ? esc(courseName(activeCourse)) : 'Alla spelade rundor i urvalet'}</p>
            </div>
          </div>
          <div class="fr-cmp-table">
            ${metricRow('Rundor', sA.rounds, sB.rounds, 'int', false)}
            ${metricRow('Snitt / 18 mot par', sA.avgToParPer18, sB.avgToParPer18, 'score', true)}
            ${metricRow('Bästa / 18 mot par', sA.bestToParPer18, sB.bestToParPer18, 'score', true)}
            ${metricRow('Fairwayträff', sA.fairwayRate, sB.fairwayRate, 'pct', false)}
            ${metricRow('Greener (GIR)', sA.girRate, sB.girRate, 'pct', false)}
            ${metricRow('Puttar / green', sA.puttsPerGreen, sB.puttsPerGreen, 'putts', true)}
            ${metricRow('Räddningar (Scrambling)', sA.scramblingRate, sB.scramblingRate, 'pct', false)}
            ${metricRow('Stableford-snitt', sA.avgPoints, sB.avgPoints, 'points', false)}
          </div>
        </article>

        <article class="fr-card">
          <div class="fr-card-head">
            <div>
              <h2>Gemensamma banor &amp; klubblängder</h2>
              <p class="fr-muted">Klicka på en bana för hål-för-hål-duell nedan</p>
            </div>
          </div>
          ${sharedCourses.length ? `<ul class="fr-shared-list" aria-label="Gemensamma banor">${sharedCourses.map(c => {
            const aWin = c.myAvg != null && c.friendAvg != null && c.myAvg < c.friendAvg - 0.05;
            const bWin = c.myAvg != null && c.friendAvg != null && c.friendAvg < c.myAvg - 0.05;
            const friendFirst = (other.player.displayName || 'Vän').trim().split(/\s+/)[0];
            return `<li><button type="button" class="fr-shared-row${activeCourse === c.courseSlug ? ' is-selected' : ''}" data-pick-cmp-course="${esc(c.courseSlug)}" aria-pressed="${activeCourse === c.courseSlug}">
              <span class="fr-shared-course">${esc(courseName(c.courseSlug))}</span>
              <span class="fr-shared-scores">
                <span class="fr-shared-col${aWin ? ' is-win' : ''}"><small>Du</small><b>${c.myAvg != null ? signed(c.myAvg) : '–'}</b><em>${c.myBest != null ? `(${signed(c.myBest)})` : ''}</em></span>
                <span class="fr-shared-col${bWin ? ' is-win' : ''}"><small>${esc(friendFirst)}</small><b>${c.friendAvg != null ? signed(c.friendAvg) : '–'}</b><em>${c.friendBest != null ? `(${signed(c.friendBest)})` : ''}</em></span>
              </span>
            </button></li>`;
          }).join('')}</ul>` : '<p class="fr-muted">Ni har ännu inga gemensamma spelade banor i den här perioden.</p>'}

          ${clubs.length ? `<div class="fr-clubs">
            <h3>Klubblängder (typisk GPS-total)</h3>
            <ul class="fr-club-legend"><li><i class="is-me"></i>Du</li><li><i class="is-fr"></i>${esc(other.player.displayName)}</li></ul>
            <ol class="fr-club-rows">${clubs.slice(0, 9).map(c => `<li>
              <span class="fr-club-name">${esc(c.club)}</span>
              <span class="fr-club-bars">
                <span class="fr-club-bar is-me" style="width:${c.myTypical ? ((100 * c.myTypical) / maxClubDist).toFixed(1) : 0}%"><em>${c.myTypical ? `${Math.round(c.myTypical)} m` : '–'}</em></span>
                <span class="fr-club-bar is-fr" style="width:${c.friendTypical ? ((100 * c.friendTypical) / maxClubDist).toFixed(1) : 0}%"><em>${c.friendTypical ? `${Math.round(c.friendTypical)} m` : '–'}</em></span>
              </span>
            </li>`).join('')}</ol>
          </div>` : ''}
        </article>
      </section>

      ${holes.length ? `<section class="fr-card">
        <div class="fr-card-head">
          <div>
            <h2>Hål för hål · Du vs ${esc(other.player.displayName)} · ${esc(courseName(activeCourse))}</h2>
            <p class="fr-muted">Snitt mot par per hål jämfört med bansnittet</p>
          </div>
          <div class="fr-actions">
            <a class="set-link" href="#statistik/banor/${encodeURIComponent(activeCourse)}${view.example ? '?exempel=1' : ''}">Banstatistik &amp; topplista →</a>
            ${onCourse ? `<button type="button" class="set-link" data-open-course="${esc(activeCourse)}">Spela banan →</button>` : ''}
          </div>
        </div>
        <div class="fr-table-wrap"><table class="fr-table">
          <thead><tr><th>Hål</th><th>Par</th><th>Du</th><th>${esc(other.player.displayName)}</th><th>Bansnitt</th></tr></thead>
          <tbody>${holes.map(h => {
            const aWin = h.myToPar != null && h.friendToPar != null && h.myToPar < h.friendToPar - 0.05;
            const bWin = h.myToPar != null && h.friendToPar != null && h.friendToPar < h.myToPar - 0.05;
            return `<tr>
              <td><b>${h.holeN}</b></td><td>${h.par ?? '–'}</td>
              <td class="${aWin ? 'is-win' : ''}">${h.myToPar != null ? signed(h.myToPar, 2) : '–'}</td>
              <td class="${bWin ? 'is-win' : ''}">${h.friendToPar != null ? signed(h.friendToPar, 2) : '–'}</td>
              <td>${h.courseToPar != null ? signed(h.courseToPar, 2) : '–'}</td>
            </tr>`;
          }).join('')}</tbody>
        </table></div>
      </section>` : (sharedCourses.length ? `<section class="fr-card">
        <div class="fr-card-head">
          <div>
            <h2>Hål för hål</h2>
            <p class="fr-muted">Välj en gemensam bana för att jämföra hål för hål mot bansnittet.</p>
          </div>
        </div>
        <div class="fr-switcher">${sharedCourses.map(c => `<button type="button" class="fr-chip" data-pick-cmp-course="${esc(c.courseSlug)}">${esc(courseName(c.courseSlug))}</button>`).join('')}</div>
      </section>` : '')}`;

    body.querySelector('[data-hide-example]')?.addEventListener('click', () => enterExample(false));
    body.querySelector('[data-back-list]')?.addEventListener('click', () => onList?.(view.example));
    for (const btn of body.querySelectorAll('[data-switch-friend]')) {
      btn.addEventListener('click', () => {
        const nextHandle = btn.dataset.switchFriend;
        if (nextHandle === view.compareHandle) return;
        if (onCompare) onCompare(nextHandle, view.example, { replace: true });
        else { view.compareHandle = nextHandle; render(); }
      });
    }
    const updateFilter = () => {
      if (view.example) render();
      else loadComparison();
    };
    for (const input of body.querySelectorAll('input[name="fr-period"]')) {
      input.addEventListener('change', () => { view.comparePeriod = input.value; updateFilter(); });
    }
    body.querySelector('[data-cmp-course]')?.addEventListener('change', e => {
      view.compareCourse = e.target.value;
      updateFilter();
    });
    for (const btn of body.querySelectorAll('[data-pick-cmp-course]')) {
      btn.addEventListener('click', () => {
        view.compareCourse = btn.dataset.pickCmpCourse;
        updateFilter();
      });
    }
    body.querySelector('[data-open-course]')?.addEventListener('click', e => onCourse?.(e.target.dataset.openCourse));
  }

  function bindInviteEvents() {
    body.querySelector('[data-dismiss-invite]')?.addEventListener('click', () => {
      view.inviteCode = null;
      view.inviteData = null;
      view.inviteError = '';
      if (location.hash.includes('bjud=')) history.replaceState(history.state, '', '#vanner');
      render();
    });
    body.querySelector('[data-invite-google]')?.addEventListener('click', () => {
      signInWithGoogle(`${location.pathname}${location.search}#vanner?bjud=${encodeURIComponent(view.inviteCode)}`);
    });
    body.querySelector('[data-invite-dev]')?.addEventListener('click', async () => {
      const res = await signInDevLocal();
      if (res.ok) {
        toast('Inloggad');
        loadInvitePreview(view.inviteCode);
      }
    });
    body.querySelector('[data-accept-invite]')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const res = await acceptInvite(view.inviteCode);
      btn.disabled = false;
      if (!res.ok) { toast(res.error || 'Kunde inte lägga till vän', false); return; }
      toast(`Nu är ni vänner med ${res.data.player?.displayName || ''}`);
      view.inviteCode = null;
      view.inviteData = null;
      if (location.hash.includes('bjud=')) history.replaceState(history.state, '', '#vanner');
      loadFriendsList();
    });
    for (const btn of body.querySelectorAll('[data-open-compare]')) {
      btn.addEventListener('click', () => onCompare?.(btn.dataset.openCompare));
    }
  }

  function relativeMinutes(ts) {
    const mins = Math.max(0, Math.round((Date.now() - Number(ts || 0)) / 60000));
    if (mins < 1) return 'just nu';
    if (mins < 60) return `${mins} min sedan`;
    return `${Math.round(mins / 60)} tim sedan`;
  }

  function shortDate(date) {
    const d = new Date(date);
    if (!Number.isFinite(d.getTime())) return String(date || '');
    return d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' }).replace('.', '');
  }

  function renderActivitySections(activity, isExample = false) {
    const live = activity?.live || [];
    const feed = activity?.feed || [];
    if (!live.length && !feed.length) return '';
    const liveHtml = live.length ? `<section class="fr-card fr-live-card">
      <div class="fr-card-head">
        <div>
          <h2><span class="fr-live-dot" aria-hidden="true"></span>Live på banan nu (${live.length})</h2>
          <p class="fr-muted">Vänner som delar scorekort och slag live i 3D under rundan.</p>
        </div>
        ${!isExample ? '<button class="set-link" type="button" data-refresh-activity>Uppdatera</button>' : ''}
      </div>
      <div class="fr-live-list">${live.map(item => {
        const canWatch3D = hasDetailed3D(item.course);
        const watchHref = !canWatch3D ? ''
          : isExample ? (exampleCache?.sampleRoundId ? reliveUrl(item.course, exampleCache.sampleRoundId, { example: true }) : '')
          : (item.player?.userId && item.roundId ? liveReliveUrl(item.course, item.player.userId, item.roundId, { hole: item.playingHole }) : '');
        const shotsNote = item.shotCount > 0 ? ` · ${item.shotCount} slag i 3D` : '';
        return `<div class="fr-live-item">
          <div class="fr-live-head">
            <div class="fr-person">
              ${avatarHtml(item.player)}
              <div class="fr-person-meta">
                <b>${esc(item.player.displayName)}</b>
                <small>${esc(courseName(item.course))} · Hål ${item.playingHole} · ${item.holesPlayed} spelade${shotsNote} · ${esc(relativeMinutes(item.updatedAt))}</small>
              </div>
            </div>
            <div class="fr-live-right">
              <span class="fr-live-score"><b>${item.strokes || '–'}</b><small>slag</small></span>
              ${watchHref ? `<a class="set-primary" href="${esc(watchHref)}">Följ i 3D →</a>` : ''}
            </div>
          </div>
          ${item.scores?.length ? `<div class="fr-live-holes">${item.scores.map(h => `<span><small>H${h.n}</small><b>${h.picked ? '×' : h.strokes}</b></span>`).join('')}</div>` : ''}
        </div>`;
      }).join('')}</div>
    </section>` : '';

    const feedHtml = feed.length ? `<section class="fr-card fr-feed-card">
      <div class="fr-card-head">
        <div>
          <h2>Senaste rundor från vänner</h2>
          <p class="fr-muted">Avslutade rundor från dina vänner de senaste 90 dagarna.</p>
        </div>
      </div>
      <ul class="fr-list">${feed.slice(0, 8).map(item => {
        const canLiveReplay = !isExample && !item.shareToken && item.liveReplay && hasDetailed3D(item.course) && item.player?.userId && item.roundId;
        const replayHref = item.shareToken
          ? `#delad/${encodeURIComponent(item.shareToken)}`
          : canLiveReplay ? liveReliveUrl(item.course, item.player.userId, item.roundId) : '';
        return `<li class="fr-row fr-feed-row">
          <div class="fr-person">
            ${avatarHtml(item.player)}
            <div class="fr-person-meta">
              <b>${esc(item.player.displayName)} · ${esc(courseName(item.course) || item.courseName)}</b>
              <small>${esc(shortDate(item.date))} · ${item.holesPlayed} hål${item.tee ? ` · Tee ${esc(item.tee)}` : ''}${item.points != null ? ` · ${item.points} p` : ''}${canLiveReplay ? ' · 3D i 24 tim' : ''}</small>
            </div>
          </div>
          <div class="fr-feed-right">
            <span class="fr-feed-score"><b>${item.strokes}</b><small>${item.toPar === 0 ? '±0' : `${item.toPar > 0 ? '+' : '−'}${Math.abs(item.toPar)}`}</small></span>
            <div class="fr-actions">
              ${replayHref ? `<a class="set-primary" href="${esc(replayHref)}">Se i 3D →</a>` : ''}
              ${item.player.handle ? `<button class="set-link" type="button" data-open-compare="${esc(item.player.handle)}">Jämför</button>` : ''}
            </div>
          </div>
        </li>`;
      }).join('')}</ul>
    </section>` : '';

    return `${liveHtml}${feedHtml}`;
  }

  function render() {
    const cloud = getCloudState();
    const titleEl = el.querySelector('#friendsTitle');
    if (exBadge) exBadge.hidden = !view.example;
    if (titleEl && !view.compareHandle) titleEl.textContent = 'Vänner';

    if (view.example) {
      if (view.compareHandle) renderComparisonView();
      else renderExampleList();
      return;
    }

    if (!cloud.user) {
      renderSignedOut(cloud);
      return;
    }
    if (view.compareHandle) {
      renderComparisonView();
      return;
    }

    const inviteHtml = renderInviteBanner(cloud);
    if (view.loading && !view.data) {
      body.innerHTML = `${inviteHtml}<section class="fr-card"><p class="fr-muted">Hämtar vänner…</p></section>`;
      bindInviteEvents();
      return;
    }
    if (view.error && !view.data) {
      body.innerHTML = `${inviteHtml}<section class="fr-card"><p class="set-account-err">${esc(view.error)}</p>
        <div class="fr-actions"><button class="set-primary" type="button" data-retry>Försök igen</button></div></section>`;
      bindInviteEvents();
      body.querySelector('[data-retry]')?.addEventListener('click', () => loadFriendsList());
      return;
    }

    const { me, friends = [], incoming = [], outgoing = [], blocked = [] } = view.data || {};
    const myLink = me?.inviteCode ? inviteUrl(me.inviteCode) : '';

    body.innerHTML = `${inviteHtml}
      ${renderActivitySections(view.activity, false)}
      <section class="fr-grid-2">
        <div class="fr-card">
          <div class="fr-card-head">
            <div>
              <h2>Bjud in vänner</h2>
              <p class="fr-muted">Dela din personliga länk. Den som öppnar länken läggs direkt till som vän.</p>
            </div>
          </div>
          ${me ? `<div class="fr-me-badge">
            ${avatarHtml(me, 'fr-avatar')}
            <div><b>${esc(me.displayName)}</b><small>${me.handle ? `@${esc(me.handle)}` : ''}</small></div>
            <a class="set-link" href="#installningar/konto">Ändra profil</a>
          </div>` : ''}
          ${myLink ? `<div class="fr-invite-box">
            <input type="text" readonly value="${esc(myLink)}" aria-label="Din inbjudningslänk" data-invite-input>
            <div class="fr-actions">
              <button class="set-primary" type="button" data-copy-invite>Kopiera länk</button>
              ${typeof navigator !== 'undefined' && navigator.share ? '<button class="set-link" type="button" data-share-invite>Dela…</button>' : ''}
              <button class="set-link" type="button" data-rotate-invite>Ny länk</button>
            </div>
          </div>` : ''}
        </div>

        <div class="fr-card">
          <h2>Sök på @användarnamn</h2>
          <p class="fr-muted">Skriv minst 3 tecken för att hitta en spelare och skicka en vänförfrågan.</p>
          <div class="set-handle-wrap fr-search-wrap">
            <i>@</i>
            <input type="search" maxlength="20" autocapitalize="off" autocomplete="off" spellcheck="false"
              placeholder="anvandarnamn" value="${esc(view.searchQuery)}" data-handle-search aria-label="Sök efter användarnamn">
          </div>
          <div class="fr-search-results" data-search-results></div>
        </div>
      </section>

      ${incoming.length ? `<section class="fr-card">
        <h2>Vänförfrågningar (${incoming.length})</h2>
        <ul class="fr-list">${incoming.map(p => `<li class="fr-row">
          <div class="fr-person">${avatarHtml(p)}<div class="fr-person-meta"><b>${esc(p.displayName)}</b><small>${p.handle ? `@${esc(p.handle)}` : ''}</small></div></div>
          <div class="fr-actions">
            <button class="set-primary" type="button" data-accept-req="${esc(p.userId)}">Acceptera</button>
            <button class="set-link" type="button" data-decline-req="${esc(p.userId)}">Neka</button>
          </div>
        </li>`).join('')}</ul>
      </section>` : ''}

      <section class="fr-card">
        <div class="fr-card-head">
          <div>
            <h2>Mina vänner (${friends.length})</h2>
            <p class="fr-muted">Tryck på en vän för att jämföra statistik, gemensamma banor och klubblängder.</p>
          </div>
        </div>
        ${friends.length ? `<ul class="fr-list">${friends.map(p => `<li class="fr-row">
          <div class="fr-person">
            ${avatarHtml(p)}
            <div class="fr-person-meta">
              <b>${esc(p.displayName)}</b>
              <small>${p.handle ? `@${esc(p.handle)}` : ''}${p.handicap != null ? ` · HCP ${esc(p.handicap)}` : ''} · ${p.roundsCount ?? 0} ${p.roundsCount === 1 ? 'runda' : 'rundor'}</small>
            </div>
          </div>
          <div class="fr-actions">
            <button class="set-primary" type="button" data-open-compare="${esc(p.handle || p.userId)}">Jämför</button>
            <button class="set-link" type="button" data-remove-friend="${esc(p.userId)}" data-name="${esc(p.displayName)}">Ta bort</button>
            <button class="set-link fr-muted-btn" type="button" data-block-user="${esc(p.userId)}" data-name="${esc(p.displayName)}">Blockera</button>
          </div>
        </li>`).join('')}</ul>` : `<div class="fr-empty-inline">
          <p class="fr-muted">Du har inga vänner tillagda än. Dela din inbjudningslänk eller sök på ett @användarnamn ovan.</p>
          ${canShowExample() ? '<div class="fr-actions"><a class="set-link" href="#vanner?exempel=1" data-hub-replace>Visa exempel på vänjämförelse →</a></div>' : ''}
        </div>`}
      </section>

      ${outgoing.length ? `<section class="fr-card">
        <h2>Skickade förfrågningar (${outgoing.length})</h2>
        <ul class="fr-list">${outgoing.map(p => `<li class="fr-row">
          <div class="fr-person">${avatarHtml(p)}<div class="fr-person-meta"><b>${esc(p.displayName)}</b><small>${p.handle ? `@${esc(p.handle)}` : ''} · Väntar på svar</small></div></div>
          <div class="fr-actions"><button class="set-link" type="button" data-decline-req="${esc(p.userId)}">Avbryt</button></div>
        </li>`).join('')}</ul>
      </section>` : ''}

      ${blocked.length ? `<details class="fr-card fr-blocked">
        <summary>Blockerade spelare (${blocked.length})</summary>
        <ul class="fr-list">${blocked.map(p => `<li class="fr-row">
          <div class="fr-person">${avatarHtml(p)}<div class="fr-person-meta"><b>${esc(p.displayName)}</b><small>${p.handle ? `@${esc(p.handle)}` : ''}</small></div></div>
          <div class="fr-actions"><button class="set-link" type="button" data-unblock-user="${esc(p.userId)}">Avblockera</button></div>
        </li>`).join('')}</ul>
      </details>` : ''}`;

    bindInviteEvents();
    renderSearchResults();
    body.querySelector('[data-refresh-activity]')?.addEventListener('click', () => loadFriendsList());

    body.querySelector('[data-copy-invite]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(myLink);
        toast('Länk kopierad');
      } catch {
        const inp = body.querySelector('[data-invite-input]');
        inp?.select();
        toast('Markera och kopiera länken');
      }
    });
    body.querySelector('[data-share-invite]')?.addEventListener('click', async () => {
      try {
        await navigator.share({
          title: 'Bli vän med mig på Banvy',
          text: `Lägg till ${me.displayName} (@${me.handle}) som vän på Banvy för att jämföra rundor och topplistor.`,
          url: myLink,
        });
      } catch { /* user cancelled share */ }
    });
    body.querySelector('[data-rotate-invite]')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const res = await rotateInvite();
      btn.disabled = false;
      if (!res.ok) { toast(res.error || 'Kunde inte byta länk', false); return; }
      if (view.data?.me) view.data.me.inviteCode = res.data.inviteCode;
      toast('Ny inbjudningslänk skapad');
      render();
    });

    const searchInput = body.querySelector('[data-handle-search]');
    searchInput?.addEventListener('input', () => {
      view.searchQuery = searchInput.value;
      clearTimeout(searchTimer);
      const q = view.searchQuery.trim().replace(/^@+/, '');
      if (q.length < 3) {
        view.searchResults = null;
        view.searchBusy = false;
        renderSearchResults();
        return;
      }
      view.searchBusy = true;
      renderSearchResults();
      searchTimer = setTimeout(async () => {
        const seq = ++searchSeq;
        const res = await searchPlayers(q);
        if (seq !== searchSeq) return;
        view.searchBusy = false;
        view.searchResults = res.ok ? (res.data.players || []) : [];
        renderSearchResults();
      }, 220);
    });

    for (const btn of body.querySelectorAll('[data-accept-req]')) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await acceptFriend(btn.dataset.acceptReq);
        if (res.ok) { toast('Vän tillagd'); loadFriendsList(); }
        else { btn.disabled = false; toast(res.error || 'Kunde inte acceptera', false); }
      });
    }
    for (const btn of body.querySelectorAll('[data-decline-req]')) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await declineFriend(btn.dataset.declineReq);
        if (res.ok) { toast('Förfrågan borttagen'); loadFriendsList(); }
        else { btn.disabled = false; toast(res.error || 'Kunde inte uppdatera', false); }
      });
    }
    for (const btn of body.querySelectorAll('[data-remove-friend]')) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await removeFriend(btn.dataset.removeFriend);
        if (res.ok) { toast(`${btn.dataset.name} borttagen`); loadFriendsList(); }
        else { btn.disabled = false; toast(res.error || 'Kunde inte ta bort vän', false); }
      });
    }
    for (const btn of body.querySelectorAll('[data-block-user]')) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await blockPlayer(btn.dataset.blockUser);
        if (res.ok) { toast(`${btn.dataset.name} blockerad`); loadFriendsList(); }
        else { btn.disabled = false; toast(res.error || 'Kunde inte blockera', false); }
      });
    }
    for (const btn of body.querySelectorAll('[data-unblock-user]')) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await unblockPlayer(btn.dataset.unblockUser);
        if (res.ok) { toast('Spelare avblockerad'); loadFriendsList(); }
        else { btn.disabled = false; toast(res.error || 'Kunde inte avblockera', false); }
      });
    }
  }

  function renderSearchResults() {
    const slot = body.querySelector('[data-search-results]');
    if (!slot) return;
    if (view.searchBusy) {
      slot.innerHTML = '<p class="fr-muted">Söker…</p>';
      return;
    }
    if (view.searchResults === null) {
      slot.innerHTML = '';
      return;
    }
    if (!view.searchResults.length) {
      slot.innerHTML = '<p class="fr-muted">Ingen spelare hittades.</p>';
      return;
    }
    slot.innerHTML = `<ul class="fr-list">${view.searchResults.map(p => `<li class="fr-row">
      <div class="fr-person">${avatarHtml(p)}<div class="fr-person-meta"><b>${esc(p.displayName)}</b><small>@${esc(p.handle)}</small></div></div>
      <div class="fr-actions">${
        p.relation === 'accepted' ? '<span class="fr-pill is-good">Vän</span>'
          : p.relation === 'pending_out' ? '<span class="fr-pill">Förfrågan skickad</span>'
            : p.relation === 'pending_in' ? `<button class="set-primary" type="button" data-search-accept="${esc(p.userId)}">Acceptera</button>`
              : `<button class="set-primary" type="button" data-search-add="${esc(p.handle)}">Lägg till</button>`
      }</div>
    </li>`).join('')}</ul>`;

    for (const btn of slot.querySelectorAll('[data-search-add]')) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await sendFriendRequest(btn.dataset.searchAdd);
        if (!res.ok) { btn.disabled = false; toast(res.error || 'Kunde inte skicka förfrågan', false); return; }
        toast(res.data.autoAccepted ? 'Ni är nu vänner!' : 'Vänförfrågan skickad');
        const hit = view.searchResults.find(x => x.handle === btn.dataset.searchAdd);
        if (hit) hit.relation = res.data.status === 'accepted' ? 'accepted' : 'pending_out';
        renderSearchResults();
        loadFriendsList();
      });
    }
    for (const btn of slot.querySelectorAll('[data-search-accept]')) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await acceptFriend(btn.dataset.searchAccept);
        if (res.ok) {
          toast('Vän tillagd');
          const hit = view.searchResults.find(x => x.userId === btn.dataset.searchAccept);
          if (hit) hit.relation = 'accepted';
          renderSearchResults();
          loadFriendsList();
        } else {
          btn.disabled = false;
          toast(res.error || 'Kunde inte acceptera', false);
        }
      });
    }
  }

  let lastUser = null;
  subscribeCloud(cloud => {
    const uid = cloud.user?.id ?? null;
    if (uid !== lastUser) {
      lastUser = uid;
      view.data = null;
      view.compareData = null;
      view.searchResults = null;
      if (!el.hidden && !view.example) {
        if (view.inviteCode) loadInvitePreview(view.inviteCode);
        loadFriendsList();
      }
    } else if (!el.hidden && !view.example && !cloud.user) {
      render();
    }
  });

  el.open = ({ inviteCode = null, compareHandle = null, example = false } = {}) => {
    const modeChanged = view.example !== Boolean(example);
    const handleChanged = view.compareHandle !== compareHandle;
    view.example = Boolean(example);
    view.compareHandle = compareHandle;
    if (handleChanged || modeChanged) {
      const firstExCourse = view.example ? (getExampleSocial()?.courses?.[0]?.slug || 'all') : 'all';
      view.compareCourse = view.example && compareHandle ? firstExCourse : 'all';
      view.comparePeriod = 'all';
      view.compareData = null;
      view.compareError = '';
    }
    if (view.example) {
      view.inviteCode = null;
      view.inviteData = null;
      view.inviteError = '';
      render();
      return;
    }
    if (inviteCode && inviteCode !== view.inviteCode) loadInvitePreview(inviteCode);
    else if (!inviteCode) { view.inviteCode = null; view.inviteData = null; view.inviteError = ''; }
    if (getCloudState().user) {
      if (!view.data) loadFriendsList();
      else if (compareHandle) loadComparison();
      else {
        if (modeChanged || handleChanged) render();
        loadFriendsList();
      }
    } else {
      render();
    }
  };
  el.refresh = () => el.open({ inviteCode: view.inviteCode, compareHandle: view.compareHandle, example: view.example });

  return el;
}
