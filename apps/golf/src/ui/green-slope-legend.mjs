/* The green's slope colours, named: the five steps and colours of the map's green
   grid (map/map-greengrid.mjs), as a legend that Detaljerad 3D and Spela set beside
   their own grids, which draw the same colours. Pure but for createSlopeLegend,
   which builds in the document it is given. */
import '../styles/caddie-widgets.css';
import { SLOPE_STEPS, slopeColor } from '../map/map-greengrid.mjs';

export const SLOPE_LEGEND_TITLE = 'Lutning %';

/* Each step's label and its colour as 0-255 channels. */
export function slopeLegendSteps() {
  return SLOPE_STEPS.map(({ label, slope }) => ({ label, rgb: slopeColor(slope).map(channel => Math.round(channel * 255)) }));
}

const decimal = value => value.toFixed(1).replace('.', ',');

/* "Snitt 2,1 % · max 4,6 %" from a grid's summary in per cent, or nothing. */
export function slopeSummaryText(summary) {
  const mean = Number(summary?.meanSlope), max = Number(summary?.maxSlope);
  if (!Number.isFinite(mean) || !Number.isFinite(max)) return '';
  return `Snitt ${decimal(mean)} % · max ${decimal(max)} %`;
}

/* The legend as an element: a title, the five chips, and the green's own numbers
   under them when they are known. */
export function createSlopeLegend(doc = globalThis.document, { className = '' } = {}) {
  const root = doc.createElement('div');
  root.className = ['bv-slope-legend', className].filter(Boolean).join(' ');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Greenens lutning i procent');
  const title = doc.createElement('span');
  title.className = 'bv-slope-legend-title';
  title.textContent = SLOPE_LEGEND_TITLE;
  const steps = doc.createElement('div');
  steps.className = 'bv-slope-legend-steps';
  for (const { label, rgb } of slopeLegendSteps()) {
    const step = doc.createElement('span');
    step.textContent = label;
    step.style.background = `rgb(${rgb.join(',')})`;
    steps.append(step);
  }
  const summary = doc.createElement('span');
  summary.className = 'bv-slope-legend-summary';
  summary.hidden = true;
  root.append(title, steps, summary);
  root.hidden = true;
  return {
    el: root,
    /* show it, with the green's numbers when given */
    show(numbers = null) {
      const text = slopeSummaryText(numbers);
      if (summary.textContent !== text) summary.textContent = text;
      summary.hidden = !text;
      root.hidden = false;
    },
    hide() { root.hidden = true; },
    get visible() { return !root.hidden; },
  };
}
