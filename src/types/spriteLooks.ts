// What each material of a sprite looks like close up: its grain and relief, how it varies, the dirt and wear it gathers (rows: content/spriteLooks.ts)
import type { GroundPatch } from './ground';
import type { RGB } from './tiles';

/**
 * One layer of a material's grain, fixed to the part it lies on. `grain`: soft blotches; `strand`: streaks along the
 * part (hair, folds, wood); `crack`: thin dark lines wandering over it; `cells`: scales, feathers or plates in staggered
 * rows; `boards`: planks side by side.
 */
export interface SpriteGrain {
  readonly form: 'grain' | 'strand' | 'crack' | 'cells' | 'boards';
  /** Metres [across, along] the part of one blotch, streak, scale or plank; never drawn finer than about 1.5 pixels. */
  readonly size: readonly [number, number];
  /** Pixels its high places stand over its low ones: the scene's lights fall across them. */
  readonly rise: number;
  /** Share its high places are brighter, and its low ones darker. */
  readonly tone: number;
  /** Lengthwise: down the part from its top (cloth, hair) instead of along its longest side (planks, trunks). */
  readonly hang?: boolean;
}

/** Dirt, moss, rust or soot: thickest `low` (down to the ground), on what faces `up`, and in `hollow`s; an individual has more or less of it (`share`). */
export interface SpriteGrime {
  readonly colour: RGB;
  readonly share: readonly [number, number];
}

export interface SpriteLook {
  readonly grain: readonly SpriteGrain[];
  /** Ways one individual differs from the next, in the ground's and the walls' own patches: each takes one. `pull` = how far toward its colour. */
  readonly patches: readonly GroundPatch[];
  readonly pull: readonly [number, number];
  readonly grime: readonly SpriteGrime[];
  /** Where the grime gathers. */
  readonly gather: { readonly low: number; readonly up: number; readonly hollow: number };
  /** Worn pale (or dark) along the edges of boxes and rims, by this share. */
  readonly edge?: number;
  /** The painted highlight. */
  readonly shine: number;
  /** Its own light, whatever falls on it. */
  readonly glows?: boolean;
}
