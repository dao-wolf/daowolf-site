// UI: fetching the links file and filling in the booking link under the page.
// The words and the addresses come only from links.json. With no booking (null) nothing shows and the box that would
// hold the link takes no room. A booking address that may not be used is never made a link:
// on this computer it shows as a plain preview with a note, and anywhere else it is left out.
import { bookingAddress, isOutside, readLinks } from '../domain/links.js';
import { byId } from './dom.js';
import { isThisComputer } from './features-view.js';

const LINKS_URL = new URL('../links.json', import.meta.url);
const NOT_SET = ' (link not set yet)';

// The domain asks for addresses to be taken apart through this, because it names no browser object.
const parse = (text, base) => { try { return new URL(text, base); } catch { return null; } };

async function loadLinks() {
  const response = await fetch(LINKS_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`links file not found (${response.status})`);
  return readLinks(await response.json());
}

function showLink(node, words, href) {
  node.textContent = words;
  node.setAttribute('href', href);
  // A link that leaves the site must not hand the new page this one, or say where the visitor came from.
  if (isOutside(href, location.origin, parse)) node.setAttribute('rel', 'noopener noreferrer');
  node.hidden = false;
}

function showPreview(node, words) {
  node.textContent = `${words}${NOT_SET}`;
  node.setAttribute('aria-disabled', 'true');
  node.hidden = false;
}

// If the file cannot be read, the page keeps working without its links.
export async function showLinks() {
  let links;
  try { links = await loadLinks(); } catch { return; }
  try {
    const { booking } = links;
    if (!booking) return;
    for (const placement of ['wide', 'phone']) {
      const node = byId(`book-${placement}`);
      const address = bookingAddress(booking, placement, parse);
      if (address) showLink(node, booking.words, address);
      else if (isThisComputer(location.hostname)) showPreview(node, booking.words);
    }
    byId('links').hidden = !['wide', 'phone'].some((placement) => !byId(`book-${placement}`).hidden);
  } catch { /* a link that cannot be drawn is left out; the page goes on */ }
}
