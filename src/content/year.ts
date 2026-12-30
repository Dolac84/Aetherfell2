// The year as data: its length and swings, its seasons, and how each kind of growing thing turns through it
import type { TurnKey, YearDef } from '../types';

export const YEAR: YearDef = {
  days: 24,
  start: 0.115,
  warm: { up: 0.14, down: 0.38, lag: 0.125 },
  light: 0.3,
  /** How much more (summer) or less (winter) readily living growth burns. */
  dry: 0.45,
  wet: { swing: 0.05, summer: 0.04 },
  lie: { from: 0.23, full: 0.13, ragged: 0.07, patch: 9 },
  ice: { from: 0.24, out: 0.12, reach: 6, flow: 0.5, ragged: 0.03, patch: 7, hard: 0.1 },
  flood: { at: 0.09, width: 0.14, more: 0.6 },
  early: { mid: 0.5, by: 0.25 },
  seasons: [
    { id: 'spring', name: 'spring', from: 0 },
    { id: 'summer', name: 'summer', from: 0.25 },
    { id: 'autumn', name: 'autumn', from: 0.5 },
    { id: 'winter', name: 'winter', from: 0.75 },
  ],
};

/**
 * How growing things turn: colours are multiplied, so every plant keeps its own shade. Named by surfaces (`SurfaceDef.turn`)
 * and by the colour slots of a picture (`ArtDef.turns`), read alike by the ground, the trees near and the woods far off.
 */
export const TURNS: Readonly<Record<string, readonly TurnKey[]>> = {
  grass: [
    { at: 0, tint: [1.45, 1.0, 0.95] },
    { at: 0.1, tint: [1.05, 1.1, 0.85] },
    { at: 0.28, tint: [1, 1, 1] },
    { at: 0.45, tint: [1.4, 1.08, 0.85] },
    { at: 0.62, tint: [1.6, 1.0, 0.8] },
    { at: 0.8, tint: [1.65, 0.98, 1.0] },
  ],
  sedge: [
    { at: 0, tint: [1.4, 0.98, 0.85] },
    { at: 0.12, tint: [1, 1.05, 0.9] },
    { at: 0.4, tint: [1.05, 1.02, 0.95] },
    { at: 0.62, tint: [1.7, 1.05, 0.75] },
    { at: 0.8, tint: [1.6, 1.0, 0.9] },
  ],
  brush: [
    { at: 0, tint: [0.9, 0.9, 0.9] },
    { at: 0.12, tint: [0.82, 1.0, 0.8] },
    { at: 0.4, tint: [1.08, 1.05, 1] },
    { at: 0.62, tint: [1.08, 0.95, 0.85] },
    { at: 0.8, tint: [0.95, 0.92, 0.92] },
  ],
  broadleaf: [
    { at: 0.03, tint: [1.5, 1.35, 0.95], keep: 0 },
    { at: 0.1, tint: [1.3, 1.25, 0.95], keep: 1 },
    { at: 0.24, tint: [1, 1, 1], keep: 1 },
    { at: 0.5, tint: [1.1, 0.97, 0.85], keep: 1 },
    { at: 0.58, tint: [2.4, 1.3, 0.6], keep: 1 },
    { at: 0.65, tint: [2.9, 0.85, 0.55], keep: 0.9 },
    { at: 0.74, tint: [2.0, 0.6, 0.6], keep: 0 },
  ],
  paleleaf: [
    { at: 0.02, tint: [1.15, 1.2, 0.9], keep: 0 },
    { at: 0.09, tint: [1.1, 1.15, 0.95], keep: 1 },
    { at: 0.24, tint: [1, 1, 1], keep: 1 },
    { at: 0.48, tint: [1.05, 1, 0.9], keep: 1 },
    { at: 0.56, tint: [1.75, 1.2, 0.55], keep: 1 },
    { at: 0.63, tint: [1.85, 1.1, 0.5], keep: 0.85 },
    { at: 0.71, tint: [1.5, 0.85, 0.5], keep: 0 },
  ],
  willow: [
    { at: 0.0, tint: [1.4, 1.2, 0.8], keep: 0 },
    { at: 0.07, tint: [1.3, 1.2, 0.85], keep: 1 },
    { at: 0.24, tint: [1, 1, 1], keep: 1 },
    { at: 0.54, tint: [1.05, 1, 0.9], keep: 1 },
    { at: 0.66, tint: [1.7, 1.1, 0.6], keep: 0.9 },
    { at: 0.77, tint: [1.4, 0.85, 0.6], keep: 0 },
  ],
  needle: [
    { at: 0.1, tint: [1.1, 1.12, 0.95] },
    { at: 0.4, tint: [1, 1, 1] },
    { at: 0.85, tint: [0.88, 0.94, 1.02] },
  ],
  undergrowth: [
    { at: 0.02, tint: [1.7, 0.95, 0.8], keep: 0.25 },
    { at: 0.1, tint: [1.2, 1.2, 0.9], keep: 1 },
    { at: 0.28, tint: [1, 1, 1], keep: 1 },
    { at: 0.5, tint: [1.15, 0.98, 0.85], keep: 1 },
    { at: 0.62, tint: [2.2, 0.9, 0.65], keep: 0.9 },
    { at: 0.76, tint: [1.8, 0.8, 0.7], keep: 0.3 },
  ],
  bloom: [
    { at: 0.03, tint: [1, 1, 1], keep: 0 },
    { at: 0.1, tint: [1, 1, 1], keep: 1 },
    { at: 0.34, tint: [1, 1, 1], keep: 1 },
    { at: 0.5, tint: [0.95, 0.85, 0.7], keep: 0.3 },
    { at: 0.6, tint: [0.8, 0.7, 0.6], keep: 0 },
  ],
  blossom: [
    { at: 0.05, tint: [1, 1, 1], keep: 0 },
    { at: 0.1, tint: [1, 1, 1], keep: 1 },
    { at: 0.18, tint: [1, 1, 1], keep: 1 },
    { at: 0.27, tint: [1, 1, 1], keep: 0 },
  ],
  fruit: [
    { at: 0.36, tint: [0.7, 1.3, 1], keep: 0 },
    { at: 0.46, tint: [0.9, 1.1, 1], keep: 1 },
    { at: 0.55, tint: [1, 1, 1], keep: 1 },
    { at: 0.68, tint: [1, 1, 1], keep: 0.6 },
    { at: 0.8, tint: [0.8, 0.8, 0.8], keep: 0 },
  ],
  // The fields: `keep` is how much of the crop stands ripe.
  crop: [
    { at: 0.24, tint: [1, 1, 1], keep: 0 },
    { at: 0.36, tint: [1, 1, 1], keep: 0.5 },
    { at: 0.52, tint: [1, 1, 1], keep: 1 },
    { at: 0.68, tint: [1, 1, 1], keep: 1 },
    { at: 0.78, tint: [1, 1, 1], keep: 0 },
  ],
  // Fallen leaves on the ground under broadleaved woods: here `tint` is their own colour, `keep` how thick they lie.
  litter: [
    { at: 0.54, tint: [0.62, 0.42, 0.14], keep: 0 },
    { at: 0.68, tint: [0.6, 0.3, 0.1], keep: 0.8 },
    { at: 0.76, tint: [0.46, 0.25, 0.11], keep: 1 },
    { at: 0.95, tint: [0.34, 0.22, 0.13], keep: 0.55 },
    { at: 0.12, tint: [0.28, 0.2, 0.12], keep: 0 },
  ],
};

/** Order of the rows of TURNS in every table made of them (1-based where 0 means "never turns"). */
export const TURN_IDS: readonly string[] = Object.keys(TURNS);
