// Glowing moss and fungus caps underground: their colours, clumps and caps, the slow glow, and what they feel: steps, blows, spells, whatever brushes past.
import type { SimEvent } from '../types';

export const GLOW_MOSS = {
  /** The two glows (moss in one region, fungus in the next), as light added on top of the lit surface. */
  colours: [[0.22, 0.95, 0.72], [0.62, 0.42, 1.0]] as const,
  /** Metres across a clump; a tile's `moss` share times `spread` decides how much of it is clumps. */
  clump: 1.4,
  spread: 0.92,
  /** Small tufts on the bare stone between clumps, `size` m, where their own noise is past `from`: feet and blows always have some near to answer them. */
  tufts: { size: 0.32, from: 0.66, glow: 0.8 },
  /** How dark and green the stone goes under a clump (share of the way to `under`). */
  under: [0.1, 0.16, 0.1] as const,
  cover: 0.55,
  /** Fungus caps: one in `caps` of the 0.6 m spots inside a clump has one, `capSize` m across, this much brighter. */
  caps: 0.16,
  capSize: 0.2,
  capGlow: 2.6,
  /** The glow at rest, and how much it slowly breathes (share, per second as radians). */
  rest: 0.24,
  breathe: 0.35,
  breatheRate: 0.9,
  /** A ring of light at `power` 1: how fast (m/s) and wide (m) it runs, how long (s) and far (m) it goes, how bright it is. Stronger ones go further and longer. */
  ring: { speed: 3.2, width: 0.4, life: 2.4, reach: 7, power: 2 },
  /** Where it was struck glows too, `glowAt` m round it, dying at `afterRate` per second. */
  glowAt: 0.9,
  afterRate: 1.6,
  /** Rings kept at once (a new one takes the place of the faintest), and how far off (m) from the eye one is still worth it. */
  rings: 16,
  heard: 34,
  /**
   * What the moss feels: each event sends a ring from where it happened, `power` strong (a step is 1), more by `by` of the
   * event's own number (how hard it was).
   */
  feels: [
    { from: 'footstep', power: 1 },
    { from: 'jump', power: 0.9 },
    { from: 'land', power: 1.2, by: { speed: 0.12 } },
    { from: 'impact', power: 0.8, by: { strength: 2.2 } },
    { from: 'strike', power: 1, by: { power: 1.2 } },
    { from: 'hit', power: 1.4 },
    { from: 'lodge', power: 1.1 },
    { from: 'death', power: 2.6 },
    { from: 'tileBroken', power: 2.2, tile: true },
    { from: 'propBroken', power: 1.8 },
    { from: 'shatter', power: 1.8 },
    { from: 'itemBroke', power: 1 },
    { from: 'splash', power: 0.7 },
    { from: 'spellCast', power: 1.6 },
    { from: 'spellBurst', power: 3.2 },
    { from: 'spellBeam', power: 1.6 },
    { from: 'runeLinked', power: 0.9 },
    { from: 'voiceThrown', power: 2 },
    { from: 'growl', power: 1.8 },
    { from: 'rung', power: 3 },
    { from: 'horn', power: 3 },
    { from: 'tune', power: 0.8 },
    { from: 'doorToggled', power: 1.2, tile: true },
    { from: 'ignited', power: 1.4, tile: true },
    { from: 'trapSprung', power: 2 },
  ] as readonly { from: SimEvent['type']; power: number; by?: Readonly<Record<string, number>>; tile?: boolean }[],
  /** Every other walker's steps: a ring each `stride` m, `size` strong per metre of its girth, no less than `least`, no more than `most`. */
  walkers: { stride: 0.9, size: 2.8, least: 0.5, most: 2.2 },
  /**
   * What brushes past (every push in the air, vfx/fogStirs.ts: bodies on the move, blades, bolts) lights the moss near it for
   * as long as it passes: at most `most` at once, `wide` m past the push's own reach, full at a push of `full` m/s, `power` bright.
   */
  brush: { most: 12, wide: 0.7, full: 3, power: 1.1 },
  /** How much of its light each state on the stuff puts out: burnt it is dead, under frost or snow it is covered. */
  dead: { soot: 1, fire: 1, frost: 0.85, snow: 1, oil: 0.6, blood: 0.5 } as Readonly<Record<string, number>>,
  /** Past this far (m) the tiny speckles of the moss blur into their average. */
  speckFade: [10, 24] as const,
};
