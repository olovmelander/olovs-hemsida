/* Lätt 3D's green card in Detaljerad 3D (7 December, owner request: "I also miss
   something like this"): the back, middle and front of the green from where the
   player stands, what the shot plays as, the wind turned to the view, whose
   numbers they are, and the green read a tap away (Greenvy, and Tillbaka out of
   it). The numbers are Kikaren's own (V3D.rangefinder), so the card, Kikaren and
   the hazards never disagree; while the card shows, Kikaren's own green row
   (#kikGreen) stands down. Outside the hashed folders, with no three.js. */

export const GREEN_CARD_CUE = Object.freeze({ open: 'Greenvy', back: 'Tillbaka' });
/* Lätt's rule: "Spelas" is said only when it differs by two metres or more */
export const PLAYS_SAID_FROM = 2;

const WIND_ARROW = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 3l6 9h-4v9h-4v-9H6z" fill="currentColor"/></svg>';
const GRID_ICON = '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M2 5.5h12M2 10.5h12M5.5 2v12M10.5 2v12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><rect x="2" y="2" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

/* The wind the card reports: the weather Kikaren reads, else the flags' wind when
   something set it (the live reading, or ?vind=); none from the flags' default. Pure. */
export function cardWind(weather, flags) {
  if (weather && Number.isFinite(weather.windFromDeg) && Number.isFinite(weather.windMs)) {
    return { fromDeg: weather.windFromDeg, ms: weather.windMs };
  }
  if (flags && flags.source && flags.source !== 'default' && Number.isFinite(flags.fromDeg) && Number.isFinite(flags.ms)) {
    return { fromDeg: flags.fromDeg, ms: flags.ms };
  }
  return null;
}

/* The compass bearing of the screen's up on the ground, in degrees, from a camera's
   world matrix (three's column-major elements; x east, z south, north is -z). Its
   forward and its up both lean the way the screen's top points: forward carries a
   level view, up a view looking straight down, and their sum every view between. */
export function viewBearingDeg(elements) {
  const e = elements;
  const x = e[4] - e[8], z = e[6] - e[10];
  if (!(Math.hypot(x, z) > 1e-9)) return 0;
  return (Math.atan2(x, -z) * 180 / Math.PI + 360) % 360;
}

/* How far the card's arrow (drawn pointing up the screen) turns to point the way
   the wind blows, as the map's does: whole degrees in [0, 360). Pure. */
export function windTurnDeg(fromDeg, viewDeg) {
  return ((Math.round(fromDeg + 180 - viewDeg) % 360) + 360) % 360;
}

/* The card's words from a rangefinder reading (main.js kikCompute). Pure. */
export function greenCardView(reading, { wind = null, inGreenView = false } = {}) {
  const green = reading?.green;
  if (!green || !Number.isFinite(green.centre)) return null;
  const m = value => String(Math.round(value));
  const split = Number.isFinite(green.front) && Number.isFinite(green.back);
  const onGreen = split && green.front <= 0.5;
  const plays = reading.toGreen?.plays?.total;
  const playsSaid = !onGreen && Number.isFinite(plays) && Math.abs(Math.round(plays) - Math.round(green.centre)) >= PLAYS_SAID_FROM;
  const from = reading.fromGps ? `±${Math.max(1, Math.round(reading.gpsAccuracy ?? 1))} m`
    : onGreen ? 'på greenen'
    : reading.fromTee ? 'från tee' : 'från bollen';
  const spokenFrom = reading.fromGps ? `från dig (${from})` : from;
  const view = {
    back: split ? m(green.back) : null,
    mid: m(green.centre),
    front: split ? m(green.front) : null,
    midLabel: split ? 'Mitt' : 'Green',
    plays: playsSaid ? `Spelas ${Math.round(plays)} m` : '',
    from,
    gps: reading.fromGps ? 'live' : 'off',
    wind: wind ? { text: `${Math.round(wind.ms)} m/s`, fromDeg: wind.fromDeg } : null,
    cue: inGreenView ? GREEN_CARD_CUE.back : GREEN_CARD_CUE.open,
  };
  const numbers = split ? `fram ${view.front}, mitt ${view.mid}, bak ${view.back} meter` : `mitten ${view.mid} meter`;
  view.aria = `Till greenen ${spokenFrom}: ${numbers}${playsSaid ? `, spelas ${Math.round(plays)} meter` : ''}`
    + `${wind ? `. Vind ${Math.round(wind.ms)} meter per sekund` : ''}. Tryck för att ${inGreenView ? 'gå tillbaka' : 'läsa greenen nära'}.`;
  return view;
}

/* The card itself: a button in the course's corner. render(view) fills it; turn(deg)
   points the wind arrow. Reads nothing of the course by itself. */
export function createGreenCard(doc) {
  const el = doc.createElement('button');
  el.type = 'button';
  el.className = 'det-green-card det-hud';
  el.hidden = true;
  el.innerHTML = `
    <span class="dgc-row" data-row="back"><i>Bak</i><b></b></span>
    <span class="dgc-row dgc-mid" data-row="mid"><i>Mitt</i><b></b><u aria-hidden="true">m</u></span>
    <span class="dgc-row" data-row="front"><i>Fram</i><b></b></span>
    <span class="dgc-plays" hidden></span>
    <span class="dgc-meta">
      <span class="dgc-wind" hidden>${WIND_ARROW}<span></span></span>
      <span class="dgc-from"><i class="dgc-dot" data-state="off" aria-hidden="true"></i><small></small></span>
    </span>
    <span class="dgc-cue" aria-hidden="true">${GRID_ICON}<span>${GREEN_CARD_CUE.open}</span></span>`;
  const $ = selector => el.querySelector(selector);
  const rows = { back: $('[data-row="back"]'), mid: $('[data-row="mid"]'), front: $('[data-row="front"]') };
  const plays = $('.dgc-plays'), wind = $('.dgc-wind'), arrow = wind.querySelector('svg'), windText = wind.querySelector('span');
  const dot = $('.dgc-dot'), from = $('.dgc-from small'), cue = $('.dgc-cue span');
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  let turned = null;
  return {
    el,
    render(view) {
      el.hidden = !view;
      if (!view) return;
      for (const key of ['back', 'front']) {
        rows[key].hidden = view[key] === null;
        set(rows[key].querySelector('b'), view[key] ?? '');
      }
      set(rows.mid.querySelector('i'), view.midLabel);
      set(rows.mid.querySelector('b'), view.mid);
      plays.hidden = !view.plays;
      set(plays, view.plays);
      wind.hidden = !view.wind;
      if (view.wind) set(windText, view.wind.text);
      dot.dataset.state = view.gps;
      set(from, view.from);
      set(cue, view.cue);
      el.classList.toggle('is-green-view', view.cue === GREEN_CARD_CUE.back);
      if (el.getAttribute('aria-label') !== view.aria) el.setAttribute('aria-label', view.aria);
    },
    turn(deg) {
      if (deg === turned) return;
      turned = deg;
      arrow.style.transform = `rotate(${deg}deg)`;
    },
  };
}
