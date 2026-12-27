// UI: the drawn part of the Loop figure: tracks, stage pills, milestones, labels and the seals.
// Built with element creation only. Each figure is three layers in one box: the SVG below, a canvas
// for the particles, and an SVG on top for text and milestones.
import {
  CENTRE_Y, FIGURE_WIDTH, HEADINGS, LOOP_PEAK, MILESTONE_ORDER, MILESTONE_X, PHONE_HEIGHT, PHONE_SIDE, PHONE_TOP, STAGE_X, WIDE_HEIGHT,
  arcCurve, diamondStartX, pathData, pillHeight, pillWidth, polyline, splitCurve,
} from './loop-geometry.js';
import { TRACK_SHARES, trackLines } from './loop-tracks.js';
import { visitsAt } from '../domain/loop-run.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const FIGURE_DESCRIPTION = 'The Triple Diamond loop for one sample initiative. Phases Idea, Problem, Solution, Delivery and Measure. '
  + 'Milestones Discovery Kick Off, Opportunity Playback, Solution Playback and Retrospective. '
  + 'After Discovery Kick Off many problems open up, then converge on one before Opportunity Playback. '
  + 'Solution options and delivery slices spread and converge in the same way. '
  + 'Going back is shown by lights running backwards. Back inside a phase, from Problem definition to Problem discovery, '
  + 'they run along the inner dotted diamond. Back to an earlier phase they go round the outer loop: '
  + 'from Solution Playback back to Problem definition, and after measuring from Retrospective back to Solution discovery '
  + 'and finally back into Idea, where Loop 2 starts.';

function node(tag, attrs = {}, children = []) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) n.setAttribute(name, String(value));
  for (const child of children) n.append(child);
  return n;
}
const text = (value) => document.createTextNode(value);

// How each drawing scales the same layout. The phone drawing is cut to the diamonds and drawn larger.
const LOOKS = {
  wide: { chevron: 1, milestone: 1, seal: 1, side: 0, top: 0, height: WIDE_HEIGHT },
  phone: { chevron: 1.5, milestone: 2.2, seal: 1.5, side: PHONE_SIDE, top: PHONE_TOP, height: PHONE_HEIGHT },
};
// The arrows (chevrons) sit on the outline of the loop, at its highest and lowest, and point left: the way the lights go back.
const CHEVRON_OFFSET = LOOP_PEAK;
const ARC_SPLIT = 0.5;
const RULE_Y = 44;
const TICK_END_Y = 56;
const LEAD_ARROW = { from: 139, to: 163 };
const SEAL_RINGS = {
  a: [{ r: 31, w: 0.9 }, { r: 26, w: 2.2, dash: [1.1, 4.95], tick: true }],
  b: [{ r: 40, w: 1.4, dash: [56, 9, 32, 12, 64, 9, 36, 33.3] }, { r: 44, w: 0.6 }],
  c: [{ r: 52, w: 1.6, dash: [1.2, 8.41], tick: true }, { r: 57, w: 2.2, dash: [26, 153] }],
};
const SEAL_REST_OPACITY = 0.42;
const LOOP_LABEL = { x: 49, y: 284, width: 72, height: 28, textX: 85, textY: 303 };

const oneDecimal = (point) => point.map((n) => n.toFixed(1)).join(' ');

// The filled half of an arc: out along the upper curve, across, and back along the lower one.
const half = (a, c, className) => {
  const out = `M${oneDecimal(a[0])} C${oneDecimal(a[1])} ${oneDecimal(a[2])} ${oneDecimal(a[3])}`;
  const back = `L${oneDecimal(c[3])} C${oneDecimal(c[2])} ${oneDecimal(c[1])} ${oneDecimal(c[0])}Z`;
  return node('path', { class: className, d: `${out} ${back}` });
};

function bodyLayer(look, run) {
  const parts = [];
  if (look === LOOKS.wide) {
    run.phases.forEach((name, index) => {
      const h = HEADINGS[index];
      parts.push(node('text', { class: 'lp-hd', 'data-phase': index, x: h.x, y: 30, 'text-anchor': 'middle' }, [text(name)]));
      parts.push(node('line', { class: 'lp-rule', x1: h.from, y1: RULE_Y, x2: h.to, y2: RULE_Y }));
    });
    run.stages.forEach((s) => {
      const x = STAGE_X[s.key];
      parts.push(node('line', { class: 'lp-tk', 'data-s': s.key, x1: x, y1: RULE_Y, x2: x, y2: TICK_END_Y }));
    });
  }
  [0, 1, 2].forEach((i) => {
    const over = splitCurve(arcCurve(i, false), ARC_SPLIT);
    const under = splitCurve(arcCurve(i, true), ARC_SPLIT);
    parts.push(half(over[0], under[0], 'lp-half'), half(over[1], under[1], 'lp-half n'));
  });
  // The diamond inside the loop: dotted tracks behind everything else but the filled halves. They are drawn once and never move.
  trackLines().forEach((t) => parts.push(node('path', { class: 'lp-in', 'data-k': TRACK_SHARES.indexOf(t.share), d: `M${polyline(t.points)}` })));
  const arcs = [0, 1, 2].flatMap((i) => [arcCurve(i, false), arcCurve(i, true)]);
  arcs.forEach((c) => parts.push(node('path', { class: 'lp-trk', d: pathData([c]) })));
  arcs.forEach((c) => parts.push(node('path', { class: 'lp-shim', pathLength: 1, d: pathData([c]) })));
  [0, 1, 2].forEach((i) => {
    const x = (diamondStartX(i) + diamondStartX(i + 1)) / 2;
    [-CHEVRON_OFFSET, CHEVRON_OFFSET].forEach((dy) => {
      const z = look.chevron;
      const y = CENTRE_Y + dy;
      parts.push(node('polyline', { class: 'lp-chev', points: `${x + 4 * z},${y - 7 * z} ${x - 4 * z},${y} ${x + 4 * z},${y + 7 * z}` }));
    });
  });
  MILESTONE_ORDER.forEach((key) => parts.push(sealOf(key, look.seal)));
  parts.push(node('line', { class: 'lp-ia', x1: LEAD_ARROW.from, y1: CENTRE_Y, x2: LEAD_ARROW.to, y2: CENTRE_Y }));
  run.stages.forEach((s) => {
    const w = pillWidth(s); const h = pillHeight(s);
    parts.push(node('rect', { class: 'lp-pl', 'data-s': s.key, x: STAGE_X[s.key] - w / 2, y: CENTRE_Y - h / 2, width: w, height: h, rx: h / 2 }));
  });
  return parts;
}

// Alchemical seals round the milestones: ticks and arcs that turn slowly while playing, and flare when the flow arrives.
function sealOf(key, scale) {
  const f = (n) => (n * scale).toFixed(1);
  const ring = (r) => node('circle', {
    ...(r.tick ? { class: 'lp-sk' } : {}), r: f(r.r), 'stroke-width': f(r.w), ...(r.dash ? { 'stroke-dasharray': r.dash.map(f).join(' ') } : {}),
  });
  const group = (name) => node('g', { class: `lp-s${name}` }, SEAL_RINGS[name].map(ring));
  const attrs = { class: 'lp-seal', 'data-m': key, transform: `translate(${MILESTONE_X[key]} ${CENTRE_Y})`, opacity: SEAL_REST_OPACITY };
  return node('g', attrs, [group('a'), group('b'), group('c')]);
}

function labelLayer(look, run) {
  const parts = [];
  if (look === LOOKS.wide) {
    run.stages.forEach((s) => {
      const two = s.label.length > 1;
      s.label.forEach((line, j) => {
        const y = two ? CENTRE_Y - 4 + 18 * j : CENTRE_Y + 5;
        parts.push(node('text', { class: 'lp-sn', x: STAGE_X[s.key], y, 'text-anchor': 'middle' }, [text(line)]));
      });
    });
    run.milestones.forEach((m) => {
      const x = MILESTONE_X[m.key];
      parts.push(node('line', { class: 'lp-ld', x1: x, y1: CENTRE_Y + 20, x2: x, y2: CENTRE_Y + 84 }));
      const lines = m.label.map((line, j) => node('tspan', { x, dy: j ? 16 : 0 }, [text(line)]));
      parts.push(node('text', { class: 'lp-mn', x, y: CENTRE_Y + 102, 'text-anchor': 'middle' }, lines));
    });
    const { x: lx, y: ly, width, height, textX, textY } = LOOP_LABEL;
    parts.push(node('rect', { class: 'lp-lb', x: lx, y: ly, width, height, rx: height / 2 }));
    parts.push(node('text', { class: 'lp-lt', 'data-k': 'loop-name', x: textX, y: textY, 'text-anchor': 'middle' }, [text('Loop 1')]));
  }
  run.milestones.forEach((m) => {
    const x = MILESTONE_X[m.key]; const r = 12 * look.milestone;
    const points = `${x - r},${CENTRE_Y} ${x},${CENTRE_Y - r} ${x + r},${CENTRE_Y} ${x},${CENTRE_Y + r}`;
    parts.push(node('polygon', { class: 'lp-ms', 'data-m': m.key, points }, [node('title', {}, [text(m.name)])]));
  });
  run.stages.filter((s) => s.key !== 'i').forEach((s) => parts.push(badgeOf(s, look.milestone)));
  return parts;
}

// A visit badge appears on a stage pill once the stage has been visited more than once in the loop.
function badgeOf(stage, y) {
  const x = STAGE_X[stage.key] + pillWidth(stage) / 2 - 5 * y;
  const top = CENTRE_Y - pillHeight(stage) / 2 + 3 * y;
  return node('g', { class: 'lp-bd', 'data-s': stage.key, transform: `translate(${x.toFixed(1)} ${top.toFixed(1)})`, visibility: 'hidden' }, [
    node('g', { class: 'lp-bi' }, [
      node('circle', { class: 'lp-bc', r: (11 * y).toFixed(1), 'stroke-width': (1.5 * y).toFixed(1) }),
      node('text', { class: 'lp-bt', y: (4.2 * y).toFixed(1), 'font-size': (11.5 * y).toFixed(1) }),
    ]),
  ]);
}

// Build one figure inside its box. Returns what the page needs to paint a Step and to draw particles.
export function createFigure(stack, drawingName, run) {
  const look = LOOKS[drawingName];
  const view = `${-look.side} ${look.top} ${FIGURE_WIDTH + 2 * look.side} ${look.height}`;
  const base = node('svg', { class: `lp-svg ${drawingName === 'wide' ? 'lp-w' : 'lp-p'}`, viewBox: view }, bodyLayer(look, run));
  // Only one of the two drawings is on the page at a time (the other is not displayed), so each carries the same one description.
  base.setAttribute('role', 'img');
  base.setAttribute('aria-label', FIGURE_DESCRIPTION);
  const canvas = document.createElement('canvas');
  canvas.className = 'lp-cv';
  canvas.setAttribute('aria-hidden', 'true');
  const topClass = `lp-svg ${drawingName === 'wide' ? 'lp-w' : 'lp-p'} lp-top`;
  const top = node('svg', { class: topClass, viewBox: view, 'aria-hidden': 'true', focusable: 'false' }, labelLayer(look, run));
  stack.replaceChildren(base, canvas, top);

  const all = (selector) => [...base.querySelectorAll(selector), ...top.querySelectorAll(selector)];
  const seals = {};
  base.querySelectorAll('.lp-seal').forEach((e) => { seals[e.dataset.m] = e; });
  const badges = {};
  top.querySelectorAll('.lp-bd').forEach((e) => {
    badges[e.dataset.s] = { group: e, label: e.querySelector('text'), inner: e.querySelector('.lp-bi'), pop: 0 };
  });
  const parts = { run, all, badges, top };
  const paint = (index, reduced) => paintStep(parts, index, reduced);
  return { stack, canvas, look, name: drawingName, seals, sealState: {}, fading: null, side: look.side, top: look.top, height: look.height, paint };
}

// The Step's state on the drawing: current and visited pills, milestones and headings, and the visit badges.
// `parts` is { run, all, badges, top }: the run, a search through both layers of the drawing, the visit badges and the top layer.
function paintStep(parts, index, reduced) {
  const { run, all, badges, top } = parts;
  const step = run.steps[index];
  const seen = visitsAt(run, index);
  all('.lp-pl, .lp-tk').forEach((e) => {
    const k = e.dataset.s;
    e.classList.toggle('on', step.stage === k);
    e.classList.toggle('d', step.stage !== k && seen.seenStages.has(k));
  });
  all('.lp-ms').forEach((e) => {
    const k = e.dataset.m;
    e.classList.toggle('on', step.milestone === k);
    e.classList.toggle('d', step.milestone !== k && seen.seenMilestones.has(k));
  });
  all('.lp-hd').forEach((e) => e.classList.toggle('on', Number(e.dataset.phase) === step.phase));
  Object.entries(badges).forEach(([key, b]) => paintBadge(b, seen.visits.get(key) || 0, reduced));
  const name = top.querySelector('[data-k="loop-name"]');
  if (name) name.textContent = `Loop ${step.loop}`;
}

const isHigher = (badge, count) => count > (badge.count || 0);

function showBadge(badge, count, reduced) {
  if (count === badge.count) return;
  badge.label.textContent = `\u00D7${count}`;
  if (isHigher(badge, count) && !reduced) {
    badge.pop ^= 1;
    badge.inner.setAttribute('class', `lp-bi ${badge.pop ? 'pa' : 'pb'}`);
  }
  badge.group.setAttribute('visibility', 'visible');
}

function hideBadge(badge) {
  badge.group.setAttribute('visibility', 'hidden');
  badge.inner.setAttribute('class', 'lp-bi');
}

function paintBadge(badge, count, reduced) {
  if (count >= 2) showBadge(badge, count, reduced);
  else if (badge.count >= 2) hideBadge(badge);
  badge.count = count;
}
