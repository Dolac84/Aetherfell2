// Ship surfaces: hull strakes, tarred and plain, and envelope sailcloth in each kind's colours (merged into SURFACES).
import { WALL } from './wallLooks';
import type { SurfaceDef } from '../types';

/** Looks for what airships are made of; each is named by a tile's `wall`/`floor` in content/tiles.ts. */
export const SHIP_SURFACES: Record<string, SurfaceDef> = {
  // A ship's hull: long tarred strakes running fore and aft, butt joints staggered, pitch in the seams.
  hull: {
    relief: { rough: 0.8, seam: 1, fleck: 0.4, round: 0.4 }, ground: WALL.boards,
    base: [138, 92, 56],
    layers: [
      { kind: 'boards', dir: 'horizontal', size: 4, seam: [52, 34, 22], joint: { every: 16, stagger: 7 }, lap: 1.8 },
      { kind: 'grain', salt: 47, amount: [24, 16, 10] },
      { kind: 'speckle', salt: 48, chance: 0.03, add: [-30, -24, -18] },
    ],
  },
  // Sailcloth: pale canvas panels stitched together, weathered in patches.
  canvas: {
    relief: { rough: 0.9, fleck: 0 }, ground: WALL.cloth,
    soak: 0.8,
    base: [214, 202, 172],
    layers: [
      { kind: 'lines', axis: 'x', period: 8, at: [0], add: [-34, -32, -28], stand: 0.7 },
      { kind: 'noise', salt: 49, cells: 4, amount: [12, 12, 10] },
      { kind: 'patches', salt: 50, cells: 4, above: 0.72, colour: [176, 160, 128], keep: 0.6 },
    ],
  },
  // A raider's hull: the same strakes tarred near black, pitch shining in the seams.
  hullTar: {
    relief: { rough: 0.8, seam: 1, fleck: 0.4, round: 0.4 }, ground: WALL.tarred,
    base: [62, 48, 40],
    layers: [
      { kind: 'boards', dir: 'horizontal', size: 4, seam: [26, 20, 18], joint: { every: 16, stagger: 7 }, lap: 1.8 },
      { kind: 'grain', salt: 147, amount: [14, 10, 8] },
      { kind: 'speckle', salt: 148, chance: 0.04, add: [26, 22, 18] },
    ],
  },
  // A raider's envelope: sailcloth dyed blood red, darker panels patched in.
  canvasRed: {
    relief: { rough: 0.9, fleck: 0 }, ground: WALL.redCloth,
    soak: 0.8,
    base: [138, 40, 34],
    layers: [
      { kind: 'lines', axis: 'x', period: 8, at: [0], add: [-34, -14, -12], stand: 0.7 },
      { kind: 'noise', salt: 149, cells: 4, amount: [14, 6, 6] },
      { kind: 'patches', salt: 150, cells: 4, above: 0.7, colour: [96, 30, 28], keep: 0.6 },
    ],
  },
  // A trader's envelope: broad panels of cream and ochre, so a merchant is known from afar.
  canvasStripe: {
    relief: { rough: 0.9, fleck: 0 }, ground: WALL.cloth,
    soak: 0.8,
    base: [218, 200, 160],
    layers: [
      { kind: 'lines', axis: 'x', period: 16, at: [0, 1, 2, 3, 4, 5, 6, 7], add: [6, -24, -70] },
      { kind: 'lines', axis: 'x', period: 8, at: [0], add: [-30, -28, -24], stand: 0.7 },
      { kind: 'noise', salt: 151, cells: 4, amount: [12, 12, 10] },
    ],
  },
  // An adventuring company's envelope: blue-grey cloth, weathered pale in patches.
  canvasBlue: {
    relief: { rough: 0.9, fleck: 0 }, ground: WALL.blueCloth,
    soak: 0.8,
    base: [118, 140, 160],
    layers: [
      { kind: 'lines', axis: 'x', period: 8, at: [0], add: [-28, -28, -26], stand: 0.7 },
      { kind: 'noise', salt: 152, cells: 4, amount: [10, 12, 14] },
      { kind: 'patches', salt: 153, cells: 4, above: 0.72, colour: [160, 172, 182], keep: 0.6 },
    ],
  },
};
