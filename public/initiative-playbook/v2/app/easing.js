// App: how a step change eases: slow, quick, slow. Input and output run from 0 to 1.
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
