// Raw stuff gathered from the world (logs, stone, ore, clay, hide, fibre), the tools that gather it, and plain made goods (merged into ITEMS)
import type { ItemDef, ItemId } from '../types';

const raw = (name: string, weight: number, value: number, tint: number, o: Partial<ItemDef> = {}): ItemDef => ({ name, category: 'material', weight, value, tint, ...o });
const ore = (name: string, value: number, tint: number, glow?: number): ItemDef => raw(name, 3, value, 0x5a524a, { tags: glow ? ['ore', 'shard'] : ['ore'], material: 'stone', look: { form: 'ore', fill: tint, shell: 0x5a524a, ...(glow ? { glow } : {}) } });
const bar = (name: string, value: number, tint: number): ItemDef => raw(name, 2, value, tint, { tags: ['metal'], material: 'metal', look: { form: 'ingot', fill: tint } });
const tool = (name: string, tool: string, weight: number, value: number, parts: string[], shell: number, durability: number): ItemDef => ({ name, category: 'tool', weight, value, tint: shell, material: 'metal', tool, durability, look: { parts, shell } });

/** Lumps carry the weight of what they are: hauling ore out of the deep is the work. */
export const GATHERED: Record<ItemId, ItemDef> = {
  log: raw('Log', 4, 3, 0x7a5634, { tags: ['wood'], material: 'wood', look: { form: 'log' } }),
  plank: raw('Plank', 1.5, 2, 0xa07a50, { tags: ['wood'], material: 'wood', look: { form: 'planks' } }),
  roughStone: raw('Rough stone', 2, 1, 0x8c8a84, { tags: ['stone'], material: 'stone', look: { form: 'rock' } }),
  flint: raw('Flint', 0.3, 2, 0x4a4a52, { tags: ['stone'], material: 'stone', look: { form: 'shard' } }),
  copperOre: ore('Copper ore', 6, 0x3a9a7a),
  tinOre: ore('Tin ore', 7, 0xb8b8b0),
  ironOre: ore('Iron ore', 9, 0x8a4a32),
  silverOre: ore('Silver ore', 22, 0xd8dce4),
  redOre: ore('Red ore', 14, 0xb03a20),
  aetherCrystal: ore('Aether crystal', 48, 0x60e0d0, 0x80fff0),
  clay: raw('Clay', 2, 2, 0xa05c38, { material: 'clay', look: { form: 'slab' } }),
  peat: raw('Peat', 1.5, 1, 0x40301e, { material: 'peat', look: { form: 'turf' } }),
  rawhide: raw('Rawhide', 1.2, 5, 0x9a7458, { tags: ['hide'], material: 'fur' }),
  whitePelt: raw('White pelt', 1, 22, 0xe8ecf0, { tags: ['hide'], material: 'fur', grade: 1, look: { form: 'pelt' } }),
  grain: raw('Grain', 0.3, 1, 0xc8a850, { tags: ['grain'], material: 'grass', look: { form: 'sheaf' } }),
  fibre: raw('Plant fibre', 0.1, 1, 0x7a8a48, { tags: ['fibre'], material: 'grass', look: { form: 'sheaf' } }),
  // What healers and alchemists work with, picked wild.
  herb: raw('Healing herbs', 0.05, 2, 0x7aa048, { tags: ['herb'], material: 'grass', look: { form: 'herb', glow: 0xe8d040 } }),
  posy: raw('Wild flowers', 0.05, 1, 0x5a8a3e, { tags: ['flower'], material: 'grass', look: { form: 'herb', glow: 0xd87a9a } }),
  woodenHorse: { name: 'Wooden horse', category: 'tool', weight: 0.3, value: 6, tint: 0xa8743e, material: 'wood', tags: ['toy'], look: { form: 'woodenHorse' } },
  nightshadeSprig: raw('Nightshade sprig', 0.05, 4, 0x4a6a3a, { tags: ['herb'], material: 'grass', look: { form: 'herb', glow: 0x5a3080 } }),
  ironBar: bar('Iron bar', 18, 0x8a9098),
  bronzeBar: bar('Bronze bar', 20, 0xb88a4a),
  silverBar: bar('Silver bar', 50, 0xd8dce4),
  steelBar: bar('Steel bar', 34, 0xc4ccd8),
  brick: raw('Brick', 2, 3, 0xa04a32, { tags: ['brick'], material: 'clay', look: { form: 'brick' } }),
  leather: raw('Leather', 0.8, 9, 0x7a5232, { tags: ['leather'], material: 'fur', look: { form: 'roll' } }),
  cloth: raw('Cloth', 0.4, 6, 0xc8b890, { tags: ['cloth'], material: 'cloth', look: { form: 'bolt' } }),
  pick: tool('Pick', 'quarry', 3, 14, ['haft', 'pickHead'], 0x7a7a80, 160),
  shovel: tool('Shovel', 'dig', 2.5, 10, ['haft', 'spade'], 0x8a8a8c, 140),
  // Only dipping it fills it: no splash is enough (its own water would come back into it).
  bucket: { name: 'Bucket', category: 'tool', weight: 1.2, value: 5, tint: 0x9a7448, material: 'wood', tool: 'draw', durability: 60, look: { form: 'bucket', grip: 0.96, hangs: true }, quench: { into: 'waterBucket', soak: 1e6, by: ['soak'] } },
  waterBucket: { name: 'Bucket of water', category: 'tool', weight: 7, value: 5, tint: 0x9a7448, material: 'wood', tool: 'draw', durability: 60, look: { form: 'waterBucket', grip: 0.96, hangs: true }, pours: { into: 'bucket', radius: 1.7, flung: 5, effects: [{ type: 'soak', amount: 1.5 }] } },
  sickle: tool('Sickle', 'cut', 0.6, 8, ['grip', 'sickleBlade'], 0x9a9aa0, 90),
  knife: tool('Flint knife', 'cut', 0.4, 6, ['grip', 'blade.dagger'], 0x4a4a52, 60),
  bandage: { name: 'Bandage', category: 'potion', weight: 0.1, value: 4, tint: 0xd8d0b8, look: { form: 'roll', size: 0.7 }, material: 'cloth', use: [{ type: 'heal', amount: 12 }, { type: 'knit', share: 0.5 }] },
};
