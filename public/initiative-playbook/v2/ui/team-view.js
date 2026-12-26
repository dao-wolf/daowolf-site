// UI: the team picture under the tiles: boxes joined by lines, the owner, then the orchestrator, then the workers of one phase,
// with what each is doing. It draws what teamPicture() in the domain gives and works out nothing itself.
import { el } from './dom.js';
import { KEY_WORDS, symbol } from './symbols.js';

const node = (kind, name, words, extra = []) => el('div', { className: `node node-${kind}` }, [
  symbol(kind),
  el('span', { className: 'node-text' }, [el('b', { text: name }), el('span', { text: words }), ...extra]),
]);

function subAgents(count) {
  if (!count) return [];
  const dots = el('span', { className: 'subs' }, Array.from({ length: count }, () => symbol('sub')));
  return [el('span', { className: 'subs-line' }, [dots, el('span', { text: `${count} sub-agent${count === 1 ? '' : 's'} helping` })])];
}

const level = (nodes) => el('div', { className: 'level' }, nodes);

// `picture` is what teamPicture() gave for one phase.
export function drawTeam(team, picture) {
  const parts = [el('h4', { className: 'team-title', text: picture.title })];
  if (!picture.started) {
    parts.push(el('p', { className: 'team-empty', text: 'No one is working on this phase yet.' }));
  } else {
    const levels = [level([node('owner', KEY_WORDS.owner, picture.owner.words)])];
    if (picture.orchestrator) levels.push(level([node('orchestrator', KEY_WORDS.orchestrator, picture.orchestrator.words)]));
    if (picture.workers.length) levels.push(level(picture.workers.map((w) => node('worker', w.name, w.words, subAgents(w.subAgents)))));
    parts.push(el('div', { className: 'levels' }, levels));
  }
  team.replaceChildren(...parts);
}
