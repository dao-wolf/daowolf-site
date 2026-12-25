// UI: the task cards, in three columns: To do, In progress, Done. Every task is on one card, in the column of its status.
import { tasksByStatus } from '../domain/initiatives.js';
import { el } from './dom.js';

const card = (model, task) => el('li', { className: 'card' }, [
  el('b', { text: task.name }),
  el('span', { className: 'card-phase', text: model.phases[task.phase] }),
  el('span', { className: 'card-who', text: task.who }),
]);

function column(model, { status, tasks }) {
  const list = tasks.length
    ? el('ul', { className: 'card-list' }, tasks.map((task) => card(model, task)))
    : el('p', { className: 'card-none', text: 'None' });
  return el('div', { className: 'col', attrs: { 'data-status': status } }, [el('h4', { text: status }), list]);
}

export function drawCards(cards, model, initiative) {
  cards.replaceChildren(...tasksByStatus(initiative).map((group) => column(model, group)));
}
