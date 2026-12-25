// Domain: the page's booking link: its words and its address are in one file (links.json).
// The booking is null (the page then has no booking link at all) or a full booking, nothing in between.
// The booking address is used only if it is https, on a host the file allows, with no port or password.
// The reader is strict, and its messages never repeat what was rejected.

const MAX_WORDS = 60;
const PLACEMENTS = ['wide', 'phone'];
const need = (ok, what) => { if (!ok) throw new Error(`bad links: ${what}`); };
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (value, keys) => Object.keys(value).every((k) => keys.includes(k)) && keys.every((k) => k in value);
const isWords = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_WORDS && !/[\r\n]/.test(v);
const isLabel = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(v);

export function readLinks(raw) {
  need(isPlainObject(raw) && onlyKeys(raw, ['booking']), 'file');
  const { booking } = raw;
  if (booking === null) return { booking: null };
  need(isPlainObject(booking) && onlyKeys(booking, ['words', 'url', 'hosts', 'sourceParam', 'sources']), 'booking link');
  need(isWords(booking.words), 'booking words');
  need(typeof booking.url === 'string', 'booking address');
  need(Array.isArray(booking.hosts) && booking.hosts.every((h) => typeof h === 'string'), 'booking hosts');
  need(typeof booking.sourceParam === 'string' && /^[a-z][a-z0-9_]{0,19}$/.test(booking.sourceParam), 'source name');
  need(isPlainObject(booking.sources) && onlyKeys(booking.sources, PLACEMENTS) && PLACEMENTS.every((p) => isLabel(booking.sources[p])), 'source labels');
  return {
    booking: { words: booking.words, url: booking.url, hosts: [...booking.hosts], sourceParam: booking.sourceParam, sources: { ...booking.sources } },
  };
}

const PLAIN_PARTS = { protocol: 'https:', port: '', username: '', password: '' };
const isPlainAddress = (address) => Object.entries(PLAIN_PARTS).every(([part, value]) => address[part] === value);
const isPlainHost = (name) => /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(name); // no braces: a placeholder is never a host

// An address may be used if it is plain (https, no port, no password), its host is plain and the file names that host.
function mayUse(booking, address) {
  if (!isPlainAddress(address) || !isPlainHost(address.hostname)) return false;
  return booking.hosts.some((host) => host.toLowerCase() === address.hostname);
}

// `parse(text, base)` is given by the page: it turns an address into its parts (protocol, host, port, query, origin)
// or answers null. The domain names no browser object, so it cannot do that itself.

/** The booking address for one placement, with that placement's source label added, or null if it may not be used (or there is no booking). */
export function bookingAddress(booking, placement, parse) {
  if (booking === null) return null;
  const label = booking.sources[placement];
  const address = parse(booking.url);
  if (!label || !address) return null;
  if (!mayUse(booking, address)) return null;
  address.searchParams.set(booking.sourceParam, label);
  return address.href;
}

/** True when the address leads to another site (or cannot be told apart from one), so it needs rel="noopener noreferrer". */
export function isOutside(href, pageOrigin, parse) {
  const address = parse(href, pageOrigin);
  return !address || address.origin !== pageOrigin;
}
