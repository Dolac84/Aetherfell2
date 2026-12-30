// The distant wonders as places: one of them to about every eight kilometres of world, seen long before it is reached.
import type { SiteDef, SiteId } from '../types';
import { Tile as T } from '../types';
import { tileCode } from './tiles';

/** One wonder to a square this many regions (of 256 m) wide, and none this near (m) where the world begins. */
const RARE = { of: 'wonder', every: 32, clear: 1400 };

/** Their shapes are in wonders.ts; what their hearts do to the land round them is in thingsWonders.ts. */
export const WONDER_SITES: Record<SiteId, SiteDef> = {
  greatTree: {
    chance: 0,
    rare: RARE,
    ground: [6, 90],
    biomes: { weights: { forest: 1, meadow: 1, marsh: 1 }, elsewhere: 0 },
    radius: 112,
    name: ['The {a} Tree', 'Old {base}', 'The Tree at {base}'],
    layout: { shape: 'mass', structure: 'greatTree', clear: 62, floor: T.Brush, strew: { tile: T.Grass, chance: 0.4 }, feet: [[31, 0]] },
    rumour: 'a tree so tall it takes the sun an hour to climb it, {name}, where whatever you cut in the evening stands again by morning',
    mood: { wonder: 1 },
    way: { grade: 'trail', links: 2 },
    verb: 'stood under',
    population: [
      { thing: 'deer', count: 4, chance: 1, place: { at: 'ring', min: 60, max: 100 } },
      { thing: 'wolf', count: 3, chance: 1, place: { at: 'ring', min: 70, max: 105 } },
      { thing: 'offeringUrn', count: 3, chance: 0.8, place: { at: 'ring', min: 34, max: 44 } },
      { thing: 'campfire', count: 1, chance: 0.7, place: { at: 'ring', min: 60, max: 74 } },
    ],
  },
  lampTower: {
    chance: 0,
    rare: RARE,
    ground: [24, 150],
    biomes: { weights: { highland: 1, steppe: 0.5 }, elsewhere: 0 },
    radius: 100,
    name: ['The {a} Lamp', 'The Lamp of {base}', '{base} Light'],
    layout: { shape: 'mass', structure: 'lampTower', clear: 48, floor: T.Ash, feet: [[31, 0], [-31, 0]] },
    rumour: 'the light on the hills that nobody lit, {name}, which calls home whoever carries it off',
    mood: { wonder: 0.7, ruin: 0.8 },
    way: { grade: 'trail', links: 2 },
    verb: 'came to the foot of',
    population: [
      { thing: 'bonePile', count: 5, chance: 0.8, place: { at: 'ring', min: 28, max: 60 } },
      { thing: 'urn', count: 3, chance: 0.7, place: { at: 'ring', min: 28, max: 50 } },
    ],
  },
  titan: {
    chance: 0,
    rare: RARE,
    ground: [8, 120],
    biomes: { weights: { steppe: 1, snow: 1 }, elsewhere: 0 },
    radius: 112,
    name: ['The Sitting {a}', 'The Bones of {base}', 'Old {base}, Who Sat Down'],
    layout: { shape: 'mass', structure: 'titan', clear: 78, floor: tileCode('gravel'), feet: [[0, -27]] },
    rumour: 'the giant who sat down and died, {name}, where a child felled an oak with one slap',
    mood: { ruin: 1, murk: 0.4, wonder: 0.4 },
    way: { grade: 'trail', links: 2 },
    verb: 'stood before',
    population: [
      { thing: 'crow', count: 5, chance: 1, place: { at: 'ring', min: 30, max: 80 } },
      { thing: 'bonePile', count: 6, chance: 0.9, place: { at: 'ring', min: 40, max: 90 } },
    ],
  },
  hangingMountain: {
    chance: 0,
    rare: RARE,
    ground: [14, 150],
    biomes: { weights: { highland: 1, snow: 0.8, meadow: 0.5 }, elsewhere: 0 },
    radius: 112,
    name: ['The Hanging {a}', '{base} Aloft', 'The {a} That Let Go'],
    layout: { shape: 'mass', structure: 'hangingMountain', clear: 96, floor: tileCode('gravel'), feet: [[64, 0]] },
    rumour: 'a mountain that let go of the ground, {name}, where folk hop from stone to stone and never break a bone',
    mood: { wonder: 1 },
    way: { grade: 'trail', links: 2 },
    verb: 'stood under',
    population: [
      { thing: 'ibex', count: 3, chance: 1, place: { at: 'ring', min: 70, max: 100 } },
      { thing: 'bonePile', count: 3, chance: 0.8, place: { at: 'ring', min: 50, max: 66 } },
    ],
  },
  greatKiln: {
    chance: 0,
    rare: RARE,
    ground: [10, 130],
    biomes: { weights: { steppe: 1, highland: 0.6 }, elsewhere: 0 },
    radius: 104,
    name: ['The {a} Kiln', 'The Kiln of {base}', '{base} Chimney'],
    layout: { shape: 'mass', structure: 'greatKiln', clear: 60, floor: T.Ash, feet: [[46, 19]] },
    rumour: 'a kiln as tall as a crag with its fire still in, {name}, where a smith makes two of everything from the iron for one',
    mood: { ruin: 0.7, wonder: 0.7 },
    way: { grade: 'trail', links: 2 },
    verb: 'came to the doors of',
    population: [
      { thing: 'kilnHound', count: 2, chance: 1, place: { at: 'ring', min: 46, max: 60 } },
      { thing: 'crate', count: 4, chance: 0.7, place: { at: 'ring', min: 48, max: 70 } },
      { thing: 'urn', count: 5, chance: 0.9, place: { at: 'ring', min: 46, max: 64 } },
    ],
  },
};
