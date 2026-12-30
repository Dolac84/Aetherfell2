// Fish of the sea, rivers and lakes: where each kind lives, what it takes and how it fights; the food they make
import type { ArtDef, ArtId, FishDef, FishingRules, ItemDef, ItemId, RecipeDef, ThingDef, ThingId } from '../types';

export const FISH: Record<ItemId, FishDef> = {
  herring: { water: 'sea', depth: [2.5, 30], common: 3, night: 1.4, bait: { bare: 0.7, grain: 1.2, meat: 1 }, kg: [0.2, 0.5], fight: 0.12, shoals: true, stock: 240 },
  mackerel: { water: 'sea', depth: [6, 60], common: 2, night: 0.4, bait: { bare: 0.5, meat: 1.3, fish: 1.2 }, kg: [0.5, 1.4], fight: 0.35, shoals: true, stock: 140 },
  flounder: { water: 'sea', depth: [1, 8], common: 2, night: 1.8, bait: { bare: 0.3, meat: 1.4 }, kg: [0.6, 2.5], fight: 0.25, stock: 24 },
  cod: { water: 'sea', depth: [10, 200], common: 1.4, rain: 1.4, bait: { bare: 0.1, meat: 0.8, fish: 2 }, kg: [2, 11], fight: 0.6, stock: 40 },
  trout: { water: 'fresh', depth: [0.5, 4], common: 2.4, night: 0.5, rain: 1.6, bait: { bare: 0.5, grain: 0.7, meat: 1.4 }, kg: [0.4, 2.2], fight: 0.4, stock: 20 },
  pike: { water: 'fresh', depth: [1.5, 60], common: 0.8, bait: { bare: 0.05, meat: 0.6, fish: 2.4 }, kg: [2, 12], fight: 0.75, stock: 6 },
  eel: { water: 'fresh', realms: ['overworld', 'underworld'], depth: [0.6, 60], common: 1.2, night: 3, bait: { bare: 0.2, meat: 1.5, fish: 1 }, kg: [0.5, 3], fight: 0.45, stock: 16 },
  sturgeon: { water: 'fresh', depth: [3, 60], common: 0.12, night: 1.5, bait: { bare: 0, meat: 1, fish: 1.5 }, kg: [15, 60], fight: 1, stock: 1 },
  // Blind and white, in the rivers under the land: it feels for whatever stirs, so even a bare hook draws it.
  cavefish: { water: 'fresh', realms: ['underworld'], depth: [0.6, 20], common: 2.2, bait: { bare: 0.9, meat: 1.3, fish: 0.8, grain: 0.5 }, kg: [0.3, 1.6], fight: 0.2, stock: 26 },
};

export const FISHING: FishingRules = {
  bite: [40, 5],
  strike: 1.4,
  draw: 22,
  least: 0.4,
  baits: ['fish', 'meat', 'grain'],
  xp: 5,
  shoal: { cell: 160, share: 0.45, radius: 26, roam: 44, hours: 5 },
  net: { rate: 0.9, speed: 1.6, holds: 60 },
};

type Eat = readonly [heal: number, stamina: number, hunger: number];
const food = (name: string, weight: number, value: number, tint: number, [heal, stamina, hunger]: Eat, o: Partial<ItemDef> = {}): ItemDef => ({
  name,
  category: 'food',
  weight,
  value,
  tint,
  use: [{ type: 'heal', amount: heal }, { type: 'restore', stat: 'stamina', amount: stamina }, { type: 'sate', need: 'hunger', amount: hunger }],
  look: { form: 'fish' },
  ...o,
});
const raw = (name: string, weight: number, value: number, tint: number, eat: Eat, size: number): ItemDef => food(name, weight, value, tint, eat, { tags: ['fish'], look: { form: 'fish', size } });

export const FISH_ITEMS: Record<ItemId, ItemDef> = {
  herring: raw('Herring', 0.3, 2, 0x8aa0ae, [5, 8, 0.2], 0.7),
  mackerel: raw('Mackerel', 0.7, 3, 0x4a7a84, [8, 14, 0.35], 0.9),
  flounder: raw('Flounder', 1, 4, 0x8a7a54, [10, 16, 0.4], 0.95),
  cod: raw('Cod', 2.5, 8, 0x9a9468, [16, 26, 0.7], 1.25),
  trout: raw('Trout', 0.8, 5, 0xa0884a, [10, 18, 0.4], 0.9),
  pike: raw('Pike', 3, 10, 0x5e6e3a, [16, 28, 0.7], 1.35),
  eel: raw('Eel', 0.9, 5, 0x3e4436, [10, 18, 0.45], 1.1),
  sturgeon: raw('Sturgeon', 12, 60, 0x6a6a66, [26, 40, 1], 1.7),
  cavefish: raw('Blind cavefish', 0.8, 6, 0xe6d8cc, [10, 18, 0.4], 0.85),
  // Over a fire any fish makes a meal; dried on a rack two make one light ration that heals little but fills well.
  roastFish: food('Roast fish', 0.6, 7, 0x8a5a2a, [17, 28, 0.55]),
  stockfish: food('Stockfish', 0.15, 6, 0xc8b48a, [4, 16, 0.6], { look: { form: 'fish', size: 0.8 } }),
  fishingRod: { name: 'Fishing rod', category: 'tool', weight: 0.8, value: 12, tint: 0x8a6a3e, material: 'wood', look: { parts: ['rod'] }, tool: 'angle', rod: { cast: 17, line: 42, bears: 1, wind: 2.6 } },
};

export const FISH_RECIPES: Record<string, RecipeDef> = {
  roastFish: { name: 'Roast fish', takes: [{ tag: 'fish', count: 1 }], makes: { item: 'roastFish' }, heat: true, skill: 'craft', seconds: 4 },
  stockfish: { name: 'Stockfish', takes: [{ tag: 'fish', count: 1 }], makes: { item: 'stockfish' }, at: 'fishRack', skill: 'craft', seconds: 6 },
  fishingRod: { name: 'Fishing rod', takes: [{ tag: 'wood', count: 1 }, { tag: 'fibre', count: 4 }], makes: { item: 'fishingRod' }, skill: 'craft', seconds: 8 },
  fishRack: { name: 'Fish rack', takes: [{ item: 'plank', count: 4 }, { tag: 'fibre', count: 3 }], makes: { thing: 'fishRack' }, skill: 'craft', seconds: 8 },
};

export const FISH_THINGS: Record<ThingId, ThingDef> = {
  fishRack: {
    name: 'fish rack',
    body: { radius: 0.5, height: 1.7, mass: 22, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 40, armor: 1 },
    workplace: 'fishRack',
    sprite: 'fishRack',
  },
  fishFloat: {
    name: 'float',
    body: { radius: 0.06, height: 0.12, mass: 0.05, solid: false, ghost: true },
    material: 'wood',
    links: { art: 'fishLine', every: 0.35 },
    sprite: 'fishFloat',
  },
};

const HUNG = ['#8aa0ae', '#7a8a8e', '#a8a48c'];
export const FISH_ART: Record<ArtId, ArtDef> = {
  fishRack: {
    ppm: 22,
    variants: 3,
    vary: 0.06,
    colors: { wood: ['@plank'], fish: HUNG, dry: ['#b8a47a', '#a8946c'] },
    parts: [
      { shape: 'box', at: [0, 0.8, 0.55], size: [0.04, 0.8, 0.04], color: 'wood', surface: 'wood', mirror: true },
      { shape: 'box', at: [0, 1.56, 0], size: [0.035, 0.035, 0.62], color: 'wood', surface: 'wood' },
      { shape: 'box', at: [0, 1, 0], size: [0.03, 0.03, 0.58], color: 'wood', surface: 'wood' },
      ...[-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45].map((z, i) => ({ shape: 'ball' as const, at: [0.03, 1.33 - (i % 3) * 0.02, z] as const, size: [0.02, 0.19, 0.045] as const, color: i % 2 ? 'dry' : 'fish', surface: 'scales' as const })),
      ...[-0.38, -0.2, 0.02, 0.21, 0.4].map((z, i) => ({ shape: 'ball' as const, at: [0.03, 0.78 - (i % 2) * 0.03, z] as const, size: [0.02, 0.17, 0.045] as const, color: i % 2 ? 'fish' : 'dry', surface: 'scales' as const })),
    ],
  },
  fishFloat: {
    ppm: 64,
    variants: 1,
    vary: 0,
    colors: { cork: ['#b8905a'], tip: ['#c23a2a'], quill: ['#e6dcc8'] },
    parts: [
      { shape: 'ball', at: [0, 0.05, 0], size: [0.05, 0.05, 0.05], color: 'cork', surface: 'wood' },
      { shape: 'box', at: [0, 0.13, 0], size: [0.012, 0.06, 0.012], color: 'quill' },
      { shape: 'ball', at: [0, 0.2, 0], size: [0.022, 0.022, 0.022], color: 'tip' },
    ],
  },
  fishLine: { ppm: 60, variants: 1, vary: 0, colors: { line: ['#c8c4b0'] }, parts: [{ shape: 'box', at: [0, 0.17, 0], size: [0.006, 0.18, 0.006], color: 'line' }] },
};
