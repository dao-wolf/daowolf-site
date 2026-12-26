// UI: fetching the sample run file and showing a plain message when it cannot be read.
import { readSample } from '../domain/sample-run.js';
import { byId } from './dom.js';

const SAMPLE_URL = new URL('../sample-run.json', import.meta.url);
const FAILED = 'The sample run could not be shown. Please try again later.';

export async function loadSample() {
  const response = await fetch(SAMPLE_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`sample run not found (${response.status})`);
  return readSample(await response.json());
}

export function showFailure(reason) {
  const message = byId('message');
  message.textContent = FAILED;
  message.hidden = false;
  for (const id of ['rows-view', 'one-view', 'path']) {
    const node = byId(id);
    if (node) node.hidden = true;
  }
  // The reason is for the browser console only, never for the page.
  console.warn(reason instanceof Error ? reason.message : 'sample run not shown');
}
