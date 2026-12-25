// UI: the browser's Back and Forward buttons. Opening an initiative is one step for Back; opening a team is not.
// The address does not change and nothing is saved: a step is only a mark on the browser's own list. The list of all initiatives
// has a mark too, added beside whatever the page that holds this one keeps in its history state, so a step with no mark
// (a link to a place on the same page, or a step of the site's own) is not ours and changes nothing.
const isObject = (value) => value !== null && typeof value === 'object';
const opened = (value) => isObject(value) && Number.isInteger(value.initiative);
const listed = (value) => isObject(value) && value.initiativeList === true;

// The state of the step the visitor is on, as the step of the list: what the page that holds this one keeps there stays, and ours is added.
// The mark of a step that opened an initiative is not kept, since the visitor is back on the list.
const listMark = () => {
  const kept = isObject(history.state) && !opened(history.state) ? history.state : {};
  return { ...kept, initiativeList: true };
};

// `onShow(index)` is told which initiative to show when Back or Forward lands on one, and `onShow(null)` for all initiatives.
export function createHistory(onShow) {
  // This page is the list: its own place is marked, and a page that was reloaded on one of its own steps starts at the list,
  // so the mark of that step is replaced.
  history.replaceState(listMark(), '', location.href);
  let going = false; // Back has been asked for and has not landed yet, so a second press must not ask again
  window.addEventListener('popstate', (event) => {
    going = false;
    if (opened(event.state)) onShow(event.state.initiative);
    else if (listed(event.state)) onShow(null);
  });
  return {
    // The step the visitor is on when a row is pressed is the list's, even if a link to a place on the same page made it after the
    // page was marked, so it is marked again. The step of the initiative goes on top of it, and Back comes out to it.
    opened: (index) => {
      history.replaceState(listMark(), '', location.href);
      history.pushState({ initiative: index }, '', location.href);
    },
    // Going out by the path is the same as Back, so Forward brings the initiative back.
    out: () => { going = true; history.back(); },
    isOpen: () => opened(history.state) && !going,
  };
}
