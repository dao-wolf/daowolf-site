// UI: the browser's Back and Forward buttons. Opening an initiative is one step for Back; opening a team is not.
// The address does not change and nothing is saved: the step is only a mark on the browser's own list.
const marks = (value) => value !== null && typeof value === 'object' && Number.isInteger(value.initiative);

// `onShow(index)` is told which initiative to show when Back or Forward lands on one, and `onShow(null)` for all initiatives.
export function createHistory(onShow) {
  // A page that was reloaded on one of its own steps starts at all initiatives, so the mark is taken off.
  if (marks(history.state)) history.replaceState(null, '', location.href);
  let going = false; // Back has been asked for and has not landed yet, so a second press must not ask again
  let place = location.hash;
  window.addEventListener('popstate', (event) => {
    going = false;
    // A link to a place on the same page (such as "skip to content" in the site's layout) also lands on a step that has no mark.
    // It is a move to another place on the page, not a move out of the initiative, so it changes nothing.
    const moved = location.hash !== place;
    place = location.hash;
    if (!marks(event.state) && moved) return;
    onShow(marks(event.state) ? event.state.initiative : null);
  });
  return {
    opened: (index) => history.pushState({ initiative: index }, '', location.href),
    // Going out by the path is the same as Back, so Forward brings the initiative back.
    out: () => { going = true; history.back(); },
    isOpen: () => marks(history.state) && !going,
  };
}
