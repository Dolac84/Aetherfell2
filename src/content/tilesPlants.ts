// Wild plants, deadfall and loose stones: what grows or lies on the land, what taking it gives, and how it grows back (merged into TILES)
import type { TileLater, YieldDef } from '../types';
import type { TileEntry } from './tiles';

/** A handful comes away by hand (`without` of it); a knife or sickle gets the lot. */
const picks = (loot: string, without: number, turn?: string): YieldDef => ({ loot, tool: 'cut', skill: 'labour', without, ...(turn ? { turn } : {}) });
const chop = (loot: string): YieldDef => ({ loot, tool: 'chop', skill: 'labour' });
const back = (into: string, minutes: [number, number], above = 0.22): TileLater<string> => ({ into, minutes, air: { above } });
/** What is left where a plant was taken, coming up again by itself while the air is warm enough to grow in. */
const cut = (name: string, into: string, minutes: [number, number], floor = 'grass'): TileEntry => ({ name, floor, material: 'grass', shape: 'billboard', sprite: 'cutStems', flammability: 0.3, fuel: 20, later: back(into, minutes) });

/** Tall grass on a ground: one stroke of a blade lays a tile of it low, fire runs through it, and both come back by themselves. */
const standing = (name: string, tall: string, low: string, burnt: string, blades: string, floor: string): Record<string, TileEntry> => ({
  [tall]: { durability: 2, breaksInto: low, yield: picks('yield.tallGrass', 1), name: `tall ${name}`, floor, material: 'grass', blades, flammability: 0.75, fuel: 45, burnsInto: burnt },
  [low]: { durability: 18, breaksInto: floor, yield: { loot: 'yield.earth', tool: 'dig', skill: 'labour', without: 0 }, name: `cut ${name}`, floor, material: 'grass', blades: `${blades}Cut`, flammability: 0.2, fuel: 30, burnsInto: burnt, later: back(tall, [25, 50]) },
  [burnt]: { name: `burnt ${name}`, floor: 'ash', material: 'ash', later: back(low, [12, 24]) },
});

export const PLANT_TILES: Record<string, TileEntry> = {
  ...standing('grass', 'tallGrass', 'cutGrass', 'burntGrass', 'meadow', 'grass'),
  ...standing('golden grass', 'goldGrass', 'cutGold', 'burntGold', 'gold', 'brush'),
  bush: { durability: 14, breaksInto: 'cutBush', yield: picks('yield.brushwood', 0.4), name: 'bush', floor: 'grass', material: 'wood', shape: 'billboard', sprite: 'bush', leafy: 1, leaf: 0x507c36, sway: 0.06, flammability: 0.65, fuel: 110 },
  berryBush: { durability: 5, breaksInto: 'pickedBush', yield: picks('yield.berries', 0.7, 'fruit'), name: 'berry bush', floor: 'grass', material: 'wood', shape: 'billboard', sprite: 'berryBush', leafy: 1, leaf: 0x507c36, sway: 0.06, flammability: 0.6, fuel: 110 },
  fern: { durability: 5, breaksInto: 'cutFern', yield: picks('yield.fern', 0.5), name: 'ferns', floor: 'grass', material: 'grass', shape: 'billboard', sprite: 'fern', leafy: 0.5, sway: 0.1, flammability: 0.5, fuel: 70 },
  mushrooms: { durability: 3, breaksInto: 'cutCaps', yield: picks('yield.caps', 0.8), name: 'mushrooms', floor: 'grass', material: 'grass', shape: 'billboard', sprite: 'mushrooms', flammability: 0.05, fuel: 30 },
  flowers: { durability: 3, breaksInto: 'cutFlowers', yield: picks('yield.flowers', 1, 'bloom'), name: 'wild flowers', floor: 'grass', material: 'grass', shape: 'billboard', sprite: 'flowers', leafy: 0.3, sway: 0.12, flammability: 0.15, fuel: 40 },
  reeds: { durability: 6, breaksInto: 'cutReeds', yield: picks('yield.reeds', 0.3), name: 'reeds', floor: 'sedge', material: 'grass', shape: 'billboard', sprite: 'reeds', leafy: 0.4, sway: 0.15, flammability: 0.55, fuel: 70 },
  nightshade: { durability: 4, breaksInto: 'cutNightshade', yield: picks('yield.nightshade', 0.6), name: 'nightshade', floor: 'sedge', material: 'grass', shape: 'billboard', sprite: 'nightshade', leafy: 0.4, sway: 0.08, flammability: 0.3, fuel: 50 },
  cutBush: cut('cut bush', 'bush', [40, 80]),
  pickedBush: { name: 'picked berry bush', floor: 'grass', material: 'wood', shape: 'billboard', sprite: 'bush', leafy: 1, leaf: 0x507c36, sway: 0.06, flammability: 0.65, fuel: 110, later: back('berryBush', [30, 60]) },
  cutFern: cut('cut ferns', 'fern', [25, 50]),
  cutCaps: cut('picked mushrooms', 'mushrooms', [30, 60]),
  cutFlowers: cut('picked flowers', 'flowers', [30, 60]),
  cutReeds: cut('cut reeds', 'reeds', [25, 50], 'sedge'),
  cutNightshade: cut('cut nightshade', 'nightshade', [40, 80], 'sedge'),
  birch: { roots: 1.8, durability: 130, breaksInto: 'birchStump', yield: chop('yield.timber'), name: 'birch', floor: 'grass', material: 'wood', shape: 'billboard', solid: true, sprite: 'birch', leafy: 1, leaf: 0x8c9c3c, sway: 0.035, height: 8, flammability: 0.4, fuel: 130, burnsInto: 'burntTree', crown: 1 },
  willow: { roots: 3, durability: 140, breaksInto: 'willowStump', yield: chop('yield.timber'), name: 'willow', floor: 'sedge', material: 'wood', shape: 'billboard', solid: true, sprite: 'willow', leafy: 1, leaf: 0x7c9c50, sway: 0.05, height: 6, flammability: 0.2, fuel: 150, burnsInto: 'burntTree', crown: 1 },
  log: { durability: 80, breaksInto: 'grass', yield: chop('yield.deadwood'), name: 'fallen log', floor: 'grass', material: 'wood', shape: 'billboard', solid: true, sprite: 'log', height: 0.7, flammability: 0.3, fuel: 200 },
  // Left alone a stump sprouts again; grubbed out it is gone for good.
  stump: { roots: 2.6, durability: 90, breaksInto: 'grass', yield: chop('yield.stump'), name: 'stump', floor: 'grass', material: 'wood', shape: 'billboard', solid: true, sprite: 'stump', height: 0.6, flammability: 0.25, fuel: 160, later: { into: 'oak', minutes: [120, 240] } },
  pineStump: { roots: 2, durability: 90, breaksInto: 'snow', yield: chop('yield.stump'), name: 'stump', floor: 'snow', material: 'wood', shape: 'billboard', solid: true, sprite: 'stump', height: 0.6, flammability: 0.25, fuel: 160, later: { into: 'pine', minutes: [150, 300] } },
  birchStump: { roots: 1.6, durability: 80, breaksInto: 'grass', yield: chop('yield.stump'), name: 'birch stump', floor: 'grass', material: 'wood', shape: 'billboard', solid: true, sprite: 'stump', height: 0.6, flammability: 0.25, fuel: 160, later: { into: 'birch', minutes: [100, 200] } },
  willowStump: { roots: 2.6, durability: 80, breaksInto: 'sedge', yield: chop('yield.stump'), name: 'willow stump', floor: 'sedge', material: 'wood', shape: 'billboard', solid: true, sprite: 'stump', height: 0.6, flammability: 0.2, fuel: 160, later: { into: 'willow', minutes: [90, 180] } },
  cairn: { durability: 90, breaksInto: 'grass', yield: { loot: 'yield.stone', tool: 'quarry', skill: 'labour' }, name: 'cairn', floor: 'grass', material: 'stone', shape: 'billboard', solid: true, sprite: 'cairn', height: 1.5 },
  crystals: { durability: 240, breaksInto: 'gravel', yield: { loot: 'yield.crystals', tool: 'quarry', skill: 'labour' }, name: 'crystal outcrop', floor: 'grass', material: 'stone', shape: 'billboard', solid: true, sprite: 'crystals', height: 1.2 },
};
