// UI: how the Loop's animation looks and moves, in one place. There is one set of values.
// It changes how things look and move, never how many things there are: the particles come from the data.
import { SPEEDS } from './loop-timeline.js';

export const STRENGTH = Object.freeze({
  light: 0.62, size: 0.92, white: 78, blend: 'screen', // how bright: strength and size of a glow, share of white in a core, how glows add up
  ring: 0.5, seal: 0.5, lead: 0.25, eventLead: 420, // rings and seals at a milestone, and how gently they start (ms before, and a share of the ring)
  drift: 0, sparks: 0, // the drifting dots along the tracks and the sparks at a milestone (0 leaves them out): neither is an Item
  opening: 0.16, hold: 0.25, tail: 1.5, // how a group of particles opens out, how long the single light waits, how long a trail is
  settle: 420, // the soft fade into the still picture after a pause, in milliseconds
  wobble: 0.55, turns: 0.6, corner: 0.045, // how far the particles sway and how often, and how round the diamond's points are
  flow: 0.105, back: 0.15, ramp: 2.2, glide: 1.7, // speeds, how softly a move starts and stops, and the time a step takes
});

// The speeds the timeline is built from: how fast things go, and how softly they start and stop.
export const speedsOf = (strength) => ({ ...SPEEDS, flow: strength.flow, back: strength.back, ramp: strength.ramp });
