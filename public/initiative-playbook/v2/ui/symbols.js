// UI: the symbols for who is working, drawn in one place. Owner is a person, the orchestrator is a ring,
// a worker is a circle and a sub-agent is a small dot. A symbol always comes with words (the key, a tile, a team node),
// so colour and shape are never the only way to tell them apart. Colours come from the roles in tokens.css.
import { el } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const SHAPES = {
  owner: [['circle', { cx: 10, cy: 6.5, r: 3.6 }], ['path', { d: 'M3.5 17c0-4 3-6 6.5-6s6.5 2 6.5 6z' }]],
  orchestrator: [['circle', { cx: 10, cy: 10, r: 6.8, class: 'ring' }], ['circle', { cx: 10, cy: 10, r: 2.2 }]],
  worker: [['circle', { cx: 10, cy: 10, r: 6 }]],
  sub: [['circle', { cx: 10, cy: 10, r: 6 }]],
};

// The words that go with each symbol, in the order the key lists them.
export const KEY_WORDS = Object.freeze({
  owner: 'Owner, a person',
  orchestrator: 'Orchestrator',
  worker: 'Worker',
  sub: 'Sub-agent',
});

function part([tag, attributes]) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)));
  return node;
}

// One symbol. It is decoration: what it stands for is said in words next to it.
export function symbol(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', `sym sym-${kind}`);
  svg.setAttribute('data-kind', kind);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.append(...SHAPES[kind].map(part));
  return svg;
}

// The symbols of a team, in the order symbolOrder() in the domain gives: the owner, the orchestrator, then each worker with its
// own sub-agents after it. A worker and its sub-agents are drawn together, so the eye sees whom each sub-agent helps.
export function symbolRow(order) {
  const parts = [];
  order.forEach((kind) => {
    if (kind === 'worker') parts.push(el('span', { className: 'sym-w' }, [symbol('worker')]));
    else if (kind === 'sub') parts[parts.length - 1].append(symbol('sub'));
    else parts.push(symbol(kind));
  });
  return el('span', { className: 'symbols', attrs: { 'aria-hidden': 'true' } }, parts);
}

// The key: each symbol with its words.
export const symbolKey = () => Object.entries(KEY_WORDS).map(([kind, words]) => el('li', {}, [symbol(kind), document.createTextNode(words)]));
