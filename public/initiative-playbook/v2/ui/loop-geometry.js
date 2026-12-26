// UI: the geometry of the Loop figure. Pure functions and named constants, no browser names.
// Every number that places something inside the drawing is a named constant here.
// The figure is 1000 drawing units wide. Three diamonds sit between four Milestones.

export const FIGURE_WIDTH = 1000;
export const WIDE_HEIGHT = 430;
export const PHONE_TOP = 88;
export const PHONE_HEIGHT = 330;

export const CENTRE_Y = 235;
const ARC_RISE = 104;
const ARC_REACH = 50;

export const MILESTONE_ORDER = ['ko', 'op', 'so', 're'];
export const MILESTONE_X = { ko: 175, op: 425, so: 675, re: 925 };
const DIAMOND_X = MILESTONE_ORDER.map((key) => MILESTONE_X[key]);
export const diamondStartX = (diamond) => DIAMOND_X[diamond];

export const IDEA_POINT = [85, 235];
export const STAGE_X = { i: 85, pd: 250, pf: 350, sd: 500, sf: 600, dl: 750, me: 850 };
export const HEADINGS = [
  { x: 85, from: 20, to: 160 }, { x: 300, from: 185, to: 415 }, { x: 550, from: 435, to: 665 },
  { x: 738, from: 685, to: 792 }, { x: 862, from: 808, to: 915 },
];
const IDEA_LEAD_IN = [[100, CENTRE_Y], [125, CENTRE_Y], [150, CENTRE_Y], [DIAMOND_X[0], CENTRE_Y]];

// Stage pills: a stage label of two lines is a taller, wider pill.
export const pillWidth = (stage) => (stage.key === 'i' ? 104 : stage.label.length > 1 ? 96 : 90);
export const pillHeight = (stage) => (stage.label.length > 1 ? 46 : 32);

/* ---------- curves ---------- */

export const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

// Split a cubic curve at t into two cubic curves.
export function splitCurve(c, t) {
  const a = lerp(c[0], c[1], t); const b = lerp(c[1], c[2], t); const d = lerp(c[2], c[3], t);
  const e = lerp(a, b, t); const f = lerp(b, d, t); const m = lerp(e, f, t);
  return [[c[0], a, e, m], [m, f, d, c[3]]];
}

export function curvePoint(c, t) {
  const u = 1 - t;
  const a = u * u * u; const b = 3 * u * u * t; const d = 3 * u * t * t; const e = t * t * t;
  return [a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1]];
}

// The outer arc of one diamond: over it (down = false) or under it (down = true).
export function arcCurve(diamond, down) {
  const a = DIAMOND_X[diamond]; const b = DIAMOND_X[diamond + 1];
  const y = CENTRE_Y + (down ? ARC_RISE : -ARC_RISE);
  return [[a, CENTRE_Y], [a + ARC_REACH, y], [b - ARC_REACH, y], [b, CENTRE_Y]];
}

const SAMPLES_PER_CURVE = 40;

// A curve (or a chain of curves) as points with the distance along it.
export function sampleCurves(curves) {
  const points = [];
  curves.forEach((c, j) => {
    for (let n = j ? 1 : 0; n <= SAMPLES_PER_CURVE; n += 1) points.push(curvePoint(c, n / SAMPLES_PER_CURVE));
  });
  const distance = [0];
  for (let n = 1; n < points.length; n += 1) {
    distance.push(distance[n - 1] + Math.hypot(points[n][0] - points[n - 1][0], points[n][1] - points[n - 1][1]));
  }
  return { points, distance, length: distance[distance.length - 1] };
}

// The point a fraction p of the way along sampled curves, written into out.
export function pointAlong(samples, p, out) {
  const d = Math.max(0, Math.min(1, p)) * samples.length;
  const L = samples.distance;
  let lo = 1; let hi = L.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (L[mid] < d) lo = mid + 1; else hi = mid; }
  const f = Math.min(1, Math.max(0, (d - L[lo - 1]) / ((L[lo] - L[lo - 1]) || 1)));
  const a = samples.points[lo - 1]; const b = samples.points[lo];
  out[0] = a[0] + (b[0] - a[0]) * f;
  out[1] = a[1] + (b[1] - a[1]) * f;
}

const round1 = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;

// SVG path data for a chain of cubic curves.
export const pathData = (curves) => `M${round1(curves[0][0])}${curves.map((c) => ` C${round1(c[1])} ${round1(c[2])} ${round1(c[3])}`).join('')}`;

export const IDEA_LEAD_IN_SAMPLES = sampleCurves([IDEA_LEAD_IN]);

/* ---------- the diamond lens table ---------- */

// Half-height of a diamond against distance along its outer arc, resampled to equal steps. This is the loop (shape 1).
// It is never changed: another shape is another table, made by createLens.
const LOOP = makeLoop(240, 120);

// The outer arc cut into n steps: the points, and the distance along the arc to each of them.
function sampleArc(curve, n) {
  const points = []; const distance = [0];
  for (let k = 0; k <= n; k += 1) {
    points.push(curvePoint(curve, k / n));
    if (k) distance.push(distance[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
  }
  return { points, distance };
}

// The table of the loop: K + 1 equal steps along the arc of the first diamond, cut from `n` samples.
function makeLoop(n, K) {
  const { points, distance } = sampleArc(arcCurve(0, false), n);
  const xs = []; const hs = []; const length = distance[n];
  let j = 1;
  for (let k = 0; k <= K; k += 1) {
    const d = (length * k) / K;
    while (j < n && distance[j] < d) j += 1;
    const f = (d - distance[j - 1]) / ((distance[j] - distance[j - 1]) || 1);
    xs.push(points[j - 1][0] + (points[j][0] - points[j - 1][0]) * f - DIAMOND_X[0]);
    hs.push(CENTRE_Y - (points[j - 1][1] + (points[j][1] - points[j - 1][1]) * f));
  }
  return Object.freeze({ K, xs: Object.freeze(xs), hs: Object.freeze(hs), length, shape: 1 });
}

export const LOOP_LENS = LOOP;
export const DIAMOND_ARC_LENGTH = LOOP.length;

// The shape of a diamond: 1 is the loop, 0 is straight edges up to a peak of DIAMOND_PEAK, a value between is a blend.
// `corner` rounds the points of the diamond a little (0 keeps them sharp). Only the half-heights change, so every
// shape has the same length along its edge, and a step is the same moment in all of them.
export const DIAMOND_PEAK = 112;
const HALF_SPAN = (DIAMOND_X[1] - DIAMOND_X[0]) / 2;

export function createLens(shape = 1, corner = 0) {
  if (shape >= 1) return LOOP;
  const blend = Math.max(0, shape);
  const sharp = Math.hypot(1, corner) - corner;
  const flat = (x) => DIAMOND_PEAK * (1 - (Math.hypot(Math.abs(x - HALF_SPAN) / HALF_SPAN, corner) - corner) / sharp);
  const hs = LOOP.hs.map((h, i) => { const straight = flat(LOOP.xs[i]); return straight + (h - straight) * blend; });
  return Object.freeze({ K: LOOP.K, xs: LOOP.xs, hs: Object.freeze(hs), length: LOOP.length, shape: blend });
}

// The points of one edge of a diamond between two places in the table (`span` is { from, to }; the whole edge when left out).
// A track is `{ diamond, lane }`: the diamond, and the lane in it (-1 over, 1 under, 0 the middle).
export const edgePoints = (lens, track, span = { from: 0, to: lens.K }) => lens.xs.slice(span.from, span.to + 1)
  .map((x, i) => [DIAMOND_X[track.diamond] + x, CENTRE_Y + track.lane * lens.hs[span.from + i]]);

// How far along its outer arc a diamond is at x units from its start.
export function fractionAtX(x) {
  const { xs, K } = LOOP;
  let k = 0;
  while (k < K - 1 && xs[k + 1] < x) k += 1;
  return (k + (x - xs[k]) / ((xs[k + 1] - xs[k]) || 1)) / K;
}

// Where the diamond's outline is at fraction s of its outer arc: out = [distance from the diamond's start, half-height].
export function lensAt(lens, s, out) {
  const c = s < 0 ? 0 : s > 1 ? 1 : s;
  const fi = c * lens.K;
  const i = fi >= lens.K ? lens.K - 1 : fi | 0;
  const r = fi - i;
  out[0] = lens.xs[i] + (lens.xs[i + 1] - lens.xs[i]) * r;
  out[1] = lens.hs[i] + (lens.hs[i + 1] - lens.hs[i]) * r;
}

// A point of a track at fraction s of the diamond's outer arc.
export function lanePoint(lens, track, s, out) {
  lensAt(lens, s, out);
  out[0] += DIAMOND_X[track.diamond];
  out[1] = CENTRE_Y + track.lane * out[1];
}

// One track, written over and over, so that the points of a drawing need no new object each.
const scratch = { diamond: 0, lane: 0 };
function trackOf(diamond, lane) { scratch.diamond = diamond; scratch.lane = lane; return scratch; }

/* ---------- smoothing and colour level ---------- */

export const smooth = (x) => { const c = x < 0 ? 0 : x > 1 ? 1 : x; return c * c * (3 - 2 * c); };

export const LEVEL_MAX = 16;
const BLEND = 70;

// Colour level along the flow: 0 gold in Problem, 8 blue in Solution, 16 green in Delivery and Measure, blended round each Milestone.
export function levelAt(x) {
  const op = MILESTONE_X.op; const so = MILESTONE_X.so;
  if (x < op - BLEND) return 0;
  if (x < op + BLEND) return 8 * smooth((x - op + BLEND) / (2 * BLEND));
  if (x < so - BLEND) return 8;
  if (x < so + BLEND) return 8 + 8 * smooth((x - so + BLEND) / (2 * BLEND));
  return LEVEL_MAX;
}

/* ---------- backward routes ---------- */

// A way back runs against the chevrons along the existing tracks of each diamond, then curves into a stage pill.
// It leaves the track before the stage and arrives at `angle` degrees (level into Idea). Passing a Milestone it goes
// straight through the crossing: over in one diamond, under in the next.
const CURVE_REACH = 0.42;
const POUR_SAMPLES = 40;

const radians = (degrees) => (degrees * Math.PI) / 180;
// Every second leg is on the other side of the middle line, so the path crosses at the Milestone instead of bouncing off it.
const sideOf = (legIndex, u) => (legIndex % 2 ? -u : u);

// The curve into the stage: from the end of the last leg, along the track, to the stage's own point.
// A ride is `{ route, lane }`: a way back, and the lane (-1 to 1) a light travels it in.
function curveInto(lens, ride, f, out) {
  const { route } = ride;
  const u = ride.lane;
  const { last, targetX, angle } = route;
  const lane = sideOf(route.legs.length - 1, u);
  const here = [0, 0]; const before = [0, 0];
  lanePoint(lens, trackOf(last.diamond, lane), last.b, here);
  lanePoint(lens, trackOf(last.diamond, lane), last.b + 0.02, before);
  const dx = here[0] - before[0]; const dy = here[1] - before[1]; const n = Math.hypot(dx, dy) || 1;
  const reach = CURVE_REACH * Math.hypot(here[0] - targetX, here[1] - CENTRE_Y);
  const side = Math.sign(Math.abs(here[1] - CENTRE_Y) > 1 ? here[1] - CENTRE_Y : dy);
  const p = curvePoint([
    here, [here[0] + (dx / n) * reach, here[1] + (dy / n) * reach],
    [targetX + Math.cos(radians(angle)) * reach, CENTRE_Y + side * Math.abs(u) * Math.sin(radians(angle)) * reach],
    [targetX, CENTRE_Y],
  ], f);
  out[0] = p[0]; out[1] = p[1];
}

function buildRoute(legs, targetX, angle) {
  let c = 0;
  const parts = legs.map((l) => {
    const length = Math.abs(l.b - l.a) * LOOP.length;
    const part = { ...l, length, from: c, to: c + length };
    c += length;
    return part;
  });
  const route = { legs: parts, length: c, last: parts[parts.length - 1], targetX, angle, pourLength: 0 };
  const p = [0, 0]; const q = [0, 0];
  const ride = { route, lane: 1 };
  curveInto(LOOP, ride, 0, q);
  for (let n = 1; n <= POUR_SAMPLES; n += 1) {
    curveInto(LOOP, ride, n / POUR_SAMPLES, p);
    route.pourLength += Math.hypot(p[0] - q[0], p[1] - q[1]);
    q[0] = p[0]; q[1] = p[1];
  }
  return Object.freeze(route);
}

const FRACTION_AT_45 = fractionAtX(45);
const FRACTION_AT_165 = fractionAtX(165);
const FRACTION_AT_175 = fractionAtX(175);
const FRACTION_AT_195 = fractionAtX(195);

const INTO_STAGE = 45;
const INTO_IDEA = 0;
const IDEA_ARRIVAL = 100;

export const ROUTES = [
  buildRoute([{ diamond: 0, a: FRACTION_AT_175, b: FRACTION_AT_165 }], STAGE_X.pd, INTO_STAGE),
  buildRoute([{ diamond: 1, a: 1, b: 0 }], STAGE_X.pf, INTO_STAGE),
  buildRoute([{ diamond: 2, a: 1, b: 0 }, { diamond: 1, a: 1, b: FRACTION_AT_195 }], STAGE_X.sd, INTO_STAGE),
  buildRoute([{ diamond: 2, a: 1, b: 0 }, { diamond: 1, a: 1, b: 0 }, { diamond: 0, a: 1, b: FRACTION_AT_45 }], IDEA_ARRIVAL, INTO_IDEA),
];

// The point d units along a ride: along the legs of the way back, then on the curve into the stage.
export function routePoint(lens, ride, d, out) {
  const { route } = ride;
  if (d <= route.length) legPoint(lens, ride, d, out);
  else curveInto(lens, ride, Math.min(1, (d - route.length) / route.pourLength), out);
}

function legPoint(lens, ride, d, out) {
  const { legs } = ride.route;
  let li = 0;
  while (li < legs.length - 1 && d > legs[li].to) li += 1;
  const l = legs[li];
  const s = l.a + (l.b - l.a) * Math.min(1, Math.max(0, (d - l.from) / (l.length || 1)));
  lanePoint(lens, trackOf(l.diamond, sideOf(li, ride.lane)), s, out);
}
