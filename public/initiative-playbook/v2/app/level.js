// App: which Level a visitor is on (all initiatives, or one initiative), which team is open and which shape the
// drawing has. One small value; every action gives a new one and never changes the one it was given.
// It knows nothing about the page. Nothing here is saved anywhere.

const SHAPES = ['diamond', 'loop'];
const isIndex = (value, size) => Number.isInteger(value) && value >= 0 && value < size;

export const start = () => ({ level: 'all', initiative: null, from: null, team: null, shape: 'diamond' });

// Open one initiative. No team is open yet; `from` is the row to come back to.
export function open(state, index, count) {
  if (!isIndex(index, count)) throw new Error('not an initiative');
  return { ...state, level: 'one', initiative: index, from: index, team: null };
}

// Back out to all initiatives, which closes the team.
export const backOut = (state) => (state.level === 'all' ? state : { ...state, level: 'all', initiative: null, team: null });

// The tile of a phase: opens its team, closes it if it is the open one, swaps it if another is open.
export function toggleTeam(state, phase, phaseCount) {
  if (state.level !== 'one') throw new Error('no initiative is open');
  if (!isIndex(phase, phaseCount)) throw new Error('not a phase');
  return { ...state, team: state.team === phase ? null : phase };
}

export function setShape(state, shape) {
  if (!SHAPES.includes(shape)) throw new Error('unknown shape');
  return { ...state, shape };
}
