// UI: all initiatives, one row each. A row is a button that opens its initiative.
// Text goes onto the page with textContent or element creation, never by joining HTML strings.
import { milestoneStates, nextMilestone, progressLine, symbolOrder, teamIn, where } from '../domain/initiatives.js';
import { el } from './dom.js';
import { symbolKey, symbolRow } from './symbols.js';

// The small bar: one tick for each Stage (done, now, next), then the Milestones between them.
function rowBar(model, initiative, states) {
  let position = 0;
  const phases = model.stages.map((stages) => el('span', { className: 'ph' }, stages.map(() => {
    const mark = position < initiative.stage ? 'd' : position === initiative.stage ? 'on' : position === initiative.stage + 1 ? 'nx' : '';
    position += 1;
    return el('i', { className: `st ${mark}`.trim() });
  })));
  const marks = model.milestones.map((m, k) => {
    const mark = el('i', { className: `ms ${states[k]}`.trim() });
    mark.style.setProperty('--k', String(m.after + 1));
    return mark;
  });
  return el('span', { className: 'ir-bar', attrs: { 'aria-hidden': 'true' } }, [...phases, ...marks]);
}

// The words of a row: where it is now, what comes next, and what it waits on.
function rowText(model, initiative, here) {
  const now = `${model.phases[here.phase]} phase, ${here.stageName}`;
  const parts = [
    el('span', { className: 'ir-now' }, [el('b', { text: 'Now:' }), document.createTextNode(` ${now}`)]),
    el('span', { className: 'ir-next' }, [el('b', { text: 'Next:' }), document.createTextNode(` ${nextMilestone(model, here.phase)}`)]),
  ];
  if (initiative.waiting) parts.push(el('span', { className: 'ir-wait', text: `Waiting on: ${initiative.waiting}` }));
  parts.push(el('span', { className: 'ir-go', text: 'Open \u203A', attrs: { 'aria-hidden': 'true' } }));
  return el('span', { className: 'ir-text' }, parts);
}

// Who is working now, and how much: the symbols of the team of the phase the initiative is in, and a count from the data.
function teamLine(model, initiative) {
  const team = teamIn(initiative, where(model, initiative).phase);
  return el('span', { className: 'ir-team' }, [
    symbolRow(symbolOrder(team)),
    el('span', { className: 'ir-count', text: progressLine(model, initiative) }),
  ]);
}

// `view` holds what every row shares: the model, whether the rows show their team, and `open`.
function buildRow(view, initiative, index) {
  const { model, team, open } = view;
  const here = where(model, initiative);
  const content = [
    el('span', { className: 'ir-name' }, [el('b', { text: initiative.name })]),
    rowBar(model, initiative, milestoneStates(model, here.phase)),
  ];
  if (team) content.push(teamLine(model, initiative));
  content.push(rowText(model, initiative, here));
  const button = el('button', { className: 'ir', attrs: { type: 'button', 'data-index': index } }, content);
  button.addEventListener('click', () => open(index));
  return el('li', {}, [button]);
}

// The key of the list names the team symbols too, but only while the rows show them.
function drawSymbolKey(rowKey, team) {
  rowKey.querySelectorAll('.key-sym').forEach((item) => item.remove());
  if (!team) return;
  symbolKey().forEach((item) => { item.classList.add('key-sym'); rowKey.append(item); });
}

// Draws the heads and the rows into the elements the page has. `open(index)` is called when a row is chosen.
export function drawRows({ heads, list, rowKey }, model, features, open) {
  const view = { model, team: features.isOn('row-team'), open };
  heads.replaceChildren(...model.phases.map((name) => el('span', { text: name })));
  list.replaceChildren(...model.initiatives.map((initiative, index) => buildRow(view, initiative, index)));
  drawSymbolKey(rowKey, view.team);
}

// Puts the focus back on the row the visitor came from.
export const focusRow = (list, index) => list.querySelector(`.ir[data-index="${index}"]`)?.focus();
