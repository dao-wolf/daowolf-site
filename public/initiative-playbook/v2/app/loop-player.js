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

// A glide: the time follows the eased move, and the move ends once it has run its time.
function glideOn(s, at) {
  const { now, move } = s;
  const u = (at - move.start) / move.ms;
  if (u >= 1) {
    now.time = move.to;
    s.move = null;
    return;
  }
  now.time = move.from + (move.to - move.from) * ease(u);
}

// Playing: the time runs on, and play stops at the end of the run.
function runOn(s, elapsed) {
  const { now, range } = s;
  now.time += elapsed;
  if (now.time < range.end) return;
  now.time = range.end;
  now.playing = false;
}

// What one frame does to the time: a glide goes on, or the run plays on.
function advance(s, at, elapsed) {
  if (s.move) glideOn(s, at);
  else if (s.now.playing) runOn(s, elapsed);
}

// The clock: asking for frames, and what each frame does.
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

  function frame(at) {
    s.handle = 0;
    if (!screen.visible()) { halt(); return; }
    const elapsed = Math.min(LONGEST_FRAME, Math.max(0, at - s.lastFrame));
    s.lastFrame = at;
    advance(s, at, elapsed);
    publish(elapsed);
    if (s.now.playing || s.move) wantFrame();
  }

  // A frame is asked for, or the run is playing.
  const isActive = () => s.handle || s.now.playing;

  return { stop, wantFrame, dropFrame, halt, isActive };
}

// How long a glide to a time takes, from where the run is now.
const glideMs = (s, glide, to) => glide * (MOVE_BASE + Math.min(MOVE_EXTRA, Math.abs(to - s.now.time) / MOVE_PER_MS));

// A jump to the still frame of a Step, with no movement.
function jumpTo({ s, timeline, publish }, index) {
  s.move = null;
  s.now.time = timeline.stepStill[index];
  publish();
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

  const canAnimate = () => !motion.reduced() && screen.visible();

  // An eased move to the still frame of a Step.
  function glideTo(index) {
    const to = timeline.stepStill[index];
    s.move = { from: s.now.time, to, step: index, start: clock.now(), ms: glideMs(s, glide, to) };
    s.lastFrame = clock.now();
    frames.wantFrame();
  }

  function goTo(target) {
    const index = stepFor(s.range, target);
    const from = s.move ? s.move.step : s.now.step;
    if (restsAt(s, timeline, index)) return; // already at rest on that step, as at an end of a range
    if (s.move && s.move.step === index) return; // already on its way there: another press must not start the move again
    frames.stop();
    if (canAnimate() && Math.abs(index - from) <= 1) glideTo(index);
    else jumpTo({ s, timeline, publish }, index);
  }

  const next = () => goTo((s.move ? s.move.step : s.now.step) + 1);
  const previous = () => {
    const current = s.move ? s.move.step : s.now.step;
    goTo(!s.move && s.now.time > timeline.stepStill[current] + SAME_STEP_GRACE ? current : current - 1);
  };

  return { play, next, previous };
}

// A whole number from `low` up to, but not including, `high`.
const inRange = (n, low, high) => n >= low && n < high;
const isWholeIn = (n, low, high) => Number.isInteger(n) && inRange(n, low, high);

// The first Step must be a Step of the run; the last, if given, one of its Steps from the first on.
function checkOpening(timeline, from, last) {
  if (!isWholeIn(from, 0, timeline.stepCount)) throw new Error('the first step is not a step of the run');
  if (last === null) return;
  if (!isWholeIn(last, from, timeline.stepCount)) throw new Error('the last step is not a step of the run, or comes before the first');
}

const rangeOf = (timeline, last) => (last === null
  ? { count: timeline.stepCount, end: timeline.total, ranged: false }
  : { count: last + 1, end: timeline.stepStill[last], ranged: true });

// A run of one step shows that step at rest; otherwise it plays from the start of the first step.
function openingTime(timeline, from, last) {
  if (from === last) return timeline.stepStill[from];
  return from === 0 ? 0 : timeline.stepStart[from];
}

// `from` is the Step to open at; `last` (if given) is the Step the run stops at, shown as its still frame.
// Play, once it has stopped, starts again from the beginning of the run, never from the step it opened at.
function createOpening({ timeline, s, publish, frames, play }) {
  return function open({ from = 0, last = null } = {}) {
    checkOpening(timeline, from, last);
    s.range = rangeOf(timeline, last);
    frames.stop(); frames.dropFrame(); s.move = null;
    s.now.time = openingTime(timeline, from, last); s.now.step = -1;
    publish();
    if (from !== last) play();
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
    screenChanged() { if (!screen.visible() && frames.isActive()) frames.halt(); },
  };
}
