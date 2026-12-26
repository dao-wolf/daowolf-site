// UI: the colours of the drawn particles, read from the page's own colour roles and turned into small soft sprites.
// The page has one theme, set by its host, so the sprites are made once when the Loop view is first built.
import { LEVEL_MAX } from './loop-geometry.js';
import { STRENGTH } from './loop-strength.js';

const HALO_PROFILE = [[1, 0.22], [0.62, 0.34], [0.3, 0.7]];
const CORE_PROFILE = [[1, 0.55], [0.5, 0.9]];
const HALO_SIZE = 64;
const CORE_SIZE = 32;
const SOLUTION_LEVEL = LEVEL_MAX / 2;
export const ROUTE_LEVEL = LEVEL_MAX + 1;

// How strongly each level is mixed with the ink: [halo, core]. The core's share is the strength's `white`.
const mixFor = (strength) => ({ flow: [100, strength.white], route: [78, strength.white - 20] });

function sprite(size, colour, profile) {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const g = canvas.getContext('2d');
  const r = size / 2;
  for (const [reach, alpha] of profile) {
    const gradient = g.createRadialGradient(r, r, 0, r, r, r * reach);
    gradient.addColorStop(0, 'black');
    gradient.addColorStop(1, 'transparent');
    g.globalAlpha = alpha;
    g.fillStyle = gradient;
    g.fillRect(0, 0, size, size);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = colour;
  g.fillRect(0, 0, size, size);
  return canvas;
}

// `probe` is a hidden element whose colour is set from the page's colour roles. The palette carries the strength
// it was made for, so the colours and the drawing always agree.
export function createPalette(probe, strength = STRENGTH) {
  const palette = { halo: [], core: [], stroke: [], strength };
  const mix = mixFor(strength);

  // The page's style sheet gives the probe the colour named by --k; reading it back gives a colour the canvas understands.
  const colour = (from, to, share, mix) => {
    probe.style.setProperty('--k', `color-mix(in srgb, color-mix(in srgb, ${to} ${share}%, ${from}) ${mix}%, var(--c-ink))`);
    return getComputedStyle(probe).color;
  };
  const add = (from, to, share, [halo, core]) => {
    palette.halo.push(sprite(HALO_SIZE, colour(from, to, share, halo), HALO_PROFILE));
    palette.core.push(sprite(CORE_SIZE, colour(from, to, share, core), CORE_PROFILE));
    palette.stroke.push(colour(from, to, share, halo));
  };

  // The three-colour scale of the figure: current, then back, then done.
  for (let level = 0; level <= LEVEL_MAX; level += 1) {
    if (level <= SOLUTION_LEVEL) add('var(--c-current)', 'var(--c-back)', (level / SOLUTION_LEVEL) * 100, mix.flow);
    else add('var(--c-back)', 'var(--c-done)', ((level - SOLUTION_LEVEL) / SOLUTION_LEVEL) * 100, mix.flow);
  }
  add('var(--c-back)', 'var(--c-back)', 100, mix.route);
  return palette;
}
