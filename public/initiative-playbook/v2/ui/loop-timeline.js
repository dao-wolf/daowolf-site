// UI: the one timeline for the whole Loop. Pure functions, no browser names.
// A segment is a stretch of motion at a constant speed with soft ends, or a dwell.
// The picture at any time is worked out from the timeline alone, so playing, stepping
// and still frames always agree.
import {
  CENTRE_Y, DIAMOND_TIME_LENGTH, IDEA_LEAD_IN_SAMPLES, IDEA_POINT, MILESTONE_ORDER, MILESTONE_X, ROUTE_TIMED_LENGTHS, STAGE_X, TIMED_SHARES,
  diamondStartX, timedShareAtX,
} from './loop-geometry.js';
import { ROUTES } from './loop-ways-back.js';

// Speeds are drawing units a millisecond. Passes after the first go a little faster.
// `ramp` multiplies how softly a move starts and stops (1 leaves it as it is).
export const SPEEDS = { flow: 0.12, back: 0.2, repeatFactor: 1.3, ramp: 1 };
// After the lights leave a way back, the last one needs a little more time to pour into the stage.
const ROUTE_GAP = 40;
const ROUTE_TAIL = 10;

// The diamond each kind of Item is drawn in.
const DIAMOND_OF = { problem: 0, 'solution option': 1, 'delivery slice': 2 };
export const diamondOf = (items) => DIAMOND_OF[items];

/* ---------- segments ---------- */

function shapeMotion(s) {
  s.rampIn = Math.min(s.rampIn || 0, s.length / 2);
  s.rampOut = Math.min(s.rampOut || 0, s.length / 2);
  s.timeIn = (2 * s.rampIn) / s.speed;
  s.timeCruise = (s.length - s.rampIn - s.rampOut) / s.speed;
  s.timeOut = (2 * s.rampOut) / s.speed;
  s.moving = s.timeIn + s.timeCruise + s.timeOut;
  s.duration = s.moving + (s.hold || 0);
}

// Distance travelled t ms into a moving segment, and the time to travel distance d.
export function travelled(s, t) {
  if (t <= 0) return 0;
  if (t >= s.moving) return s.length;
  if (t < s.timeIn) { const u = t / s.timeIn; return s.rampIn * u * u; }
  const afterIn = t - s.timeIn;
  if (afterIn < s.timeCruise) return s.rampIn + s.speed * afterIn;
  const u = (afterIn - s.timeCruise) / s.timeOut;
  return s.length - s.rampOut + s.rampOut * (2 * u - u * u);
}

export function timeToTravel(s, d) {
  if (d <= s.rampIn) return s.rampIn ? s.timeIn * Math.sqrt(d / s.rampIn) : 0;
  if (d <= s.length - s.rampOut) return s.timeIn + (d - s.rampIn) / s.speed;
  const u = 1 - Math.sqrt(Math.max(0, 1 - (d - (s.length - s.rampOut)) / s.rampOut));
  return s.timeIn + s.timeCruise + u * s.timeOut;
}

/* ---------- building the timeline ---------- */

function createBuilder(speeds) {
  const segments = []; const events = [];
  let end = 0;
  const add = (s) => {
    s.t0 = end;
    s.speed = s.speed || speeds.flow;
    if (s.length !== undefined) shapeMotion(s);
    end += s.duration;
    s.t1 = end;
    segments.push(s);
    return s;
  };
  const at = (t, x, extra) => events.push({ t, x, y: CENTRE_Y, ...extra });

  const dwell = (milestone, duration, sparks) => {
    const s = add({ kind: 'dw', milestone, duration });
    at(s.t0, MILESTONE_X[milestone], { w: duration + 500, milestone, glow: 0.55, ring: 1, sparks: sparks ? 1 : 0 });
    return s;
  };
  const cloud = (pass, { from, to }, extra, items) => addCloud(add, speeds, { pass, from, to, extra, items });
  const route = (index, stageKey, carried) => addRoute(add, at, speeds, { index, stageKey, carried });
  const reach = (s, key) => reachStage(at, s, key);
  return { segments, events, add, at, dwell, cloud, route, reach, total: () => end };
}

// A cloud of Items flowing along one diamond, from one share of its arc to another.
function addCloud(add, speeds, { pass, from, to, extra, items }) {
  return add({
    kind: 'cl',
    pass,
    diamond: DIAMOND_OF[items],
    from,
    to,
    length: (to - from) * DIAMOND_TIME_LENGTH,
    rampIn: 30 * speeds.ramp,
    rampOut: 30 * speeds.ramp,
    ...extra,
  });
}

// The lights going back along one route: a ring at each Milestone it passes, and the stage's pill flashing where it arrives.
function addRoute(add, at, speeds, { index, stageKey, carried }) {
  const r = ROUTES[index];
  const extra = ROUTE_GAP * (carried - 1) + ROUTE_TAIL;
  const length = r.length + r.pourLength + extra;
  const ramps = 80 * speeds.ramp; // the time of a segment is its length and its two ramps over the speed
  const keep = (length + ramps) / (ROUTE_TIMED_LENGTHS[index] + extra + ramps); // a longer way goes faster, over the same time
  const s = add({ kind: 'rf', route: index, carried, length, rampIn: 50 * speeds.ramp, rampOut: 30 * speeds.ramp, speed: speeds.back * keep });
  r.legs.forEach((l) => {
    if (l.b !== 0) return;
    const milestone = MILESTONE_ORDER[l.diamond];
    at(s.t0 + timeToTravel(s, l.to), MILESTONE_X[milestone], { w: 900, milestone, glow: 0.38, ring: 0.8 });
  });
  const arrives = s.t0 + timeToTravel(s, Math.min(s.length, r.length + r.pourLength));
  at(arrives, stageKey === 'i' ? IDEA_POINT[0] : STAGE_X[stageKey], { w: 800, pill: stageKey });
  return s;
}

// The time a cloud pass reaches a stage (the stage's pill flashes there).
function reachStage(at, s, key) {
  const t = s.t0 + timeToTravel(s, (timedShareAtX(STAGE_X[key] - diamondStartX(s.diamond)) - s.from) * DIAMOND_TIME_LENGTH);
  at(t, STAGE_X[key], { w: 800, pill: key });
  return t;
}

// The whole choreography: which segment follows which, and when each Step starts.
function arrange(b, passes, speeds, carried) {
  const items = (i) => passes[i].items;
  const { first, second } = TIMED_SHARES;
  const repeat = { speed: speeds.flow * speeds.repeatFactor };

  const emerge = b.add({ kind: 'em', duration: 900 });
  b.at(emerge.t0 + 0.2 * emerge.duration, IDEA_POINT[0], { w: 1100, glow: 0.8, ring: 1, pill: 'i' });
  b.add({ kind: 'mv', path: IDEA_LEAD_IN_SAMPLES, length: IDEA_LEAD_IN_SAMPLES.length, rampIn: 20, rampOut: 20 });
  const kickOff = b.dwell('ko', 760, true);
  const a = b.cloud(0, { from: 0, to: second }, { hold: 600, fadeOut: 320 }, items(0));
  const back1 = b.route(0, 'pd', carried[0]);
  const c = b.cloud(1, { from: first, to: 1 }, { fadeIn: 420 }, items(1));
  const opportunity = b.dwell('op', 640);
  const d = b.cloud(2, { from: 0, to: 1 }, {}, items(2));
  const solution = b.dwell('so', 760);
  const back2 = b.route(1, 'pf', carried[1]);
  const c2 = b.cloud(3, { from: second, to: 1 }, { fadeIn: 420, ...repeat }, items(3));
  const opportunity2 = b.dwell('op', 520);
  const d2 = b.cloud(4, { from: 0, to: 1 }, repeat, items(4));
  const solution2 = b.dwell('so', 640);
  const e = b.cloud(5, { from: 0, to: 1 }, {}, items(5));
  const retro = b.dwell('re', 700);
  const back3 = b.route(2, 'sd', carried[2]);
  const d3 = b.cloud(6, { from: first, to: 1 }, { fadeIn: 420, ...repeat }, items(6));
  const solution3 = b.dwell('so', 520);
  const e2 = b.cloud(7, { from: 0, to: 1 }, repeat, items(7));
  const retro2 = b.dwell('re', 560);
  const back4 = b.route(3, 'i', carried[3]);
  const finish = b.add({ kind: 'fin', duration: 1300 });
  b.at(finish.t0, IDEA_POINT[0], { w: 1300, glow: 0.9, ring: 1, sparks: 1 });
  return { emerge, kickOff, a, back1, c, opportunity, d, solution, back2, c2, opportunity2, d2, solution2, e, retro, back3, d3, solution3, e2, retro2, back4 };
}

// A route's Step starts a little after the stream leaves; its still frame shows the stream part way along.
const along = (s, f) => s.t0 + timeToTravel(s, f * (ROUTES[s.route].length + ROUTES[s.route].pourLength));

function markSteps(b, s) {
  const starts = []; const stills = [];
  const step = (start, still) => { starts.push(start); stills.push(still === undefined ? start : still); };
  const dwellStep = (d) => step(d.t0, d.t0 + 250);
  step(0, s.emerge.t1); step(s.kickOff.t0, s.kickOff.t0 + 300);
  step(b.reach(s.a, 'pd'));
  const leaveA = s.a.t0 + s.a.moving;
  b.at(leaveA, STAGE_X.pf, { w: 800, pill: 'pf' });
  step(leaveA);
  step(along(s.back1, 0.12), along(s.back1, 0.3)); step(b.reach(s.c, 'pf')); dwellStep(s.opportunity);
  step(b.reach(s.d, 'sd')); step(b.reach(s.d, 'sf')); dwellStep(s.solution);
  step(along(s.back2, 0.12), along(s.back2, 0.55)); dwellStep(s.opportunity2);
  step(b.reach(s.d2, 'sd')); step(b.reach(s.d2, 'sf')); dwellStep(s.solution2);
  step(b.reach(s.e, 'dl')); step(b.reach(s.e, 'me')); dwellStep(s.retro);
  step(along(s.back3, 0.12), along(s.back3, 0.7)); step(b.reach(s.d3, 'sf')); dwellStep(s.solution3);
  step(b.reach(s.e2, 'dl')); step(b.reach(s.e2, 'me')); dwellStep(s.retro2);
  step(along(s.back4, 0.1), along(s.back4, 0.55));
  return { starts, stills };
}

function checkShape(passes, carried) {
  if (passes.length !== 8) throw new Error('the loop choreography needs exactly eight passes');
  if (carried.length !== ROUTES.length) throw new Error('the loop choreography needs one Carried count for each way back');
}

// The last Step that starts at or before time t (the first Step when t is before them all).
function stepIndexAt(starts, t) {
  let k = starts.length - 1;
  while (k > 0 && starts[k] > t) k -= 1;
  return k;
}

// The segment that holds time t (the last segment when t is past them all).
function segmentIndexAt(segments, t) {
  let i = 0;
  while (i < segments.length - 1 && t >= segments[i].t1) i += 1;
  return i;
}

// `carried` is how many Items each way back carries (the domain's carriedItems), one for each Back or Iterate Move.
export function buildTimeline(passes, speeds, carried) {
  checkShape(passes, carried);
  const builder = createBuilder(speeds);
  const named = arrange(builder, passes, speeds, carried);
  const { starts, stills } = markSteps(builder, named);
  return {
    total: builder.total(), segments: builder.segments, events: builder.events,
    stepCount: starts.length, stepStart: starts, stepStill: stills,
    stepAt: (t) => stepIndexAt(starts, t),
    segmentAt: (t) => segmentIndexAt(builder.segments, t),
  };
}
