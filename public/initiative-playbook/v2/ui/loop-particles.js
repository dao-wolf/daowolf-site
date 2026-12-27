// UI: the particles of a Pass. A particle is how an Item is drawn. Pure functions, no browser names.
// A cloud holds one Item per Found; the Selected ones are the ones that carry on when the diamond closes.
import { CENTRE_Y, lensAt } from './loop-geometry.js';
import { TRACK_LENS, heldBack, placeOnTracks } from './loop-tracks.js';

// A small repeatable random stream, so the same data always draws the same clouds.
export function createRandom(seed) {
  let state = seed;
  return () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
}

// How each kind of Item moves: trail sets how long its tail is, stagger how late some start.
const MOTION = {
  problem: {},
  'solution option': {},
  'delivery slice': { stagger: 0.3, trail: 1.7 },
};

// Item j of `found` has its own lane across the diamond (-1 to 1); the ones between the two outer lanes are shifted a little.
// The lane only says which Items are in the middle, and so are the Selected ones: the track an Item follows is placed later.
function laneOf(j, found, random) {
  if (found <= 1) return 0;
  const spacing = 2 / (found - 1);
  const lane = -1 + spacing * j;
  return j > 0 && j < found - 1 ? lane + (random() - 0.5) * spacing * 0.6 : lane;
}

// How late Item j starts, when the kind of Item staggers its start.
const offsetOf = ({ j, found, motion }) => (motion.stagger && found > 1 ? (motion.stagger * ((j * 7) % found)) / (found - 1) : 0);

// `at` is { j, found, motion }: which Item of the cloud, how many there are, and how this kind of Item moves.
function addItem(cloud, at, random) {
  const lane = laneOf(at.j, at.found, random);
  cloud.lane.push(lane);
  cloud.skew.push(random() * 2 - 1);
  cloud.phase.push(random() * 6.283);
  random(); random(); // the two draws that once set how an Item swayed: kept, so that every Item keeps its size
  cloud.offset.push(offsetOf(at));
  cloud.size.push(0.75 + 0.5 * random());
}

function makeCloud(found, motion, random) {
  const cloud = { count: found, trail: motion.trail || 1, lane: [], skew: [], phase: [], offset: [], size: [], kept: [], track: [], wait: [] };
  for (let j = 0; j < found; j += 1) addItem(cloud, { j, found, motion }, random);
  return cloud;
}

// Items near the middle of the diamond are the Selected ones.
function chooseSelected(cloud, selected) {
  const order = cloud.lane.map((_, j) => j).sort((a, b) => Math.abs(cloud.lane[a]) - Math.abs(cloud.lane[b]));
  cloud.kept = cloud.lane.map(() => false);
  order.slice(0, selected).forEach((j) => { cloud.kept[j] = true; });
}

// One cloud for each Pass, counts from the data.
export function buildClouds(passes, seed) {
  const random = createRandom(seed);
  return passes.map((pass, turn) => {
    const motion = MOTION[pass.items];
    const cloud = makeCloud(pass.found, motion, random);
    chooseSelected(cloud, pass.selected);
    placeOnTracks(cloud, turn, motion.stagger);
    return cloud;
  });
}

// Faint motes that drift forward along all six tracks. They depend on the animation clock, so they are not part of the fixed drawing.
export const ETHER_SEED = 23;
export function buildEther(count) {
  const random = createRandom(ETHER_SEED);
  const motes = [];
  for (let n = 0; n < count; n += 1) {
    const track = n % 6;
    motes.push({ diamond: track >> 1, lane: (track & 1 ? 1 : -1) * (0.9 + 0.08 * random()), start: random(), speed: 0.000022 + random() * 0.00003 });
  }
  return motes;
}

const SKEW_STRENGTH = 0.28;
const edge = [0, 0];

// Where Item j is when the Pass is a fraction `along` through its diamond; false while it has not started.
// `group` is { cloud, startX, spread }: the cloud and where its diamond starts; `spread` is 1 for full width and falls to 0
// when a Pass is fading in (the cloud opens out). Item j stays on its own track of the diamond inside the loop.
export function cloudPoint(group, j, along, out) {
  const { cloud, startX, spread } = group;
  let s = along;
  const late = cloud.offset[j] + cloud.wait[j];
  if (late) s = cloud.held ? heldBack(along, late) : (along - late) / (1 - late);
  if (s <= 0) { out[0] = startX; out[1] = CENTRE_Y; return false; }
  if (s > 1) s = 1;
  const q = Math.pow(s, 1 + cloud.skew[j] * SKEW_STRENGTH);
  lensAt(TRACK_LENS, q, edge);
  out[0] = startX + edge[0];
  out[1] = CENTRE_Y + spread * cloud.track[j] * edge[1];
  return true;
}
