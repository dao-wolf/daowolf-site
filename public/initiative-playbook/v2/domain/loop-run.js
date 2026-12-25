// Domain: the Loop run (Phases, Stages, Milestones, Steps, Passes) and the rules that keep it true.
// Plain values and functions. The strict reader checks every rule once, when the run is made,
// so the rest of the page can trust what it gets.
//
// Words (one meaning each): Phase, Stage, Milestone; Step (one of the 25); Move (Forward, Back, Iterate);
// Loop (1 or 2); Pass (one diamond, opened then closed); Item (a problem, a solution option or a delivery slice);
// Found (Items when a Pass is widest); Selected (Items that carry on when it closes);
// Carried (the Items that go back with a Back or Iterate Move: the Selected Items of the last Pass before it).

const MAX_TEXT = 200;
const MAX_ITEMS = 20;
export const MOVES = ['Forward', 'Back', 'Iterate'];
export const ITEM_KINDS = ['problem', 'solution option', 'delivery slice'];
export const BETWEEN_STAGES = 'Between stages';
export const NO_MILESTONE = 'none';

const isText = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_TEXT;
const isCount = (v, max) => Number.isInteger(v) && v >= 1 && v <= max;
const isIndex = (v, size) => Number.isInteger(v) && v >= 0 && v < size;
const isList = (v, min, max) => Array.isArray(v) && v.length >= min && v.length <= max;
const need = (ok, what) => { if (!ok) throw new Error(`bad loop run: ${what}`); };
const needKeys = (list, what) => need(new Set(list.map((x) => x.key)).size === list.length, `${what} keys repeat`);

function readStages(raw, phaseCount) {
  need(isList(raw, 1, 12), 'stages');
  const stages = raw.map((s) => {
    need(s && isText(s.key) && isText(s.name) && isIndex(s.phase, phaseCount), 'stage');
    need(isList(s.label, 1, 2) && s.label.every(isText), 'stage label');
    return { key: s.key, phase: s.phase, name: s.name, label: [...s.label] };
  });
  needKeys(stages, 'stage');
  return stages;
}

// A Milestone sits between two Stages that follow each other (or after the last one).
function readMilestones(raw, stages, phaseCount) {
  need(isList(raw, 1, 8), 'milestones');
  const milestones = raw.map((m) => {
    need(m && isText(m.key) && isText(m.name) && isIndex(m.phase, phaseCount), 'milestone');
    need(isList(m.label, 1, 2) && m.label.every(isText), 'milestone label');
    const at = stages.findIndex((s) => s.key === m.after);
    need(at >= 0, 'milestone is after an unknown stage');
    const next = stages[at + 1] ? stages[at + 1].key : null;
    need(m.before === next, 'milestone is not between two stages that follow each other');
    return { key: m.key, phase: m.phase, name: m.name, label: [...m.label], after: m.after, before: m.before };
  });
  needKeys(milestones, 'milestone');
  return milestones;
}

// A Pass can not select more Items than it found.
function readPasses(raw) {
  need(isList(raw, 1, 20), 'passes');
  return raw.map((p) => {
    need(p && ITEM_KINDS.includes(p.items), 'kind of item');
    need(isCount(p.found, MAX_ITEMS) && isCount(p.selected, MAX_ITEMS), 'counts');
    need(p.selected <= p.found, 'a pass selects more than it found');
    return { items: p.items, found: p.found, selected: p.selected };
  });
}

// A Step names exactly one of a Stage of its Phase or a Milestone of its Phase.
function needStepTarget(s, run) {
  need((s.stage === null) !== (s.milestone === null), 'a step names one stage or one milestone');
  if (s.stage !== null) need(run.stages.some((x) => x.key === s.stage && x.phase === s.phase), 'step stage is unknown or in another phase');
  else need(run.milestones.some((x) => x.key === s.milestone && x.phase === s.phase), 'step milestone is unknown or in another phase');
}

// The loop number stays or goes up by one, and the first Step is in loop 1.
function needStepLoop(s, loop, index) {
  need(Number.isInteger(s.loop) && s.loop >= loop && s.loop <= loop + 1 && (index > 0 || s.loop === 1), 'loop');
}

// Every Step names a known Phase and exactly one of a Stage of that Phase or a Milestone of that Phase.
function readSteps(raw, run) {
  need(isList(raw, 1, 60), 'steps');
  let loop = 1;
  return raw.map((s, index) => {
    need(s && isIndex(s.phase, run.phases.length), 'step phase');
    needStepTarget(s, run);
    need(MOVES.includes(s.move), 'move');
    needStepLoop(s, loop, index);
    need(isText(s.caption), 'caption');
    loop = s.loop;
    return { phase: s.phase, stage: s.stage, milestone: s.milestone, move: s.move, loop: s.loop, caption: s.caption };
  });
}

export function readLoopRun(raw) {
  need(raw && typeof raw === 'object' && !Array.isArray(raw) && raw.schema === 1, 'schema');
  need(isList(raw.phases, 2, 8) && raw.phases.every(isText), 'phases');
  const run = { phases: [...raw.phases] };
  run.stages = readStages(raw.stages, run.phases.length);
  run.milestones = readMilestones(raw.milestones, run.stages, run.phases.length);
  run.passes = readPasses(raw.passes);
  run.steps = readSteps(raw.steps, run);
  carriedItems(run);
  return run;
}

export const passTable = (run) => run.passes.map((p) => ({ ...p }));

// Carried, one number for each Back or Iterate Move, in order. A Pass closes at each Milestone after the first
// (the first one opens the run), so the last Pass before a Move is numbered by the Milestones passed so far.
export function carriedItems(run) {
  const first = run.milestones[0].key;
  let closed = 0;
  const carried = [];
  run.steps.forEach((step) => {
    if (step.milestone !== null && step.milestone !== first) closed += 1;
    if (step.move === 'Forward') return;
    need(closed < run.passes.length, 'a Back or Iterate Move has no pass before it');
    carried.push(run.passes[closed].selected);
  });
  return carried;
}

// What the readout shows for one Step.
export function describeStep(run, index) {
  const step = run.steps[index];
  const stage = step.stage === null ? null : run.stages.find((s) => s.key === step.stage);
  const milestone = step.milestone === null ? null : run.milestones.find((m) => m.key === step.milestone);
  return {
    phase: run.phases[step.phase],
    stage: stage ? stage.name : BETWEEN_STAGES,
    milestone: milestone ? milestone.name : NO_MILESTONE,
    move: step.move,
    loop: String(step.loop),
    caption: step.caption,
  };
}

/* ---------- the ledger of Moves and what has been visited ---------- */

const CHIPS_SHOWN = 6;
const GLYPH = { start: '\u25CF', forward: '\u2192', milestone: '\u25C6', back: '\u21A9' };

const stepName = (run, step) => (step.milestone !== null
  ? run.milestones.find((m) => m.key === step.milestone).name
  : run.stages.find((s) => s.key === step.stage).name);

function chipAt(run, index) {
  const step = run.steps[index];
  const name = stepName(run, step);
  if (index === 0) return { kind: 'forward', glyph: GLYPH.start, text: name, title: `Start: ${name}` };
  const previous = run.steps[index - 1];
  const from = stepName(run, previous);
  if (previous.loop !== step.loop) {
    return { kind: 'back', glyph: GLYPH.back, text: `${run.phases[0]}, Loop ${step.loop} starts`, title: `${from} back to ${run.phases[0]}` };
  }
  if (step.move !== 'Forward') {
    return { kind: 'back', glyph: GLYPH.back, text: `${step.move === 'Iterate' ? 'iterate' : 'back'} to ${name}`, title: `${from} back to ${name}` };
  }
  return { kind: 'forward', glyph: step.milestone !== null ? GLYPH.milestone : GLYPH.forward, text: name, title: `${from} to ${name}` };
}

// The Steps taken so far in this Loop, newest last: the last six, and a count of the earlier ones.
export function ledgerAt(run, index) {
  const loop = run.steps[index].loop;
  let first = 0;
  while (first < index && run.steps[first].loop !== loop) first += 1;
  const from = Math.max(first, index - (CHIPS_SHOWN - 1));
  const chips = [];
  for (let j = from; j <= index; j += 1) chips.push({ ...chipAt(run, j), current: j === index });
  return { earlier: from - first, chips };
}

// Which Stages and Milestones were seen before this Step in the same Loop, and how often each Stage was visited up to it.
export function visitsAt(run, index) {
  const loop = run.steps[index].loop;
  const sameLoop = run.steps.slice(0, index + 1).filter((s) => s.loop === loop);
  const before = sameLoop.slice(0, -1);
  const visits = new Map();
  sameLoop.forEach((s) => { if (s.stage !== null) visits.set(s.stage, (visits.get(s.stage) || 0) + 1); });
  return {
    seenStages: new Set(before.filter((s) => s.stage !== null).map((s) => s.stage)),
    seenMilestones: new Set(before.filter((s) => s.milestone !== null).map((s) => s.milestone)),
    visits,
  };
}
