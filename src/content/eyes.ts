// How your eyes get used to light and dark: stepping out of a cave dazzles, going into one starts black and slowly opens up. Read by render/gpu/gpuEyes.ts.
import type { EyesDef } from '../types';

/** Brightness is in stops (each one doubles the light) of the picture's own light: 0 = all white, about -3 a day, -9 and below the dark. */
export const EYES: EyesDef = {
  /** Seconds for the eyes to take in a new view. Long enough that a spell's flash is over before they follow it. */
  view: 0.7,
  /** Seconds to get most of the way used to brighter and to darker. */
  bright: 2.2, dark: 6,
  /** A change smaller than this (stops) shows nothing: looking from a wall to the sky, or into a fire. */
  ease: 1.4,
  /** Stops brighter while it is lighter than you are used to, darker while it is darker: this much of the difference past `ease`, and no more than `most`. */
  dazzle: { share: 1, most: 2 },
  gloom: { share: 0.35, most: 1.2 },
  /** Eyes used to the dark see a little more: nothing at `from`, `gain` stops at `to`. */
  opened: { from: -5, to: -8.5, gain: 0.45 },
  /** The darkest and brightest a single spot of the picture counts for, so neither pitch black nor a flame's heart pulls the rest along. */
  spot: [-10, 0],
  /** Seconds the light itself takes to pass between realms (render/env.ts) while the eyes do the adjusting. */
  crossing: 0.6,
};
