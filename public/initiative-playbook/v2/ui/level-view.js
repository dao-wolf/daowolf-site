// UI: joins the pieces. The Level value (app/level.js) says which Level the visitor is on, which team is open and which
// shape the drawing has; this file draws what it says and tells the visitor, by focus and by voice, what happened.
// It is the only place the value changes, so each action has one road: a press or Back and Forward, then apply().
import { backOut, open, setShape, start, toggleTeam } from '../app/level.js';
import { teamPicture } from '../domain/initiatives.js';
import { drawCards } from './cards-view.js';
import { byId } from './dom.js';
import { createHistory } from './history-view.js';
import { drawRows, focusRow } from './rows-view.js';
import { drawTeam } from './team-view.js';
import { drawTiles, markTiles } from './tiles-view.js';

const ALL = 'All initiatives';
const DRAWING_LOST = 'The drawing could not be loaded. Reload the page to see it.';
const DOUBLE_CLICK_MS = 600; // a second click this soon after an initiative opened belongs to the click that opened it
const SHAPE_VALUE = { diamond: 0, loop: 1 };

// Parts that are switched off are not on the page, so their references are null and are skipped.
const refsOf = () => Object.fromEntries(Object.entries({
  heading: 'page-heading', announce: 'announce', message: 'message', rowsView: 'rows-view', oneView: 'one-view',
  path: 'path', pathAll: 'path-all', pathHere: 'path-here', list: 'initiative-list', heads: 'phase-heads',
  shapes: 'shape-switch', tiles: 'tiles', team: 'team', key: 'symbol-key', cards: 'cards',
  loopMessage: 'loop-message', loopMain: 'loop-main',
}).map(([name, id]) => [name, byId(id)]));

const initiativeOf = ({ model, state }) => model.initiatives[state.initiative];

const headingOf = (initiative) => (initiative.waiting ? `${initiative.name}: waiting on ${initiative.waiting}` : initiative.name);

// The shape switch is shown while there is a drawing to turn, and hidden when there is none (a switch with no drawing does nothing).
function showShapes({ shapes }, shown) {
  if (shapes) shapes.hidden = !shown;
}

// The drawing is loaded the first time an initiative is opened, not before.
// A file that failed to load stays failed in the browser until the page is reloaded, so the failure is kept, the
// drawing's place says to reload, and the empty box, its buttons and the shape switch are hidden. Tiles, team and tasks go on working.
// When the drawing's file is read but cannot be shown, the drawing's place says so and the switch is hidden until a later opening shows it.
async function withLoop(ctx, action) {
  const start = ({ createLoopView }) => createLoopView({ model: ctx.model, report: (shown) => showShapes(ctx.refs, shown) });
  ctx.loop ||= import('./loop-view.js').then(start);
  let loop;
  try { loop = await ctx.loop; } catch {
    ctx.refs.loopMessage.textContent = DRAWING_LOST;
    ctx.refs.loopMessage.hidden = false;
    ctx.refs.loopMain.hidden = true;
    showShapes(ctx.refs, false);
    return;
  }
  action(loop);
}

function markShapes({ shapes }, shape) {
  shapes?.querySelectorAll('button').forEach((button) => {
    const on = button.dataset.shape === shape;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
  });
}

function showTeam(ctx) {
  const { refs, state } = ctx;
  if (!refs.team) return;
  markTiles(refs.tiles, refs.team, state.team);
  refs.team.hidden = state.team === null;
  if (state.team !== null) drawTeam(refs.team, teamPicture(ctx.model, initiativeOf(ctx), state.team));
}

// Everything that is drawn when an initiative is opened. The drawing plays from the first step to the initiative's own step.
function drawInitiative(ctx) {
  const { refs, model, state } = ctx;
  const initiative = initiativeOf(ctx);
  refs.pathHere.textContent = initiative.name;
  refs.heading.textContent = headingOf(initiative);
  if (refs.tiles) drawTiles(refs, model, initiative, (phase) => apply(ctx, toggleTeam(ctx.state, phase, model.phases.length)));
  if (refs.cards) drawCards(refs.cards, model, initiative);
  showTeam(ctx);
  markShapes(refs, state.shape);
  withLoop(ctx, (loop) => { loop.turnInto(SHAPE_VALUE[state.shape]); loop.enter({ from: 0, last: initiative.step - 1 }); });
}

const say = ({ refs }, text) => { refs.announce.textContent = text; };

function showLevel(ctx) {
  const { refs, state } = ctx;
  const all = state.level === 'all';
  refs.rowsView.hidden = !all;
  refs.oneView.hidden = all;
  refs.path.hidden = all;
  if (all) refs.heading.textContent = ALL;
}

// A new Level: draw it, say it once, and put the focus where a visitor would look next.
function changeLevel(ctx) {
  const { refs, state } = ctx;
  showLevel(ctx);
  if (state.level === 'one') {
    drawInitiative(ctx);
    say(ctx, `${initiativeOf(ctx).name} opened.`);
    refs.heading.focus();
  } else {
    withLoop(ctx, (loop) => loop.leave());
    say(ctx, `${ALL}.`);
    focusRow(refs.list, state.from);
  }
}

// The only place the value changes: the new value is drawn by what changed in it.
function apply(ctx, next) {
  const before = ctx.state;
  ctx.state = next;
  if (next.level !== before.level || next.initiative !== before.initiative) changeLevel(ctx);
  else if (next.team !== before.team) showTeam(ctx);
  else if (next.shape !== before.shape) {
    markShapes(ctx.refs, next.shape);
    withLoop(ctx, (loop) => loop.turnInto(SHAPE_VALUE[next.shape]));
  }
}

// A row is pressed: the browser's list gets one step, so Back comes out again.
function openRow(ctx, index) {
  ctx.openedAt = performance.now();
  ctx.history.opened(index);
  apply(ctx, open(ctx.state, index, ctx.model.initiatives.length));
}

// Back and Forward land on an initiative, or on all initiatives.
function showStep(ctx, index) {
  const known = Number.isInteger(index) && index >= 0 && index < ctx.model.initiatives.length;
  apply(ctx, known ? open(ctx.state, index, ctx.model.initiatives.length) : backOut(ctx.state));
}

// The second click of a double click on a row lands on whatever is now under the pointer: a tile, the way back, or the link to the
// manual board. It does nothing, anywhere on the page. A click made on purpose, a moment later, is a first click or comes after the moment.
function ignoreDoubleClick(ctx) {
  ctx.refs.oneView.closest('.ipb2').addEventListener('click', (event) => {
    if (event.detail < 2 || performance.now() - ctx.openedAt > DOUBLE_CLICK_MS) return;
    event.stopPropagation();
    event.preventDefault();
  }, true);
}

function wire(ctx) {
  const { refs } = ctx;
  ignoreDoubleClick(ctx);
  ctx.history = createHistory((index) => showStep(ctx, index));
  // Out by the path is the same as Back. If there is no step to go back to, the value is changed directly.
  refs.pathAll.addEventListener('click', () => { if (ctx.history.isOpen()) ctx.history.out(); else apply(ctx, backOut(ctx.state)); });
  refs.shapes?.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', () => apply(ctx, setShape(ctx.state, button.dataset.shape)));
  });
}

// `features` says which parts are on; a part that is off was taken out of the page before this runs.
export function startLevels(model, features) {
  const ctx = { model, features, refs: refsOf(), state: start(), loop: null, history: null, openedAt: -Infinity };
  drawRows(ctx.refs, model, features, (index) => openRow(ctx, index));
  wire(ctx);
  ctx.refs.message.hidden = true;
  showLevel(ctx);
}
