// The night sky as data: stars, the galactic belt, nebulae, aurora and falling stars
import type { Rgb } from './sky';

type Dir = readonly [number, number, number];

/** One grid of stars: `cells` a side on each face of the sky cube, `share` of them holding a star, as bright as `from`..`to` (few reach the top). */
export interface StarLayerDef {
  cells: number;
  share: number;
  from: number;
  to: number;
  /** 0..1: how much this layer crowds into the belt and star clusters (0 = even all over). */
  belt: number;
  /** Bright stars wear a soft halo and a small cross of light. */
  halo?: boolean;
}

/** A cloud of glowing gas fixed among the stars, `size` radians to its edge, from colour `core` to `rim`; `seed` shapes it. */
export interface NebulaDef { at: Dir; size: number; core: Rgb; rim: Rgb; glow: number; seed: number }

/**
 * Directions are in the stars' own frame, which wheels with the sun's day angle: at midnight x is straight down, y is
 * world y (across the sun's path) and z is world x.
 */
export interface NightSkyDef {
  layers: readonly StarLayerDef[];
  /** Star colours, cool red to hot blue, drawn evenly. */
  tints: readonly Rgb[];
  /** How much stars flicker overhead and low down (0..1). */
  twinkle: { high: number; low: number };
  /** The belt: its bright middle, another point it passes through, its half width (radians), light, colours, and how much dust darkens it. */
  belt: { core: Dir; through: Dir; width: number; glow: number; heart: Rgb; arm: Rgb; knots: Rgb; dust: number };
  nebulae: readonly NebulaDef[];
  /** Faint colour over the whole dark, mixed in broad drifts. */
  wash: { a: Rgb; b: Rgb; glow: number };
  /** Hanging curtains of light: colours from the lower fringe up, `scale` how close the folds lie, `glow`, and `light` how much a full aurora adds to the land's light. */
  aurora: { fringe: Rgb; low: Rgb; mid: Rgb; top: Rgb; scale: number; glow: number; light: number };
  /**
   * Falling stars: one about every `every` seconds of dark; on `odds` of nights a shower, `times` as many, all streaking out
   * from one point of the sky. `reach` radians flown and `secs` it takes, faint..brightest; past `fireball` brightness it
   * leaves a trail hanging `trail` seconds, lights the land by `light`, booms late and turns heads.
   */
  falling: { every: number; odds: number; times: number; reach: readonly [number, number]; secs: readonly [number, number]; fireball: number; trail: number; light: number; colour: Rgb; tail: Rgb };
}
