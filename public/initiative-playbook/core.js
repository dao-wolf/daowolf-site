// Pure, DOM-free logic for the Triple Diamond Initiative Playbook.
// Everything here is deterministic and unit-tested; the web component only renders it.

export const SCHEMA_VERSION = 2;
const SHAPES = ['half', 'diamond', 'kite-start', 'kite-end'];
// An emoji is a short string. 16 UTF-16 units fit every emoji in the site's pack (2 each) and
// joined sequences such as a family (11), and leave no room for markup of any use.
const MAX_EMOJI_LENGTH = 16;

export class PlaybookError extends Error {}

const clone = (value) => JSON.parse(JSON.stringify(value));
const today = () => new Date().toISOString().slice(0, 10);

/** Check a pack's shape and references. Throws PlaybookError naming the first problem. */
export function validatePack(pack) {
  const name = pack && typeof pack === 'object' && pack.id ? pack.id : '?';
  const fail = (message) => { throw new PlaybookError(`pack "${name}": ${message}`); };
  if (!pack || typeof pack !== 'object') fail('not an object');
  for (const key of ['id', 'name']) {
    if (typeof pack[key] !== 'string' || !pack[key]) fail(`missing "${key}"`);
  }
  for (const key of ['phases', 'milestones', 'goals', 'activities', 'signals', 'markers']) {
    if (!Array.isArray(pack[key])) fail(`"${key}" must be a list`);
  }
  const phaseIds = new Set();
  for (const phase of pack.phases) {
    if (!phase.id || !phase.label) fail('every phase needs an id and a label');
    if (phaseIds.has(phase.id)) fail(`duplicate phase "${phase.id}"`);
    if (!SHAPES.includes(phase.shape)) fail(`phase "${phase.id}": shape must be one of ${SHAPES.join(', ')}`);
    phaseIds.add(phase.id);
  }
  const itemIds = new Set();
  for (const kind of ['goals', 'activities']) {
    for (const item of pack[kind]) {
      if (!item.id || !item.label) fail(`every entry in "${kind}" needs an id and a label`);
      if (itemIds.has(item.id)) fail(`duplicate id "${item.id}"`);
      if (!phaseIds.has(item.phase)) fail(`${kind} "${item.id}" points at unknown phase "${item.phase}"`);
      itemIds.add(item.id);
    }
  }
  for (const milestone of pack.milestones) {
    if (!milestone.id || !milestone.label) fail('every milestone needs an id and a label');
    if (!phaseIds.has(milestone.after)) fail(`milestone "${milestone.id}" points at unknown phase "${milestone.after}"`);
  }
  for (const kind of ['signals', 'markers']) {
    const ids = new Set();
    for (const entry of pack[kind]) {
      if (!entry.id || !entry.label || !entry.emoji) fail(`every entry in "${kind}" needs an id, a label and an emoji`);
      if (typeof entry.emoji !== 'string' || entry.emoji.length > MAX_EMOJI_LENGTH) {
        fail(`"${kind}" entry "${entry.id}": the emoji must be a string of at most ${MAX_EMOJI_LENGTH} characters`);
      }
      if (ids.has(entry.id)) fail(`duplicate ${kind} id "${entry.id}"`);
      ids.add(entry.id);
    }
  }
  return pack;
}

export function newInitiative(pack, title = 'Untitled initiative') {
  return { schema: SCHEMA_VERSION, pack: pack.id, title, statement: '', created: today(), items: {} };
}

const failInitiative = (message) => { throw new PlaybookError(`initiative: ${message}`); };

/** A plain object: not null, not a list. */
function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false;
  return !Array.isArray(value);
}

/** One item's saved state must be an object whose lists are lists. */
function validateEntryShape(id, entry) {
  if (!isPlainObject(entry)) failInitiative(`item "${id}" is not an object`);
  for (const key of ['signals', 'markers', 'comments']) {
    if (entry[key] != null && !Array.isArray(entry[key])) failInitiative(`item "${id}": "${key}" must be a list`);
  }
}

function validateEntryText(id, entry) {
  if (entry.owner != null && typeof entry.owner !== 'string') failInitiative(`item "${id}" has an owner that is not text`);
  if (entry.agreed != null && !['yes', 'no'].includes(entry.agreed)) failInitiative(`item "${id}" has agreement "${entry.agreed}"`);
}

function validateKnownIds(id, kind, values, knownIds) {
  for (const value of values) {
    if (!knownIds.has(value)) failInitiative(`item "${id}" has unknown ${kind} "${value}"`);
  }
}

function validateComments(id, comments) {
  for (const comment of comments) {
    if (!comment || typeof comment !== 'object') failInitiative(`item "${id}" has a comment that is not an object`);
    if (typeof comment.text !== 'string') failInitiative(`item "${id}" has a comment without text`);
    if (typeof comment.at !== 'string') failInitiative(`item "${id}" has a comment without a date`);
  }
}

function validateEntry(id, entry, known) {
  validateEntryShape(id, entry);
  validateEntryText(id, entry);
  validateKnownIds(id, 'signal', entry.signals || [], known.signals);
  validateKnownIds(id, 'marker', entry.markers || [], known.markers);
  validateComments(id, entry.comments || []);
}

/** Check an initiative against its pack. Unknown ids fail loudly rather than vanish silently. */
export function validateInitiative(pack, initiative) {
  if (!initiative || typeof initiative !== 'object') failInitiative('not an object');
  if (initiative.schema !== SCHEMA_VERSION) failInitiative(`unsupported schema ${initiative.schema}`);
  if (typeof initiative.title !== 'string') failInitiative('missing title');
  if (!isPlainObject(initiative.items)) failInitiative('missing items');
  const known = {
    items: new Set([...pack.goals, ...pack.activities].map((item) => item.id)),
    signals: new Set(pack.signals.map((signal) => signal.id)),
    markers: new Set(pack.markers.map((marker) => marker.id)),
  };
  for (const [id, entry] of Object.entries(initiative.items)) {
    if (!known.items.has(id)) failInitiative(`item "${id}" is not in pack "${pack.id}"`);
    validateEntry(id, entry, known);
  }
  return initiative;
}

const EMPTY = { agreed: null, signals: [], markers: [], owner: '', comments: [] };

export const itemState = (initiative, id) => ({ ...EMPTY, ...(initiative.items[id] || {}) });

export function findItem(pack, id) {
  const goal = pack.goals.find((item) => item.id === id);
  if (goal) return { ...goal, kind: 'goal' };
  const activity = pack.activities.find((item) => item.id === id);
  return activity ? { ...activity, kind: 'activity' } : null;
}

export const itemsInPhase = (pack, phaseId) => [
  ...pack.goals.filter((item) => item.phase === phaseId),
  ...pack.activities.filter((item) => item.phase === phaseId),
];

function patchItem(initiative, id, patch) {
  // No item is open: there is nothing to change, and an entry under no id would break the next load.
  if (typeof id !== 'string' || !id) return initiative;
  const next = clone(initiative);
  next.items[id] = { ...itemState(initiative, id), ...patch };
  return next;
}

/** Yes or No for this initiative. Choosing the current answer again clears it. */
export function setAgreement(initiative, id, value) {
  const current = itemState(initiative, id).agreed;
  return patchItem(initiative, id, { agreed: current === value ? null : value });
}

function toggleIn(list, value) {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

export const toggleSignal = (initiative, id, signal) =>
  patchItem(initiative, id, { signals: toggleIn(itemState(initiative, id).signals, signal) });

export const toggleMarker = (initiative, id, marker) =>
  patchItem(initiative, id, { markers: toggleIn(itemState(initiative, id).markers, marker) });

export const setOwner = (initiative, id, owner) =>
  patchItem(initiative, id, { owner: String(owner || '').trim() });

export function addComment(initiative, id, text, at = new Date().toISOString()) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return initiative;
  return patchItem(initiative, id, { comments: [...itemState(initiative, id).comments, { at, text: trimmed }] });
}

/**
 * The main heat or cold map: how much of each phase was selected for this initiative.
 * "cold": nothing selected, so the phase is empty. "cool": a few. "warm": around half.
 * "hot": most or all of it. An empty phase is often the most telling thing on the board.
 */
export function coverageMap(pack, initiative) {
  return pack.phases.map((phase) => {
    const count = (list) => {
      const items = list.filter((item) => item.phase === phase.id);
      return { total: items.length, selected: items.filter((item) => itemState(initiative, item.id).agreed === 'yes').length };
    };
    const goals = count(pack.goals);
    const activities = count(pack.activities);
    const selected = goals.selected + activities.selected;
    const total = goals.total + activities.total;
    const ratio = total ? selected / total : 0;
    const level = selected === 0 ? 'cold' : ratio < 1 / 3 ? 'cool' : ratio < 2 / 3 ? 'warm' : 'hot';
    return { phase: phase.id, goals, activities, selected, total, level };
  });
}

/**
 * The emoji heat map: where friction concentrates, from the friction emojis alone
 * (frustration, no engagement, confusion). It is a different map from the heat and cold map,
 * which is about what was selected. "hot": the phase(s) with the most friction on the board.
 * "warm": some friction, but less than the hottest phase. "quiet": no friction flagged.
 * Energy emojis are counted alongside but never add heat.
 * It does not predict delivery metrics. It tells you where to look.
 */
export function emojiMap(pack, initiative) {
  const friction = pack.signals.filter((signal) => signal.friction);
  const rows = pack.phases.map((phase) => {
    const states = itemsInPhase(pack, phase.id).map((item) => itemState(initiative, item.id));
    const counts = Object.fromEntries(pack.signals.map((signal) => [signal.id,
      states.reduce((sum, state) => sum + (state.signals.includes(signal.id) ? 1 : 0), 0)]));
    const frictionCount = friction.reduce((sum, signal) => sum + counts[signal.id], 0);
    const energy = pack.signals.filter((signal) => !signal.friction).reduce((sum, signal) => sum + counts[signal.id], 0);
    return { phase: phase.id, counts, friction: frictionCount, energy };
  });
  const most = Math.max(0, ...rows.map((row) => row.friction));
  return rows.map((row) => ({
    ...row,
    level: row.friction === 0 ? 'quiet' : row.friction === most ? 'hot' : 'warm',
  }));
}

/** Markdown with YAML frontmatter, so an exported initiative can live as a note. */
export function toMarkdown(pack, initiative, exportedOn = today()) {
  const signals = new Map(pack.signals.map((signal) => [signal.id, signal]));
  const markers = new Map(pack.markers.map((marker) => [marker.id, marker]));
  const emoji = new Map(emojiMap(pack, initiative).map((row) => [row.phase, row]));
  const coverage = new Map(coverageMap(pack, initiative).map((row) => [row.phase, row]));
  const lines = [
    '---',
    'type: initiative',
    `title: ${JSON.stringify(initiative.title)}`,
    `statement: ${JSON.stringify(initiative.statement || '')}`,
    `pack: ${JSON.stringify(pack.id)}`,
    `exported: ${exportedOn}`,
    '---',
    '',
    `# ${initiative.title}`,
  ];
  if (initiative.statement) lines.push('', `**Problem or opportunity:** ${initiative.statement}`);
  lines.push('', `_${pack.name}, exported ${exportedOn}._`);
  const describe = (item) => {
    const state = itemState(initiative, item.id);
    const tags = [...state.signals.map((id) => signals.get(id)), ...state.markers.map((id) => markers.get(id))]
      .filter(Boolean).map((entry) => `${entry.emoji} ${entry.label}`);
    const extras = [state.owner ? `owner: ${state.owner}` : '', tags.join(', ')].filter(Boolean).join(' · ');
    const out = [`- ${item.label}${extras ? ` (${extras})` : ''}`];
    for (const comment of state.comments) out.push(`  - ${comment.at.slice(0, 10)}: ${comment.text.replace(/\n+/g, ' ')}`);
    return out;
  };
  for (const phase of pack.phases) {
    const row = emoji.get(phase.id);
    const cover = coverage.get(phase.id);
    const items = itemsInPhase(pack, phase.id);
    const yes = items.filter((item) => itemState(initiative, item.id).agreed === 'yes');
    const no = items.filter((item) => itemState(initiative, item.id).agreed === 'no');
    const open = items.filter((item) => {
      const state = itemState(initiative, item.id);
      return state.agreed == null && (state.signals.length || state.markers.length || state.comments.length || state.owner);
    });
    lines.push('', `## ${phase.label}${phase.subtitle ? `: ${phase.subtitle}` : ''}`, '',
      `Heat and cold: **${cover.level}** (${cover.goals.selected} of ${cover.goals.total} phase goals, ${cover.activities.selected} of ${cover.activities.total} activities selected)`,
      `Emoji heat: **${row.level}** (${pack.signals.map((signal) => `${signal.emoji} ${row.counts[signal.id]}`).join(', ')})`);
    if (yes.length) lines.push('', '**Yes, for this initiative**', ...yes.flatMap(describe));
    if (open.length) lines.push('', '**Not decided yet**', ...open.flatMap(describe));
    if (no.length) lines.push('', '**Not for this initiative**', ...no.flatMap(describe));
  }
  return `${lines.join('\n')}\n`;
}
