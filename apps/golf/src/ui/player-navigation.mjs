import { previousMapEntry, previousStatsEntry } from '../shell/router.js';

export const RELIVE_MENU_KEY = 'banvyReliveMenu';
export const PLAY_MENU_KEY = 'banvyPlayMenu';
let loadingMenu, menuKey;
const menuDepth = () => (history.state?.[menuKey] ?? loadingMenu)?.path?.length ?? 0;

/* Camera setup writes its own URL while a play or replay entry is loading.
   Keep the course and open panel attached to the original history entry. */
export function capturePlayerEntry(key) {
  menuKey = key;
  loadingMenu = history.state?.[key];
  let slug = new URL(location.href).searchParams.get('bana'), panel = loadingMenu;
  // Live daylight and the camera can also rewrite the URL between user
  // actions. Carry the current panel through those same-document replacements.
  window.navigation?.addEventListener('currententrychange', event => {
    if (event.navigationType === 'replace' && history.state === null && slug) syncPlayerEntry(slug, panel);
    slug = new URL(location.href).searchParams.get('bana') || slug;
    panel = history.state?.[key];
  });
  if (loadingMenu) window.addEventListener('popstate', () => { loadingMenu = null; }, { once: true });
}

export function syncPlayerEntry(slug, panel = loadingMenu) {
  const url = new URL(location.href);
  if (url.searchParams.get('bana') !== slug || (panel && !history.state?.[menuKey])) {
    url.searchParams.set('bana', slug);
    history.replaceState(panel ? { ...history.state, [menuKey]: panel } : history.state, '', url);
  }
  loadingMenu = null;
}

export function afterPlayerPanels(action) {
  const layers = menuDepth();
  if (!layers) { action(); return; }
  window.addEventListener('popstate', action, { once: true });
  history.go(-layers);
}

/* The loader, player and scorecard share these exits and their native
   destinations when a golfer opens a link in another tab. */
export function installReliveExits() {
  document.getElementById('boot').dataset.reliveReady = '1';
  capturePlayerEntry(RELIVE_MENU_KEY);
  const nav = window.navigation;
  const depth = menuDepth();
  const origin = {
    href: location.href, referrer: document.referrer, historyLength: history.length - depth,
    previousUrl: nav?.currentEntry ? nav.entries()[nav.currentEntry.index - 1 - depth]?.url ?? null : undefined,
  };
  const from = previousMapEntry(origin) ? 'map' : previousStatsEntry(origin) ? 'stats' : null;
  let leaving = false;
  window.addEventListener('pageshow', () => { leaving = false; });
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-relive-exit]');
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (leaving) return;
    leaving = true;
    const layers = menuDepth();
    if (link.dataset.reliveExit === from) {
      history.go(-1 - layers);
    } else afterPlayerPanels(() => location.replace(link.href));
  });
}
