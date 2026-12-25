// UI: the scene at one time on the timeline: where the token, the cloud of a Pass and the stream of a
// backward route are. A pure function of the timeline position, so play, stepping and still frames agree.
import {
  CENTRE_Y, DIAMOND_ARC_LENGTH, IDEA_POINT, LOOP_LENS, MILESTONE_X, ROUTES, diamondStartX, pointAlong, routePoint, smooth,
} from './loop-geometry.js';
import { STRENGTH } from './loop-strength.js';
import { ease } from '../app/easing.js';
import { buildClouds, cloudPoint } from './loop-particles.js';
import { travelled } from './loop-timeline.js';

// The two drawings share one timeline. The phone drawing is larger.
export const DRAWINGS = {
  wide: { seed: 7, scale: 1, ether: 36 },
  phone: { seed: 11, scale: 2.3, ether: 18 },
};

const MIN_TOKEN = 0.01;
const CLOUD_ALPHA = 0.92;
const TRAIL_SPAN = 0.06;
const STREAM_LANES = [-1, 1, -0.5, 0.5, -1, 1, -0.25, 0.25, -0.8, 0.8, -1, 1];
const ROUTE_LIGHT_GAP = 40;
const ROUTE_TRAIL_POINTS = 5;
const TOKEN_TRAIL_POINTS = 6;
const TOKEN_TRAIL_SPACING = 8;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const point = [0, 0];

// What the token does in each kind of segment.
function tokenAt(s, lt, strength) {
  const at = (x, y, strength, trail) => ({ x, y, strength, trail: trail || [] });
  if (s.kind === 'em') return at(IDEA_POINT[0], IDEA_POINT[1], ease(clamp01((lt / s.duration - 0.2) / 0.7)));
  if (s.kind === 'dw') {
    const fade = strength.hold ? (lt / s.duration - strength.hold) / (1 - strength.hold) : lt / s.duration / 0.45;
    return at(MILESTONE_X[s.milestone], CENTRE_Y, 0.9 * (1 - smooth(fade)));
  }
  if (s.kind === 'fin') return at(IDEA_POINT[0], IDEA_POINT[1], 0.9 * (1 - smooth(lt / s.duration)));
  if (s.kind !== 'mv') return null;
  const d = travelled(s, lt);
  pointAlong(s.path, d / s.length, point);
  const head = [point[0], point[1]];
  const trail = [];
  for (let j = 0; j < TOKEN_TRAIL_POINTS; j += 1) {
    pointAlong(s.path, Math.max(0, d - (j + 1) * TOKEN_TRAIL_SPACING) / s.length, point);
    trail.push([point[0], point[1]]);
  }
  return at(head[0], head[1], 1, trail);
}

function cloudAt(s, lt, clouds, lens, strength) {
  const along = s.from + travelled(s, lt) / DIAMOND_ARC_LENGTH;
  const spread = s.fadeIn ? 1 - Math.pow(1 - Math.min(1, lt / s.fadeIn), 3) : 1;
  let fade = s.fadeIn ? smooth(lt / (s.fadeIn * 0.5)) : 1;
  if (s.fadeOut) fade *= 1 - smooth((lt - (s.duration - s.fadeOut)) / s.fadeOut);
  // A group that is not fading in opens out gently, as the strength asks (0 opens it at once).
  const opening = strength.opening && !s.fadeIn ? 0.12 + 0.88 * smooth((along - s.from) / strength.opening) : 1;
  const start = diamondStartX(s.diamond);
  const cloud = clouds[s.pass];
  const particles = [];
  for (let j = 0; j < cloud.count; j += 1) {
    if (!cloudPoint(cloud, j, along, start, point, spread, lens, strength)) continue;
    const base = fade * CLOUD_ALPHA * opening;
    const alpha = cloud.kept[j] ? base : base * (1 - smooth((along - 0.5) / 0.16));
    const p = { index: j, x: point[0], y: point[1], kept: cloud.kept[j], alpha, size: cloud.size[j], phase: cloud.phase[j], trail: [] };
    for (let m = 1; m < 4; m += 1) {
      if (!cloudPoint(cloud, j, along - TRAIL_SPAN * cloud.trail * m * 0.3, start, point, spread, lens, strength)) break;
      p.trail.push([point[0], point[1]]);
    }
    particles.push(p);
  }
  return { pass: s.pass, diamond: s.diamond, at: along, spread, fade, particles };
}

// One light for each Carried Item, as bright as an Item going forward, one after the other along the way back.
function streamAt(s, lt, drawing, lens) {
  const route = ROUTES[s.route];
  const head = travelled(s, lt);
  const whole = route.length + route.pourLength;
  const particles = [];
  for (let k = 0; k < s.carried; k += 1) {
    const d = head - k * ROUTE_LIGHT_GAP;
    if (d <= 0 || d >= whole) continue;
    const lane = STREAM_LANES[k % STREAM_LANES.length];
    routePoint(lens, route, d, lane, point);
    const x = point[0]; const y = point[1];
    const poured = d > route.length ? (d - route.length) / route.pourLength : 0;
    const p = { index: k, x, y, alpha: CLOUD_ALPHA * smooth(d / ROUTE_LIGHT_GAP) * (1 - smooth((poured - 0.7) / 0.3)), trail: [] };
    for (let m = 1; m <= ROUTE_TRAIL_POINTS; m += 1) {
      const back = d - m * 5 * drawing.scale;
      if (back <= 0) break;
      routePoint(lens, route, back, lane, point);
      p.trail.push([point[0], point[1]]);
    }
    particles.push(p);
  }
  return { route: s.route, head, particles };
}

// `strength` says how the scene moves and shines (see loop-strength.js); `at` is given the shape of the diamond.
export function createScene(timeline, passes, drawingName, strength = STRENGTH) {
  const drawing = DRAWINGS[drawingName];
  const clouds = buildClouds(passes, drawing.seed);
  return {
    drawing,
    at(T, lens = LOOP_LENS) {
      const index = timeline.segmentAt(T);
      const s = timeline.segments[index];
      const lt = Math.max(0, T - s.t0);
      const token = tokenAt(s, lt, strength);
      return {
        T,
        step: timeline.stepAt(T),
        segment: index,
        token: token && token.strength > MIN_TOKEN ? token : null,
        cloud: s.kind === 'cl' ? cloudAt(s, lt, clouds, lens, strength) : null,
        route: s.kind === 'rf' ? streamAt(s, lt, drawing, lens) : null,
      };
    },
  };
}
