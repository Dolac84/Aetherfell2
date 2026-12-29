// Tall grass: how each kind of standing grass looks (single blades a ground pixel wide) and how the air, bodies and feet bend it
import { TILES } from './tiles';
import type { TileKind } from '../types';

/** One kind of standing grass; a tile names its kind in `blades`. */
export interface BladeKind {
  /** Shortest and tallest blade (m). */
  tall: readonly [number, number];
  /** Colour at the middle of a blade, the paler one its tips and dry blades turn towards, and the share of dry blades. */
  colour: readonly [number, number, number];
  dry: readonly [number, number, number];
  drier: number;
  /** Row of the year it turns with (content/year.ts). */
  turn: string;
  /** How far it lies over to a push (1 = tall soft grass; a stub hardly gives). */
  gives: number;
  /** What a foot presses into it: how flat it lies after, how many times wider than the foot it goes down, and how dark the ground under the sole turns (0..1). None: too short. */
  trod?: { flat: number; wide: number; dark: number };
  /** Someone crouching in it is made out from this share of the distance (on top of `rules.senses.crouch`). None: hides nobody. */
  hides?: number;
  /** Mown: its blades end where they were cut, with no tip. */
  blunt?: boolean;
}

export const BLADE_KINDS: Record<string, BladeKind> = {
  meadow: { tall: [0.3, 0.68], colour: [66, 112, 42], dry: [158, 152, 78], drier: 0.14, turn: 'grass', gives: 1, trod: { flat: 0.95, wide: 1.6, dark: 0.2 }, hides: 0.35 },
  meadowCut: { tall: [0.05, 0.11], colour: [104, 122, 56], dry: [168, 158, 92], drier: 0.4, turn: 'grass', gives: 0.15, blunt: true },
  gold: { tall: [0.34, 0.78], colour: [168, 140, 70], dry: [214, 190, 116], drier: 0.4, turn: 'brush', gives: 1, trod: { flat: 0.95, wide: 1.6, dark: 0.2 }, hides: 0.35 },
  goldCut: { tall: [0.05, 0.11], colour: [176, 152, 88], dry: [212, 190, 124], drier: 0.5, turn: 'brush', gives: 0.15, blunt: true },
};
export const BLADE_IDS = Object.keys(BLADE_KINDS);

/**
 * Every blade stands on a texel of the ground of its own and is that texel wide: `count` of the 256 a square metre has, in
 * `tufts` tufts, as thick as that out to `full` m. From there ever fewer (distance to the power of `-fall`), and the last
 * thin out over the last `rim` m before `range`, so the grass runs out into the land with no edge to see. Each one is always at its full
 * height: over the last `fade` share of the ones that stand there it dissolves in, coloured as the ground, then takes its own colour.
 */
export const BLADES = {
  texels: 16,
  count: 22,
  tufts: 6,
  full: 3.5,
  fall: 1.5,
  range: 96,
  rim: 40,
  fade: 0.45,
  /** Bends a blade has within so many m of the eye; past these it is one straight piece. */
  bends: [{ to: 3.5, bends: 3 }, { to: 10, bends: 2 }] as const,
  /** Air moving this fast (m/s, the surface fog's field) lays a blade half over; the most it bends (radians); its shiver (share of that, Hz). */
  air: { half: 2.6, most: 1.75, shiver: 0.09, beat: [2.2, 4.6] as const },
  /** The first `most` bodies `within` m of the eye lean blades away out to its radius plus `reach` m, by up to `lean` radians. */
  body: { most: 8, within: 16, reach: 0.4, lean: 1.5, tall: 1.4 },
  /**
   * A blade's foot is the colour of the ground's texel it grows from and turns into its own colour by this share of the way
   * up; `near` and `far` (from `far[1]` to `far[2]` m): how much of the ground's colour the rest of it holds. `tip`: how light its tip is.
   */
  foot: { until: 0.55, near: 0.12, far: [0.6, 8, 70] as const },
  tip: 1.22,
  /** Its last texels narrow to a share of its width. */
  point: { texels: 1.8, wide: 0.42 },
  /**
   * The ground, and the blades' feet with it, lies in the grass's shade: by up to `most` where it stands all round, as tall as
   * `full` m; softly gone at a patch's rim, where it is mown, and with distance as the blades thin out (to the power of `-fall`).
   * Pale ground keeps more of its light (`pale`): snow under grass stays snow.
   */
  shade: { most: 0.38, full: 0.5, fall: 0.6, pale: 0.7 },
  /** How much a blade's texels differ from each other in brightness, as the ground's do. */
  grain: 0.22,
  /** Seconds a grown-back blade takes to come up. */
  rise: 2.5,
  /** A cut tile throws this many bits, this fast (m/s) along the blade that cut it. */
  bits: { count: 8, along: 2.6, up: 1.8, life: [1.2, 2.6] as const },
};

export const bladesOn = (kind: TileKind): BladeKind | undefined => BLADE_KINDS[TILES[kind]?.blades ?? ''];

/** How much a tile's grass shades the ground it stands on, by its height (0..1). */
export const bladeShade = (kind: TileKind): number => Math.min(1, (bladesOn(kind)?.tall[1] ?? 0) / BLADES.shade.full);

/** Share of a patch's blades that stand this far off (m). */
export const bladeShare = (d: number): number => (d <= BLADES.full ? 1 : (BLADES.full / d) ** BLADES.fall) * Math.max(0, Math.min(1, (BLADES.range - d) / BLADES.rim));

/** These grounds and every standing grass that grows on them: what lives on a ground lives in its grass too. */
export function withGrass(kinds: readonly TileKind[]): TileKind[] {
  const floors = new Set(kinds.map((k) => TILES[k]?.floor));
  return [...kinds, ...Object.values(TILES).filter((t) => t.blades !== undefined && floors.has(t.floor)).map((t) => t.code)];
}
