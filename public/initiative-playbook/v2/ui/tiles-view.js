// UI: the five phase tiles, one for each Phase, and the key to the symbols under them.
// A tile is a button: it opens (or closes, or swaps) the team of its phase.
import { phaseWords, symbolOrder, teamIn, where } from '../domain/initiatives.js';
import { el } from './dom.js';
import { symbolKey, symbolRow } from './symbols.js';

// `view` holds what every tile shares: the model, the initiative, the phase it is in (`here`) and `choose`.
function buildTile(view, phase) {
  const { model, initiative, here, choose } = view;
  const started = phase <= here;
  const head = el('span', { className: 'tile-head' }, [el('b', { className: 'tile-name', text: model.phases[phase] })]);
  if (phase === here) head.append(el('span', { className: 'tile-now', text: 'Now' }));
  const content = [head];
  if (started) content.push(symbolRow(symbolOrder(teamIn(initiative, phase))));
  content.push(el('span', { className: 'tile-words', text: phaseWords(initiative, phase, here) }));
  const attrs = { type: 'button', 'data-phase': phase, 'aria-expanded': 'false', 'aria-controls': 'team' };
  const tile = el('button', { className: `tile${phase === here ? ' now' : ''}${started ? '' : ' ahead'}`, attrs }, content);
  tile.addEventListener('click', () => choose(phase));
  return tile;
}

// Draws the tiles of one initiative, and the key. `choose(phase)` is called when a tile is pressed.
// The team (which opens after the tile that was pressed) lives in the same box as the tiles, so it is kept.
export function drawTiles({ tiles, team, key }, model, initiative, choose) {
  const view = { model, initiative, here: where(model, initiative).phase, choose };
  tiles.replaceChildren(...model.phases.map((_, phase) => buildTile(view, phase)), team);
  key.replaceChildren(...symbolKey());
}

// The open tile says so, and a screen reader hears it. `open` is the phase whose team is open, or null.
// The team goes straight after its tile, so on a phone it opens under the tile that was pressed and the tile does not move.
// A wide page puts it under the whole row of tiles by its grid, not by where it is in the markup.
export function markTiles(tiles, team, open) {
  tiles.querySelectorAll('.tile').forEach((tile) => {
    const isOpen = Number(tile.dataset.phase) === open;
    tile.setAttribute('aria-expanded', String(isOpen));
    tile.classList.toggle('open', isOpen);
    if (isOpen) tile.after(team);
  });
}
