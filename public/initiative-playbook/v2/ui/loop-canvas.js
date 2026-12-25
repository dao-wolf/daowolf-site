// UI: draws one frame of the scene on a figure's canvas. While playing it fades the last frame (the comet trails);
// otherwise it clears and draws a still frame with short ghost trails.
import { CENTRE_Y, FIGURE_WIDTH, MILESTONE_ORDER, MILESTONE_X, lanePoint, levelAt, pillHeight, pillWidth, smooth } from './loop-geometry.js';
import { ROUTE_LEVEL } from './loop-palette.js';

const MAX_RATIO = 2;
const TAU = 6.2832;
const RING_TIME = 900;
const PILL_TIME = 800;
const SEAL_REST = 0.42;
const SEAL_GAIN = 0.58;
const SEAL_GROWTH = 0.18;
const CLOCK_PULSE = { token: 230, cloud: 360 };
const point = [0, 0];

// How bright and how large every glow is comes from the strength the palette was made for.
function dot(c, palette, level, x, y, r, a) {
  a *= palette.strength.light;
  r *= palette.strength.size;
  c.globalAlpha = a;
  c.drawImage(palette.halo[level], x - r, y - r, 2 * r, 2 * r);
  const k = r * 0.36;
  c.globalAlpha = a > 0.87 ? 1 : Math.min(1, a * 1.15);
  c.drawImage(palette.core[level], x - k, y - k, 2 * k, 2 * k);
}

// The canvas takes the size of its box, at the screen's pixel ratio but never more than twice.
export function sizeCanvas(figure) {
  const box = figure.stack.getBoundingClientRect();
  const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
  const w = Math.round(box.width * ratio); const h = Math.round(box.height * ratio);
  if (!w || !h) { figure.pixels = 0; return false; }
  if (figure.canvas.width !== w || figure.canvas.height !== h) { figure.canvas.width = w; figure.canvas.height = h; }
  figure.pixels = w;
  const k = w / FIGURE_WIDTH;
  figure.context.setTransform(k, 0, 0, k, 0, -figure.top * k);
  return true;
}

// When the movement stops, the moving trails fade into the still picture instead of vanishing: a copy of the drawing
// fades out while the drawing fades in. Nothing happens when there is no size to draw or the figure is not shown.
export function settle(figure, milliseconds) {
  const { canvas } = figure;
  if (!milliseconds || !canvas.width || !canvas.getClientRects().length) return;
  const copy = canvas.cloneNode(false);
  copy.width = canvas.width;
  copy.height = canvas.height;
  copy.setAttribute('aria-hidden', 'true');
  copy.getContext('2d').drawImage(canvas, 0, 0);
  canvas.after(copy);
  const timing = { duration: milliseconds, easing: 'ease-out' };
  copy.animate([{ opacity: 1 }, { opacity: 0 }], timing).onfinish = () => copy.remove();
  canvas.animate([{ opacity: 0 }, { opacity: 1 }], timing);
}

// The soft light round an event, brightest as it happens. `v` is how strong the event is just now.
function drawHalo(c, palette, e, v, level, scale) {
  const r = (24 + 13 * v) * scale;
  c.globalAlpha = Math.min(1, e.glow * v) * 0.75 * palette.strength.ring;
  c.drawImage(palette.halo[level], e.x - r, e.y - r, 2 * r, 2 * r);
}

// The ring that opens out from a Milestone. `start(t)` is how gently it starts, `t` how far through its time it is (0 to 1).
function drawRing(c, palette, e, t, level, scale, start) {
  c.globalAlpha = 0.8 * (1 - t) * start(t);
  c.strokeStyle = palette.stroke[level];
  c.beginPath();
  c.arc(e.x, e.y, (13 + 44 * (1 - Math.pow(1 - t, 3))) * scale * e.ring, 0, TAU);
  c.stroke();
}

// The eight sparks thrown out at a Milestone (they are not Items: the strength can switch them off).
function drawSparks(c, palette, e, t, level, scale, start) {
  const e3 = 1 - Math.pow(1 - t, 3);
  for (let j = 0; j < 8; j += 1) {
    const a = j * 0.7854 + 0.4; const d = (16 + 40 * e3) * scale;
    dot(c, palette, level, e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, (3 + 6 * (1 - t)) * scale, (1 - t) * 0.9 * start(t));
  }
}

// The outline that grows round a stage's pill as the flow reaches it.
function drawPillFlash(c, palette, e, t, level, scale, start, size) {
  const grow = (2 + 16 * (1 - Math.pow(1 - t, 3))) * scale;
  const w = size.w + 2 * grow; const h = size.h + 2 * grow;
  c.globalAlpha = 0.75 * (1 - t) * start(t);
  c.strokeStyle = palette.stroke[level];
  c.beginPath();
  if (c.roundRect) c.roundRect(e.x - w / 2, CENTRE_Y - h / 2, w, h, h / 2); else c.rect(e.x - w / 2, CENTRE_Y - h / 2, w, h);
  c.stroke();
}

function drawEvents(c, figure, palette, events, T, scale, glow) {
  const { ring, lead, eventLead } = palette.strength;
  // a ring, spark or pill starts gently when the strength asks for it (lead 0 starts at once)
  const start = (t) => (lead ? smooth(t / lead) : 1) * ring;
  c.lineWidth = 2 * scale;
  for (const e of events) {
    const dt = T - e.t;
    if (dt < -eventLead || dt > e.w) continue;
    const v = dt < 0 ? smooth((dt + eventLead) / eventLead) : Math.pow(1 - dt / e.w, 1.5);
    const level = Math.round(levelAt(e.x));
    if (e.milestone && v > glow[e.milestone]) glow[e.milestone] = v;
    if (e.glow) drawHalo(c, palette, e, v, level, scale);
    if (dt < 0) continue;
    if (e.ring && dt < RING_TIME) drawRing(c, palette, e, dt / RING_TIME, level, scale, start);
    if (e.sparks && palette.strength.sparks && dt < RING_TIME) drawSparks(c, palette, e, dt / RING_TIME, level, scale, start);
    if (e.pill && dt < PILL_TIME) drawPillFlash(c, palette, e, dt / PILL_TIME, level, scale, start, figure.pillSizes[e.pill]);
  }
}

function drawCloud(c, palette, cloud, scale, animating, clock) {
  for (const p of cloud.particles) {
    const a = p.alpha;
    if (a < 0.004) continue;
    const level = Math.round(levelAt(p.x));
    const r = (9.6 + 3.6 * p.size) * scale * (1 + 0.12 * Math.sin(clock / CLOCK_PULSE.cloud + p.phase));
    dot(c, palette, level, p.x, p.y, r, a);
    p.trail.forEach(([x, y], i) => {
      const m = i + 1;
      dot(c, palette, level, x, y, r * (1 - 0.2 * m), (a * (animating ? 0.32 : 0.5)) / m);
    });
  }
}

function drawRoute(c, palette, route, scale) {
  for (const p of route.particles) {
    const a = p.alpha;
    const r = 11.2 * scale;
    dot(c, palette, ROUTE_LEVEL, p.x, p.y, r, a);
    p.trail.forEach(([x, y], i) => dot(c, palette, ROUTE_LEVEL, x, y, r * (1 - 0.17 * (i + 1)), (a * 0.55) / (i + 1)));
  }
}

function drawToken(c, palette, token, scale, animating, clock) {
  const r = (14 + 2.5 * Math.sin(clock / CLOCK_PULSE.token)) * scale * (0.5 + 0.5 * token.strength);
  dot(c, palette, Math.round(levelAt(token.x)), token.x, token.y, r, token.strength);
  if (animating) return;
  token.trail.forEach(([x, y], j) => dot(c, palette, 0, x, y, r * (1 - j / 8) * 0.8, token.strength * 0.55 * (1 - j / token.trail.length)));
}

function drawEther(c, palette, figure, clock, lens) {
  figure.ether.forEach((m) => {
    const p = (m.start + clock * m.speed) % 1;
    lanePoint(lens, m.diamond, p, m.lane, point);
    dot(c, palette, Math.round(levelAt(point[0])), point[0], point[1], 4.4 * figure.scale, 0.34 * Math.sin(3.1416 * p));
  });
}

// The milestone seals flare when the flow arrives, then settle.
function flareSeals(figure, glow, strength) {
  MILESTONE_ORDER.forEach((key) => {
    const v = Math.round(glow[key] * 50) / 50;
    if (v === figure.sealGlow[key]) return;
    figure.sealGlow[key] = v;
    const seal = figure.seals[key];
    seal.setAttribute('opacity', (SEAL_REST + SEAL_GAIN * v * strength).toFixed(2));
    seal.setAttribute('transform', `translate(${MILESTONE_X[key]} ${CENTRE_Y}) scale(${(1 + SEAL_GROWTH * v * strength).toFixed(3)})`);
  });
}

// While it plays the last frame is faded (the comet trails); otherwise the drawing is cleared.
function fadeOrClear(c, figure, look) {
  if (look.animating) {
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = look.fade;
    c.fillRect(0, figure.top, FIGURE_WIDTH, figure.height);
  } else {
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, figure.top, FIGURE_WIDTH, figure.height);
  }
}

export function createPainter(figure, stages, drawing, ether, events) {
  figure.context = figure.canvas.getContext('2d');
  figure.scale = drawing.scale;
  figure.ether = ether.slice(0, drawing.ether);
  figure.sealGlow = { ko: -1, op: -1, so: -1, re: -1 };
  figure.pillSizes = Object.fromEntries(stages.map((s) => [s.key, { w: pillWidth(s), h: pillHeight(s) }]));
  figure.pixels = 0;
  const glow = { ko: 0, op: 0, so: 0, re: 0 };

  // frame: the scene at one time. look: { animating, clock, fade, reduced, palette, lens }, lens being the shape of the diamond.
  return function paint(frame, look) {
    if (!figure.pixels && !sizeCanvas(figure)) return;
    const c = figure.context; const { palette } = look; const scale = drawing.scale;
    fadeOrClear(c, figure, look);
    c.globalCompositeOperation = palette.strength.blend;
    if (look.animating && !look.reduced && palette.strength.drift) drawEther(c, palette, figure, look.clock, look.lens);
    MILESTONE_ORDER.forEach((k) => { glow[k] = 0; });
    drawEvents(c, figure, palette, events, frame.T, scale, glow);
    if (frame.cloud) drawCloud(c, palette, frame.cloud, scale, look.animating, look.clock);
    if (frame.route) drawRoute(c, palette, frame.route, scale);
    if (frame.token) drawToken(c, palette, frame.token, scale, look.animating, look.clock);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    flareSeals(figure, glow, palette.strength.seal);
  };
}
