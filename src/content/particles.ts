// Particle kinds as data: weight, wind, drag, bounce, slide, fade and size of every particle the one particle system moves
import type { ParticleDef, ParticleKind, SpellPart } from '../types';

/** One pixel of every particle, in metres (the size of a creature's picture pixel), and how many may live at once. */
/** `near`: from the eye out to near[0] m particles are unseen, by near[1] m fully seen, so nothing at the eye hides the view. */
/** `gustLift`: a push lifting a particle off the floor throws it up at this share of the push's speed. `streakMost`: longest streak drawn, in screen pixels. */
export const PARTICLE_RULES = { pixel: 0.1, max: 30000, near: [0.3, 1.8], gustLift: 0.35, streakMost: 40 } as const;

/** How solid each part of a spell is drawn (1 = solid); a spell's `anchors` draw those parts solid. Spells read as light, the bolt itself as their anchor. */
export const SPELL_OPACITY: Record<SpellPart, number> = { body: 1, strand: 0.45, shed: 0.3, wake: 0.25, hand: 0.35, burst: 0.45, cone: 0.35, nova: 0.4, ward: 0.3, beam: 0.6, glow: 0.3, gather: 0.55 };

const STILL = { swirl: 0, jitter: 0, drag: 0 } as const;

/**
 * Every kind moves like the crumble's pixels (the `crumb` kind, which keeps the crumble's own numbers): pulled by its
 * weight, carried by the wind, bouncing off floors, walls and ceilings and sliding to rest, then fading in a dither.
 * A new kind is a new row; the system never asks which kind it moves.
 */
export const PARTICLES: Record<ParticleKind, ParticleDef> = {
  crumb: { ...STILL, weight: 1, wind: 0.5, gust: 3, collide: true, bounce: 0.4, wall: 0.45, scatter: 0.5, rest: 0.6, slide: 7, roll: 0, ageInAir: false, fade: 0.3, opacity: 1, pixels: 1, dim: [1, 1, 1] },
  flame: { ...STILL, weight: 0, wind: 0.8, gust: 6, jitter: 0.5, collide: true, bounce: 0, wall: 0.2, scatter: 0.3, rest: 0.6, slide: 7, roll: 0, ageInAir: true, landLife: 0.2, fade: 0.5, opacity: 1, pixels: 2, dim: [1, 0.6, 0] },
  smoke: { ...STILL, weight: -0.05, wind: 1.2, gust: 8, drag: 0.3, jitter: 0.2, collide: true, bounce: 0, wall: 0.1, scatter: 0.3, rest: 0.6, slide: 3, roll: 0.5, ageInAir: true, fade: 0.6, opacity: 1, pixels: 2, dim: [0.9, 0.9, 0.9] },
  spark: { ...STILL, weight: 0.9, wind: 0.2, gust: 1, collide: true, bounce: 0.5, wall: 0.5, scatter: 0.4, rest: 0.6, slide: 6, roll: 0, ageInAir: true, landLife: 0.4, fade: 0.4, opacity: 1, pixels: 1, streak: 0.035, dim: [1, 0.7, 0.3] },
  water: { ...STILL, weight: 1, wind: 0.3, gust: 2, collide: true, bounce: 0.15, wall: 0.2, scatter: 0.6, rest: 1, slide: 10, roll: 0, ageInAir: true, landLife: 0.15, fade: 0.3, opacity: 1, pixels: 1, streak: 0.02, dim: [1, 1, 1] },
  magic: { ...STILL, weight: 0, wind: 0.2, gust: 5, drag: 0.5, collide: true, bounce: 0.6, wall: 0.6, scatter: 0.3, rest: 0.4, slide: 4, roll: 0.3, ageInAir: true, fade: 0.4, opacity: 0.6, pixels: 2, dim: [1, 1, 1] },
  blood: { ...STILL, weight: 1, wind: 0.2, gust: 1, collide: true, bounce: 0.1, wall: 0.1, scatter: 0.3, rest: 1, slide: 12, roll: 0, ageInAir: true, landLife: 1.5, fade: 0.3, opacity: 1, pixels: 1, streak: 0.015, dim: [0.8, 0.8, 0.8] },
  dust: { ...STILL, weight: 0.9, wind: 0.8, gust: 6, drag: 0.3, collide: true, bounce: 0.3, wall: 0.4, scatter: 0.5, rest: 0.6, slide: 7, roll: 0.15, ageInAir: true, landLife: 0.8, fade: 0.4, opacity: 1, pixels: 1, dim: [0.9, 0.9, 0.9] },
  leaf: { weight: 0.1, wind: 2, gust: 12, drag: 1, swirl: 0.3, jitter: 0.3, collide: true, bounce: 0.1, wall: 0.2, scatter: 0.3, rest: 0.5, slide: 5, roll: 0.3, ageInAir: true, landLife: 2, fade: 0.3, opacity: 1, pixels: 1, dim: [1, 1, 1] },
  frost: { ...STILL, weight: 0.2, wind: 1, gust: 6, collide: true, bounce: 0.2, wall: 0.3, scatter: 0.4, rest: 0.5, slide: 6, roll: 0.2, ageInAir: true, landLife: 0.5, fade: 0.4, opacity: 1, pixels: 1, streak: 0.02, dim: [0.85, 0.95, 1] },
  // Fine dust hanging in still air: drifts, takes any stir, and shows only where light falls on it (a sun shaft, a doorway).
  mote: { weight: 0.01, wind: 0.6, gust: 8, drag: 2, swirl: 0.15, jitter: 0.04, collide: true, bounce: 0, wall: 0.1, scatter: 0.2, rest: 0.3, slide: 1, roll: 0.5, ageInAir: true, fade: 0.5, opacity: 0.75, pixels: 1, dim: [1, 1, 1] },
};

/**
 * Footfalls on loose ground (a material's `kick`): each step throws a few motes of its debris back and up off the heel,
 * more at a run; a landing throws a low ring, more the harder it was. Wet ground throws mud (the debris darkened) instead.
 */
export const FOOTFALL = {
  /** Brightness of a fleck's lit and shaded side against its ground. */
  lit: 1.7,
  shade: 0.45,
  /** Motes a step at walking pace (times the material's debris amount and kick), up to `run` times that at a sprint (m/s over `walk`); never fewer than `least`. */
  step: 0.8,
  least: 3,
  walk: 3,
  run: 2.5,
  /** Thrown back against the stride at this share of it, up at 0.3-1 m/s, from within `spread` m of the heel. */
  back: 0.3,
  up: [0.3, 1] as const,
  spread: 0.15,
  /** A landing faster than `land[0]` m/s throws a ring: `land[1]` motes per m/s over that, at most `land[2]` times a step's. */
  land: [3, 0.9, 6] as const,
  /** Wet over this (0..255) the ground throws mud: water motes in its debris colour times `mud`. */
  wet: 90,
  mud: 0.55,
  /** Only bodies this near the eye (m). */
  range: 40,
};

/**
 * Breath in cold air: a living body of a `breath` material (flesh, fur) within `range` m of the eye puffs its `burst` from the
 * mouth (`mouth`: share of its height up, of its radius forward) every `every[0]` s at rest, down to `every[1]` s at `run` m/s,
 * out along its facing at `out` m/s, `opacity` solid. Only under a sky, where the land's warmth there (0..1) is under `cold`,
 * `night` more at full night; the colder, the bigger the puff (up to `most` x).
 */
export const BREATH = { cold: 0.3, night: 0.12, range: 24, every: [3.4, 1.5] as const, run: 4, out: 0.45, burst: 'breath', opacity: 0.45, mouth: [0.86, 0.9] as const, most: 1.6 };
