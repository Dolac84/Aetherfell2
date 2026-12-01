// Recipes for homes, shops and farms in the 3D layer (stone and civic ones: structuresCivic.ts), and their sizes.
import type { Furnish, StructureDef } from '../types';
import { CIVIC_STRUCTURES } from './structuresCivic';
import { GRAND_STRUCTURES } from './structuresGrand';

/**
 * Recipes for buildings in the 3D layer. The builder snaps simple shapes (blocks, slabs, ramps,
 * stairs…) into these, choosing sizes and materials at random within the ranges. Materials are
 * tile ids: what a wall looks like comes from the tile's wall surface in content/surfaces.ts.
 * A new building is a new entry; a new material is a tile (and surface) with no code changes.
 */
/** Things a home usually holds, for recipes to reuse. */
const HOME: readonly Furnish[] = [
  { thing: 'bed', count: 1, at: 'corner', floors: 'any' },
  { thing: 'hearth', count: 1, at: 'back', chance: 0.9 },
  { thing: 'table', count: 1, at: 'middle' },
  { thing: 'cupboard', count: 1, at: 'wall', chance: 0.8 },
  { thing: 'chest', count: 1, at: 'corner', chance: 0.55, floors: 'any' },
  { thing: 'barrel', count: [0, 1], at: 'corner' },
  { thing: 'wallTorch', count: 1, at: 'wall', chance: 0.6 },
];

export const STRUCTURES: Record<string, StructureDef> = {
  cottage: {
    name: 'cottage',
    form: 'house',
    width: [6, 8],
    depth: [5, 6],
    storeys: [1, 1],
    roof: 'gable',
    windowEvery: 3,
    frame: true,
    furnish: HOME,
    materials: { wall: ['plaster', 'woodWall', 'halfTimber', 'daub', 'fieldstone', 'ochrePlaster'], trim: ['post'], floor: ['woodFloor', 'rushFloor'], roof: ['thatch', 'roofTile', 'shingles'], foundation: ['stoneWall', 'fieldstone'] },
  },
  hall: {
    name: 'long hall',
    form: 'house',
    mound: { height: 2, chance: 0.5 },
    width: [10, 14],
    depth: [6, 7],
    storeys: [1, 2],
    roof: 'gable',
    windowEvery: 3,
    frame: true,
    furnish: [...HOME, { thing: 'bed', count: [1, 2], at: 'wall', floors: 'any' }, { thing: 'table', count: 1, at: 'middle' }, { thing: 'crate', count: [0, 1], at: 'wall' }],
    materials: { wall: ['woodWall', 'plaster', 'halfTimber', 'logWall'], trim: ['post'], floor: ['woodFloor', 'darkPlanks'], roof: ['roofTile', 'thatch', 'shingles'], foundation: ['stoneWall', 'fieldstone'] },
  },
  smithy: {
    name: 'smithy',
    form: 'house',
    width: [7, 9],
    depth: [6, 7],
    storeys: [1, 1],
    roof: 'gable',
    windowEvery: 3,
    frame: true,
    furnish: [
      { thing: 'hearth', count: 1, at: 'back' },
      { thing: 'table', count: [1, 2], at: 'middle' },
      { thing: 'barrel', count: [1, 2], at: 'wall' },
      { thing: 'crate', count: [1, 2], at: 'wall' },
      { thing: 'bed', count: 1, at: 'corner' },
      { thing: 'chest', count: 1, at: 'corner', chance: 0.6 },
    ],
    staff: { roles: ['smith'], count: 1 },
    materials: { wall: ['stoneWall', 'plaster', 'brickWall', 'fieldstone'], trim: ['post'], floor: ['flagstone', 'setts'], roof: ['slate', 'shingles'], foundation: ['stoneWall'] },
  },
  farmhouse: {
    name: 'farmhouse',
    form: 'house',
    width: [7, 9],
    depth: [6, 7],
    storeys: [1, 2],
    roof: 'gable',
    windowEvery: 3,
    frame: true,
    furnish: [...HOME, { thing: 'crate', count: [1, 2], at: 'wall' }],
    materials: { wall: ['plaster', 'woodWall', 'daub', 'halfTimber', 'fieldstone'], trim: ['post'], floor: ['woodFloor', 'rushFloor'], roof: ['thatch', 'turfRoof', 'shingles'], foundation: ['stoneWall', 'fieldstone'] },
  },
  barn: {
    name: 'barn',
    form: 'house',
    width: [9, 12],
    depth: [7, 8],
    storeys: [1, 1],
    roof: 'gable',
    dwelling: false,
    frame: true,
    furnish: [
      { thing: 'crate', count: [2, 4], at: 'wall' },
      { thing: 'barrel', count: [2, 3], at: 'wall' },
      { thing: 'crate', count: [1, 2], at: 'middle' },
      { thing: 'wallTorch', count: 1, at: 'wall' },
    ],
    materials: { wall: ['woodWall', 'logWall'], trim: ['post'], floor: ['woodFloor', 'rushFloor'], roof: ['thatch', 'roofTile', 'shingles'], foundation: ['stoneWall', 'fieldstone'] },
  },
  ruinedCottage: {
    name: 'tumbledown cottage',
    form: 'house',
    width: [6, 8],
    depth: [5, 6],
    storeys: [1, 1],
    roof: 'gable',
    windowEvery: 3,
    decay: 0.55,
    furnish: [
      { thing: 'urn', count: [0, 1], at: 'corner' },
      { thing: 'crate', count: [0, 1], at: 'wall' },
      { thing: 'chest', count: 1, at: 'corner', chance: 0.7 },
      { thing: 'bed', count: 1, at: 'corner', chance: 0.7 },
    ],
    materials: { wall: ['stoneWall', 'ruinWall', 'fieldstone'], floor: ['flagstone', 'woodFloor'], roof: ['slate', 'shingles'], foundation: ['stoneWall'] },
  },
  // ---- Big-town buildings ----
  townhouse: {
    name: 'townhouse',
    form: 'house',
    width: [6, 8],
    depth: [6, 7],
    storeys: [2, 3],
    roof: 'gable',
    windowEvery: 2,
    frame: true,
    furnish: [
      { thing: 'bed', count: 2, at: 'corner', floors: 'any' },
      { thing: 'hearth', count: 1, at: 'back', chance: 0.9 },
      { thing: 'table', count: 1, at: 'middle', floors: 'any' },
      { thing: 'cupboard', count: 1, at: 'wall', floors: 'any' },
      { thing: 'chest', count: 1, at: 'corner', chance: 0.5, floors: 'upper' },
      { thing: 'wallTorch', count: 1, at: 'wall', chance: 0.5 },
    ],
    materials: { wall: ['plaster', 'woodWall', 'stoneWall', 'halfTimber', 'brickWall', 'ochrePlaster', 'rosePlaster'], trim: ['post'], floor: ['woodFloor', 'darkPlanks', 'tiledFloor'], roof: ['roofTile', 'slate', 'shingles'], foundation: ['stoneWall'] },
  },
  hovel: {
    name: 'hovel',
    form: 'house',
    width: [5, 6],
    depth: [5, 5],
    storeys: [1, 1],
    roof: 'gable',
    windowEvery: 0,
    furnish: [
      { thing: 'bed', count: 1, at: 'corner' },
      { thing: 'barrel', count: [0, 1], at: 'corner' },
      { thing: 'crate', count: [0, 1], at: 'wall' },
    ],
    materials: { wall: ['woodWall', 'daub', 'logWall'], floor: ['woodFloor', 'rushFloor'], roof: ['thatch', 'turfRoof'], foundation: ['stoneWall', 'fieldstone'] },
  },
  workshop: {
    name: 'workshop',
    form: 'house',
    width: [7, 8],
    depth: [6, 7],
    storeys: [1, 2],
    roof: 'gable',
    windowEvery: 3,
    frame: true,
    furnish: [
      { thing: 'table', count: 2, at: 'middle' },
      { thing: 'hearth', count: 1, at: 'back', chance: 0.6 },
      { thing: 'crate', count: [2, 3], at: 'wall' },
      { thing: 'barrel', count: [1, 2], at: 'wall' },
      { thing: 'bed', count: 1, at: 'corner', floors: 'upper' },
      { thing: 'chest', count: 1, at: 'corner', chance: 0.5 },
    ],
    // One maker works each workshop: which trade is rolled per building.
    staff: { roles: ['tailor', 'carpenter', 'alchemist'], count: 1 },
    materials: { wall: ['woodWall', 'plaster', 'halfTimber', 'brickWall'], trim: ['post'], floor: ['woodFloor', 'flagstone'], roof: ['roofTile', 'thatch', 'shingles'], foundation: ['stoneWall'] },
  },
  manor: {
    name: 'manor house',
    form: 'house',
    mound: { height: 3, chance: 0.5 },
    width: [8, 10],
    depth: [7, 9],
    storeys: [2, 3],
    roof: 'hip',
    windowEvery: 2,
    frame: true,
    furnish: [
      { thing: 'bed', count: 3, at: 'corner', floors: 'any' },
      { thing: 'hearth', count: 1, at: 'back' },
      { thing: 'table', count: 2, at: 'middle', floors: 'any' },
      { thing: 'cupboard', count: 2, at: 'wall', floors: 'any' },
      { thing: 'chest', count: 2, at: 'corner', chance: 0.7, floors: 'any' },
      { thing: 'wallTorch', count: 2, at: 'wall', floors: 'any' },
    ],
    materials: { wall: ['plaster', 'stoneWall', 'ashlar', 'rosePlaster', 'ochrePlaster'], trim: ['towerWall', 'ashlar'], floor: ['woodFloor', 'tiledFloor', 'darkPlanks'], roof: ['slate', 'roofTile', 'copperRoof'], foundation: ['stoneWall', 'ashlar'] },
  },
  tavern: {
    name: 'tavern',
    form: 'house',
    // An inn: the keeper sells food and drink; the beds upstairs are for travellers.
    staff: { roles: ['innkeeper'], count: 1 },
    width: [10, 12],
    depth: [7, 8],
    storeys: [2, 2],
    roof: 'gable',
    windowEvery: 3,
    frame: true,
    dwelling: false,
    furnish: [
      { thing: 'table', count: [3, 4], at: 'middle' },
      { thing: 'hearth', count: 1, at: 'back' },
      { thing: 'barrel', count: [3, 4], at: 'wall' },
      { thing: 'cupboard', count: 1, at: 'wall' },
      { thing: 'bed', count: [3, 4], at: 'wall', floors: 'upper' },
      { thing: 'chest', count: 1, at: 'corner', floors: 'upper' },
      { thing: 'wallTorch', count: 2, at: 'wall' },
    ],
    materials: { wall: ['woodWall', 'plaster', 'halfTimber'], trim: ['post'], floor: ['woodFloor', 'darkPlanks'], roof: ['roofTile', 'shingles'], foundation: ['stoneWall'] },
  },
  ...CIVIC_STRUCTURES,
  ...GRAND_STRUCTURES,
};

/** Picks a size for a recipe from two rolls in 0..1 (so a layout can know the footprint before anything is built). */
export function structureSize(def: StructureDef, r1: number, r2: number): [number, number] {
  const pick = (r: readonly [number, number], t: number): number => r[0] + Math.min(r[1] - r[0], Math.floor(t * (r[1] - r[0] + 1)));
  return [pick(def.width, r1), pick(def.depth, r2)];
}
