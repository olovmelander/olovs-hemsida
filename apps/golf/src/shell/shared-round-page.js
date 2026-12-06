/* ===========================================================================
   Delad runda (#delad/<token>):
   Zero-login public view of a shared Banvy round with scorecard, Netto/WHS
   summary, and a 1-tap launch into 3D Relive (Återupplev i 3D).
   =========================================================================== */
import '../styles/hub.css';
import '../styles/stats.css';
import { fetchSharedRound } from './social-api.mjs';
import { formatRating, minGolfSummary } from './course-ratings.mjs';
import { sharedReliveUrl } from './router.js';
import { groupCourses, layoutLabel } from './course-clubs.mjs';
import { kindOf } from './stats-model.mjs';

const BASE = import.meta.env.BASE_URL;
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const BACK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';
const signedInt = v => (v === 0 ? '±0' : `${v > 0 ? '+' : '−'}${Math.abs(v)}`);

function dateText(date) {
  const day = new Date(date);
  if (!Number.isFinite(day.getTime())) return String(date || '');
  return day.toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' });
}

function renderHalfCard(holes, from, to, label) {
  const slice = [];
  let sumPar = 0, sumStrokes = 0, scoredAll = true, hasAny = false;
  for (let n = from; n <= to; n++) {
    const h = holes.find(x => x.n === n);
    if (h) {
      hasAny = true;
      sumPar += h.par || 0;
      if (!h.picked && Number.isFinite(h.strokes)) sumStrokes += h.strokes;
      else scoredAll = false;
    } else scoredAll = false;
    slice.push(h || { n, par: null, strokes: null, putts: null, picked: false });
  }
  if (!hasAny) return '';
  return `<div class="st-table-wrap"><table class="sc-table">
    <thead><tr><th scope="row">${label}</th>${slice.map(h => `<th>${h.n}</th>`).join('')}<th class="sc-sum">Tot</th></tr></thead>
    <tbody>
      <tr class="sc-par-row"><th scope="row">Par</th>${slice.map(h => `<td>${h.par ?? '–'}</td>`).join('')}<td class="sc-sum">${sumPar || '–'}</td></tr>
      <tr><th scope="row">Slag</th>${slice.map(h => {
        if (h.picked) return '<td><span class="sc-none">×</span></td>';
        if (!Number.isFinite(h.strokes)) return '<td><span class="sc-none">–</span></td>';
        const kind = Number.isFinite(h.par) ? kindOf(h.strokes - h.par) : null;
        return `<td><span class="sc-score${kind ? ` sc-${kind.key}` : ''}"${kind ? ` style="--k:${kind.colour}"` : ''}>${h.strokes}</span></td>`;
      }).join('')}<td class="sc-sum">${scoredAll && sumStrokes ? sumStrokes : '–'}</td></tr>
      ${slice.some(h => Number.isFinite(h.putts)) ? `<tr class="sc-putts"><th scope="row">Puttar</th>${slice.map(h => `<td>${Number.isFinite(h.putts) ? h.putts : '–'}</td>`).join('')}<td class="sc-sum">${slice.reduce((s, h) => s + (Number.isFinite(h.putts) ? h.putts : 0), 0)}</td></tr>` : ''}
    </tbody>
  </table></div>`;
}

export function buildSharedRound({ courses, onBack, onCourse }) {
  const el = document.createElement('div');
  el.id = 'sharedRound';
  el.className = 'hub-screen';
  el.setAttribute('role', 'main');
  el.setAttribute('aria-labelledby', 'sharedRoundTitle');

  el.innerHTML = `
    <header class="set-top">
      <div class="hub-top set-top-in">
        <button class="hub-back" type="button" data-back aria-label="Tillbaka">${BACK}<span>Klubbar</span></button>
        <h1 class="set-title" id="sharedRoundTitle" tabindex="-1">Delad runda</h1>
        <nav class="hub-top-nav" aria-label="Huvudnavigering">
          <a class="hub-nav-link" data-hub-home href="${BASE}">Klubbar</a>
          <a class="hub-nav-link" data-hub-tab href="#statistik">Statistik</a>
          <a class="hub-nav-link" data-hub-tab href="#vanner">Vänner</a>
          <a class="hub-nav-link" data-hub-tab href="#installningar">Inställningar</a>
        </nav>
      </div>
    </header>
    <div class="set-inner st-inner" data-body></div>`;

  const body = el.querySelector('[data-body]');
  el.querySelector('[data-back]').addEventListener('click', () => onBack());

  function courseName(slug, fallback) {
    for (const club of groupCourses(courses)) {
      if (club.courses.length > 1) {
        const hit = club.courses.find(c => c.slug === slug);
        if (hit) return `${club.name} · ${layoutLabel(hit)}`;
      }
    }
    return fallback || courses.find(c => c.slug === slug)?.name || slug;
  }

  let seq = 0;

  async function open(token) {
    const cur = ++seq;
    body.innerHTML = '<section class="st-card"><p class="st-muted">Hämtar delad runda…</p></section>';
    if (!token) {
      body.innerHTML = '<section class="st-card st-none"><h2>Ogiltig delningslänk</h2><p>Länken saknar en giltig rundkod.</p></section>';
      return;
    }
    const res = await fetchSharedRound(token);
    if (cur !== seq) return;
    if (!res.ok || !res.data?.record) {
      body.innerHTML = `<section class="st-card st-none">
        <h2>Rundan hittades inte</h2>
        <p>${esc(res.error || 'Den delade rundan kan ha tagits bort av spelaren.')}</p>
        <a class="set-primary" href="${BASE}">Utforska svenska golfbanor i 3D</a>
      </section>`;
      return;
    }

    const { course, hole, player, record, shots = [] } = res.data;
    const title = courseName(course, record.courseName);
    const hasCourse = courses.some(c => c.slug === course);
    const locatedShots = shots.filter(s => Array.isArray(s.from)).length;
    const canRelive = hasCourse && locatedShots > 0;
    const mg = minGolfSummary(record);
    const totals = record.totals || {};
    const poster = hasCourse ? `${BASE}courses/${course}/hero-1.webp` : '';
    const avatar = player?.image
      ? `<img class="st-lb-avatar" src="${esc(player.image)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="st-lb-avatar" aria-hidden="true">${esc((player?.displayName || 'G').trim().charAt(0).toUpperCase() || 'G')}</span>`;

    const holes = Array.isArray(record.holes) ? record.holes : [];
    const holeCount = record.holeCount || 18;
    const cardHtml = holeCount <= 9
      ? renderHalfCard(holes, 1, holeCount, 'Hål')
      : renderHalfCard(holes, 1, 9, 'Ut') + renderHalfCard(holes, 10, 18, 'In');

    body.innerHTML = `
      <article class="st-card st-latest">
        <div class="sl-main">
          <span class="sl-thumb" style="${poster ? `background-image:url('${poster}')` : ''}" aria-hidden="true"></span>
          <div class="sl-info">
            <span class="sl-kicker">${avatar} <span>${esc(player?.displayName || 'Golfare')}${player?.handle ? ` · @${esc(player.handle)}` : ''} · ${esc(dateText(record.date))}</span></span>
            <h2 class="sl-course">${esc(title)}</h2>
            <p class="sl-meta">${[record.tee ? `Tee ${record.tee}` : null, mg?.rating ? formatRating(mg.rating) : null, `${holes.length} av ${holeCount} hål`, locatedShots ? `${locatedShots} GPS-loggade slag` : null].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        ${totals.strokes ? `<div class="sl-score">
          <b>${totals.strokes}</b>
          <div class="sl-score-sub">
            <span>slag · ${signedInt(totals.toPar ?? 0)} mot par</span>
            ${mg?.net != null ? `<span>Netto ${mg.net} (${signedInt(mg.netToPar)})</span>` : ''}
            ${totals.points != null ? `<span class="sl-points">${totals.points} poäng · Stableford</span>` : ''}
          </div>
        </div>` : ''}
        <div class="sl-actions">
          ${canRelive ? `<a class="set-primary" href="${BASE}${sharedReliveUrl(course, token, { hole })}">Återupplev i 3D →</a>` : ''}
          ${hasCourse ? `<button type="button" class="st-ghost" data-open-course="${esc(course)}">Utforska ${esc(title)}</button>` : ''}
        </div>
      </article>
      <section class="st-card">
        <header class="st-card-head">
          <div>
            <h2>Scorekort</h2>
            <p>${[
              totals.putts ? `${totals.putts} puttar` : null,
              totals.fairwaysTried ? `Fairway ${totals.fairways}/${totals.fairwaysTried}` : null,
              totals.greensTried ? `GIR ${totals.greens}/${totals.greensTried}` : null,
            ].filter(Boolean).join(' · ') || 'Delat från Banvy'}</p>
          </div>
        </header>
        ${cardHtml || '<p class="st-muted">Inga hål med score sparade.</p>'}
      </section>`;

    body.querySelector('[data-open-course]')?.addEventListener('click', () => onCourse?.(course));
  }

  el.open = open;
  return el;
}
