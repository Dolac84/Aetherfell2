// Building surfaces: brick, dressed stone, timber frame, daub, washes, roofs, floors and street paving (merged into SURFACES).
import { GROUND } from './groundLooks';
import { WALL } from './wallLooks';
import type { SurfaceDef } from '../types';

/** Looks for the materials towns are built of; each is named by a tile's `wall`/`floor` in content/tiles.ts. */
export const BUILD_SURFACES: Record<string, SurfaceDef> = {
  // Red brick in stretcher bond, pale lime mortar.
  brick: {
    relief: { rough: 0.7, seam: 1.3, fleck: 0.5, round: 0.4 }, ground: WALL.brickwork,
    soak: 0.4,
    base: [150, 72, 54],
    layers: [
      { kind: 'bricks', w: 8, h: 4, mortar: [176, 166, 148], salt: 60, vary: 30 },
      { kind: 'grain', salt: 61, amount: [18, 12, 10] },
      { kind: 'speckle', salt: 62, chance: 0.04, add: [-30, -24, -20] },
    ],
  },
  // Big pale blocks, finely jointed: the stone of the rich and of temples.
  ashlar: {
    relief: { rough: 0.5, seam: 1.2, fleck: 0.5, round: 0.4 }, ground: WALL.dressed,
    base: [196, 188, 168],
    layers: [
      { kind: 'bricks', w: 16, h: 8, mortar: [150, 144, 130], salt: 63, vary: 14 },
      { kind: 'noise', salt: 64, cells: 8, amount: [10, 10, 8] },
      { kind: 'speckle', salt: 65, chance: 0.03, add: [-24, -24, -20] },
    ],
  },
  // Warm sandstone laid in long thin courses.
  sandstone: {
    relief: { rough: 0.9, seam: 1.4, round: 0.7 }, ground: WALL.sandy,
    soak: 0.45,
    base: [196, 160, 110],
    layers: [
      { kind: 'bricks', w: 16, h: 4, mortar: [158, 124, 84], salt: 77, vary: 18 },
      { kind: 'grain', salt: 78, amount: [20, 16, 10] },
    ],
  },
  // Dark squared basalt for garrisons and keeps.
  basalt: {
    relief: { rough: 1, seam: 1.8, round: 1 }, ground: WALL.blocks,
    base: [66, 66, 72],
    layers: [
      { kind: 'bricks', w: 8, h: 8, mortar: [38, 38, 42], salt: 75, vary: 16 },
      { kind: 'grain', salt: 76, amount: [12, 12, 14] },
    ],
  },
  // Rough field stones, unshaped, moss in the joints.
  fieldstone: {
    relief: { rough: 1.4, seam: 3, round: 3 }, ground: WALL.field,
    base: [122, 116, 104],
    layers: [
      { kind: 'bricks', w: 4, h: 4, mortar: [70, 66, 58], salt: 70, vary: 40 },
      { kind: 'grain', salt: 71, amount: 20 },
      { kind: 'patches', salt: 72, cells: 8, above: 0.76, colour: [72, 92, 52], keep: 0.5 },
    ],
  },
  // White marble with grey veins.
  marble: {
    relief: { rough: 0, fleck: 0 }, ground: WALL.veined,
    base: [226, 222, 214],
    shine: 0.3,
    layers: [
      { kind: 'noise', salt: 73, cells: 8, amount: [8, 8, 8] },
      { kind: 'waves', freq: 0.3, tilt: 0.6, warp: { salt: 74, cells: 4, amount: 12 }, amount: [-52, -50, -44], line: 0.08 },
    ],
  },
  // Timber frame: dark posts and rails, limewashed infill.
  halfTimber: {
    relief: { rough: 0.8, fleck: 0.5 }, ground: WALL.lime,
    base: [214, 204, 178],
    layers: [
      { kind: 'frame', colour: [78, 54, 37], beam: 3, brace: 0.4, stand: 2.4, salt: 69 },
      { kind: 'noise', salt: 66, cells: 4, amount: [14, 12, 10] },
      { kind: 'grain', salt: 67, amount: [10, 8, 6] },
    ],
  },
  // Wattle and daub: mud and straw over woven sticks, flaking off in places.
  daub: {
    relief: { rough: 1.6, fleck: 0.8 }, ground: WALL.mudwall,
    soak: 0.7,
    base: [176, 150, 112],
    spin: true,
    layers: [
      { kind: 'noise', salt: 68, cells: 4, amount: [18, 16, 12] },
      { kind: 'patches', salt: 193, cells: 4, above: 0.68, colour: [122, 94, 62], keep: 0.5 },
      { kind: 'speckle', salt: 70, chance: 0.06, add: [24, 20, 14] },
    ],
  },
  // Coloured lime washes.
  plasterOchre: {
    relief: { rough: 0.7, fleck: 0.5 }, ground: WALL.ochre,
    soak: 0.5,
    base: [208, 170, 102],
    spin: true,
    layers: [
      { kind: 'noise', salt: 79, cells: 4, amount: [16, 14, 10] },
      { kind: 'patches', salt: 152, cells: 4, above: 0.7, colour: [160, 124, 72], keep: 0.55 },
      { kind: 'speckle', salt: 81, chance: 0.05, add: [-40, -36, -30] },
    ],
  },
  plasterRose: {
    relief: { rough: 0.7, fleck: 0.5 }, ground: WALL.rose,
    soak: 0.5,
    base: [206, 158, 142],
    spin: true,
    layers: [
      { kind: 'noise', salt: 82, cells: 4, amount: [16, 14, 12] },
      { kind: 'patches', salt: 83, cells: 4, above: 0.7, colour: [158, 112, 100], keep: 0.55 },
      { kind: 'speckle', salt: 84, chance: 0.05, add: [-40, -36, -34] },
    ],
  },
  // Split wooden shingles in overlapping rows.
  shingles: {
    relief: { rough: 1, seam: 1, round: 0.3 }, ground: WALL.shakes,
    base: [120, 86, 58],
    layers: [
      { kind: 'bricks', w: 4, h: 4, mortar: [68, 48, 32], salt: 85, vary: 30, lap: 2 },
      { kind: 'grain', salt: 86, amount: [16, 12, 8] },
    ],
  },
  // Copper sheets gone green, bare metal showing at the seams.
  copper: {
    relief: { rough: 0.4, fleck: 0 }, ground: WALL.verdigris,
    holds: 0.7,
    base: [92, 150, 128],
    shine: 0.25,
    layers: [
      { kind: 'lines', axis: 'x', period: 4, at: [0], add: [-22, -28, -26], stand: 1.4 },
      { kind: 'noise', salt: 87, cells: 4, amount: [14, 18, 16] },
      { kind: 'speckle', salt: 88, chance: 0.035, add: [56, -40, -56] },
    ],
  },
  // Wrought iron: dark, a little shine, rust in patches (portcullises, grilles).
  iron: {
    relief: { rough: 0.7, fleck: 0.3 }, ground: WALL.rusty,
    base: [58, 56, 54],
    shine: 0.3,
    layers: [
      { kind: 'noise', salt: 91, cells: 4, amount: [10, 10, 10] },
      { kind: 'noise', salt: 92, cells: 8, amount: [18, 6, 0] },
      { kind: 'speckle', salt: 140, chance: 0.04, add: [36, 12, -2] },
    ],
  },
  // Sods of turf on a roof: grass with earth showing through.
  turf: {
    relief: { rough: 2.6, stones: 0.15, roots: 0.8 }, ground: GROUND.meadow,
    turn: 'grass',
    soak: 0.85,
    base: [72, 98, 48],
    spin: true,
    layers: [
      { kind: 'grain', salt: 89, amount: [30, 40, 18] },
      { kind: 'speckle', salt: 90, chance: 0.1, add: [-30, -34, -20] },
      { kind: 'patches', salt: 91, cells: 8, above: 0.74, colour: [98, 78, 54], keep: 0.5 },
    ],
  },
  // Square red quarry tiles.
  tiledFloor: {
    relief: { rough: 0.4, seam: 1, round: 0.3 }, ground: WALL.tiles,
    base: [168, 92, 62],
    layers: [
      { kind: 'bricks', w: 8, h: 8, mortar: [118, 100, 80], salt: 92, vary: 22 },
      { kind: 'grain', salt: 93, amount: [12, 10, 8] },
    ],
  },
  // Old dark oak boards.
  darkPlanks: {
    relief: { rough: 0.8, seam: 1.2, round: 0.3 }, ground: WALL.darkBoards,
    soak: 0.35,
    base: [88, 60, 40],
    layers: [
      { kind: 'boards', dir: 'horizontal', size: 4, seam: [44, 30, 20], joint: { every: 16, stagger: 7 } },
      { kind: 'grain', salt: 94, amount: [18, 12, 8] },
    ],
  },
  // Beaten earth strewn with rushes.
  rushes: {
    relief: { rough: 2.4 }, ground: GROUND.straw,
    soak: 0.85,
    base: [138, 116, 74],
    spin: true,
    layers: [
      { kind: 'grain', salt: 95, amount: [28, 24, 14] },
      { kind: 'speckle', salt: 96, chance: 0.2, add: [30, 26, 10] },
      { kind: 'speckle', salt: 97, chance: 0.1, add: [-30, -26, -18] },
    ],
  },
  // Small square granite setts.
  setts: {
    relief: { rough: 0.8, seam: 2.8, round: 2 }, ground: GROUND.setts,
    holds: 0.5,
    base: [112, 110, 112],
    layers: [
      { kind: 'bricks', w: 4, h: 4, mortar: [64, 62, 60], salt: 98, vary: 24 },
      { kind: 'grain', salt: 99, amount: [10, 10, 10] },
    ],
  },
  // Loose grey gravel.
  gravel: {
    relief: { rough: 2.4, fleck: 1.8, stones: 0.9, roots: 0.5 }, ground: GROUND.shingle,
    holds: 0.7,
    soak: 0.45,
    base: [140, 134, 122],
    spin: true,
    layers: [
      { kind: 'grain', salt: 100, amount: 26 },
      { kind: 'speckle', salt: 101, chance: 0.25, add: -30 },
      { kind: 'speckle', salt: 102, chance: 0.15, add: 30 },
    ],
  },
  // Trodden mud with puddles.
  mud: {
    relief: { rough: 2.6, fleck: 1.6, stones: 0.25, roots: 1 }, ground: GROUND.mire,
    holds: 0.6,
    print: { dent: 0.8, dark: 0.35 },
    soak: 0.4,
    base: [88, 70, 50],
    spin: true,
    shine: 0.15,
    layers: [
      { kind: 'grain', salt: 103, amount: [22, 18, 12] },
      { kind: 'patches', salt: 179, cells: 4, above: 0.7, colour: [58, 50, 42], keep: 0.4 },
      { kind: 'speckle', salt: 105, chance: 0.05, add: [20, 16, 10] },
    ],
  },
};
