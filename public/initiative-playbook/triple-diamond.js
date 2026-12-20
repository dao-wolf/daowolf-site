// <triple-diamond-playbook>: a tiny, dependency-free web component.
//
// Drop-in usage on any site:
//   <script type="module" src=".../src/triple-diamond.js"></script>
//   <triple-diamond-playbook enabled sample-src=".../examples/sample-initiative.json"></triple-diamond-playbook>
//
// Feature flag: the element renders nothing unless it has the `enabled` attribute, so the host
// site's own flag decides. Theming: set the --td-* custom properties on the element (see STYLE).
// Everything a visitor enters is stored in their browser only.

import {
  PlaybookError, addComment, coverageMap, findItem, itemState, newInitiative, setAgreement,
  setOwner, emojiMap, toMarkdown, toggleMarker, toggleSignal, validateInitiative, validatePack,
} from './core.js';

const DEFAULT_PACK = new URL('../packs/generic/pack.json', import.meta.url).href;

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new PlaybookError(`could not load ${url} (HTTP ${response.status})`);
  return response.json();
}

const STYLE = `
:host { display: block; min-width: 0; contain: inline-size; font: inherit; line-height: 1.45;
  --_bg: var(--td-bg, #0b1120); --_surface: var(--td-surface, #1e293b); --_raised: var(--td-raised, #2d3b52);
  --_text: var(--td-text, #e2e8f0); --_muted: var(--td-muted, #94a3b8); --_line: var(--td-line, #3b4a63);
  --_accent: var(--td-accent, #e04f39); --_accent-2: var(--td-accent-2, #c5a065); --_on-accent-2: var(--td-on-accent-2, #0b1120);
  --_hot: var(--td-hot, var(--_accent)); --_warm: var(--td-warm, var(--_accent-2)); --_calm: var(--td-calm, var(--_raised));
  --_goal: var(--td-sticky-goal, #f3f1ea); --_activity: var(--td-sticky-activity, #b9d3f6); --_ink: var(--td-sticky-ink, #1d2433);
  --_yes: var(--td-yes, #2f9e5b); --_no: var(--td-no, #d23f31);
  color: var(--_text); }
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
.wrap { background: var(--_surface); border: 1px solid var(--_line); border-radius: 16px; padding: 20px; container-type: inline-size; }
.hint { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; background: var(--_bg); border: 1px dashed var(--_accent-2);
  border-radius: 10px; padding: 10px 14px; margin-bottom: 16px; font-size: 14px; }
.initiative { display: grid; gap: 10px; grid-template-columns: 1fr 1.4fr; }
@container (max-width: 640px) { .initiative { grid-template-columns: 1fr; } }
label.field { display: grid; gap: 4px; font-size: 11px; color: var(--_muted); text-transform: uppercase; letter-spacing: .08em; }
input { font: inherit; font-size: 15px; color: var(--_text); background: var(--_bg); border: 1px solid var(--_line);
  border-radius: 8px; padding: 8px 10px; min-width: 0; text-transform: none; letter-spacing: normal; }
button { font: inherit; font-size: 14px; color: var(--_text); background: var(--_raised); border: 1px solid var(--_line);
  border-radius: 8px; padding: 6px 12px; cursor: pointer; }
button:hover { border-color: var(--_accent-2); }
button[aria-pressed="true"] { background: var(--_accent-2); border-color: var(--_accent-2); color: var(--_on-accent-2); font-weight: 600; }
button:focus-visible, input:focus-visible, .shape:focus-visible { outline: 2px solid var(--_accent-2); outline-offset: 2px; }
.toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin-top: 16px; }
.group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.diagram { overflow-x: auto; margin: 14px 0 4px; width: 0; min-width: 100%; }
.diagram.full svg { display: block; width: 100%; min-width: 760px; height: auto; }
.diagram.compact { display: none; }
.diagram.compact svg { display: block; width: 100%; height: auto; }
@container (max-width: 600px) { .diagram.full { display: none; } .diagram.compact { display: block; } }
svg text { fill: var(--_text); font-family: inherit; pointer-events: none; }
.side-1 { fill: var(--_accent-2); } .side-1-text { fill: var(--_on-accent-2); font-weight: 800; font-size: 17px; letter-spacing: -.01em; }
.side-2 { fill: var(--_bg); stroke: var(--_line); } .side-2-text { font-weight: 800; font-size: 17px; letter-spacing: -.01em; }
.side-1-text.mini-side, .side-2-text.mini-side { font-size: 34px; }
.head { font-size: 17px; font-weight: 800; letter-spacing: .08em; }
.sub { font-size: 13px; fill: var(--_muted); }
.sep { stroke: var(--_line); stroke-dasharray: 5 6; }
.shape { fill: var(--_raised); stroke: var(--_muted); stroke-width: 1.5; cursor: pointer; transition: fill-opacity .2s; }
.shape:hover { stroke: var(--_accent-2); }
.shape.selected { stroke: var(--_accent-2); stroke-width: 4; }
.shape.heat-cold { fill: transparent; stroke-dasharray: 6 6; }
.shape.heat-cool { fill: var(--_accent-2); fill-opacity: .2; }
.shape.heat-warm, .shape.emo-warm { fill: var(--_warm); fill-opacity: .5; }
.shape.heat-hot, .shape.emo-hot { fill: var(--_hot); fill-opacity: .6; }
.shape.emo-quiet { fill: var(--_calm); }
.loop { fill: var(--_muted); }
.stone { stroke: var(--_bg); stroke-width: 1.5; }
.stone-label { font-size: 12px; fill: var(--_muted); }
.level { font-size: 14px; font-weight: 700; }
.legend { color: var(--_muted); font-size: 13px; display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 6px 0 4px; }
.swatch { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -1px; margin-right: 4px; border: 1px solid var(--_line); }
.swatch.hot { background: var(--_hot); } .swatch.warm { background: var(--_warm); } .swatch.quiet { background: var(--_calm); }
.swatch.cool { background: var(--_accent-2); opacity: .45; } .swatch.cold { background: transparent; border-style: dashed; }
.panel { border-top: 1px solid var(--_line); margin-top: 16px; padding-top: 16px; }
.panel h3 { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -.02em; }
.panel .about { margin: 6px 0 4px; max-width: 70ch; }
.panel .milestone { margin: 4px 0 0; color: var(--_muted); font-size: 14px; max-width: 70ch; }
.panel h4 { display: flex; justify-content: space-between; gap: 8px; margin: 22px 0 10px; font-size: 12px; text-transform: uppercase;
  letter-spacing: .1em; color: var(--_muted); }
.stickies { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 14px 12px; }
@container (max-width: 420px) { .stickies { grid-template-columns: repeat(2, 1fr); } }
.sticky { position: relative; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; min-height: 96px;
  padding: 12px 10px 8px; border: 0; border-radius: 2px 2px 10px 2px; background: var(--_goal); color: var(--_ink);
  font-size: 13px; font-weight: 600; line-height: 1.25; text-align: left;
  box-shadow: 0 1px 0 rgba(0, 0, 0, .25), 0 10px 18px -10px rgba(0, 0, 0, .7); transition: transform .15s, opacity .15s; }
.sticky.activity { background: var(--_activity); }
.sticky:nth-child(3n+1) { transform: rotate(-.8deg); } .sticky:nth-child(3n+2) { transform: rotate(.6deg); }
.sticky:hover { transform: translateY(-2px) rotate(0); border: 0; }
.sticky:focus-visible { outline: 3px solid var(--_accent-2); outline-offset: 3px; }
.sticky[aria-pressed="true"] { background: var(--_goal); color: var(--_ink); font-weight: 600; outline: 3px solid var(--_accent-2); outline-offset: 3px; transform: none; }
.sticky.activity[aria-pressed="true"] { background: var(--_activity); }
.sticky.faded { opacity: .38; }
.sticky.no .text { text-decoration: line-through; }
.sticky .meta { font-size: 12px; font-weight: 500; opacity: .8; min-height: 1em; }
.flag { position: absolute; top: -8px; right: 8px; font-size: 10px; font-weight: 800; letter-spacing: .06em; color: #fff;
  padding: 2px 8px 2px 6px; clip-path: polygon(0 0, 100% 0, 86% 50%, 100% 100%, 0 100%); }
.flag.yes { background: var(--_yes); } .flag.no { background: var(--_no); }
@media (prefers-reduced-motion: reduce) { .sticky, .shape { transition: none; } .sticky:nth-child(n) { transform: none; } }
.editor { background: var(--_bg); border: 1px solid var(--_accent-2); border-radius: 12px; padding: 14px; margin-top: 16px; }
.editor-head { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
.editor-head strong { font-size: 16px; }
.kind { color: var(--_muted); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
.row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
.row .row-label { width: 100%; font-size: 11px; color: var(--_muted); text-transform: uppercase; letter-spacing: .08em; }
.owner { margin-top: 10px; max-width: 360px; }
.comments ul { list-style: none; margin: 8px 0 0; padding: 0; font-size: 14px; }
.comments li { padding: 4px 0; border-bottom: 1px dashed var(--_line); }
.comments time { color: var(--_muted); margin-right: 6px; }
.comments form { display: flex; gap: 6px; margin-top: 8px; }
.comments form input { flex: 1; }
footer { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 20px; border-top: 1px solid var(--_line); padding-top: 14px; }
footer small { color: var(--_muted); flex-basis: 100%; }
.error { color: var(--_accent); }
`;

// Column widths (in SVG units) for each phase shape.
const WIDTHS = { half: 180, diamond: 220, 'kite-start': 180, 'kite-end': 160 };
const TOP = 120;
const MID = 200;
const BOTTOM = 280;
const MINI_TOP = TOP - 84; // the phone strip shows the two halves above the shapes

const VIEWS = [
  { id: 'heat', label: 'Heat & cold map' },
  { id: 'emoji', label: 'Emoji heat map' },
  { id: 'map', label: 'Plain map' },
];

class TripleDiamondPlaybook extends HTMLElement {
  #pack = null;
  #initiative = null;
  #sample = null;
  #view = 'heat';
  #phase = null;
  #item = null;

  connectedCallback() {
    if (!this.hasAttribute('enabled')) {
      this.hidden = true;
      return;
    }
    this.hidden = false;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.#boot().catch((error) => this.#fail(error));
  }

  get #storageKey() {
    return `td:v2:${this.getAttribute('storage-key') || 'default'}`;
  }

  async #boot() {
    this.#pack = validatePack(await fetchJson(this.getAttribute('pack-src') || DEFAULT_PACK));
    this.#phase = this.#pack.phases[0]?.id || null;
    const sampleSrc = this.getAttribute('sample-src');
    this.#sample = sampleSrc ? validateInitiative(this.#pack, await fetchJson(sampleSrc)) : null;
    this.#initiative = this.#load() || this.#sample || newInitiative(this.#pack);
    this.#render();
  }

  #load() {
    try {
      const raw = localStorage.getItem(this.#storageKey);
      return raw ? validateInitiative(this.#pack, JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  #save() {
    try { localStorage.setItem(this.#storageKey, JSON.stringify(this.#initiative)); } catch { /* storage unavailable */ }
  }

  #update(next, { render = true } = {}) {
    this.#initiative = next;
    this.#save();
    if (render) this.#render();
  }

  #fail(error) {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="wrap"><p class="error">The playbook could not load: ${escapeHtml(error.message)}</p></div>`;
  }

  // Per-phase levels for the current view, or null on the plain map.
  #levels() {
    if (this.#view === 'heat') return new Map(coverageMap(this.#pack, this.#initiative).map((row) => [row.phase, row]));
    if (this.#view === 'emoji') return new Map(emojiMap(this.#pack, this.#initiative).map((row) => [row.phase, row]));
    return null;
  }

  // The label under each diamond: selections on the heat and cold map, an emoji tally on the emoji heat map.
  #levelText(row) {
    if (!row) return '';
    if (this.#view === 'heat') return `${row.level} · ${row.selected}/${row.total}`;
    const tally = this.#pack.signals.filter((signal) => row.counts[signal.id]).map((signal) => `${signal.emoji} ${row.counts[signal.id]}`);
    return tally.length ? tally.join('  ') : 'quiet';
  }

  #tabText(row) {
    if (!row) return '';
    return this.#view === 'heat' ? `${row.selected}/${row.total}` : row.level;
  }

  #columns() {
    let x = 20;
    return this.#pack.phases.map((phase) => {
      const w = WIDTHS[phase.shape] || WIDTHS.diamond;
      const column = { phase, x0: x, x1: x + w, mid: x + w / 2 };
      x += w;
      return column;
    });
  }

  #shapes(columns) {
    const shapes = new Map();
    columns.forEach((column, index) => {
      const { phase, x0, x1, mid } = column;
      if (phase.shape === 'half') {
        shapes.set(phase.id, { points: [[x0, TOP], [x1, MID], [x0, BOTTOM]], loops: [] });
      } else if (phase.shape === 'kite-start' && columns[index + 1]?.phase.shape === 'kite-end') {
        // Delivery diverges, then converges slowly through the next phase to a point.
        const end = columns[index + 1];
        const peak = x0 + 80;
        const tip = end.x1 - 20;
        const slope = (MID - TOP) / (tip - peak);
        const yTop = TOP + (x1 - peak) * slope;
        const yBottom = BOTTOM - (x1 - peak) * slope;
        shapes.set(phase.id, {
          points: [[x0, MID], [peak, TOP], [x1, yTop], [x1, yBottom], [peak, BOTTOM]],
          loops: [[peak, 46], [x1 - 30, 30]],
        });
        shapes.set(end.phase.id, { points: [[x1, yTop], [tip, MID], [x1, yBottom]], loops: [[x1 + 38, 22]] });
      } else if (!shapes.has(phase.id)) {
        shapes.set(phase.id, { points: [[x0, MID], [mid, TOP], [x1, MID], [mid, BOTTOM]], loops: [[mid, 46]] });
      }
    });
    return shapes;
  }

  #diagram() {
    const columns = this.#columns();
    const byId = new Map(columns.map((column) => [column.phase.id, column]));
    const width = columns.at(-1).x1 + 20;
    const levels = this.#levels();
    const parts = [];
    const mini = [];

    // "Build the right thing" / "Build the thing right": a side can start or end halfway through a phase.
    (this.#pack.sides || []).forEach((side, index) => {
      const from = byId.get(side.from);
      const to = byId.get(side.to);
      if (!from || !to) return;
      const x0 = side.fromAt === 'mid' ? from.mid : from.x0;
      const x1 = side.toAt === 'mid' ? to.mid : to.x1;
      const cls = index === 0 ? 'side-1' : 'side-2';
      parts.push(`<rect class="${cls}" x="${x0 + 2}" y="4" width="${x1 - x0 - 4}" height="30" rx="6"></rect>
        <text class="${cls}-text" x="${(x0 + x1) / 2}" y="25" text-anchor="middle">${escapeHtml(side.label)}</text>`);
      mini.push(`<rect class="${cls}" x="${x0 + 3}" y="${MINI_TOP}" width="${x1 - x0 - 6}" height="52" rx="10"></rect>
        <text class="${cls}-text mini-side" x="${(x0 + x1) / 2}" y="${MINI_TOP + 37}" text-anchor="middle">${escapeHtml(side.label)}</text>`);
    });

    // Headers: neighbouring phases with the same label share one (Discovery spans two diamonds).
    for (let i = 0; i < columns.length;) {
      let j = i;
      while (j + 1 < columns.length && columns[j + 1].phase.label === columns[i].phase.label) j += 1;
      parts.push(`<text class="head" x="${(columns[i].x0 + columns[j].x1) / 2}" y="60" text-anchor="middle">${escapeHtml(columns[i].phase.label.toUpperCase())}</text>`);
      i = j + 1;
    }
    for (const column of columns) {
      parts.push(`<text class="sub" x="${column.mid}" y="82" text-anchor="middle">${escapeHtml(column.phase.subtitle || '')}</text>`);
    }
    for (const column of columns.slice(1)) {
      parts.push(`<line class="sep" x1="${column.x0}" y1="44" x2="${column.x0}" y2="336"></line>`);
    }

    const shapes = this.#shapes(columns);
    const prefix = this.#view === 'heat' ? 'heat' : 'emo';
    for (const column of columns) {
      const { phase } = column;
      const shape = shapes.get(phase.id);
      const row = levels?.get(phase.id);
      const classes = ['shape', phase.id === this.#phase ? 'selected' : '', row ? `${prefix}-${row.level}` : ''].join(' ');
      const label = `${phase.label}: ${phase.subtitle || ''}${row ? `, ${this.#levelText(row)}` : ''}`;
      const points = shape.points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      for (const [list, key] of [[parts, 'shape'], [mini, 'mini']]) {
        list.push(`<polygon class="${classes}" points="${points}" tabindex="0" role="button" data-phase="${escapeHtml(phase.id)}"
          data-focus-key="${key}:${escapeHtml(phase.id)}" aria-label="${escapeHtml(label)}" aria-pressed="${phase.id === this.#phase}"></polygon>`);
      }
      for (const [x, size] of shape.loops) {
        parts.push(`<text class="loop" x="${x}" y="${MID + size * 0.32}" text-anchor="middle" font-size="${size}" aria-hidden="true">↻</text>`);
      }
      if (row) parts.push(`<text class="level" x="${column.mid}" y="330" text-anchor="middle">${escapeHtml(this.#levelText(row))}</text>`);
    }

    for (const milestone of this.#pack.milestones) {
      const column = byId.get(milestone.after);
      if (!column) continue;
      const x = column.x1;
      const stone = `<g><title>${escapeHtml(`${milestone.label}: ${milestone.about || ''}`)}</title>
        <polygon class="stone" points="${x},${MID - 12} ${x + 12},${MID} ${x},${MID + 12} ${x - 12},${MID}" fill="${escapeHtml(milestone.colour || 'currentColor')}"></polygon></g>`;
      mini.push(stone);
      parts.push(`${stone}<text class="stone-label" x="${x}" y="${levels ? 304 : 312}" text-anchor="middle">${escapeHtml(milestone.label)}</text>`);
    }

    // Phones get a compact strip of the shapes alone; the phase buttons carry the labels.
    return `<div class="diagram full"><svg viewBox="0 0 ${width} 344" role="group" aria-label="The Triple Diamond: choose a phase">${parts.join('')}</svg></div>
      <div class="diagram compact"><svg viewBox="0 ${MINI_TOP - 4} ${width} ${BOTTOM + 14 - MINI_TOP + 4}" role="group" aria-label="The Triple Diamond: choose a phase">${mini.join('')}</svg></div>`;
  }

  #legend() {
    if (this.#view === 'heat') {
      return `<div class="legend">
        <span><span class="swatch cold"></span>Cold: nothing selected</span>
        <span><span class="swatch cool"></span>Cool: a few</span>
        <span><span class="swatch warm"></span>Warm: about half</span>
        <span><span class="swatch hot"></span>Hot: most or all</span>
        <span>Faded stickies weren't selected for this initiative. A cold phase is one where nothing is happening at all.</span></div>`;
    }
    if (this.#view === 'emoji') {
      const friction = this.#pack.signals.filter((s) => s.friction).map((s) => escapeHtml(s.emoji)).join(' ');
      const energy = this.#pack.signals.filter((s) => !s.friction).map((s) => escapeHtml(s.emoji)).join(' ');
      return `<div class="legend">
        <span>Where friction concentrates, from the ${friction} emojis.</span>
        <span><span class="swatch hot"></span>Hot: the most friction on the board</span>
        <span><span class="swatch warm"></span>Warm: some friction</span>
        <span><span class="swatch quiet"></span>Quiet: none flagged</span>
        <span>${energy} shows energy and never adds heat. Faded stickies have no emojis. It won't predict your DORA metrics. It tells you where to look.</span></div>`;
    }
    const signals = this.#pack.signals.map((s) => `${escapeHtml(s.emoji)} ${escapeHtml(s.label)}`).join(' · ');
    const markers = this.#pack.markers.map((m) => `${escapeHtml(m.emoji)} ${escapeHtml(m.label)}`).join(' · ');
    return `<div class="legend"><span>YES / NO flags: is it needed for this initiative?</span><span>${signals}</span><span>${markers}</span></div>`;
  }

  #sticky(item, kind) {
    const state = itemState(this.#initiative, item.id);
    const tags = [
      ...state.signals.map((id) => this.#pack.signals.find((s) => s.id === id)),
      ...state.markers.map((id) => this.#pack.markers.find((m) => m.id === id)),
    ].filter(Boolean);
    const faded = (this.#view === 'heat' && state.agreed !== 'yes') || (this.#view === 'emoji' && !state.signals.length);
    const said = [
      state.agreed === 'yes' ? 'yes for this initiative' : state.agreed === 'no' ? 'not for this initiative' : '',
      ...tags.map((tag) => tag.label),
      state.owner ? `owner ${state.owner}` : '',
      state.comments.length ? `${state.comments.length} comment${state.comments.length > 1 ? 's' : ''}` : '',
    ].filter(Boolean).join(', ');
    const meta = [tags.map((tag) => escapeHtml(tag.emoji)).join(''), state.comments.length ? `💬${state.comments.length}` : '', escapeHtml(state.owner)]
      .filter(Boolean).join(' ');
    return `<button type="button" class="sticky ${kind} ${state.agreed || ''} ${faded ? 'faded' : ''}" data-item="${escapeHtml(item.id)}"
      data-focus-key="item:${escapeHtml(item.id)}" aria-pressed="${item.id === this.#item}"
      aria-label="${escapeHtml(item.label + (said ? `: ${said}` : ''))}">${state.agreed ? `<span class="flag ${state.agreed}" aria-hidden="true">${state.agreed.toUpperCase()}</span>` : ''}<span class="text">${escapeHtml(item.label)}</span><span class="meta" aria-hidden="true">${meta}</span></button>`;
  }

  #editor() {
    const item = findItem(this.#pack, this.#item);
    if (!item) return '';
    const state = itemState(this.#initiative, item.id);
    const key = escapeHtml(item.id);
    const toggle = (attr, id, pressed, text) => `<button type="button" ${attr}="${escapeHtml(id)}" aria-pressed="${pressed}"
      data-focus-key="${attr}:${escapeHtml(id)}">${text}</button>`;
    const comments = state.comments.map((comment) => `<li><time>${escapeHtml(comment.at.slice(0, 10))}</time>${escapeHtml(comment.text)}</li>`).join('');
    return `<div class="editor" role="region" aria-label="${escapeHtml(`Map: ${item.label}`)}">
      <div class="editor-head"><div><span class="kind">${item.kind === 'goal' ? 'Phase goal' : 'Activity'}</span><br><strong>${escapeHtml(item.label)}</strong></div>
        <button type="button" data-close data-focus-key="close">Done</button></div>
      <div class="row"><span class="row-label">Needed for this initiative?</span>
        ${toggle('data-agree', 'yes', state.agreed === 'yes', 'Yes')}${toggle('data-agree', 'no', state.agreed === 'no', 'No')}</div>
      <div class="row"><span class="row-label">How's it going? (adds to the emoji heat map)</span>
        ${this.#pack.signals.map((s) => toggle('data-signal', s.id, state.signals.includes(s.id), `${escapeHtml(s.emoji)} ${escapeHtml(s.label)}`)).join('')}</div>
      <div class="row"><span class="row-label">Practice markers</span>
        ${this.#pack.markers.map((m) => toggle('data-marker', m.id, state.markers.includes(m.id), `${escapeHtml(m.emoji)} ${escapeHtml(m.label)}`)).join('')}</div>
      <label class="field owner">Owner<input data-owner value="${escapeHtml(state.owner)}" placeholder="Who's on it?" data-focus-key="owner:${key}"></label>
      <div class="comments"><ul>${comments}</ul>
        <form data-comment><input name="text" placeholder="Add a question or an update" aria-label="Add a comment" data-focus-key="comment:${key}"><button>Add</button></form></div>
    </div>`;
  }

  #panel() {
    const phase = this.#pack.phases.find((entry) => entry.id === this.#phase);
    if (!phase) return '';
    const goals = this.#pack.goals.filter((item) => item.phase === phase.id);
    const activities = this.#pack.activities.filter((item) => item.phase === phase.id);
    const count = (list) => `${list.filter((item) => itemState(this.#initiative, item.id).agreed === 'yes').length} of ${list.length} selected`;
    const selected = findItem(this.#pack, this.#item);
    const editorFor = (kind) => (selected && selected.phase === phase.id && selected.kind === kind ? this.#editor() : '');
    const milestone = this.#pack.milestones.find((entry) => entry.after === phase.id);
    return `<section class="panel" aria-label="${escapeHtml(`${phase.label}: ${phase.subtitle || ''}`)}">
      <h3>${escapeHtml(phase.label)}${phase.subtitle ? `: ${escapeHtml(phase.subtitle)}` : ''}</h3>
      ${phase.about ? `<p class="about">${escapeHtml(phase.about)}</p>` : ''}
      ${milestone ? `<p class="milestone">Ends at the <strong>${escapeHtml(milestone.label)}</strong> milestone. ${escapeHtml(milestone.about || '')}</p>` : ''}
      <h4><span>Phase goals</span><span>${count(goals)}</span></h4><div class="stickies">${goals.map((item) => this.#sticky(item, 'goal')).join('')}</div>${editorFor('goal')}
      <h4><span>Activities</span><span>${count(activities)}</span></h4><div class="stickies">${activities.map((item) => this.#sticky(item, 'activity')).join('')}</div>${editorFor('activity')}
    </section>`;
  }

  #render() {
    const root = this.shadowRoot;
    const focusKey = root.activeElement?.dataset?.focusKey;
    const scrollLeft = root.querySelector('.diagram.full')?.scrollLeft || 0;
    const draft = this.#commentDraft();
    const levels = this.#levels();
    const tabs = this.#pack.phases.map((phase) => `<button type="button" data-tab="${escapeHtml(phase.id)}" data-focus-key="tab:${escapeHtml(phase.id)}"
      aria-pressed="${phase.id === this.#phase}">${escapeHtml(phase.short || phase.label)}${levels ? ` · ${escapeHtml(this.#tabText(levels.get(phase.id)))}` : ''}</button>`).join('');
    const views = VIEWS.map((view) => `<button type="button" data-view="${view.id}" data-focus-key="view:${view.id}"
      aria-pressed="${this.#view === view.id}">${view.label}</button>`).join('');
    const hint = this.#initiative.sample
      ? `<div class="hint"><span>You're looking at a fictional sample. Explore the heat and cold map, the emoji heat map and the stickies, or start your own.</span>
          <button type="button" data-action="blank" data-focus-key="hint-blank">Start blank</button></div>`
      : '';
    root.innerHTML = `<style>${STYLE}</style>
      <div class="wrap">
        ${hint}
        <div class="initiative">
          <label class="field">Initiative<input data-field="title" value="${escapeHtml(this.#initiative.title)}" placeholder="e.g. Add saved searches"></label>
          <label class="field">Problem or opportunity statement<input data-field="statement" value="${escapeHtml(this.#initiative.statement || '')}" placeholder="Reframe it as the problem or opportunity it addresses"></label>
        </div>
        <div class="toolbar">
          <div class="group" role="group" aria-label="View">${views}</div>
          <div class="group" role="group" aria-label="Phase">${tabs}</div>
        </div>
        ${this.#diagram()}
        ${this.#legend()}
        ${this.#panel()}
        <footer>
          <button type="button" data-action="export-md">Export Markdown</button>
          <button type="button" data-action="export-json">Export JSON</button>
          <button type="button" data-action="import">Import JSON</button>
          ${this.#sample ? '<button type="button" data-action="sample">Load the sample</button>' : ''}
          <button type="button" data-action="blank">Start blank</button>
          <input type="file" accept="application/json" hidden data-import>
          <small>Saved in this browser only. Nothing is sent anywhere, so export a copy to keep it.</small>
        </footer>
      </div>`;
    this.#wire();
    const diagram = root.querySelector('.diagram.full');
    if (diagram) diagram.scrollLeft = scrollLeft;
    this.#restoreCommentDraft(draft);
    if (focusKey) root.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }

  // A comment typed but not yet added belongs to its sticky: keep it while the same sticky stays open.
  #commentDraft() {
    const box = this.shadowRoot.querySelector('[data-comment] input');
    return box?.value ? { key: box.dataset.focusKey, text: box.value } : null;
  }

  #restoreCommentDraft(draft) {
    const box = this.shadowRoot.querySelector('[data-comment] input');
    if (draft && box?.dataset.focusKey === draft.key) box.value = draft.text;
  }

  #submitComment(form) {
    const box = form.elements.text;
    const text = box.value;
    box.value = ''; // sent, so the next render must not bring it back as a draft
    this.#update(addComment(this.#initiative, this.#item, text));
  }

  async #importFile(file) {
    try {
      const imported = validateInitiative(this.#pack, JSON.parse(await file.text()));
      this.#item = null; // only once the file proved valid, so a bad file leaves the open sticky as it was
      this.#update(imported);
    } catch (error) {
      alert(`That file isn't a valid initiative for this playbook: ${error.message}`);
    }
  }

  #selectPhase(id) {
    this.#phase = id;
    if (findItem(this.#pack, this.#item)?.phase !== id) this.#item = null;
    this.#render();
  }

  #wire() {
    const root = this.shadowRoot;
    root.querySelectorAll('[data-field]').forEach((input) => input.addEventListener('change', () => {
      const value = input.value.trim();
      const fallback = input.dataset.field === 'title' ? 'Untitled initiative' : '';
      this.#update({ ...this.#initiative, [input.dataset.field]: value || fallback }, { render: false });
    }));
    root.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => {
      this.#view = button.dataset.view;
      this.#render();
    }));
    root.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => this.#selectPhase(button.dataset.tab)));
    root.querySelectorAll('.shape').forEach((shape) => {
      shape.addEventListener('click', () => this.#selectPhase(shape.dataset.phase));
      shape.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.#selectPhase(shape.dataset.phase); }
      });
    });
    root.querySelectorAll('[data-item]').forEach((sticky) => sticky.addEventListener('click', () => {
      this.#item = this.#item === sticky.dataset.item ? null : sticky.dataset.item;
      this.#render();
      if (this.#item) root.querySelector('[data-focus-key="data-agree:yes"]')?.focus({ preventScroll: true });
    }));
    root.querySelector('[data-close]')?.addEventListener('click', () => {
      const id = this.#item;
      this.#item = null;
      this.#render();
      root.querySelector(`[data-focus-key="item:${CSS.escape(id)}"]`)?.focus();
    });
    root.querySelectorAll('[data-agree]').forEach((button) => button.addEventListener('click', () => {
      this.#update(setAgreement(this.#initiative, this.#item, button.dataset.agree));
    }));
    root.querySelectorAll('[data-signal]').forEach((button) => button.addEventListener('click', () => {
      this.#update(toggleSignal(this.#initiative, this.#item, button.dataset.signal));
    }));
    root.querySelectorAll('[data-marker]').forEach((button) => button.addEventListener('click', () => {
      this.#update(toggleMarker(this.#initiative, this.#item, button.dataset.marker));
    }));
    root.querySelector('[data-owner]')?.addEventListener('change', (event) => {
      this.#update(setOwner(this.#initiative, this.#item, event.target.value), { render: false });
    });
    root.querySelector('[data-comment]')?.addEventListener('submit', (event) => {
      event.preventDefault();
      this.#submitComment(event.target);
    });
    root.querySelector('[data-action="export-md"]').addEventListener('click', () => {
      this.#download(`${this.#slug()}.md`, toMarkdown(this.#pack, this.#initiative), 'text/markdown');
    });
    root.querySelector('[data-action="export-json"]').addEventListener('click', () => {
      this.#download(`${this.#slug()}.json`, JSON.stringify(this.#initiative, null, 2), 'application/json');
    });
    const picker = root.querySelector('[data-import]');
    root.querySelector('[data-action="import"]').addEventListener('click', () => picker.click());
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      if (file) this.#importFile(file);
    });
    root.querySelector('[data-action="sample"]')?.addEventListener('click', () => {
      if (confirm('Replace your initiative with the sample? Export it first if you want to keep it.')) {
        this.#item = null;
        this.#update(this.#sample);
      }
    });
    root.querySelectorAll('[data-action="blank"]').forEach((button) => button.addEventListener('click', () => {
      // The untouched sample can be replaced without asking; anything else gets a check first.
      const untouched = JSON.stringify(this.#initiative) === JSON.stringify(this.#sample);
      if (untouched || confirm('Start a blank initiative? Export this one first if you want to keep it.')) {
        this.#item = null;
        this.#update(newInitiative(this.#pack));
      }
    }));
  }

  #slug() {
    return (this.#initiative.title || 'initiative').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'initiative';
  }

  #download(name, text, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

if (!customElements.get('triple-diamond-playbook')) {
  customElements.define('triple-diamond-playbook', TripleDiamondPlaybook);
}
