// UI: the diamond inside the loop. Each diamond has three tracks over its middle line and three under it, straight-edged,
// and going forward every light follows one of them. The tracks are fixed and sit inside the loop's outline. Pure functions, no browser names.
import { HALF_SPAN, LOOP_LENS, edgePoints } from './loop-geometry.js';

// The widest track peaks at TRACK_PEAK drawing units over (or under) the middle line, the others at these shares of it.
export const TRACK_PEAK = 92;
export const TRACK_SHARES = Object.freeze([0.44, 0.72, 1]);

// The table the tracks are drawn from: straight edges, the points just rounded by `corner` (0 keeps them sharp), and a peak of
// TRACK_PEAK. It has the loop's own steps along the edge, so a track and the outline have the same length and a step takes the same time.
// The edges are first worked out to a peak of STRAIGHT_PEAK and then scaled to TRACK_PEAK: the arithmetic the tracks were first
// made with, kept so that every track has the same points to the last digit.
const STRAIGHT_PEAK = 112;
const TRACK_CORNER = 0.03;

function straightTable(corner) {
  const sharp = Math.hypot(1, corner) - corner;
  const edge = (x) => STRAIGHT_PEAK * (1 - (Math.hypot(Math.abs(x - HALF_SPAN) / HALF_SPAN, corner) - corner) / sharp);
  const hs = LOOP_LENS.xs.map((x) => (edge(x) * TRACK_PEAK) / STRAIGHT_PEAK);
  return Object.freeze({ K: LOOP_LENS.K, xs: LOOP_LENS.xs, hs: Object.freeze(hs), length: LOOP_LENS.length });
}

export const TRACK_LENS = straightTable(TRACK_CORNER);

// The height over (or under) the middle line of the track with this share of the widest, at x units from the start of its diamond:
// the table that draws the track, read between its points.
export function trackHeight(share, x) {
  const { xs, hs, K } = TRACK_LENS;
  let k = 0;
  while (k < K - 1 && xs[k + 1] < x) k += 1;
  return share * (hs[k] + (hs[k + 1] - hs[k]) * ((x - xs[k]) / (xs[k + 1] - xs[k] || 1)));
}

const DIAMONDS = [0, 1, 2];
const SIDES = [-1, 1]; // over, then under

// Every track: its diamond, its share of the widest, the side of the middle line, and its points.
export const trackLines = () => DIAMONDS.flatMap((diamond) => TRACK_SHARES.flatMap((share) => SIDES.map((side) => (
  { diamond, share, side, points: edgePoints(TRACK_LENS, { diamond, lane: side * share }) }
))));

/* ---------- which track each light follows ---------- */

// The first lights of a pass take the six tracks. A light after the sixth takes a track again and starts later, one round later
// for each six, so that no two lights share a track and a start. A pass of more than six lights starts all its lights within
// LAST_START of the diamond's arc (a diamond holds at most 20 lights, the file's own limit, which makes ROUNDS of six): the
// rounds are STEP apart, and the delay that a kind of light has of its own is squeezed into START_ROOM, so that two lights on
// one track always start at least STEP - START_ROOM apart.
const LAST_START = 0.4;
const ROUNDS = 4;
const START_ROOM = 0.04;
const STEP = (LAST_START - START_ROOM) / (ROUNDS - 1);
const LIGHTS_PER_ROUND = 6;
// A later light keeps its distance behind the one ahead until HOLD of the arc, and closes up on it only in the last part.
const HOLD = 0.9;

// Where a light that starts `late` of the arc after the diamond opened is when the pass is `along` the arc: it stays `late`
// behind until HOLD, then closes up, and the two reach the end together.
export const heldBack = (along, late) => along - late * Math.min(1, (1 - along) / (1 - HOLD));

// Which track light j follows (a signed share of the widest, over or under the middle line) and how long it waits there.
// The chosen lights (`cloud.kept`) take the tracks from the inside out, the others from the outside in. `stagger` is the most
// that the kind of light already delays a start.
export function placeOnTracks(cloud, turn, stagger = 0) {
  const [narrow, middle, wide] = TRACK_SHARES;
  const side = turn % 2 ? -1 : 1; // each pass starts on the other side of the middle line
  const inside = [-narrow, narrow, -middle, middle, -wide, wide].map((t) => t * side);
  const outside = [-wide, wide, middle, -middle, narrow, -narrow].map((t) => t * side);
  const taken = new Set();
  let round = 0;
  cloud.track = cloud.lane.map(() => 0);
  cloud.wait = cloud.lane.map(() => 0);
  [true, false].forEach((kept) => cloud.kept.forEach((chosen, j) => {
    if (chosen !== kept) return;
    const order = kept ? inside : outside;
    let track = order.find((t) => !taken.has(t));
    if (track === undefined) { round += 1; taken.clear(); [track] = order; }
    taken.add(track);
    cloud.track[j] = track;
    cloud.wait[j] = round * STEP;
  }));
  cloud.held = cloud.count > LIGHTS_PER_ROUND;
  if (cloud.held && stagger) cloud.offset = cloud.offset.map((o) => (o * START_ROOM) / stagger);
  paceTogether(cloud);
}

// Lights on one track keep their order: each takes the pace of the first light on its track (the one that starts earliest), so
// that a light that starts later never catches up with the one ahead and sits on it.
function paceTogether(cloud) {
  const first = new Map();
  const start = (j) => cloud.offset[j] + cloud.wait[j];
  cloud.track.forEach((t, j) => { if (!first.has(t) || start(j) < start(first.get(t))) first.set(t, j); });
  cloud.skew = cloud.skew.map((own, j) => cloud.skew[first.get(cloud.track[j])]);
}
