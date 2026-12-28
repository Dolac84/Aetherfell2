// Underworld surfaces: tomb stone, grave slabs, hewn rock, ore, flowstone, books, iron-bound boards, great paving (merged into SURFACES)
import { GROUND } from './groundLooks';
import { WALL } from './wallLooks';
import type { SurfaceDef } from '../types';

/** Looks for the tiles of content/tilesUnder.ts. */
export const UNDER_SURFACES: Record<string, SurfaceDef> = {
  // Dark squared blocks, soot in the joints.
  cryptStone: {
    relief: { rough: 1, seam: 2, round: 0.8 }, ground: WALL.blocks,
    base: [74, 70, 66],
    layers: [
      { kind: 'bricks', w: 16, h: 8, mortar: [36, 32, 30], salt: 301, vary: 16 },
      { kind: 'noise', salt: 302, cells: 8, amount: [12, 12, 10] },
      { kind: 'patches', salt: 303, cells: 4, above: 0.72, colour: [46, 54, 40], keep: 0.5 },
    ],
  },
  // Big slabs worn smooth by feet, cracked here and there.
  cryptFloor: {
    base: [82, 78, 72], ground: GROUND.slabs,
    layers: [
      { kind: 'bricks', w: 16, h: 16, mortar: [44, 40, 38], salt: 304, vary: 20 },
      { kind: 'waves', freq: 3, warp: { salt: 305, cells: 4, amount: 6 }, amount: 10, line: 0.04 },
      { kind: 'grain', salt: 306, amount: 12 },
    ],
  },
  // Rock split along its cracks by picks, rusty in places.
  mineRock: {
    ground: WALL.hewn,
    relief: { rough: 4, seam: 1.6, round: 2, stones: 0.7 },
    base: [70, 58, 48],
    spin: true,
    layers: [
      { kind: 'bricks', w: 16, h: 16, mortar: [50, 41, 34], salt: 307, vary: 20 },
      { kind: 'noise', salt: 308, cells: 8, amount: [20, 16, 14] },
      { kind: 'speckle', salt: 309, chance: 0.06, add: [-20, -18, -16] },
    ],
  },
  // Rock shot through with glinting metal.
  ore: {
    ground: WALL.veins,
    relief: { rough: 4, fleck: 2, stones: 0.6 },
    base: [62, 56, 54],
    spin: true,
    layers: [
      { kind: 'noise', salt: 310, cells: 4, amount: [18, 16, 16] },
      { kind: 'patches', salt: 311, cells: 8, above: 0.66, colour: [150, 110, 60], keep: 0.3 },
      { kind: 'speckle', salt: 312, chance: 0.05, add: [90, 80, 50] },
    ],
  },
  // Pale stone poured down the walls by water over ages.
  flowstone: {
    relief: { rough: 5 }, ground: WALL.poured,
    base: [120, 106, 90],
    layers: [
      { kind: 'waves', freq: 6, warp: { salt: 313, cells: 4, amount: 2 }, amount: [22, 18, 14], turn: 1 },
      { kind: 'grain', salt: 314, amount: 12 },
      { kind: 'patches', salt: 315, cells: 4, above: 0.7, colour: [150, 138, 120], keep: 0.5 },
    ],
  },
  // Rows of book spines between dark shelf boards.
  bookshelf: {
    relief: { rough: 1.4, seam: 2.6, fleck: 0.2, round: 0.5 }, ground: WALL.shelf,
    soak: 0.6,
    base: [96, 40, 34],
    layers: [
      { kind: 'lines', axis: 'y', period: 8, at: [0], set: [66, 44, 28], stand: 1.8 },
      { kind: 'bricks', w: 4, h: 8, mortar: [34, 22, 14], salt: 316, vary: 60 },
      { kind: 'speckle', salt: 317, chance: 0.05, add: [70, 60, 30] },
    ],
  },
  // Thick boards with iron straps across.
  boundDoor: {
    relief: { rough: 1, seam: 1.4, round: 0.4 }, ground: WALL.darkBoards,
    base: [84, 56, 34],
    layers: [
      { kind: 'lines', axis: 'y', period: 16, at: [3, 12], set: [54, 54, 60], stand: 1.2 },
      { kind: 'boards', dir: 'vertical', size: 4, seam: [40, 26, 16] },
      { kind: 'grain', salt: 318, amount: [24, 16, 10] },
    ],
  },
  // The old roads below: great square slabs.
  greatPaving: {
    base: [96, 92, 86], ground: GROUND.slabs,
    layers: [
      { kind: 'bricks', w: 16, h: 16, mortar: [58, 54, 50], salt: 319, vary: 12 },
      { kind: 'noise', salt: 320, cells: 8, amount: 10 },
      { kind: 'speckle', salt: 321, chance: 0.03, add: -24 },
    ],
  },
  // Long dark kerbstones at the sides of the old roads.
  kerb: {
    relief: { rough: 1, seam: 1.8, round: 0.8 }, ground: WALL.blocks,
    base: [64, 62, 66],
    layers: [
      { kind: 'bricks', w: 16, h: 4, mortar: [36, 34, 38], salt: 322, vary: 10 },
      { kind: 'grain', salt: 323, amount: 12 },
    ],
  },
  // The dark of a hole down into the deep: near black rock fading into nothing.
  abyss: {
    relief: { rough: 5 },
    base: [14, 13, 15],
    spin: true,
    layers: [
      { kind: 'noise', salt: 391, cells: 4, amount: [8, 8, 9] },
      { kind: 'speckle', salt: 392, chance: 0.04, add: [16, 15, 14] },
    ],
  },
};
