// What stands on the ground of the far countries (countries.ts): snowed boulders in the mountains; thorn trees, red ore and dry bones in the desert
import type { ArtDef, ArtId } from '../types';
import type { TileEntry } from './tiles';
import { trunk } from './forms';

export const FAR_TILES: Record<string, TileEntry> = {
  snowBoulder: { name: 'snowed boulder', floor: 'snow', material: 'stone', shape: 'billboard', solid: true, sprite: 'snowBoulder', height: 1.3, durability: 200, breaksInto: 'snow', yield: { loot: 'yield.stone', tool: 'quarry', skill: 'labour' } },
  thornTree: { roots: 2, name: 'thorn tree', floor: 'sand', material: 'wood', shape: 'billboard', solid: true, sprite: 'thornTree', height: 5, durability: 130, breaksInto: 'sand', yield: { loot: 'yield.timber', tool: 'chop', skill: 'labour' }, leafy: 0.5, leaf: 0x7a8050, sway: 0.02, flammability: 0.7, fuel: 140, burnsInto: 'burntTree', crown: 0.6 },
  /** The best metal there is, and only the desert has it. */
  redOutcrop: { name: 'red ore', floor: 'sand', material: 'stone', shape: 'billboard', solid: true, sprite: 'redOutcrop', height: 1.4, durability: 220, breaksInto: 'gravel', yield: { loot: 'yield.redOre', tool: 'quarry', skill: 'labour' } },
  // Some traveller who did not get across: what they carried is still under them.
  dryBones: { durability: 12, breaksInto: 'sand', yield: { loot: 'yield.bones', tool: 'dig', skill: 'labour', without: 0.7 }, name: 'dry bones', floor: 'sand', material: 'bone', shape: 'billboard', sprite: 'dryBones', height: 0.7 },
};

const SNOW = ['#e6ecf4', '#dfe7f1', '#eef2f8'];
const ROUND = { vary: 0.15, views: 8 } as const;

export const FAR_FORMS: Record<ArtId, ArtDef> = {
  snowBoulder: {
    still: true,
    ppm: 12,
    colors: { stone: ['#7c8088', '#6e737c', '#888c92'], snow: SNOW },
    variants: 6,
    ...ROUND,
    parts: [
      { shape: 'ball', count: [2, 3], size: [[0.6, 0.95], [0.6, 0.95], 0], spread: [0.1, 0.45], lift: -0.25, color: 'stone', surface: 'stone', shade: 0.1 },
      { shape: 'ball', count: [2, 3], raise: [0.7, 1], size: [[0.45, 0.7], [0.16, 0.26], 0], spread: [0, 0.3], color: 'snow' },
    ],
  },
  /** Flat-topped and spiny: more shade than leaf. */
  thornTree: {
    still: true,
    ppm: 8,
    colors: { bark: ['#5a4634', '#664f3a'], leaf: ['#7a8050', '#6e7446', '#868a5a'] },
    turns: { leaf: 'needle' },
    variants: 6,
    ...ROUND,
    parts: trunk({ radius: [0.16, 0.24], length: [1.6, 2.1], links: [2, 3], bend: [8, 22], children: [
      { shape: 'cone', on: 'top', count: [3, 5], size: [[0.07, 0.1], [1.2, 1.9], 0], lean: [48, 68], color: 'bark', surface: 'bark', children: [{ shape: 'ball', on: 'top', count: [2, 3], size: [[0.6, 0.95], [0.14, 0.22], 0], spread: [0.1, 0.5], color: 'leaf', surface: 'leaves', shade: 0.14 }] },
    ] }),
  },
  dryBones: {
    still: true,
    ppm: 14,
    colors: { bone: ['#e4dcc8', '#d8cfb8'] },
    vary: 0.15,
    variants: 5,
    parts: [
      { shape: 'cone', count: [5, 8], size: [[0.03, 0.05], [0.5, 0.95], 0], spread: [0.1, 0.6], lean: [18, 40], lift: -0.06, color: 'bone' },
      { shape: 'ball', size: [[0.16, 0.22], [0.14, 0.2], 0], spread: [0.5, 0.7], lift: -0.04, color: 'bone' },
    ],
  },
  redOutcrop: {
    still: true,
    ppm: 12,
    colors: { stone: ['#a08468', '#927458'], ore: ['#b03a20', '#c85030', '#8a2c1c'] },
    variants: 6,
    vary: 0.15,
    parts: [
      { shape: 'ball', count: [2, 4], size: [[0.45, 0.8], [0.5, 0.85], 0], spread: [0.1, 0.4], lift: -0.2, color: 'stone', surface: 'stone', shade: 0.12, children: [{ shape: 'ball', count: [2, 4], size: [[0.08, 0.16], [0.08, 0.16], 0], spread: [0.1, 0.4], color: 'ore', surface: 'metal' }] },
    ],
  },
};
