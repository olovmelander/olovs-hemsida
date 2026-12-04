import { previousStatsEntry } from '../shell/router.js';

export const RELIVE_MENU_KEY = 'banvyReliveMenu';
const menuDepth = () => history.state?.[RELIVE_MENU_KEY]?.path?.length ?? 0;

/* The loader, player and scorecard all use the same two exits. Keep ordinary
   link behaviour for opening a destination in another tab. */
export function installReliveExits() {
  const nav = window.navigation;
  const depth = menuDepth();
  const fromStats = previousStatsEntry({
    href: location.href, referrer: document.referrer, historyLength: history.length - depth,
    previousUrl: nav?.currentEntry ? nav.entries()[nav.currentEntry.index - 1 - depth]?.url ?? null : undefined,
  });
  let leaving = false;
  window.addEventListener('pageshow', () => { leaving = false; });
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-relive-exit]');
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (leaving) return;
    leaving = true;
    const layers = menuDepth();
    if (link.dataset.reliveExit === 'stats' && fromStats) {
      history.go(-1 - layers);
    } else if (layers) {
      // Remove the menu before replacing the replay, so Back at the destination
      // cannot reopen a replay the golfer just left.
      window.addEventListener('popstate', () => location.replace(link.href), { once: true });
      history.go(-layers);
    } else location.replace(link.href);
  });
}
