// App: which parts of the page are on. The only place that reads the features file's data.
// The page asks isOn(name); nothing else decides what shows. It saves nothing and calls no service.
import { readFeatures } from '../domain/features.js';

// "?off=shape-switch,team-tiles": names of parts to switch off, for looking at the page on this computer.
const switchedOffBy = (search) => new URLSearchParams(search).get('off')?.split(',').map((name) => name.trim()).filter(Boolean) ?? [];

// `raw` is the parsed features file; `search` is the page address's query part.
// The address only counts while the file says addressSwitch is true, and it can only switch parts off.
export function createFeatures(raw, search = '') {
  const { addressSwitch, parts } = readFeatures(raw);
  const off = new Set(addressSwitch ? switchedOffBy(search) : []);
  const own = new Map(parts.map((part) => [part.name, part.on && !off.has(part.name)]));
  const isOn = (name) => {
    if (!own.has(name)) throw new Error('unknown part');
    return own.get(name);
  };
  return { isOn };
}
