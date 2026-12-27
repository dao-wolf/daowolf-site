// UI: the geometry of the Loop figure. Pure functions and named constants, no browser names.
// Every number that places something inside the drawing is a named constant here.
// The figure is 1000 drawing units wide. Three diamonds sit between four Milestones.

export const FIGURE_WIDTH = 1000;
export const WIDE_HEIGHT = 430;
export const PHONE_TOP = 88;
export const PHONE_HEIGHT = 330;
export const PHONE_SIDE = 56;

export const CENTRE_Y = 235;
const ARC_RISE = 146;
const ARC_REACH = 50;
// Both inner points of an arc are ARC_RISE high, so the middle of the arc, its highest place, is three quarters of that.
export const LOOP_PEAK = ARC_RISE * 0.75;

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

// Points as the text of a path, one decimal each, joined by lines (the first is the one the path moves to).
export const polyline = (points) => points.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L');

// SVG path data for a chain of cubic curves.
export const pathData = (curves) => `M${round1(curves[0][0])}${curves.map((c) => ` C${round1(c[1])} ${round1(c[2])} ${round1(c[3])}`).join('')}`;

export const IDEA_LEAD_IN_SAMPLES = sampleCurves([IDEA_LEAD_IN]);

/* ---------- the diamond lens table ---------- */

// Half-height of a diamond against distance along its outer arc, resampled to equal steps. This is the loop, the one shape of the
// drawing. It is never changed.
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
  return Object.freeze({ K, xs: Object.freeze(xs), hs: Object.freeze(hs), length });
}

export const LOOP_LENS = LOOP;
export const DIAMOND_ARC_LENGTH = LOOP.length;
// How long a diamond takes is worked out from this length, not from the arc: it is the arc as it was when the loop was 104 units
// high, so that a taller loop does not change the time of any step. The lights go a little farther in the same time.
export const DIAMOND_TIME_LENGTH = 311.1023305278623;
// For the same reason the pills at 75 and at 175 units from the start of a diamond are reached, and the first passes stop, at the
// shares of the arc where those places were when the loop was 104 units high: the time they take is the same.
// The ways back too: each takes the time it took when the loop was 104 units high (the length of the path of each, with its pour),
// so that a light on a longer way goes a little faster over it and every Step still takes the time it did.
export const ROUTE_TIMED_LENGTHS = Object.freeze([135.333864, 398.534026, 540.846285, 996.985818]);
export const TIMED_SHARES = Object.freeze({ first: 0.3358074829554449, second: 0.6641925170445541 });
export const timedShareAtX = (x) => (x < HALF_SPAN ? TIMED_SHARES.first : TIMED_SHARES.second);

// Half the width of a diamond: the distance from its start to its middle.
export const HALF_SPAN = (DIAMOND_X[1] - DIAMOND_X[0]) / 2;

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
export function lanePoint(track, s, out) {
  lensAt(LOOP, s, out);
  out[0] += DIAMOND_X[track.diamond];
  out[1] = CENTRE_Y + track.lane * out[1];
}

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
