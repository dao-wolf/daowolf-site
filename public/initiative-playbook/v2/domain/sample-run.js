// Domain: the sample run and its rules. Plain values and functions, nothing from the browser.
// The strict reader refuses anything unexpected, so the rest of the page can trust what it gets.

const MAX_TEXT = 120;

const isText = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_TEXT;
const isIndex = (v, size) => Number.isInteger(v) && v >= 0 && v < size;
const isList = (v, max) => Array.isArray(v) && v.length <= max;
const isRecord = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isPhaseList = (v, phaseCount) => isList(v, phaseCount) && v.every((p) => isIndex(p, phaseCount));
const need = (ok, what) => { if (!ok) throw new Error(`bad sample run: ${what}`); };

const ROLES = ['owner', 'orchestrator', 'worker', 'subAgent'];
const TASK_KEYS = ['name', 'phase', 'status', 'who'];
// The statuses of a task, in the order they are shown.
export const STATUSES = Object.freeze(['To do', 'In progress', 'Done']);
const MAX_TASKS = 40;
const MAX_STEP = 60;

// A task is a name, the phase it belongs to, its status and who has it.
function readTask(t, phaseCount) {
  need(isRecord(t), 'task');
  need(Object.keys(t).length === 4 && TASK_KEYS.every((k) => k in t), 'task keys');
  need(isText(t.name) && isText(t.who), 'task words');
  need(isIndex(t.phase, phaseCount), 'task phase');
  need(STATUSES.includes(t.status), 'task status');
  return { name: t.name, phase: t.phase, status: t.status, who: t.who };
}

// One entry of a worker's sub-agents: the phase (a whole number, as text) and how many.
function readSubAgent([phase, count], phaseCount) {
  need(/^\d+$/.test(phase) && isIndex(Number(phase), phaseCount), 'sub-agent phase');
  need(Number.isInteger(count) && count >= 1 && count <= 99, 'sub-agent count');
  return [Number(phase), count];
}

function readWorker(w, phaseCount) {
  need(w && isText(w.name) && isPhaseList(w.phases, phaseCount), 'worker');
  need(isRecord(w.subAgents), 'sub-agents');
  const subAgents = Object.entries(w.subAgents).map((entry) => readSubAgent(entry, phaseCount));
  return { name: w.name, phases: [...w.phases], subAgents: new Map(subAgents) };
}

// The name, the stage, what it waits on, the phases of its owner and orchestrator, and the size of its list of workers.
function checkInitiativeHead(i, ctx) {
  need(i && isText(i.name), 'initiative name');
  need(isIndex(i.stage, ctx.stageCount), 'initiative stage');
  need(i.waiting === null || isText(i.waiting), 'waiting');
  need(isPhaseList(i.owner, ctx.phaseCount) && isPhaseList(i.orchestrator, ctx.phaseCount), 'owner or orchestrator phases');
  need(isList(i.workers, 8), 'workers');
}

// The step is one of the run's, counted from 1. Whether its stage is the
// initiative's stage is checked against the run, in checkInitiativeSteps.
function checkInitiativeStep(i) {
  need(Number.isInteger(i.step) && i.step >= 1 && i.step <= MAX_STEP, 'initiative step');
  need(isList(i.tasks, MAX_TASKS), 'tasks');
}

// `ctx` holds what every initiative is checked against: the number of phases and the number of stages in all.
function readInitiative(i, ctx) {
  checkInitiativeHead(i, ctx);
  const workers = i.workers.map((w) => readWorker(w, ctx.phaseCount));
  checkInitiativeStep(i);
  const tasks = i.tasks.map((t) => readTask(t, ctx.phaseCount));
  return { name: i.name, stage: i.stage, step: i.step, waiting: i.waiting, owner: [...i.owner], orchestrator: [...i.orchestrator], workers, tasks };
}

function readInitiatives(raw, phaseCount) {
  const stageCount = raw.stages.reduce((n, s) => n + s.length, 0);
  return raw.initiatives.map((i) => readInitiative(i, { phaseCount, stageCount }));
}

const isLane = (lane) => lane && isText(lane.label) && isText(lane.short);
const isStageList = (s) => isList(s, 4) && s.length >= 1 && s.every(isText);
const isMilestone = (m, phaseCount) => m && isText(m.name) && isIndex(m.after, phaseCount);

function checkPhases(raw) {
  need(raw && typeof raw === 'object' && raw.schema === 1, 'schema');
  need(isList(raw.phases, 8) && raw.phases.length >= 2 && raw.phases.every(isText), 'phases');
}

function checkStages(raw, phaseCount) {
  need(isList(raw.stages, 8) && raw.stages.length === phaseCount, 'stages');
  need(raw.stages.every(isStageList), 'stage names');
}

function checkMilestonesAndLanes(raw, phaseCount) {
  need(isList(raw.milestones, 8) && raw.milestones.every((m) => isMilestone(m, phaseCount)), 'milestones');
  need(raw.lanes && ROLES.every((r) => isLane(raw.lanes[r])), 'lanes');
  need(isList(raw.initiatives, 20) && raw.initiatives.length >= 1, 'initiatives');
}

// A copy of the parts of the run that are not initiatives.
function copyRun(raw) {
  return {
    phases: [...raw.phases],
    stages: raw.stages.map((s) => [...s]),
    milestones: raw.milestones.map((m) => ({ name: m.name, after: m.after })),
    lanes: Object.fromEntries(ROLES.map((r) => [r, { label: raw.lanes[r].label, short: raw.lanes[r].short }])),
  };
}

export function readSample(raw) {
  checkPhases(raw);
  const phaseCount = raw.phases.length;
  checkStages(raw, phaseCount);
  checkMilestonesAndLanes(raw, phaseCount);
  const initiatives = readInitiatives(raw, phaseCount);
  return { ...copyRun(raw), initiatives };
}
