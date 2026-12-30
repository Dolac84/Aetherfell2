// Drum grooves as data: per metre, patterns for the low drum (the feet) and the hands (snare, frame, tambourine), with ghost notes.
import type { MeterId } from './styleTypes';

/**
 * One character per sixteenth: `X` accent, `x` hit, `g` ghost (a soft touch between the hits), `.` rest.
 * A pattern shorter or longer than the bar is stretched onto it.
 */
export type GroovePart = 'low' | 'hands';

export const GROOVE_VEL: Readonly<Record<string, number>> = { X: 1, x: 0.75, g: 0.32 };

export const GROOVES: Readonly<Record<MeterId, Readonly<Record<GroovePart, readonly string[]>>>> = {
  four: {
    low: ['X.....x.X.......', 'X..x..x.X.......', 'X.....x...x.X...', 'X..x....X..x..x.', 'X.......X..x....'],
    hands: ['g...X..g.g..X..g', '..g.X.g...g.X...', 'g.g.X.g.g.g.X.gg', '....X.......X.g.', 'x.gxX.gx.gx.X.gx'],
  },
  three: {
    low: ['X.......x...', 'X.....x.....', 'X...x...x...'],
    hands: ['..g.X.g.X.g.', 'g...X...X..g', '....X.g.x...'],
  },
  sixEight: {
    low: ['X....xX.....', 'X..x..X.....', 'X.....X..x..'],
    hands: ['..g.g.X.g.g.', 'x.gx.gX.gx.g', '....g.X...g.'],
  },
  two: {
    low: ['X...x...', 'X.....x.'],
    hands: ['..g.X.g.', 'g.g.X.gg'],
  },
  five: {
    low: ['X.....x.....X.......', 'X.......x...X...x...'],
    hands: ['..g.X..g..g.X.g.X...', 'g...X...g.g.X...X.g.'],
  },
  seven: {
    low: ['X.....x.X.....', 'X..x....X..x..'],
    hands: ['..g.X.g...g.X.', 'g...X...g..X.g'],
  },
  nine: {
    low: ['X.....x.....X.....', 'X..x.....x..X.....'],
    hands: ['..g.g.X.g.g.X.g.g.', 'g.....X..g..X..g..'],
  },
  eleven: {
    low: ['X.....x...x...X.......', 'X..x....x.....X...x...'],
    hands: ['..g.X.g.X.g...g.X.g.X.', 'g...X...X.....g.X...X.'],
  },
  twelve: {
    low: ['X.....x.....X.....x.....', 'X..x..X.....X..x..X..x..'],
    hands: ['..g.g.X.g.g...g.g.X.g.g.', 'x.gx.gX.gx.gx.gx.gX.gx.g'],
  },
  sixFour: {
    low: ['X.......x.......X.......', 'X.....x.X.......X...x...'],
    hands: ['....X.......X.......X...', 'g...X..g....X..g.g..X.g.'],
  },
  five23: {
    low: ['X.......X...x.......', 'X..x....X.......x...'],
    hands: ['....X.......X...X...', 'g...X..g..g.X.g.X...'],
  },
  seven322: {
    low: ['X.....x...x...', 'X..x..X...X...'],
    hands: ['..g...X...X.g.', 'g.g.g.X.g.X...'],
  },
  nine2223: {
    low: ['X...x...X...x.....', 'X.......X...x..x..'],
    hands: ['..g.X.g...g.X.g.g.', 'g...X...g...X..g..'],
  },
};

/** A groove pattern laid onto a bar of `steps` sixteenths, as a velocity per step (0 = no hit). */
export function grooveOn(pattern: string, steps: number): number[] {
  const out = new Array<number>(steps).fill(0);
  const n = pattern.length;
  for (let i = 0; i < n; i++) {
    const v = GROOVE_VEL[pattern[i] ?? '.'];
    if (v === undefined) continue;
    const s = Math.min(steps - 1, Math.round((i * steps) / n));
    out[s] = Math.max(out[s] ?? 0, v);
  }
  return out;
}
