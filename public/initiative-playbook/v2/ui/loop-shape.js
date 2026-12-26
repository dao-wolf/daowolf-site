// UI: draws the tracks, halves and chevrons of a figure again for another shape of the diamond.
// The figure is first drawn as the loop (shape 1) from smooth curves. The first time it is reshaped each part keeps
// that first drawing in a data attribute, so asking for shape 1 again gives back exactly what was drawn first.
import { edgePoints } from './loop-geometry.js';

const line = (points) => points.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L');

// The chevrons sit at the top and bottom of a loop, and half way down the far edge of a diamond.
const chevronPlace = (lens) => Math.round(lens.K / 2 + (lens.K / 4) * (1 - lens.shape));

// Set an attribute; for the loop, put back the first drawing instead.
function draw(part, name, lens, value) {
  if (!part.hasAttribute(`data-first-${name}`)) part.setAttribute(`data-first-${name}`, part.getAttribute(name));
  part.setAttribute(name, lens.shape >= 1 ? part.getAttribute(`data-first-${name}`) : value());
}

// Each diamond has an over track and an under track, in that order: the i-th of the six.
const trackAt = (i) => ({ diamond: i >> 1, lane: i % 2 ? 1 : -1 });

export function reshape(figure, lens) {
  const all = (selector) => [...figure.stack.querySelectorAll(selector)];
  const middle = lens.K / 2;
  all('.lp-half').forEach((half, i) => {
    const diamond = i >> 1;
    const [from, to] = i % 2 ? [middle, lens.K] : [0, middle];
    const span = { from, to };
    draw(half, 'd', lens, () => `M${line(edgePoints(lens, { diamond, lane: -1 }, span))} L${line(edgePoints(lens, { diamond, lane: 1 }, span).reverse())}Z`);
  });
  ['.lp-trk', '.lp-shim'].forEach((name) => {
    all(name).forEach((track, i) => draw(track, 'd', lens, () => `M${line(edgePoints(lens, trackAt(i)))}`));
  });
  const at = chevronPlace(lens);
  const z = figure.look.chevron;
  all('.lp-chev').forEach((mark, i) => {
    const [p, q] = edgePoints(lens, trackAt(i), { from: at - 1, to: at });
    const angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    draw(mark, 'points', lens, () => `${-4 * z},${-7 * z} ${4 * z},0 ${-4 * z},${7 * z}`);
    if (lens.shape >= 1) mark.removeAttribute('transform');
    else mark.setAttribute('transform', `translate(${q[0].toFixed(1)} ${q[1].toFixed(1)}) rotate(${angle.toFixed(1)})`);
  });
}
