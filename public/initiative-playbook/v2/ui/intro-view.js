// UI: the heading, the short text and the two tabs above the frame. The words are only in intro.json.
// If the file cannot be read, the page keeps working without them.
import { readIntro } from '../domain/intro.js';
import { byId } from './dom.js';

const INTRO_URL = new URL('../intro.json', import.meta.url);

async function loadIntro() {
  const response = await fetch(INTRO_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`intro file not found (${response.status})`);
  return readIntro(await response.json());
}

export async function showIntro() {
  let intro;
  try { intro = await loadIntro(); } catch { return; }
  byId('intro-heading').textContent = intro.heading;
  byId('intro-text').textContent = intro.text;
  byId('tab-agents').textContent = intro.agents;
  const manual = byId('tab-manual');
  manual.textContent = intro.manual.words;
  manual.setAttribute('href', intro.manual.url);
  byId('intro').hidden = false;
}
