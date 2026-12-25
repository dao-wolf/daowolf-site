// Domain: the sample run and its rules. Plain values and functions, nothing from the browser.
// The strict reader refuses anything unexpected, so the rest of the page can trust what it gets.

const MAX_TEXT = 120;

const isText = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_TEXT;
const isIndex = (v, size) => Number.isInteger(v) && v >= 0 && v < size;
const isList = (v, max) => Array.isArray(v) && v.length <= max;
const need = (ok, what) => { if (!ok) throw new Error(`bad sample run: ${what}`); };

const ROLES = ['owner', 'orchestrator', 'worker', 'subAgent'];
// The statuses of a task, in the order they are shown.
export const STATUSES = Object.freeze(['To do', 'In progress', 'Done']);
const MAX_TASKS = 40;
const MAX_STEP = 60;

// A task is a name, the phase it belongs to, its status and who has it.
function readTask(t, phaseCount) {
  need(t && typeof t === 'object' && !Array.isArray(t), 'task');
  need(Object.keys(t).length === 4 && ['name', 'phase', 'status', 'who'].every((k) => k in t), 'task keys');
  need(isText(t.name) && isText(t.who), 'task words');
  need(isIndex(t.phase, phaseCount), 'task phase');
  need(STATUSES.includes(t.status), 'task status');
  return { name: t.name, phase: t.phase, status: t.status, who: t.who };
}

function readWorker(w, phaseCount, phaseList) {
  need(w && isText(w.name) && phaseList(w.phases), 'worker');
  need(w.subAgents && typeof w.subAgents === 'object' && !Array.isArray(w.subAgents), 'sub-agents');
  const subAgents = Object.entries(w.subAgents).map(([phase, count]) => {
    need(/^\d+$/.test(phase) && isIndex(Number(phase), phaseCount), 'sub-agent phase');
    need(Number.isInteger(count) && count >= 1 && count <= 99, 'sub-agent count');
    return [Number(phase), count];
  });
  return { name: w.name, phases: [...w.phases], subAgents: new Map(subAgents) };
}

export function readSample(raw) {
  need(raw && typeof raw === 'object' && raw.schema === 1, 'schema');
  need(isList(raw.phases, 8) && raw.phases.length >= 2 && raw.phases.every(isText), 'phases');
  const phaseCount = raw.phases.length;
  need(isList(raw.stages, 8) && raw.stages.length === phaseCount, 'stages');
  need(raw.stages.every((s) => isList(s, 4) && s.length >= 1 && s.every(isText)), 'stage names');
  need(isList(raw.milestones, 8) && raw.milestones.every((m) => m && isText(m.name) && isIndex(m.after, phaseCount)), 'milestones');
  need(raw.lanes && ROLES.every((r) => raw.lanes[r] && isText(raw.lanes[r].label) && isText(raw.lanes[r].short)), 'lanes');
  need(isList(raw.initiatives, 20) && raw.initiatives.length >= 1, 'initiatives');

  const stageCount = raw.stages.reduce((n, s) => n + s.length, 0);
  const phaseList = (v) => isList(v, phaseCount) && v.every((p) => isIndex(p, phaseCount));

  const initiatives = raw.initiatives.map((i) => {
    need(i && isText(i.name), 'initiative name');
    need(isIndex(i.stage, stageCount), 'initiative stage');
    need(i.waiting === null || isText(i.waiting), 'waiting');
    need(phaseList(i.owner) && phaseList(i.orchestrator), 'owner or orchestrator phases');
    need(isList(i.workers, 8), 'workers');
    const workers = i.workers.map((w) => readWorker(w, phaseCount, phaseList));
    // The step is one of the run's, counted from 1. Whether its stage is the
    // initiative's stage is checked against the run, in checkInitiativeSteps.
    need(Number.isInteger(i.step) && i.step >= 1 && i.step <= MAX_STEP, 'initiative step');
    need(isList(i.tasks, MAX_TASKS), 'tasks');
    const tasks = i.tasks.map((t) => readTask(t, phaseCount));
    return { name: i.name, stage: i.stage, step: i.step, waiting: i.waiting, owner: [...i.owner], orchestrator: [...i.orchestrator], workers, tasks };
  });

  return {
    phases: [...raw.phases],
    stages: raw.stages.map((s) => [...s]),
    milestones: raw.milestones.map((m) => ({ name: m.name, after: m.after })),
    lanes: Object.fromEntries(ROLES.map((r) => [r, { label: raw.lanes[r].label, short: raw.lanes[r].short }])),
    initiatives,
  };
}
