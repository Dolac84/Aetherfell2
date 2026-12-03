// Places as data: villages, ruins, camps, farms, cities and megacities, with their layouts (districts and wards: sitesWards.ts).
import type { SiteDef, SiteId } from '../types';
import { Tile as T } from '../types';
import { CITY_DISTRICTS, WARD_KINDS } from './sitesWards';

/**
 * Named places: how common they are, where they may stand, how they are laid out, what lives there
 * and how they feel. The world system lays them out and places this population. A new kind of
 * place is a new entry here; it can reuse any layout shape with its own numbers and tiles.
 * Order matters: each region rolls once and the first entry whose share covers the roll wins.
 */
export const SITES: Record<SiteId, SiteDef> = {
  village: {
    chance: 0.2,
    ground: [2, 55],
    radius: 58,
    name: '{base}',
    layout: { shape: 'village', houses: [9, 15], square: 9, ring: [13, 48], buildings: { cottage: 5, hall: 2, smithy: 1 }, centre: 'well', path: T.Road, ground: T.Grass, bend: 0.22,
      // Each village rolls one of these: add a row (or change a weight) for a new kind of village.
      styles: [
        { weight: 4, pattern: 'ring' },
        { weight: 2.5, pattern: 'street', ring: [7, 44], houses: [10, 16], buildings: { cottage: 4, workshop: 2, tavern: 1, smithy: 1, hall: 1 } },
        { weight: 1.5, pattern: 'cross', ring: [8, 40], houses: [12, 18], buildings: { cottage: 5, townhouse: 2, workshop: 1, smithy: 1 } },
        { weight: 2, pattern: 'scatter', ring: [10, 46], houses: [8, 12], buildings: { cottage: 4, farmhouse: 3, barn: 2, hovel: 1 } },
        // A winding lane, a bend in a crossroads, a wide green with farms round it.
        { weight: 2.5, pattern: 'street', curve: 0.35, ring: [7, 46], houses: [10, 15], buildings: { cottage: 4, hall: 1, workshop: 1, tavern: 1, farmhouse: 1 } },
        { weight: 1.2, pattern: 'cross', curve: 0.25, ring: [8, 42], houses: [11, 16], buildings: { cottage: 4, townhouse: 1, smithy: 1, hall: 1 } },
        { weight: 1.5, pattern: 'ring', ring: [22, 50], houses: [9, 13], buildings: { cottage: 3, farmhouse: 2, barn: 2, hall: 1 } },
      ],
    },
    rumour: 'a village called {name}',
    mood: { settlement: 1 },
    way: { grade: 'road', links: 3 },
    under: { hall: 5, reach: 52, density: 0.9, cavern: { size: 0.9, height: [6, 14] } },
    verb: 'came upon the village of',
    villagers: ['elder', 'guard', 'trader', 'brewer', 'farmer', 'farmer', 'trader', 'farmer'],
    population: [
      { thing: 'torch', count: 1, chance: 1, place: { at: 'centre', offset: [2, 2] } },
      { thing: 'oilBarrel', count: 1, chance: 0.7, place: { at: 'centre', offset: [-3, 2] } },
      { thing: 'crate', count: 1, chance: 1, place: { at: 'centre', offset: [3, -2] } },
      // Some villages stand over an old stair nobody likes to talk about.
      { thing: 'descent', count: 1, chance: 0.25, place: { at: 'centre', offset: [-4, 3] } },
    ],
  },
  ruin: {
    chance: 0.16,
    ground: [1.5, 110],
    radius: 42,
    name: 'Ruins of {base}',
    // Raised in the 3D layer like any settlement. Each ruin rolls one of these layouts: add a row (or change a weight) for a new kind.
    layout: { shape: 'village', houses: [6, 9], square: 6, ring: [11, 30], buildings: { ruinedKeep: 2, ruinedTower: 2, brokenWall: 3, brokenGate: 1 }, path: T.Flagstone, ground: T.Brush,
      styles: [
        { weight: 3, pattern: 'ring' },
        { weight: 2, pattern: 'ring', ring: [14, 32], houses: [8, 11], buildings: { brokenWall: 5, ruinedTower: 3, brokenGate: 2, ruinedKeep: 1 } },
        { weight: 2, pattern: 'street', ring: [8, 34], houses: [8, 12], buildings: { ruinedHall: 2, ruinedCottage: 2, brokenGate: 2, brokenWall: 1, ruinedTower: 1 } },
        { weight: 1.5, pattern: 'cross', ring: [9, 32], houses: [8, 12], buildings: { ruinedHall: 2, ruinedKeep: 1, brokenWall: 3, ruinedTower: 2 } },
        { weight: 1.5, pattern: 'scatter', ring: [10, 36], houses: [7, 11], buildings: { ruinedCottage: 3, ruinedHall: 1, ruinedTower: 1, brokenWall: 2 } },
      ],
    },
    rumour: 'old ruins, {base}, where something still keeps torches lit over a chest no one has opened',
    mood: { ruin: 1 },
    way: { grade: 'trail', links: 2 },
    under: { hall: 7, reach: 44, density: 0.95, cavern: { size: 1.2, height: [12, 18] }, ruin: 0.75 },
    verb: 'found the',
    population: [
      // A locked chest at the heart, its key sealed in one of the urns, the way guarded by fire plates.
      { thing: 'ruinChest', count: 1, chance: 1, place: { at: 'centre' } },
      { thing: 'fireTrap', count: 5, chance: 1, place: { at: 'ring', min: 1.8, max: 5 } },
      { thing: 'keyUrn', count: 1, chance: 1, place: { at: 'ring', min: 7, max: 20 } },
      { thing: 'urn', count: 3, chance: 1, place: { at: 'ring', min: 7, max: 24 } },
      { thing: 'torch', count: 1, chance: 1, place: { at: 'centre', offset: [3, 0] } },
      { thing: 'torch', count: 1, chance: 1, place: { at: 'centre', offset: [-9, 4] } },
      // The old stair under the ruins goes down into the underworld.
      { thing: 'descent', count: 1, chance: 1, place: { at: 'centre', offset: [0, 3] } },
      { thing: 'oilBarrel', count: 4, chance: 1, place: { at: 'ring', min: 8, max: 22 } },
      { thing: 'wolf', count: 3, chance: 1, place: { at: 'ring', min: 40, max: 46 } },
      // Whoever has made the ruins home: a hedge-mage who throws spells from a distance, and cutthroats.
      { thing: 'hexer', count: 1, chance: 0.7, place: { at: 'ring', min: 9, max: 24 } },
      { thing: 'raider', count: 2, chance: 0.5, place: { at: 'ring', min: 12, max: 28 } },
    ],
  },
  stones: {
    chance: 0.09,
    ground: [1.5, 110],
    radius: 12,
    name: 'The {a} Stones',
    layout: { shape: 'circle', ring: 7, count: 9, stone: T.StandingStone, clear: 9, floor: T.Grass },
    rumour: 'a ring of standing stones that hum at night',
    mood: { wonder: 0.35 },
    way: { grade: 'trail', links: 1 },
    under: { hall: 6, reach: 18, density: 0.9 },
    verb: 'discovered',
    population: [
      { thing: 'looseItem', count: 1, chance: 1, place: { at: 'centre' }, item: { id: 'runeShard', count: 1 } },
      // The stones hum because of what lies under them.
      { thing: 'descent', count: 1, chance: 0.8, place: { at: 'centre', offset: [0, 2] } },
      { thing: 'offeringUrn', count: 2, chance: 0.8, place: { at: 'ring', min: 2, max: 4 } },
    ],
  },
  camp: {
    chance: 0.1,
    ground: [1.5, 110],
    radius: 10,
    name: "{a}'s Camp",
    layout: { shape: 'clearing', inner: 5, innerTile: T.Ash, clear: 9, floor: T.Grass },
    rumour: "a hunters' camp",
    mood: { warmth: 0.6 },
    way: { grade: 'trail', links: 1 },
    verb: 'discovered',
    population: [
      { thing: 'campfire', count: 1, chance: 1, place: { at: 'centre' } },
      { thing: 'crate', count: 1, chance: 1, place: { at: 'centre', offset: [3, 1] } },
      { thing: 'oilBarrel', count: 1, chance: 1, place: { at: 'centre', offset: [-3, 2] } },
      { thing: 'chest', count: 1, chance: 1, place: { at: 'centre', offset: [1, -3] } },
      { thing: 'looseItem', count: 1, chance: 0.5, place: { at: 'centre', offset: [-1, -2] }, item: { id: 'glider', count: 1 } },
    ],
  },
  // New places are added at the end so the regions older kinds already hold stay as they were.
  /** A lone farm: a farmhouse and a barn or two, hay in the yards, a farmer at home. */
  farmstead: {
    chance: 0.05,
    ground: [2, 60],
    radius: 32,
    name: '{base} Farm',
    layout: { shape: 'village', houses: [3, 5], square: 4, ring: [9, 24], buildings: { farmhouse: 2, barn: 1 }, path: T.Road, ground: T.Grass },
    rumour: 'a farm out at {base}, where they always need a hand',
    mood: { settlement: 0.6, warmth: 0.3 },
    way: { grade: 'road', links: 2 },
    verb: 'came upon',
    villagers: ['farmer'],
    population: [
      { thing: 'crate', count: 1, chance: 1, place: { at: 'centre', offset: [1, 1] } },
      { thing: 'barrel', count: 1, chance: 0.6, place: { at: 'centre', offset: [-2, 1] } },
    ],
  },
  /** An old watchtower standing alone on high ground. */
  watchtower: {
    chance: 0.04,
    ground: [20, 140],
    radius: 10,
    name: '{a} Watch',
    layout: { shape: 'village', houses: [1, 1], square: 0, ring: [0, 0], buildings: { tower: 1 }, path: T.Flagstone, ground: T.Grass },
    rumour: 'an old watchtower, {name}, that looks out over half the world',
    mood: { wonder: 0.3, ruin: 0.3 },
    way: { grade: 'trail', links: 1 },
    under: { hall: 4, reach: 14, density: 0.85 },
    verb: 'climbed up to',
    population: [
      { thing: 'torch', count: 1, chance: 1, place: { at: 'centre', offset: [6, 0] } },
    ],
  },
  /** A hamlet nobody lives in any more: tumbledown stone cottages, rubble and brush. */
  hamlet: {
    chance: 0.05,
    ground: [2, 90],
    radius: 46,
    name: 'Old {base}',
    layout: { shape: 'village', houses: [7, 11], square: 5, ring: [11, 36], buildings: { ruinedCottage: 1 }, path: T.Brush, ground: T.Grass },
    rumour: 'the empty cottages of old {base}; nobody says why they left',
    mood: { ruin: 0.7, murk: 0.2 },
    way: { grade: 'trail', links: 2 },
    under: { hall: 5, reach: 44, density: 0.9, cavern: { size: 0.8, height: [6, 12] } },
    verb: 'wandered into',
    population: [
      { thing: 'urn', count: 2, chance: 0.7, place: { at: 'ring', min: 6, max: 36 } },
      { thing: 'wolf', count: 2, chance: 0.6, place: { at: 'ring', min: 30, max: 44 } },
    ],
  },
  /** A peat fen: soggy ground that smoulders for ages once lit, home to toads. */
  fen: {
    chance: 0.07,
    // Fens fit only low wet ground, so where one fits it takes the spot.
    priority: 1,
    ground: [0.8, 12],
    radius: 16,
    name: '{a}mere Fen',
    layout: { shape: 'clearing', inner: 11, innerTile: T.Peat, clear: 14, floor: T.Brush },
    rumour: 'a peat fen out past {base} where the toads sing and the ground burns for days',
    mood: { murk: 1, water: 0.4 },
    way: { grade: 'trail', links: 1 },
    verb: 'waded into',
    population: [
      { thing: 'bogToad', count: 3, chance: 1, place: { at: 'ring', min: 3, max: 9 } },
      { thing: 'urn', count: 1, chance: 0.6, place: { at: 'ring', min: 4, max: 8 } },
      { thing: 'looseItem', count: 1, chance: 0.5, place: { at: 'centre' }, item: { id: 'spicedCider', count: 1 } },
    ],
  },
  /** A great walled city: gates, towers, streets, districts, and a keep and church in the middle. */
  city: {
    chance: 0.03,
    priority: 2,
    ground: [3, 45],
    radius: 170,
    name: '{base}',
    layout: {
      shape: 'city',
      size: [105, 126],
      wobble: 0.16,
      gates: [4, 6],
      walls: { run: 'cityWall', stair: 'cityWallStair', tower: 'wallTower', gate: 'cityGate', towerEvery: 24 },
      centre: {
        plaza: 26,
        heart: { keep: 2, cathedral: 2, palace: 2, marketHall: 2 },
        landmarks: [
          { structure: 'church', at: [-22, 3] },
          { structure: 'belfry', at: [-22, -14] },
          { structure: 'barracks', at: [22, 0] },
        ],
      },
      // Each city picks how its streets run: winding lanes, tighter crooked ones, or broad gentle ways.
      streets: { every: 26, width: 3, main: 5, jitter: 6, bend: 4, mainBend: 10 },
      rings: 24,
      streetStyles: [
        { weight: 3, every: 30, width: 3, main: 5, jitter: 6, bend: 4, mainBend: 10 },
        { weight: 2, every: 22, width: 3, main: 5, jitter: 7, bend: 6, mainBend: 14 },
        { weight: 1, every: 34, width: 5, main: 7, jitter: 4, bend: 3, mainBend: 6 },
      ],
      districts: CITY_DISTRICTS,
      tiles: { main: T.Flagstone, street: T.Road, ground: T.Grass },
      residents: 90,
      terrace: { levels: [0, 3], step: 2, reach: 0.45, ramp: 4, wobble: 0.2 },
    },
    staffed: 32,
    rumour: 'the great walled city of {name}, with a great house in its heart and a hundred chimneys',
    mood: { settlement: 1, wonder: 0.3 },
    way: { grade: 'highroad', links: 4 },
    under: { hall: 7, reach: 130, density: 0.97, cavern: { size: 1.15, height: [16, 26] }, ruin: 0.6 },
    verb: 'came to the gates of',
    villagers: ['trader', 'guard', 'tailor', 'carpenter', 'brewer', 'smith', 'farmer', 'trader', 'alchemist', 'guard', 'elder', 'innkeeper'],
    population: [
      { thing: 'oilBarrel', count: 10, chance: 1, place: { at: 'ring', min: 8, max: 120 } },
      { thing: 'crate', count: 14, chance: 1, place: { at: 'ring', min: 8, max: 120 } },
      { thing: 'torch', count: 16, chance: 1, place: { at: 'ring', min: 6, max: 120 } },
    ],
  },
  /**
   * A megacity, like a Daggerfall capital: an old city at its heart and a dozen or more quarters grown round it
   * (bazaars, temples, garrisons, estates, old town, shanties, farms), many thousands of buildings inside one
   * winding wall with gates all round. No two come out the same shape.
   */
  megacity: {
    chance: 0.02,
    priority: 3,
    ground: [3, 30],
    radius: 800,
    name: '{base}',
    layout: {
      shape: 'city',
      size: [620, 680],
      wobble: 0.15,
      gates: [7, 10],
      walls: { run: 'cityWall', stair: 'cityWallStair', tower: 'wallTower', gate: 'cityGate', towerEvery: 26 },
      centre: {
        plaza: 26,
        heart: { keep: 1, cathedral: 2, palace: 3, marketHall: 2 },
        landmarks: [
          { structure: 'church', at: [-22, 3] },
          { structure: 'belfry', at: [-22, -14] },
          { structure: 'barracks', at: [22, 0] },
        ],
      },
      streets: { every: 28, width: 3, main: 7, jitter: 6, bend: 4, mainBend: 18 },
      rings: 24,
      // The heart and each quarter without its own pattern pick one: winding lanes, tight crooked ones, or broad ways.
      streetStyles: [
        { weight: 3, every: 30, width: 3, main: 7, jitter: 6, bend: 4, mainBend: 18 },
        { weight: 2, every: 22, width: 3, main: 7, jitter: 7, bend: 6, mainBend: 22 },
        { weight: 1, every: 36, width: 5, main: 9, jitter: 4, bend: 3, mainBend: 12 },
      ],
      districts: CITY_DISTRICTS,
      tiles: { main: T.Flagstone, street: T.Road, ground: T.Grass },
      residents: 900,
      terrace: { levels: [1, 5], step: 3, reach: 0.4, ramp: 5, wobble: 0.25 },
      quarters: { heart: 110, spacing: 104, kinds: WARD_KINDS },
    },
    staffed: 320,
    rumour: 'the vast city of {name}, a dozen quarters wide, where a stranger can walk a day and not see the same street twice',
    mood: { settlement: 1, wonder: 0.3 },
    way: { grade: 'highroad', links: 5 },
    under: { hall: 7, reach: 215, density: 0.97, cavern: { size: 1.1, height: [16, 26] }, ruin: 0.6 },
    verb: 'beheld the vastness of',
    villagers: ['trader', 'guard', 'tailor', 'carpenter', 'brewer', 'smith', 'farmer', 'trader', 'alchemist', 'guard', 'elder', 'innkeeper'],
    population: [
      { thing: 'oilBarrel', count: 120, chance: 1, place: { at: 'ring', min: 8, max: 680 } },
      { thing: 'crate', count: 150, chance: 1, place: { at: 'ring', min: 8, max: 680 } },
      { thing: 'torch', count: 240, chance: 1, place: { at: 'ring', min: 6, max: 680 } },
    ],
  },
};
