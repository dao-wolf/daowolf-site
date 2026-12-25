// UI: the Loop view. Joins the player (app layer) to the figure, the canvas and the words.
// The loop run file is fetched the first time the view is opened, not before.
// It can open at one Step and stop at a last Step, and the diamond can be drawn as a loop or as a diamond.
import { carriedItems, passTable, readLoopRun } from '../domain/loop-run.js';
import { checkInitiativeSteps } from '../domain/initiatives.js';
import { createLoopPlayer } from '../app/loop-player.js';
import { createFigure } from './loop-figure.js';
import { createLens } from './loop-geometry.js';
import { reshape } from './loop-shape.js';
import { STRENGTH, speedsOf } from './loop-strength.js';
import { createPainter, settle, sizeCanvas } from './loop-canvas.js';
import { createPalette } from './loop-palette.js';
import { buildEther } from './loop-particles.js';
import { allowKeyboardScroll, findPanel, paintPanel } from './loop-panel.js';
import { DRAWINGS, createScene } from './loop-scene.js';
import { buildTimeline } from './loop-timeline.js';

const LOOP_URL = new URL('../loop-run.json', import.meta.url);
const FAILED = 'The loop view could not be shown. Please try again later.';
const FADE = { min: 0.08, max: 0.45, per: 105 };
const TURN_TIME = 900;

async function loadLoopRun() {
  const response = await fetch(LOOP_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`loop run not found (${response.status})`);
  return readLoopRun(await response.json());
}

// Everything the view knows, in one place, for its parts to share. `running` is what is built once the file has loaded.
const newContext = (model, strength, report) => ({
  model,
  strength,
  report, // told whether the drawing could be shown: true once it is built, false when it could not be
  panel: findPanel(),
  reducedQuery: matchMedia('(prefers-reduced-motion: reduce)'),
  wanted: false, // the visitor is in the Loop view
  loading: null,
  running: null,
  opening: { from: 0, last: null }, // the Steps the next opening plays between
  shape: 1, // 1 is the loop, 0 the diamond
  lens: createLens(1, strength.corner),
  turning: 0,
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
  return { run, timeline, palette, figures, painters, scenes, clock: 0, wasPlaying: false };
}

function draw(ctx, time, animating, elapsed) {
  const { running, strength, reducedQuery, lens } = ctx;
  if (animating) running.clock += elapsed;
  const fade = Math.min(FADE.max, Math.max(FADE.min, elapsed / (FADE.per * strength.tail)));
  const look = { animating, clock: running.clock, fade, reduced: reducedQuery.matches, palette: running.palette, lens };
  // only the figure that is shown is worked out and drawn; the other is display:none
  running.painters.forEach((paint, i) => { if (running.figures[i].stack.getClientRects().length) paint(running.scenes[i].at(time, lens), look); });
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

// When a play stops, the trails fade into the still picture. With reduced motion nothing fades.
function settleAfterPlay({ running, strength, reducedQuery }, state) {
  const stopped = running.wasPlaying && !state.playing;
  running.wasPlaying = state.playing;
  if (stopped && !reducedQuery.matches) running.figures.forEach((figure) => settle(figure, strength.settle));
}

function onChange(ctx, event) {
  const { running, panel, reducedQuery } = ctx;
  if (event.stepChanged) {
    paintPanel(panel, running.run, event.step);
    running.figures.forEach((figure) => figure.paint(event.step, reducedQuery.matches));
  }
  settleAfterPlay(ctx, running.player.state()); // before the still picture is drawn, so the copy still has the trails
  draw(ctx, event.time, event.animating && event.elapsed > 0, event.elapsed);
  showControls(ctx, running.player.state());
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
  const act = (action) => () => { action(); showControls(ctx, player.state()); };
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

// Draw the diamond in the shape now asked for. Playing, the step and the time are not touched.
function applyShape(ctx) {
  const { running, strength } = ctx;
  ctx.lens = createLens(ctx.shape, strength.corner);
  running.figures.forEach((figure) => reshape(figure, ctx.lens));
  if (!running.player.state().playing) running.redraw();
}

// Turn the diamond into the shape asked for (1 is the loop, 0 the diamond): at once with reduced motion, otherwise over a short time.
function turnInto(ctx, target) {
  cancelAnimationFrame(ctx.turning);
  const goal = Math.min(1, Math.max(0, target));
  if (!ctx.running || ctx.reducedQuery.matches) {
    ctx.shape = goal;
    if (ctx.running) applyShape(ctx); else ctx.lens = createLens(ctx.shape, ctx.strength.corner);
    return;
  }
  const from = ctx.shape; const began = performance.now();
  const frame = (at) => {
    const u = Math.min(1, Math.max(0, (at - began) / TURN_TIME));
    ctx.shape = from + (goal - from) * u * u * (3 - 2 * u);
    applyShape(ctx);
    if (u < 1) ctx.turning = requestAnimationFrame(frame);
  };
  ctx.turning = requestAnimationFrame(frame);
}

// The loop run, fetched and built once. A failure is shown in words and the next opening tries again.
function load(ctx) {
  ctx.loading ||= loadLoopRun()
    .then((run) => { ctx.running = build(ctx, run); wire(ctx); if (ctx.shape !== 1) applyShape(ctx); ctx.report(true); })
    .catch((reason) => { ctx.running = null; ctx.loading = null; showFailure(ctx, reason); ctx.report(false); });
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
// `report(shown)` is called each time the file has been tried: true when the drawing was built, false when it could not be.
export function createLoopView({ model, strength = STRENGTH, report = () => {} }) {
  if (!model) throw new Error('the loop view needs the sample run to check its steps against');
  const ctx = newContext(model, strength, report);
  return { enter: (opening) => enter(ctx, opening), leave: () => leave(ctx), turnInto: (target) => turnInto(ctx, target) };
}
