// Domain: facts worked out from a sample run (where an initiative is, what comes next, who works where, what its tasks are).
import { STATUSES } from './sample-run.js';

export { STATUSES };

// The stage an initiative is in, as a position among all the stages.
export function where(model, initiative) {
  if (!Number.isInteger(initiative.stage) || initiative.stage < 0) throw new Error('stage out of range');
  let first = 0;
  for (let phase = 0; phase < model.stages.length; phase += 1) {
    const stages = model.stages[phase];
    if (initiative.stage < first + stages.length) return { phase, stage: initiative.stage - first, stageName: stages[initiative.stage - first] };
    first += stages.length;
  }
  throw new Error('stage out of range');
}

export function milestoneStates(model, phase) {
  let nextFound = false;
  return model.milestones.map((m) => {
    if (phase > m.after) return 'd';
    if (!nextFound) { nextFound = true; return 'nx'; }
    return '';
  });
}

export const nextMilestone = (model, phase) => {
  const states = milestoneStates(model, phase);
  const at = states.indexOf('nx');
  return at < 0 ? 'none' : model.milestones[at].name;
};

export const workersIn = (initiative, phase) => initiative.workers.filter((w) => w.phases.includes(phase));
export const subAgentsIn = (worker, phase) => worker.subAgents.get(phase) || 0;

/* ---------- tasks and teams ---------- */

// The tasks of an initiative in the order of the statuses: [{ status, tasks }, ...].
export const tasksByStatus = (initiative) => STATUSES.map((status) => ({ status, tasks: initiative.tasks.filter((t) => t.status === status) }));

export const tasksInPhase = (initiative, phase) => initiative.tasks.filter((t) => t.phase === phase);

// Who works in one phase of one initiative.
export function teamIn(initiative, phase) {
  return {
    owner: initiative.owner.includes(phase),
    orchestrator: initiative.orchestrator.includes(phase),
    workers: workersIn(initiative, phase).map((w) => ({ name: w.name, subAgents: subAgentsIn(w, phase) })),
  };
}

// Agents are the orchestrator, the workers and their sub-agents. The owner is a person, so is not counted.
export const agentCount = (team) => (team.orchestrator ? 1 : 0) + team.workers.reduce((n, w) => n + 1 + w.subAgents, 0);

// The symbols of a team in the order they are drawn: the owner, the orchestrator, then each worker with its own sub-agents after it.
export const symbolOrder = (team) => [
  ...(team.owner ? ['owner'] : []),
  ...(team.orchestrator ? ['orchestrator'] : []),
  ...team.workers.flatMap((w) => ['worker', ...Array(w.subAgents).fill('sub')]),
];

export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const tasksWith = (initiative, status) => initiative.tasks.filter((t) => t.status === status);

// The line on an initiative's row: tasks in progress, the owner when there is one in the phase it is in, and its agents.
export function progressLine(model, initiative) {
  const team = teamIn(initiative, where(model, initiative).phase);
  const parts = [plural(tasksWith(initiative, 'In progress').length, 'task'), ...(team.owner ? ['owner'] : []), plural(agentCount(team), 'agent')];
  return `In progress: ${parts.join(', ')}`;
}

// The words on a phase's tile. `here` is the phase the initiative is in: later phases have not started.
export function phaseWords(initiative, phase, here) {
  if (phase > here) return 'Not started';
  const team = teamIn(initiative, phase);
  const agents = agentCount(team);
  return [team.owner ? 'Owner' : '', agents ? plural(agents, 'agent') : ''].filter(Boolean).join(', ') || 'No one active';
}

const TEAM_TITLES = [(name) => `${name}: who worked on it`, (name) => `${name}: who is working now`, (name) => `${name}: not started`];
const titleKind = (phase, here) => (phase === here ? 1 : phase < here ? 0 : 2);

// What the owner's box says: the owner is always the first box. With no task in the phase it says no decision was needed.
const ownerWords = (has, current) => (has ? 'Makes the decisions' : current ? 'No decision needed now' : 'No decision recorded');

// What a team picture shows for one phase: who works for whom. A role's words are its task in progress, if it has one.
export function teamPicture(model, initiative, phase) {
  const here = where(model, initiative).phase;
  const name = model.phases[phase];
  const title = TEAM_TITLES[titleKind(phase, here)](name);
  if (phase > here) return { title, started: false, owner: null, orchestrator: null, workers: [] };
  const team = teamIn(initiative, phase);
  const taskOf = (who) => tasksWith(initiative, 'In progress').find((t) => t.phase === phase && t.who.startsWith(who))?.name;
  return {
    title,
    started: true,
    owner: { words: ownerWords(team.owner, phase === here) },
    orchestrator: team.orchestrator ? { words: taskOf('Orchestrator') ?? 'Plans the work and hands it out' } : null,
    workers: team.workers.map((w) => ({ name: w.name, words: taskOf(w.name) ?? 'Does the work', subAgents: w.subAgents })),
  };
}

// The step an initiative is at must be a step of the run, and a stage step of the stage the initiative is in.
export function checkInitiativeSteps(model, run) {
  model.initiatives.forEach((initiative) => {
    const step = run.steps[initiative.step - 1];
    if (!step) throw new Error('bad initiative step: not a step of the run');
    // Stages are matched by their place in the run, not by their words, so a changed name cannot make them differ.
    const place = step.stage === null ? -1 : run.stages.findIndex((s) => s.key === step.stage);
    if (place !== initiative.stage) throw new Error("bad initiative step: its stage is not the initiative's stage");
  });
}
