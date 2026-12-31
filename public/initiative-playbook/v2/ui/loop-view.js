// UI: the Loop view. Joins the player (app layer) to the figure, the canvas and the words.
// The loop run file is fetched the first time the view is opened, not before.
// It can open at one Step and stop at a last Step.
import { carriedItems, passTable, readLoopRun } from '../domain/loop-run.js';
import { checkInitiativeSteps } from '../domain/initiatives.js';
import { createLoopPlayer } from '../app/loop-player.js';
import { createFigure } from './loop-figure.js';
import { STRENGTH, speedsOf } from './loop-strength.js';
import { createPainter, settle, sizeCanvas, unsettle } from './loop-canvas.js';
import { createPalette } from './loop-palette.js';
import { buildEther } from './loop-particles.js';
import { allowKeyboardScroll, findPanel, paintPanel } from './loop-panel.js';
import { DRAWINGS, createScene } from './loop-scene.js';
import { buildTimeline } from './loop-timeline.js';

const LOOP_URL = new URL('../loop-run.json', import.meta.url);
const FAILED = 'The loop view could not be shown. Please try again later.';
const FADE = { min: 0.08, max: 0.45, per: 105 };

async function loadLoopRun() {
  const response = await fetch(LOOP_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`loop run not found (${response.status})`);
  return readLoopRun(await response.json());
}

// Everything the view knows, in one place, for its parts to share. `running` is what is built once the file has loaded.
const newContext = (model, strength) => ({
  model,
  strength,
  panel: findPanel(),
  reducedQuery: matchMedia('(prefers-reduced-motion: reduce)'),
  wanted: false, // the visitor is in the Loop view
  loading: null,
  running: null,
  opening: { from: 0, last: null }, // the Steps the next opening plays between
});

function showFailure({ panel }, reason) {
  panel.message.textContent = FAILED;
  panel.message.hidden = false;
  panel.main.hidden = true;
  console.warn(reason instanceof Error ? reason.message : 'loop run not shown');
}

// The drawings (wide and phone), their scenes and the words for one loop run. Nothing is shown yet.
function build({ model, strength, panel }, run) {
  checkInitiativeSteps(model, run);
  const timeline = buildTimeline(passTable(run), speedsOf(strength), carriedItems(run));
  if (run.steps.length !== timeline.stepCount) throw new Error(`the drawing has ${timeline.stepCount} steps, the file has ${run.steps.length}`);
  const palette = createPalette(panel.probe, strength);
  const names = ['wide', 'phone'];
  const stacks = [panel.wideStack, panel.phoneStack];
  const ether = buildEther(Math.max(...names.map((n) => DRAWINGS[n].ether)));
  const figures = names.map((name, i) => createFigure(stacks[i], name, run));
  const painters = figures.map((figure, i) => createPainter(figure, DRAWINGS[names[i]], { stages: run.stages, ether, events: timeline.events }));
  const scenes = names.map((name) => createScene(timeline, run.passes, name, strength));
  return { run, timeline, palette, figures, painters, scenes, clock: 0, wasMoving: false, saying: 0 };
}

function draw(ctx, time, animating, elapsed) {
  const { running, strength, reducedQuery } = ctx;
  if (animating) running.clock += elapsed;
  const fade = Math.min(FADE.max, Math.max(FADE.min, elapsed / (FADE.per * strength.tail)));
  const look = { animating, clock: running.clock, fade, reduced: reducedQuery.matches, palette: running.palette };
  // only the figure that is shown is worked out and drawn; the other is display:none
  running.painters.forEach((paint, i) => { if (running.figures[i].stack.getClientRects().length) paint(running.scenes[i].at(time), look); });
}

function showControls({ panel, reducedQuery }, state) {
  const reduced = reducedQuery.matches;
  panel['lp-play'].hidden = reduced;
  panel['lp-play'].textContent = state.playing ? 'Pause' : 'Play';
  // At an end of a run that stops there, the button stays where it is, keeps the focus and says it is unavailable.
  panel['lp-prev'].setAttribute('aria-disabled', String(!state.edges.previous));
  panel['lp-next'].setAttribute('aria-disabled', String(!state.edges.next));
  // while it plays the readout is quiet; a step the visitor asked for is read out, even though it glides there
  const mode = state.playing ? 'off' : 'polite';
  panel['lp-live'].setAttribute('aria-live', mode);
  panel['lp-plive'].setAttribute('aria-live', mode);
  panel.view.classList.toggle('pl', state.playing && !reduced);
}

// When a play or a move ends, the trails fade into the still picture. With reduced motion nothing fades. A move that is
// still going on, as when Next step is pressed during a play, has nothing laid over it: the fade comes when it ends.
const mayFade = ({ reducedQuery }) => !reducedQuery.matches;

function settleAfterMove(ctx, state) {
  const { running, strength } = ctx;
  const stopped = running.wasMoving && !state.moving;
  running.wasMoving = state.moving;
  if (stopped && mayFade(ctx)) running.figures.forEach((figure) => settle(figure, strength.settle));
}

// The words of a Step. When this very change switches announcements back on (a play has just ended), the words are written
// afterwards, in a later task, so that a screen reader sees the switch and the new words as two events.
function sayStep({ running, panel }, index, later) {
  clearTimeout(running.saying);
  const write = () => paintPanel(panel, running.run, index);
  if (later) running.saying = setTimeout(write, 0); else write();
}

// A move or a play that is going on has the drawing at full strength: no fade of an earlier move is left over it.
function holdFull({ running }, state) {
  if (state.moving) running.figures.forEach(unsettle);
}

function onChange(ctx, event) {
  const { running, panel, reducedQuery } = ctx;
  const state = running.player.state();
  // Announcements are off while a play runs and come on when it ends. At that change the words of the step it stops on are
  // written, whether or not the step is a new one, so that they follow the switch.
  const switchesOn = panel['lp-live'].getAttribute('aria-live') === 'off' && !state.playing;
  if (event.stepChanged || switchesOn) { sayStep(ctx, event.step, switchesOn); running.wordsDue = false; }
  // A step asked for during a play that glides to the step it was on has no change to say: its words are due once it lands.
  if (running.wordsDue && !state.moving) { running.wordsDue = false; sayStep(ctx, event.step, true); }
  if (event.stepChanged) running.figures.forEach((figure) => figure.paint(event.step, reducedQuery.matches));
  holdFull(ctx, state);
  settleAfterMove(ctx, state); // before the still picture is drawn, so the copy still has the trails
  draw(ctx, event.time, event.animating && event.elapsed > 0, event.elapsed);
  showControls(ctx, state);
}

// The player, with the browser's clock, motion wish and visibility given to it.
function createPlayer({ running, strength, reducedQuery, panel }) {
  return createLoopPlayer({
    timeline: running.timeline,
    clock: { now: () => performance.now(), requestFrame: (f) => requestAnimationFrame(f), cancelFrame: (h) => cancelAnimationFrame(h) },
    motion: { reduced: () => reducedQuery.matches },
    screen: { visible: () => !document.hidden && panel.view.getClientRects().length > 0 },
    glide: strength.glide,
  });
}

// What a visitor presses, and what the browser tells the view.
function listen(ctx, player) {
  const { panel, reducedQuery } = ctx;
  // A step move stops the play at once, so the button must say Play at once, not at the next frame.
  const act = (action) => () => {
    const quiet = panel['lp-live'].getAttribute('aria-live') === 'off';
    action();
    const state = player.state();
    // Announcements come on as soon as a play stops: the words of the step it ends on are written after that, whichever step it is.
    if (quiet && !state.playing) ctx.running.wordsDue = true;
    holdFull(ctx, state);
    showControls(ctx, state);
  };
  panel['lp-prev'].addEventListener('click', act(() => player.previous()));
  panel['lp-next'].addEventListener('click', act(() => player.next()));
  panel['lp-play'].addEventListener('click', act(() => (player.state().playing ? player.pause() : player.play())));
  document.addEventListener('visibilitychange', () => player.screenChanged());
  reducedQuery.addEventListener('change', () => { player.motionChanged(); showControls(ctx, player.state()); });
}

function wire(ctx) {
  const { running, panel } = ctx;
  const player = createPlayer(ctx);
  running.player = player;
  player.onChange((event) => onChange(ctx, event));
  listen(ctx, player);
  running.redraw = () => draw(ctx, player.state().time, false, 0);
  const observer = new ResizeObserver(() => { running.figures.forEach(sizeCanvas); allowKeyboardScroll(panel); running.redraw(); });
  running.figures.forEach((figure) => observer.observe(figure.stack));
}

// The loop run, fetched and built once. A failure is shown in words and the next opening tries again.
function load(ctx) {
  ctx.loading ||= loadLoopRun()
    .then((run) => { ctx.running = build(ctx, run); wire(ctx); })
    .catch((reason) => { ctx.running = null; ctx.loading = null; showFailure(ctx, reason); });
  return ctx.loading;
}

// `from` is the Step to open at (0 is the first); `last` is the Step to stop at. With reduced motion nothing plays,
// so a run with a last Step opens at that Step.
async function enter(ctx, { from = 0, last = null } = {}) {
  ctx.opening = { from, last };
  ctx.wanted = true;
  ctx.panel.message.hidden = true;
  ctx.panel.main.hidden = false;
  if (!ctx.running) await load(ctx);
  if (ctx.running && ctx.wanted) {
    const { from: first, last: stop } = ctx.opening;
    ctx.running.player.open({ from: ctx.reducedQuery.matches && stop !== null ? stop : first, last: stop });
  }
}

function leave(ctx) {
  ctx.wanted = false;
  if (ctx.running) ctx.running.player.leave();
}

// `model` (the sample run) lets the view check that each initiative's Step is a Step of its Stage.
// `strength` is how the animation looks and moves (loop-strength.js); the page uses the one set it has.
export function createLoopView({ model, strength = STRENGTH }) {
  if (!model) throw new Error('the loop view needs the sample run to check its steps against');
  const ctx = newContext(model, strength);
  return { enter: (opening) => enter(ctx, opening), leave: () => leave(ctx) };
}
