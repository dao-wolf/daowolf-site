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

// One light is a place `at` ({ x, y, r }) and a brightness. The place is written into one shared object, so a frame
// of the drawing makes no new object for each light.
const spot = { x: 0, y: 0, r: 0 };
function spotAt(x, y, r) { spot.x = x; spot.y = y; spot.r = r; return spot; }

// How bright and how large every glow is comes from the strength the palette was made for.
function dot(pen, level, at, a) {
  const { c, palette } = pen;
  const bright = a * palette.strength.light;
  const r = at.r * palette.strength.size;
  c.globalAlpha = bright;
  c.drawImage(palette.halo[level], at.x - r, at.y - r, 2 * r, 2 * r);
  const k = r * 0.36;
  c.globalAlpha = bright > 0.87 ? 1 : Math.min(1, bright * 1.15);
  c.drawImage(palette.core[level], at.x - k, at.y - k, 2 * k, 2 * k);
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

const isNotShown = (canvas) => !canvas.width || !canvas.getClientRects().length;

// When the movement stops, the moving trails fade into the still picture instead of vanishing: a copy of the drawing
// fades out while the drawing fades in. Nothing happens when there is no size to draw or the figure is not shown.
export function settle(figure, milliseconds) {
  const { canvas } = figure;
  if (!milliseconds || isNotShown(canvas)) return;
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
function drawHalo(pen, e, v, level) {
  const { c, palette } = pen;
  const r = (24 + 13 * v) * pen.scale;
  c.globalAlpha = Math.min(1, e.glow * v) * 0.75 * palette.strength.ring;
  c.drawImage(palette.halo[level], e.x - r, e.y - r, 2 * r, 2 * r);
}

// The ring that opens out from a Milestone. `t` is how far through its time it is (0 to 1).
function drawRing(pen, e, t, level) {
  const { c } = pen;
  c.globalAlpha = 0.8 * (1 - t) * pen.start(t);
  c.strokeStyle = pen.palette.stroke[level];
  c.beginPath();
  c.arc(e.x, e.y, (13 + 44 * (1 - Math.pow(1 - t, 3))) * pen.scale * e.ring, 0, TAU);
  c.stroke();
}

// The eight sparks thrown out at a Milestone (they are not Items: the strength can switch them off).
function drawSparks(pen, e, t, level) {
  const e3 = 1 - Math.pow(1 - t, 3);
  const { scale } = pen;
  for (let j = 0; j < 8; j += 1) {
    const a = j * 0.7854 + 0.4; const d = (16 + 40 * e3) * scale;
    dot(pen, level, spotAt(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, (3 + 6 * (1 - t)) * scale), (1 - t) * 0.9 * pen.start(t));
  }
}

// The outline that grows round a stage's pill as the flow reaches it.
function drawPillFlash(pen, e, t, level) {
  const { c, scale } = pen;
  const size = pen.figure.pillSizes[e.pill];
  const grow = (2 + 16 * (1 - Math.pow(1 - t, 3))) * scale;
  const w = size.w + 2 * grow; const h = size.h + 2 * grow;
  c.globalAlpha = 0.75 * (1 - t) * pen.start(t);
  c.strokeStyle = pen.palette.stroke[level];
  c.beginPath();
  if (c.roundRect) c.roundRect(e.x - w / 2, CENTRE_Y - h / 2, w, h, h / 2); else c.rect(e.x - w / 2, CENTRE_Y - h / 2, w, h);
  c.stroke();
}

// How strong an event is `dt` milliseconds after it happens: it builds up before, then dies away over its time.
function eventStrength(pen, e, dt) {
  const { eventLead } = pen.palette.strength;
  return dt < 0 ? smooth((dt + eventLead) / eventLead) : Math.pow(1 - dt / e.w, 1.5);
}

// A Milestone's seal glows as brightly as the strongest event at it.
function noteGlow(pen, e, v) {
  if (e.milestone && v > pen.glow[e.milestone]) pen.glow[e.milestone] = v;
}

const sparksOn = (pen, e) => e.sparks && pen.palette.strength.sparks;

// What an event throws out once it has happened: a ring, sparks, the outline of a pill.
function drawBursts(pen, e, dt, level) {
  if (e.ring && dt < RING_TIME) drawRing(pen, e, dt / RING_TIME, level);
  if (sparksOn(pen, e) && dt < RING_TIME) drawSparks(pen, e, dt / RING_TIME, level);
  if (e.pill && dt < PILL_TIME) drawPillFlash(pen, e, dt / PILL_TIME, level);
}

function drawEvent(pen, e, dt) {
  const v = eventStrength(pen, e, dt);
  const level = Math.round(levelAt(e.x));
  noteGlow(pen, e, v);
  if (e.glow) drawHalo(pen, e, v, level);
  if (dt >= 0) drawBursts(pen, e, dt, level);
}

function drawEvents(pen, T) {
  const { eventLead } = pen.palette.strength;
  pen.c.lineWidth = 2 * pen.scale;
  for (const e of pen.events) {
    const dt = T - e.t;
    if (dt < -eventLead || dt > e.w) continue;
    drawEvent(pen, e, dt);
  }
}

function drawCloud(pen, cloud, look) {
  const { scale } = pen;
  for (const p of cloud.particles) {
    const a = p.alpha;
    if (a < 0.004) continue;
    const level = Math.round(levelAt(p.x));
    const r = (9.6 + 3.6 * p.size) * scale * (1 + 0.12 * Math.sin(look.clock / CLOCK_PULSE.cloud + p.phase));
    dot(pen, level, spotAt(p.x, p.y, r), a);
    p.trail.forEach(([x, y], i) => {
      const m = i + 1;
      dot(pen, level, spotAt(x, y, r * (1 - 0.2 * m)), (a * (look.animating ? 0.32 : 0.5)) / m);
    });
  }
}

function drawRoute(pen, route) {
  const r = 11.2 * pen.scale;
  for (const p of route.particles) {
    const a = p.alpha;
    dot(pen, ROUTE_LEVEL, spotAt(p.x, p.y, r), a);
    p.trail.forEach(([x, y], i) => dot(pen, ROUTE_LEVEL, spotAt(x, y, r * (1 - 0.17 * (i + 1))), (a * 0.55) / (i + 1)));
  }
}

function drawToken(pen, token, look) {
  const r = (14 + 2.5 * Math.sin(look.clock / CLOCK_PULSE.token)) * pen.scale * (0.5 + 0.5 * token.strength);
  dot(pen, Math.round(levelAt(token.x)), spotAt(token.x, token.y, r), token.strength);
  if (look.animating) return;
  token.trail.forEach(([x, y], j) => dot(pen, 0, spotAt(x, y, r * (1 - j / 8) * 0.8), token.strength * 0.55 * (1 - j / token.trail.length)));
}

function drawEther(pen, look) {
  pen.figure.ether.forEach((m) => {
    const p = (m.start + look.clock * m.speed) % 1;
    lanePoint(look.lens, m, p, point);
    dot(pen, Math.round(levelAt(point[0])), spotAt(point[0], point[1], 4.4 * pen.scale), 0.34 * Math.sin(3.1416 * p));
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

// The faint drifting motes show only while the drawing moves, and only when the strength asks for them.
const driftShows = (pen, look) => look.animating && !look.reduced && pen.palette.strength.drift;

function drawLights(pen, frame, look) {
  if (driftShows(pen, look)) drawEther(pen, look);
  drawEvents(pen, frame.T);
  if (frame.cloud) drawCloud(pen, frame.cloud, look);
  if (frame.route) drawRoute(pen, frame.route);
  if (frame.token) drawToken(pen, frame.token, look);
}

// What the drawing functions share: the figure and its canvas context, the events of the timeline, the palette of the
// frame, the scale of the drawing, the glow each Milestone has been given in the frame, and how gently an event starts.
function createPen(figure, drawing, events) {
  const pen = { figure, c: figure.context, events, palette: null, scale: drawing.scale, glow: { ko: 0, op: 0, so: 0, re: 0 }, start: null };
  // a ring, spark or pill starts gently when the strength asks for it (lead 0 starts at once)
  pen.start = (t) => { const { lead, ring } = pen.palette.strength; return (lead ? smooth(t / lead) : 1) * ring; };
  return pen;
}

// `content` is what the figure draws: its stages, the faint motes and the events of the timeline.
export function createPainter(figure, drawing, content) {
  const { stages, ether, events } = content;
  figure.context = figure.canvas.getContext('2d');
  figure.scale = drawing.scale;
  figure.ether = ether.slice(0, drawing.ether);
  figure.sealGlow = { ko: -1, op: -1, so: -1, re: -1 };
  figure.pillSizes = Object.fromEntries(stages.map((s) => [s.key, { w: pillWidth(s), h: pillHeight(s) }]));
  figure.pixels = 0;
  const pen = createPen(figure, drawing, events);

  // frame: the scene at one time. look: { animating, clock, fade, reduced, palette, lens }, lens being the shape of the diamond.
  return function paint(frame, look) {
    if (!figure.pixels && !sizeCanvas(figure)) return;
    pen.palette = look.palette;
    fadeOrClear(pen.c, figure, look);
    pen.c.globalCompositeOperation = look.palette.strength.blend;
    MILESTONE_ORDER.forEach((k) => { pen.glow[k] = 0; });
    drawLights(pen, frame, look);
    pen.c.globalAlpha = 1; pen.c.globalCompositeOperation = 'source-over';
    flareSeals(figure, pen.glow, look.palette.strength.seal);
  };
}
