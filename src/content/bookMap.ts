// The map held in your open runebook (M held down): the same miniature as the full map, nearer and turning with you, and how the book is held under it
import type { MiniMapDef } from '../types';
import { MINI_MAP } from './miniMap';

export const BOOK_MAP: MiniMapDef = {
  ...MINI_MAP,
  height: 0.62,
  reach: 640,
  block: 16,
  relief: { land: 2.2, trees: 1.8, houses: 2.4 },
  up: 0.75,
  overWorld: true,
  below: { ...MINI_MAP.below, reach: 64, block: 1, relief: { land: 1.5, trees: 0, houses: -0.1 } },
  steps: 150,
  runes: { ...MINI_MAP.runes, radius: 1.12, width: 0.05, glyphs: 32, spin: 60 },
  motes: { ...MINI_MAP.motes, size: 0.022, height: 1.4, rise: 0.25, spin: 24 },
  marks: { ...MINI_MAP.marks, beam: 0.035, beamHeight: 0.8, orb: 0.06, you: 0.17, names: 4 },
  open: { ...MINI_MAP.open, band: 0.8, glow: 0.6 },
  stream: { ...MINI_MAP.stream, spread: 0, clod: 1 },
  sky: { ...MINI_MAP.sky, opacity: 0.3, shadow: 0.55, gap: 0.12, depth: 0.25 },
};

export const BOOK_MAP_HOLD = {
  /** M held longer than this (s) brings the book up; let go sooner and it is the full map. */
  tap: 0.2,
  /** Look angles (rad, up is +) between which the book goes from facing you, its land seen from above, to lying nearly edge on below your view. */
  look: { down: -0.62, up: 0.2 },
  /** The page's angle to your line of sight (rad) at both ends; how fast it follows (1/s). */
  tilt: { down: 1.38, up: 0.2, rate: 11 },
  /** Where the book is held at both ends (m from the eye) and its size. */
  down: { x: 0, y: -0.02 },
  up: { x: -0.05, y: -0.185 },
  z: 0.42,
  size: 0.43,
  /** The pages' share of the light: the land over them casts little glow. */
  shade: 0.85,
  /** The land's radius against the book's picture width. */
  radius: 0.235,
  /** The land climbs out of the page `after` s into the opening, for `rise` s, and is drawn back in within `fold` s. */
  open: { after: 0.1, rise: 0.55, fold: 0.14 },
  /** How the book is held while the full map streams out of it or back in: lying open, held out low to the left, shaking with the flow (m) and pushed back by it (m). */
  pour: { x: -0.055, y: -0.155, z: 0.5, size: 0.42, tilt: 0.72, shake: 0.0022, push: 0.035, flutter: 2.6 },
  /** The land's own level under you is followed this fast (1/s), so a step up a wall does not jolt it. */
  level: 2.5,
  /** North's letter stands this far out against the land's radius. */
  north: 1.24,
} as const;
