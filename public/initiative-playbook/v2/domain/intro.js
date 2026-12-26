// Domain: the words above the frame (a heading, a short text, and the names of the two tabs), in one file: intro.json.
// The reader is strict, and its messages never repeat what was rejected.
// The manual board's address must stay on this site: a path that starts with one slash.

const MAX_HEADING = 120;
const MAX_TEXT = 240;
const MAX_WORDS = 60;
const need = (ok, what) => { if (!ok) throw new Error(`bad intro: ${what}`); };
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (value, keys) => Object.keys(value).length === keys.length && keys.every((k) => k in value);
const isLine = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max && !/[\r\n]/.test(v);

export function readIntro(raw) {
  need(isPlainObject(raw) && onlyKeys(raw, ['heading', 'text', 'agents', 'manual']), 'file');
  need(isLine(raw.heading, MAX_HEADING), 'heading');
  need(isLine(raw.text, MAX_TEXT), 'text');
  need(isLine(raw.agents, MAX_WORDS), 'agents tab');
  const { manual } = raw;
  need(isPlainObject(manual) && onlyKeys(manual, ['words', 'url']), 'manual link');
  need(isLine(manual.words, MAX_WORDS), 'manual words');
  need(typeof manual.url === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(manual.url), 'manual address');
  return { heading: raw.heading, text: raw.text, agents: raw.agents, manual: { words: manual.words, url: manual.url } };
}
