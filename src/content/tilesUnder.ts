// Underworld tiles: tomb masonry, mine rock and ore, flowstone, timber props, bookshelves, iron-bound doors, paving (merged into TILES)
import type { TileEntry } from './tiles';

/**
 * Stuff the underground biomes (content/underBiomes.ts) are dug from and furnished with. Living-rock walls are as tall
 * as the rock (30 m) and have no durability, so no blow opens the roof; what stands in a hall (posts, shelves, doors)
 * burns and breaks like any wall above.
 */
export const UNDER_TILES: Record<string, TileEntry> = {
  // Dwellers' fungus beds by their doors below: caps come up in the dark, cut with a blade to food and the bare bed, which comes up again.
  caveBed: { made: true, durability: 14, breaksInto: 'mud', name: 'fungus bed', floor: 'mud', material: 'earth', moss: 0.8, sown: 'caveBed', later: { into: 'caveCaps', minutes: [40, 80] } },
  caveCaps: { made: true, durability: 4, breaksInto: 'caveBed', yield: { loot: 'yield.caps', tool: 'cut', skill: 'labour', without: 0.3 }, name: 'cave caps', floor: 'mud', material: 'grass', shape: 'billboard', sprite: 'mushrooms', moss: 0.8, height: 0.3, flammability: 0.05, fuel: 20, burnsInto: 'caveBed', sown: 'caveBed' },
  // What grows wild down there: grazed to the bed it is up again in minutes. Where blood soaked in it is grave caps, for one crop.
  wildBed: { name: 'nibbled fungus bed', floor: 'mud', material: 'earth', moss: 0.8, later: { into: 'wildCaps', minutes: [8, 14] } },
  wildCaps: { durability: 4, breaksInto: 'wildBed', yield: { loot: 'yield.caps', tool: 'cut', skill: 'labour', without: 0.3 }, name: 'wild caps', floor: 'mud', material: 'grass', shape: 'billboard', sprite: 'mushrooms', moss: 0.8, height: 0.3, flammability: 0.05, fuel: 20, burnsInto: 'wildBed' },
  rotBed: { name: 'fouled ground', floor: 'mud', material: 'earth', moss: 0.3, later: { into: 'rotCaps', minutes: [5, 9] } },
  rotCaps: { durability: 4, breaksInto: 'caveFloor', yield: { loot: 'yield.graveCaps', tool: 'cut', skill: 'labour', without: 0.3 }, name: 'grave caps', floor: 'mud', material: 'grass', shape: 'billboard', sprite: 'graveCaps', moss: 0.5, height: 0.35, flammability: 0.05, fuel: 20, burnsInto: 'caveFloor', later: { into: 'caveFloor', minutes: [30, 60] } },
  cryptWall: { name: 'tomb masonry', floor: 'cryptStone', wall: 'cryptStone', material: 'stone', shape: 'block', solid: true, height: 30, far: [70, 66, 62], moss: 0.2 },
  cryptFloor: { name: 'worn grave slabs', floor: 'cryptFloor', material: 'stone', far: [74, 70, 66], moss: 0.15 },
  mineRock: { name: 'hewn rock', floor: 'mineRock', wall: 'mineRock', material: 'stone', shape: 'block', solid: true, height: 30, far: [64, 54, 46] },
  richVein: { durability: 280, breaksInto: 'mineRock', yield: { loot: 'yield.oreRich', tool: 'quarry', skill: 'labour', grade: 0.5 }, name: 'rich ore vein', floor: 'ore', wall: 'ore', material: 'stone', shape: 'block', solid: true, height: 30, far: [90, 66, 56] },
  deepVein: { durability: 320, breaksInto: 'mineRock', yield: { loot: 'yield.oreDeep', tool: 'quarry', skill: 'labour', grade: 1 }, name: 'glittering vein', floor: 'ore', wall: 'ore', material: 'stone', shape: 'block', solid: true, height: 30, far: [86, 92, 100] },
  oreVein: { durability: 240, breaksInto: 'mineRock', yield: { loot: 'yield.ore', tool: 'quarry', skill: 'labour', grade: 0 }, name: 'ore vein', floor: 'ore', wall: 'ore', material: 'stone', shape: 'block', solid: true, height: 30, far: [80, 70, 60] },
  flowstone: { name: 'flowstone', floor: 'flowstone', wall: 'flowstone', material: 'stone', shape: 'block', solid: true, height: 30, far: [96, 86, 74], moss: 0.45 },
  // Pit props hold up the roof of a mine: wood, so a fire down there runs along them.
  timberProp: { durability: 120, breaksInto: 'rubble', name: 'pit prop', floor: 'planks', wall: 'wood', material: 'wood', shape: 'block', solid: true, flammability: 0.12, fuel: 255, height: 30, far: [92, 64, 40] },
  stalagmite: { name: 'stalagmite', floor: 'rock', material: 'stone', shape: 'billboard', solid: true, sprite: 'boulder', height: 1.3 },
  // Shelves of old books: they burn fast and well.
  bookshelf: { durability: 50, breaksInto: 'darkPlanks', name: 'bookshelf', floor: 'darkPlanks', wall: 'bookshelf', material: 'wood', shape: 'block', solid: true, flammability: 0.35, fuel: 200, height: 2.4, far: [84, 56, 40] },
  // A door bound in iron, locked: a ruin key opens it (and is used up), or break it down, or burn it slowly.
  lockedDoor: { durability: 160, breaksInto: 'woodFloor', name: 'locked iron-bound door', floor: 'planks', material: 'wood', shape: 'door', solid: true, wall: 'boundDoor', flammability: 0.04, fuel: 255, height: 2.2, lock: { key: 'ruinKey', into: 'boundDoor' }, far: [80, 64, 50] },
  boundDoor: { durability: 160, breaksInto: 'woodFloor', name: 'iron-bound door', floor: 'planks', material: 'wood', shape: 'door', solid: true, wall: 'boundDoor', flammability: 0.04, fuel: 255, height: 2.2, far: [80, 64, 50] },
  // Doors worked from elsewhere (tile `linked`): a grille that only its lever or plate lifts, and doors that look like the
  // wall round them (named as it is) but are a slab of timber faced with it: a blow on one knocks hollow, and it breaks or burns.
  sealedGate: { durability: 700, breaksInto: 'flagstone', name: 'iron grille', floor: 'iron', material: 'metal', shape: 'door', solid: true, wall: 'iron', height: 3, hung: 'portcullis', linked: { stuck: 'It will not move by hand. Something must work it.' }, far: [58, 56, 54] },
  hiddenRock: { durability: 90, breaksInto: 'flagstone', name: 'living rock', floor: 'flagstone', wall: 'rock', material: 'wood', shape: 'door', solid: true, hung: 'slabs', height: 30, flammability: 0.02, fuel: 200, linked: { stuck: '' }, far: [38, 34, 40], moss: 0.5 },
  hiddenTomb: { durability: 90, breaksInto: 'flagstone', name: 'tomb masonry', floor: 'cryptStone', wall: 'cryptStone', material: 'wood', shape: 'door', solid: true, hung: 'slabs', height: 30, flammability: 0.02, fuel: 200, linked: { stuck: '' }, far: [70, 66, 62], moss: 0.2 },
  hiddenVault: { durability: 90, breaksInto: 'flagstone', name: 'vault stone', floor: 'ashlar', wall: 'ashlar', material: 'wood', shape: 'door', solid: true, hung: 'slabs', height: 30, flammability: 0.02, fuel: 200, linked: { stuck: '' }, far: [150, 144, 130] },
  archiveWall: { name: 'vault stone', floor: 'ashlar', wall: 'ashlar', material: 'stone', shape: 'block', solid: true, height: 30, far: [150, 144, 130] },
  greatPaving: { name: 'great paving', floor: 'greatPaving', material: 'stone', far: [92, 88, 84] },
  kerb: { name: 'kerbstone', floor: 'kerb', material: 'stone', far: [70, 68, 70] },
  // Up on the land over a hall open to the sky: the hole itself (no one walks in of their own will; who jumps, is thrown or slips falls through) and the cracks running from it.
  sinkhole: { name: 'sinkhole', floor: 'abyss', material: 'stone', solid: true, drops: true, height: 2, far: [16, 15, 17] },
  fissure: { name: 'fissure', floor: 'abyss', material: 'stone', far: [26, 24, 26] },
};
