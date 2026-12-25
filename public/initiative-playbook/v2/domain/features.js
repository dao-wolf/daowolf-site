// Domain: the parts of the page that can be switched on or off. The drawing and the path always show.
// Plain values and functions, nothing from the browser. The strict reader refuses anything unexpected.
// Its messages say what is wrong in general words and never repeat what was rejected.

// Every part, in the order the file lists them. The sample label and the booking button are not parts: they always show.
export const PARTS = ['shape-switch', 'team-tiles', 'task-cards', 'row-team'];

const MAX_LINE = 120;
const need = (ok, what) => { if (!ok) throw new Error(`bad features: ${what}`); };
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (value, keys) => Object.keys(value).every((k) => keys.includes(k));

export function readFeatures(raw) {
  need(isPlainObject(raw) && onlyKeys(raw, ['addressSwitch', 'parts']), 'file');
  need(typeof raw.addressSwitch === 'boolean', 'address switch');
  need(Array.isArray(raw.parts) && raw.parts.length === PARTS.length, 'number of parts');
  const parts = raw.parts.map((part, i) => {
    need(isPlainObject(part) && onlyKeys(part, ['name', 'on', 'shows']), 'part');
    need(part.name === PARTS[i], 'part name or order');
    need(typeof part.on === 'boolean', 'on or off');
    need(typeof part.shows === 'string' && part.shows.trim() !== '' && part.shows.length <= MAX_LINE && !/[\r\n]/.test(part.shows), 'line');
    return { name: part.name, on: part.on, shows: part.shows };
  });
  return { addressSwitch: raw.addressSwitch, parts };
}
