// UI: the words and small marks round the Loop figure: the caption, and what is said aloud when the Step changes.
import { describeStep, NO_MILESTONE } from '../domain/loop-run.js';
import { byId, el } from './dom.js';

const READOUT = { caption: 'lp-cap' };

export function findPanel() {
  const panel = {
    view: byId('loop-view'),
    main: byId('loop-main'),
    message: byId('loop-message'),
    wideStack: byId('loop-wide'),
    scroller: byId('lp-scroll'),
    phoneStack: byId('loop-phone'),
    probe: byId('lp-probe'),
  };
  const ids = ['lp-live', 'lp-said', 'lp-plive', 'lp-pphase', 'lp-pcap', 'lp-psummary', 'lp-prev', 'lp-play', 'lp-next'];
  ids.forEach((id) => { panel[id] = byId(id); });
  // Parts that are switched off are not on the page: only what is there is kept.
  panel.readout = Object.fromEntries(Object.entries(READOUT).map(([key, id]) => [key, byId(id)]).filter(([, node]) => node));
  return panel;
}

// Everything that changes only when the Step changes.
export function paintPanel(panel, run, index) {
  const said = describeStep(run, index);
  Object.entries(panel.readout).forEach(([key, node]) => { node.textContent = said[key]; });
  const where = said.milestone === NO_MILESTONE ? said.stage : said.milestone;
  const loop = `Loop ${said.loop}`;
  const moved = said.move === 'Forward' ? loop : `${loop}, ${said.move}`;
  panel.view.dataset.step = String(index + 1); // which Step is shown, counted from 1, for anything that needs to know
  panel['lp-pphase'].textContent = `${said.phase}: ${where}`;
  panel['lp-pcap'].textContent = said.caption;
  panel['lp-psummary'].textContent = `${loop} (sample)`;
  panel['lp-said'].textContent = `${said.phase}: ${where}. ${moved}.`;
  panel['lp-plive'].textContent = `${said.phase}: ${where}. ${said.caption} ${moved}.`;
}

// When the wide figure is wider than its box (a small tablet), the box scrolls sideways, so the keyboard must be able to reach it.
export function allowKeyboardScroll(panel) {
  const box = panel.scroller;
  const overflows = box.scrollWidth > box.clientWidth;
  if (overflows === box.hasAttribute('tabindex')) return;
  if (overflows) {
    box.setAttribute('tabindex', '0');
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Loop figure, scrolls sideways');
  } else {
    ['tabindex', 'role', 'aria-label'].forEach((name) => box.removeAttribute(name));
  }
}
