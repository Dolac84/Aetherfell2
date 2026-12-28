// Tiles and looks of the distant wonders: bark and leaves of the giant tree, the lamp tower's stone, old bone and iron.
import { WALL } from './wallLooks';
import type { SurfaceDef } from '../types';
import type { TileEntry } from './tiles';

export const WONDER_TILES: Record<string, TileEntry> = {
  greatBark: { name: 'ancient bark', floor: 'greatBark', wall: 'greatBark', material: 'wood', durability: 260, flammability: 0.03, fuel: 900, far: [84, 66, 50], moss: 0.5 },
  greatLeaves: { name: 'great leaves', floor: 'greatLeaves', wall: 'greatLeaves', material: 'grass', durability: 10, leafy: 1, flammability: 0.3, fuel: 60, burnsInto: 'ash', far: [58, 88, 40] },
  greatStone: { name: 'black tower stone', floor: 'greatStone', wall: 'greatStone', material: 'stone', durability: 1400, breaksInto: 'rubble', far: [52, 54, 62], moss: 0.15 },
  oldBone: { name: 'titan bone', floor: 'oldBone', wall: 'oldBone', material: 'stone', durability: 700, breaksInto: 'rubble', far: [196, 188, 164], moss: 0.25 },
  oldMarrow: { name: 'dried marrow', floor: 'oldMarrow', wall: 'oldMarrow', material: 'stone', durability: 200, breaksInto: 'rubble', far: [58, 44, 38], moss: 0.3 },
  oldSinew: { name: 'living sinew', floor: 'oldSinew', wall: 'oldSinew', material: 'flesh', durability: 40, flammability: 0.1, fuel: 60, far: [96, 22, 24] },
  skyRock: { name: 'hanging rock', floor: 'skyRock', wall: 'skyRock', material: 'stone', durability: 500, breaksInto: 'rubble', far: [122, 124, 140], moss: 0.2 },
  skyTurf: { name: 'high turf', floor: 'grass', wall: 'skyRock', material: 'grass', durability: 60, flammability: 0.15, fuel: 60, far: [92, 118, 66] },
  kilnBrick: { name: 'burnt brick', floor: 'kilnBrick', wall: 'kilnBrick', material: 'stone', durability: 900, breaksInto: 'rubble', far: [122, 62, 44] },
  kilnCoals: { name: 'white coals', floor: 'kilnCoals', wall: 'kilnCoals', material: 'stone', durability: 200, breaksInto: 'ash', far: [255, 140, 50], hot: 1 },
  oldIron: { name: 'titan iron', floor: 'oldIron', wall: 'oldIron', material: 'stone', durability: 1600, breaksInto: 'rubble', far: [92, 66, 52] },
};

export const WONDER_SURFACES: Record<string, SurfaceDef> = {
  // Deep furrowed bark, ridges running up it, lichen in patches.
  greatBark: {
    relief: { rough: 6 },
    soak: 0.6,
    base: [88, 70, 54],
    layers: [
      { kind: 'waves', freq: 4, warp: { salt: 401, cells: 4, amount: 7 }, amount: [26, 21, 16] },
      { kind: 'noise', salt: 402, cells: 4, amount: [18, 15, 12] },
      { kind: 'patches', salt: 403, cells: 4, above: 0.7, colour: [82, 92, 62], keep: 0.55 },
      { kind: 'grain', salt: 404, amount: [16, 13, 10] },
    ],
  },
  // Leaves as broad as a door, light and dark overlapping.
  greatLeaves: {
    relief: { rough: 5, fleck: 2.4 }, ground: WALL.foliage,
    turn: 'needle',
    soak: 0.9,
    base: [60, 94, 42],
    spin: true,
    layers: [
      { kind: 'noise', salt: 405, cells: 8, amount: [26, 34, 16] },
      { kind: 'grain', salt: 406, amount: [22, 30, 16] },
      { kind: 'speckle', salt: 407, chance: 0.2, add: [-26, -34, -16] },
      { kind: 'speckle', salt: 408, chance: 0.06, add: [34, 36, 8] },
    ],
  },
  // Huge close-fitted blocks of near-black stone with a cold sheen.
  greatStone: {
    relief: { rough: 1, seam: 2, round: 0.8 }, ground: WALL.blocks,
    base: [54, 56, 66],
    layers: [
      { kind: 'bricks', w: 16, h: 16, mortar: [30, 31, 38], salt: 409, vary: 14 },
      { kind: 'noise', salt: 410, cells: 8, amount: [10, 10, 14] },
      { kind: 'speckle', salt: 411, chance: 0.03, add: [26, 28, 36] },
    ],
  },
  // Weathered bone: pale, pitted, cracked along its length.
  oldBone: {
    relief: { rough: 2.4, fleck: 1 },
    soak: 0.4,
    base: [202, 193, 168],
    layers: [
      { kind: 'waves', freq: 2, warp: { salt: 412, cells: 4, amount: 8 }, amount: [10, 10, 12], line: 0.05 },
      { kind: 'noise', salt: 413, cells: 4, amount: [18, 18, 20] },
      { kind: 'speckle', salt: 414, chance: 0.07, add: [-44, -46, -44] },
      { kind: 'grain', salt: 415, amount: [14, 14, 14] },
    ],
  },
  // The dark inside of a bone, gone to sponge.
  oldMarrow: {
    relief: { rough: 4, fleck: 2 },
    base: [60, 46, 40],
    spin: true,
    layers: [
      { kind: 'noise', salt: 419, cells: 8, amount: [18, 14, 12] },
      { kind: 'speckle', salt: 420, chance: 0.12, add: [-24, -20, -18] },
      { kind: 'speckle', salt: 421, chance: 0.05, add: [40, 34, 26] },
    ],
  },
  // Wet dark sinew, corded, a thread of red in it.
  oldSinew: {
    relief: { rough: 4, fleck: 0.6 },
    soak: 0.9,
    base: [86, 22, 26],
    layers: [
      { kind: 'waves', freq: 6, warp: { salt: 422, cells: 4, amount: 6 }, amount: [34, 10, 10] },
      { kind: 'noise', salt: 423, cells: 8, amount: [16, 8, 8] },
      { kind: 'speckle', salt: 424, chance: 0.05, add: [90, 20, 10] },
    ],
  },
  // Iron rusted to scales over a dark core.
  oldIron: {
    relief: { rough: 2.4 }, ground: WALL.rusty,
    soak: 0.3,
    base: [94, 68, 54],
    spin: true,
    layers: [
      { kind: 'noise', salt: 416, cells: 4, amount: [34, 20, 12] },
      { kind: 'patches', salt: 417, cells: 8, above: 0.62, colour: [52, 50, 54], keep: 0.4 },
      { kind: 'grain', salt: 418, amount: [18, 12, 8] },
    ],
  },
  // Pale blue-grey rock in thin beds, split clean where it left the ground.
  skyRock: {
    relief: { rough: 5, fleck: 1.4 },
    soak: 0.6,
    base: [128, 130, 146],
    layers: [
      { kind: 'waves', freq: 6, warp: { salt: 433, cells: 4, amount: 2 }, amount: [16, 16, 18] },
      { kind: 'noise', salt: 434, cells: 8, amount: [18, 18, 20] },
      { kind: 'speckle', salt: 435, chance: 0.06, add: [-36, -36, -34] },
      { kind: 'grain', salt: 436, amount: [12, 12, 12] },
    ],
  },
  // Small dark bricks fired again and again till their faces ran.
  kilnBrick: {
    relief: { rough: 1.2, seam: 1.6, round: 0.8 }, ground: WALL.burnt,
    base: [126, 64, 46],
    layers: [
      { kind: 'bricks', w: 8, h: 4, mortar: [58, 34, 30], salt: 437, vary: 26 },
      { kind: 'patches', salt: 438, cells: 4, above: 0.66, colour: [44, 30, 30], keep: 0.4 },
      { kind: 'grain', salt: 439, amount: [14, 9, 7] },
    ],
  },
  // A bed of coals: white and orange, crusted black.
  kilnCoals: {
    relief: { rough: 5, fleck: 1.6 },
    base: [255, 132, 40],
    spin: true,
    layers: [
      { kind: 'noise', salt: 440, cells: 8, amount: [30, 70, 40] },
      { kind: 'patches', salt: 441, cells: 8, above: 0.6, colour: [52, 24, 20], keep: 0.3 },
      { kind: 'speckle', salt: 442, chance: 0.1, add: [40, 90, 110] },
    ],
  },
};
