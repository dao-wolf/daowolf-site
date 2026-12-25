// UI: fetching the features file, and taking the parts that are off out of the page.
// A part that is off is not drawn, has no keyboard stop and is not read aloud, because it is simply not there.
// The team symbols on the rows are drawn by the rows view, which asks the features itself.
import { createFeatures } from '../app/features.js';

const FEATURES_URL = new URL('../features.json', import.meta.url);

// What each part is made of in the page: the elements that go when the part is off.
export const PART_ELEMENTS = {
  'shape-switch': ['#shape-switch'],
  'team-tiles': ['#teams'],
  'task-cards': ['#tasks'],
};

// The address switch is for looking at the page on this computer: it is read only on a local host name,
// so a shipped page ignores it even if its file still says addressSwitch is true.
export const isThisComputer = (hostname) => hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost');

export async function loadFeatures() {
  const response = await fetch(FEATURES_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`features file not found (${response.status})`);
  return createFeatures(await response.json(), isThisComputer(location.hostname) ? location.search : '');
}

export function applyFeatures(features) {
  for (const [part, selectors] of Object.entries(PART_ELEMENTS)) {
    if (features.isOn(part)) continue;
    for (const node of document.querySelectorAll(selectors.join(', '))) node.remove();
  }
}
