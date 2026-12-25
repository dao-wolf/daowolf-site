// App: what a visitor can do in the Loop view: open it, play, pause, go to the next or previous Step, leave.
// It reaches the outside only through four small interfaces it defines here:
//   timeline  { total, stepCount, stepStart[], stepStill[], stepAt(t) }  where each Step is, in milliseconds
//   clock     { now(), requestFrame(callback), cancelFrame(handle) } the browser's clock and frames
//   motion    { reduced() }                                          the visitor's wish for less movement
//   screen    { visible() }                                          the Loop view is shown and the tab is seen
// A run can open at one Step and stop at a last Step: Previous and Next then stop at the ends of that range, and say so
// (`edges`), instead of jumping to the other end. A run with no last Step goes round: Next at the last Step goes to the first.
// `glide` stretches the time a move to a Step takes (1 is the normal time). Nothing here is saved anywhere.
import { ease } from './easing.js';

const LONGEST_FRAME = 64;
const SAME_STEP_GRACE = 40;
const MOVE_BASE = 450;
const MOVE_EXTRA = 250;
const MOVE_PER_MS = 20;

// Everything the player knows, in one place, for its parts to share.
//   now    where the run is: the time, the Step, and whether it is playing
//   range  the Steps the visitor can reach, when the last one ends, and whether the run stops at its ends (ranged)
//   move   an eased move to a Step's still frame, or null
//   handle the frame asked of the clock, or 0
//   lastFrame  the time of the last frame (or of the moment play began)
const newState = (timeline) => ({
  now: { time: 0, step: -1, playing: false },
  range: { count: timeline.stepCount, end: timeline.total },
  move: null,
  handle: 0,
  lastFrame: 0,
});

// The Step a move goes to: a run that stops at its ends stays within them, a whole run goes round.
const stepFor = ({ count, ranged }, target) => (ranged ? Math.min(count - 1, Math.max(0, target)) : (target + count) % count);

// At rest on the still picture of a Step.
const restsAt = (s, timeline, index) => !s.move && !s.now.playing && Math.abs(s.now.time - timeline.stepStill[index]) <= SAME_STEP_GRACE;

// Whether Previous and Next can go anywhere. At an end of a run that stops there, at rest, the button has nothing to do.
const edges = (s, timeline) => (s.range.ranged
  ? { previous: !restsAt(s, timeline, 0), next: !restsAt(s, timeline, s.range.count - 1) }
  : { previous: true, next: true });

// Telling the page. stepChanged is true only when the Step is a new one (or was forced).
function createAnnouncer(timeline, s) {
  const listeners = [];
  const state = () => ({ time: s.now.time, step: s.now.step, playing: s.now.playing, moving: s.now.playing || s.move !== null, edges: edges(s, timeline) });

  function publish(elapsed = 0, force = false) {
    s.now.time = Math.max(0, Math.min(s.range.end, s.now.time));
    const step = timeline.stepAt(s.now.time);
    const stepChanged = force || step !== s.now.step;
    s.now.step = step;
    const animating = s.now.playing || s.move !== null;
    const event = { time: s.now.time, step, stepChanged, playing: s.now.playing, animating, elapsed, edges: edges(s, timeline) };
    listeners.forEach((listener) => listener(event));
  }

  return { state, publish, onChange(listener) { listeners.push(listener); } };
}

// The clock: asking for frames, and what one frame does to the time (a glide, or the run playing).
function createFrames({ clock, screen, s, publish }) {
  const stop = () => { s.now.playing = false; };
  const wantFrame = () => { if (!s.handle) s.handle = clock.requestFrame(frame); };
  const dropFrame = () => { if (s.handle) clock.cancelFrame(s.handle); s.handle = 0; };

  function halt() {
    stop();
    dropFrame();
    s.move = null;
    publish();
  }

  function advance(at, elapsed) {
    const { now, range, move } = s;
    if (move) {
      const u = (at - move.start) / move.ms;
      if (u >= 1) { now.time = move.to; s.move = null; } else now.time = move.from + (move.to - move.from) * ease(u);
    } else if (now.playing) {
      now.time += elapsed;
      if (now.time >= range.end) { now.time = range.end; now.playing = false; }
    }
  }

  function frame(at) {
    s.handle = 0;
    if (!screen.visible()) { halt(); return; }
    const elapsed = Math.min(LONGEST_FRAME, Math.max(0, at - s.lastFrame));
    s.lastFrame = at;
    advance(at, elapsed);
    publish(elapsed);
    if (s.now.playing || s.move) wantFrame();
  }

  return { stop, wantFrame, dropFrame, halt };
}

// Where the visitor can go: play, and a move to a Step (next, previous).
function createMoves({ timeline, clock, motion, screen, glide, s, publish, frames }) {
  function play() {
    // an unseen view never starts by itself, or it would run the moment the tab comes back
    if (motion.reduced() || !screen.visible()) return;
    if (s.now.time >= s.range.end - 1) s.now.time = 0;
    s.move = null;
    s.now.playing = true;
    s.lastFrame = clock.now();
    publish();
    frames.wantFrame();
  }

  const glideMs = (to) => glide * (MOVE_BASE + Math.min(MOVE_EXTRA, Math.abs(to - s.now.time) / MOVE_PER_MS));

  function goTo(target) {
    const index = stepFor(s.range, target);
    const from = s.move ? s.move.step : s.now.step;
    if (restsAt(s, timeline, index)) return; // already at rest on that step, as at an end of a range
    frames.stop();
    if (!motion.reduced() && screen.visible() && Math.abs(index - from) <= 1) {
      const to = timeline.stepStill[index];
      s.move = { from: s.now.time, to, step: index, start: clock.now(), ms: glideMs(to) };
      s.lastFrame = clock.now();
      frames.wantFrame();
      return;
    }
    s.move = null;
    s.now.time = timeline.stepStill[index];
    publish();
  }

  const next = () => goTo((s.move ? s.move.step : s.now.step) + 1);
  const previous = () => {
    const current = s.move ? s.move.step : s.now.step;
    goTo(!s.move && s.now.time > timeline.stepStill[current] + SAME_STEP_GRACE ? current : current - 1);
  };

  return { play, next, previous };
}

// `from` is the Step to open at; `last` (if given) is the Step the run stops at, shown as its still frame.
// Play, once it has stopped, starts again from the beginning of the run, never from the step it opened at.
function createOpening({ timeline, s, publish, frames, play }) {
  const refused = (what) => { throw new Error(what); };
  return function open({ from = 0, last = null } = {}) {
    if (!Number.isInteger(from) || from < 0 || from >= timeline.stepCount) refused('the first step is not a step of the run');
    if (last !== null && (!Number.isInteger(last) || last < from || last >= timeline.stepCount)) {
      refused('the last step is not a step of the run, or comes before the first');
    }
    s.range = last === null
      ? { count: timeline.stepCount, end: timeline.total, ranged: false }
      : { count: last + 1, end: timeline.stepStill[last], ranged: true };
    frames.stop(); frames.dropFrame(); s.move = null;
    // a run of one step shows that step at rest; otherwise it plays from the start of the first step
    const single = from === last;
    s.now.time = single ? timeline.stepStill[from] : from === 0 ? 0 : timeline.stepStart[from]; s.now.step = -1;
    publish();
    if (!single) play();
  };
}

export function createLoopPlayer({ timeline, clock, motion, screen, glide = 1 }) {
  const s = newState(timeline);
  const { state, publish, onChange } = createAnnouncer(timeline, s);
  const frames = createFrames({ clock, screen, s, publish });
  const { play, next, previous } = createMoves({ timeline, clock, motion, screen, glide, s, publish, frames });

  return {
    state,
    onChange,
    open: createOpening({ timeline, s, publish, frames, play }),
    leave: frames.halt,
    play,
    pause() { frames.stop(); if (!s.move) frames.dropFrame(); publish(); },
    next,
    previous,
    // The page tells the player when the world changed; the player decides what that means.
    motionChanged() { if (motion.reduced()) frames.halt(); },
    screenChanged() { if (!screen.visible() && (s.handle || s.now.playing)) frames.halt(); },
  };
}
