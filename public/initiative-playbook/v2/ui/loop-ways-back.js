// UI: the ways back of the Loop figure. Pure functions and named constants, no browser names.
// A way back is a path for the lights that go back to an earlier stage. Each is built here from the outline of the loop
// (loop-geometry.js) and, for a way back inside a phase, from the dotted tracks (loop-tracks.js).
import {
  CENTRE_Y, LOOP_LENS, STAGE_X, curvePoint, diamondStartX, fractionAtX, lanePoint, pointAlong,
} from './loop-geometry.js';
import { TRACK_SHARES, trackHeight } from './loop-tracks.js';

// One track, written over and over, so that the points of a drawing need no new object each.
const scratch = { diamond: 0, lane: 0 };
function trackOf(diamond, lane) { scratch.diamond = diamond; scratch.lane = lane; return scratch; }

/* ---------- backward routes ---------- */
// A way back runs the way the arrows on the outline point (backwards), then curves into a stage pill. It arrives at `angle`
// degrees (level into Idea). There are two kinds. Back to an earlier phase it follows the outline of the loop, and passing a
// Milestone it goes straight through the crossing: over in one diamond, under in the next. Back between two stages of one phase
// it follows the innermost dotted track of that phase's diamond (`inside` is the diamond), and the outline is not touched.
const CURVE_REACH = 0.42;
const POUR_SAMPLES = 40;

const radians = (degrees) => (degrees * Math.PI) / 180;
// Every second leg is on the other side of the middle line, so the path crosses at the Milestone instead of bouncing off it.
const sideOf = (legIndex, u) => (legIndex % 2 ? -u : u);

// The curve into the stage: from the end of the last leg, along the track, to the stage's own point.
// A ride is `{ route, lane }`: a way back, and the lane (-1 to 1) a light travels it in.
function curveInto(ride, f, out) {
  const { route } = ride;
  const u = ride.lane;
  const { last, targetX, angle } = route;
  const lane = sideOf(route.legs.length - 1, u);
  const here = [0, 0]; const before = [0, 0];
  lanePoint(trackOf(last.diamond, lane), last.b, here);
  lanePoint(trackOf(last.diamond, lane), last.b + 0.02, before);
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
    const length = Math.abs(l.b - l.a) * LOOP_LENS.length;
    const part = { ...l, length, from: c, to: c + length };
    c += length;
    return part;
  });
  const route = { legs: parts, length: c, last: parts[parts.length - 1], targetX, angle, pourLength: 0, inside: null };
  const p = [0, 0]; const q = [0, 0];
  const ride = { route, lane: 1 };
  curveInto(ride, 0, q);
  for (let n = 1; n <= POUR_SAMPLES; n += 1) {
    curveInto(ride, n / POUR_SAMPLES, p);
    route.pourLength += Math.hypot(p[0] - q[0], p[1] - q[1]);
    q[0] = p[0]; q[1] = p[1];
  }
  return Object.freeze(route);
}

const FRACTION_AT_45 = fractionAtX(45);
const FRACTION_AT_195 = fractionAtX(195);

const INTO_STAGE = 45;
const INTO_IDEA = 0;
const IDEA_ARRIVAL = 100;

// Back inside a phase: along the innermost dotted track of the diamond, from the stage a light leaves to the stage before it, then
// into that stage's pill. The light sets off INNER_START units inside the pill it leaves, and turns off the track INNER_END units
// before the middle of the pill it reaches. The height is read from the track itself (loop-tracks.js); `diamond` says which.
const INNER_START = 22;
const INNER_END = 18;
const INNER_SHARE = TRACK_SHARES[0];

export function buildInnerRoute(diamond, fromX, targetX, angle) {
  const points = [];
  for (let x = fromX + INNER_START; x >= targetX + INNER_END; x -= 1) {
    points.push([x, CENTRE_Y + trackHeight(INNER_SHARE, x - diamondStartX(diamond))]);
  }
  const here = points[points.length - 1]; const before = points[points.length - 2];
  const n = Math.hypot(here[0] - before[0], here[1] - before[1]);
  const reach = CURVE_REACH * Math.hypot(here[0] - targetX, here[1] - CENTRE_Y);
  const curve = [
    here, [here[0] + ((here[0] - before[0]) / n) * reach, here[1] + ((here[1] - before[1]) / n) * reach],
    [targetX + Math.cos(radians(angle)) * reach, CENTRE_Y + Math.sin(radians(angle)) * reach], [targetX, CENTRE_Y],
  ];
  const track = points.length;
  for (let k = 1; k <= POUR_SAMPLES; k += 1) points.push(curvePoint(curve, k / POUR_SAMPLES));
  const distance = [0];
  for (let k = 1; k < points.length; k += 1) distance.push(distance[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
  const whole = distance[distance.length - 1];
  return Object.freeze({
    legs: [], samples: { points, distance, length: whole }, length: distance[track - 1], pourLength: whole - distance[track - 1],
    targetX, angle, inside: diamond,
  });
}

export const ROUTES = [
  buildInnerRoute(0, STAGE_X.pf, STAGE_X.pd, INTO_STAGE),
  buildRoute([{ diamond: 1, a: 1, b: 0 }], STAGE_X.pf, INTO_STAGE),
  buildRoute([{ diamond: 2, a: 1, b: 0 }, { diamond: 1, a: 1, b: FRACTION_AT_195 }], STAGE_X.sd, INTO_STAGE),
  buildRoute([{ diamond: 2, a: 1, b: 0 }, { diamond: 1, a: 1, b: 0 }, { diamond: 0, a: 1, b: FRACTION_AT_45 }], IDEA_ARRIVAL, INTO_IDEA),
];

// The point d units along a ride: along the legs of the way back, then on the curve into the stage.
// A way back inside a phase is a row of points instead: the same points for every lane, scaled from the middle line.
export function routePoint(ride, d, out) {
  const { route } = ride;
  if (route.samples) {
    pointAlong(route.samples, d / route.samples.length, out);
    out[1] = CENTRE_Y + ride.lane * (out[1] - CENTRE_Y);
    return;
  }
  if (d <= route.length) legPoint(ride, d, out);
  else curveInto(ride, Math.min(1, (d - route.length) / route.pourLength), out);
}

function legPoint(ride, d, out) {
  const { legs } = ride.route;
  let li = 0;
  while (li < legs.length - 1 && d > legs[li].to) li += 1;
  const l = legs[li];
  const s = l.a + (l.b - l.a) * Math.min(1, Math.max(0, (d - l.from) / (l.length || 1)));
  lanePoint(trackOf(l.diamond, sideOf(li, ride.lane)), s, out);
}
