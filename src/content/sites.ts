// Places as data: villages, ruins, camps, farms, cities and megacities, with their layouts (districts and wards: sitesWards.ts).
import type { SiteDef, SiteId } from '../types';
import { Tile as T } from '../types';
import { tileCode } from './tiles';
import { CITY_GROUNDS } from './sitesGrounds';
import { CITY_DISTRICTS, WARD_KINDS } from './sitesWards';
import { WONDER_SITES } from './sitesWonders';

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
    // Villages favour open farmland, then dry plains; few in the deep woods, the hills, the cold or the wet.
    biomes: { weights: { meadow: 1.5, steppe: 1, forest: 0.7, highland: 0.5, snow: 0.4, marsh: 0.3, peaks: 0.5, pineWoods: 1.1, dunes: 0.7, drylands: 1.1 } },
    radius: 58,
    name: ['{base}'],
    relief: { keep: [0.45, 0.85], most: 5, reach: [0.55, 1.1] },
    layout: { shape: 'village', houses: [9, 15], square: 9, raises: ['chapel'], ring: [13, 48], buildings: { cottage: 5, hall: 2, smithy: 1 }, centre: 'well', path: T.Road, ground: T.Grass, bend: 0.22,
      fields: { count: [2, 4], ring: [30, 50], size: [8, 14], crop: 'wheat', between: 'furrow' },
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
      { thing: 'storehouse', count: 1, chance: 1, place: { at: 'store', offset: [-3, -3] } },
      { thing: 'torch', count: 1, chance: 1, place: { at: 'centre', offset: [2, 2] } },
      { thing: 'oilBarrel', count: 1, chance: 0.7, place: { at: 'centre', offset: [-3, 2] } },
      { thing: 'crate', count: 1, chance: 1, place: { at: 'centre', offset: [3, -2] } },
      // Some villages stand over an old stair nobody likes to talk about.
      { thing: 'wayDown', count: 1, chance: 0.25, place: { at: 'centre', offset: [-4, 3] }, build: 'barrow' },
      { thing: 'alarmBell', count: 1, chance: 1, place: { at: 'centre', offset: [5, 3] } },
      { thing: 'holdingPost', count: 1, chance: 1, place: { at: 'centre', offset: [-5, -3] } },
    ],
  },
  ruin: {
    chance: 0.16,
    ground: [1.5, 110],
    // Old strongholds keep to high and wild ground.
    biomes: { weights: { highland: 1.6, forest: 1.3, steppe: 1, snow: 0.9, marsh: 0.8, meadow: 0.6 } },
    radius: 42,
    name: ['Ruins of {base}', '{base} Ruins'],
    // Raised in the 3D layer like any settlement. Each ruin rolls one of these layouts: add a row (or change a weight) for a new kind.
    relief: { keep: [0.6, 1], most: 6, reach: [0.6, 1.2] },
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
    under: { hall: 7, reach: 44, density: 0.95, cavern: { size: 1.2, height: [12, 18] }, ruin: 0.75, folk: { roles: ['scavenger'], share: 0.75, room: 18, hearth: 'firePit', store: { thing: 'storehouse', apart: 45 }, beds: { crop: 'caveCaps', reach: 4, count: 4 } } },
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
      { thing: 'wayDown', count: 1, chance: 1, place: { at: 'centre', offset: [0, 3] }, build: 'barrow' },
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
    // Standing stones on bare plains and moors.
    biomes: { weights: { steppe: 1.8, highland: 1.5, snow: 0.8, meadow: 0.6, marsh: 0.5, forest: 0.3 } },
    radius: 12,
    name: ['The {a} Stones', 'The Stones of {base}', '{a} Ring'],
    layout: { shape: 'circle', ring: 7, count: 9, stone: T.StandingStone, clear: 9, floor: T.Grass },
    rumour: 'a ring of standing stones that hum at night',
    mood: { wonder: 0.35 },
    way: { grade: 'trail', links: 1 },
    under: { hall: 6, reach: 18, density: 0.9 },
    verb: 'discovered',
    population: [
      { thing: 'looseItem', count: 1, chance: 1, place: { at: 'centre' }, item: { id: 'aetherCrystal', count: 1 } },
      { thing: 'altar', count: 1, chance: 1, place: { at: 'centre', offset: [0, -3] } },
      // The stones hum because of what lies under them.
      { thing: 'wayDown', count: 1, chance: 0.8, place: { at: 'centre', offset: [0, 2] }, build: 'barrow' },
      { thing: 'offeringUrn', count: 2, chance: 0.8, place: { at: 'ring', min: 2, max: 4 } },
    ],
  },
  camp: {
    chance: 0.1,
    ground: [1.5, 110],
    // Hunters go where the game is: woods first, then the hills.
    biomes: { weights: { forest: 1.8, highland: 1.2, steppe: 0.8, snow: 0.6, marsh: 0.6, meadow: 0.4 } },
    radius: 10,
    name: ["{a}'s Camp", '{base} Camp'],
    relief: { keep: [0.6, 1], most: 4, reach: [0.6, 1.2] },
    layout: { shape: 'clearing', inner: 5, innerTile: T.Ash, clear: 9, floor: T.Grass },
    rumour: "a hunters' camp",
    mood: { warmth: 0.6 },
    way: { grade: 'trail', links: 1 },
    verb: 'discovered',
    population: [
      { thing: 'campfire', count: 1, chance: 1, place: { at: 'centre' } },
      { thing: 'crate', count: 1, chance: 1, place: { at: 'centre', offset: [3, 1] } },
      { thing: 'oilBarrel', count: 1, chance: 0.7, place: { at: 'centre', offset: [-3, 2] } },
      { thing: 'chest', count: 1, chance: 1, place: { at: 'centre', offset: [1, -3] } },
      { thing: 'looseItem', count: 1, chance: 0.5, place: { at: 'centre', offset: [-1, -2] }, item: { id: 'glider', count: 1 } },
      // What the hunters left lying about: no two camps quite alike.
      { thing: 'barrel', count: 1, chance: 0.4, place: { at: 'centre', offset: [-3, -1] } },
      { thing: 'bonePile', count: 1, chance: 0.35, place: { at: 'ring', min: 5, max: 8 } },
      { thing: 'looseItem', count: 1, chance: 0.4, place: { at: 'centre', offset: [2, -2] }, item: { id: 'rawhide', count: 1 } },
      { thing: 'looseItem', count: 1, chance: 0.3, place: { at: 'centre', offset: [-2, 3] }, item: { id: 'feather', count: 2 } },
      { thing: 'looseItem', count: 1, chance: 0.25, place: { at: 'centre', offset: [1, 2] }, item: { id: 'spicedCider', count: 1 } },
    ],
  },
  // New places are added at the end so the regions older kinds already hold stay as they were.
  /** A lone farm: a farmhouse and a barn or two, hay in the yards, a farmer at home. */
  farmstead: {
    chance: 0.05,
    ground: [2, 60],
    // Farms on good soil.
    biomes: { weights: { meadow: 2, steppe: 1.4, forest: 0.4, highland: 0.3, snow: 0.2, marsh: 0.1, peaks: 0, pineWoods: 0, dunes: 0, drylands: 0 } },
    radius: 44,
    name: ['{base} Farm', '{base} Grange'],
    relief: { keep: [0.5, 0.9], most: 4, reach: [0.6, 1.2] },
    layout: { shape: 'village', houses: [3, 5], square: 4, ring: [9, 24], buildings: { farmhouse: 2, barn: 1 }, path: T.Road, ground: T.Grass,
      fields: { count: [2, 4], ring: [28, 36], size: [8, 12], crop: 'wheat', between: 'furrow' } },
    rumour: 'a farm out at {base}, where they always need a hand',
    mood: { settlement: 0.6, warmth: 0.3 },
    way: { grade: 'road', links: 2 },
    verb: 'came upon',
    villagers: ['farmer'],
    population: [
      { thing: 'storehouse', count: 1, chance: 1, place: { at: 'store', offset: [-3, -3] } },
      { thing: 'crate', count: 1, chance: 1, place: { at: 'centre', offset: [1, 1] } },
      { thing: 'barrel', count: 1, chance: 0.6, place: { at: 'centre', offset: [-2, 1] } },
      { thing: 'barrel', count: 1, chance: 0.3, place: { at: 'centre', offset: [-2, -1] } },
      { thing: 'crate', count: 1, chance: 0.4, place: { at: 'centre', offset: [2, -1] } },
      { thing: 'looseItem', count: 1, chance: 0.3, place: { at: 'centre', offset: [0, 2] }, item: { id: 'fibre', count: 3 } },
      { thing: 'alarmBell', count: 1, chance: 1, place: { at: 'centre', offset: [4, 3] } },
    ],
  },
  /** An old watchtower standing alone on high ground. */
  watchtower: {
    chance: 0.04,
    ground: [20, 140],
    // Lookouts where there is a long view.
    biomes: { weights: { highland: 1.8, steppe: 1.2, snow: 0.8, meadow: 0.6, forest: 0.3 } },
    radius: 10,
    name: ['{a} Watch', '{a} Tower', '{base} Lookout'],
    layout: { shape: 'village', houses: [1, 1], square: 0, ring: [0, 0], buildings: { tower: 1 }, path: T.Flagstone, ground: T.Grass },
    rumour: 'an old watchtower, {name}, that looks out over half the world',
    mood: { wonder: 0.3, ruin: 0.3 },
    way: { grade: 'trail', links: 1 },
    under: { hall: 4, reach: 14, density: 0.85 },
    verb: 'climbed up to',
    population: [
      { thing: 'torch', count: 1, chance: 1, place: { at: 'centre', offset: [6, 0] } },
      // The last watch left in a hurry, or never came back.
      { thing: 'crate', count: 1, chance: 0.5, place: { at: 'centre', offset: [5, 3] } },
      { thing: 'barrel', count: 1, chance: 0.35, place: { at: 'centre', offset: [-5, 3] } },
      { thing: 'bonePile', count: 1, chance: 0.15, place: { at: 'ring', min: 6, max: 9 } },
    ],
  },
  /** A fishing village on the open coast or an island's shore: a lane of cottages down to the piers. */
  haven: {
    chance: 0.4,
    ground: [1.5, 6],
    shore: [40, 76],
    radius: 40,
    name: ['{a}haven', '{base} Haven', '{a} Staithe', '{a}wick'],
    relief: { keep: [0.3, 0.6], most: 2, reach: [0.6, 1.1] },
    layout: { shape: 'village', houses: [7, 10], square: 6, raises: ['chapel'], ring: [9, 32], buildings: { cottage: 4, workshop: 1, tavern: 1, hovel: 2 }, centre: 'well', path: T.Road, ground: T.Grass, bend: 0.2,
      styles: [
        { weight: 3, pattern: 'street', curve: 0.25, ring: [7, 32] },
        { weight: 2, pattern: 'ring', ring: [13, 32] },
        { weight: 1.5, pattern: 'scatter', ring: [11, 33] },
      ],
    },
    rumour: 'boats putting in at {name}, down on the coast',
    mood: { settlement: 0.8, water: 0.6 },
    way: { grade: 'trail', links: 2 },
    under: { hall: 5, reach: 36, density: 0.9, cavern: { size: 0.8, height: [6, 12] } },
    verb: 'came down to the shore at',
    villagers: ['fisher', 'carpenter', 'fisher', 'trader', 'fisher', 'guard', 'fisher', 'elder'],
    population: [
      { thing: 'storehouse', count: 1, chance: 1, place: { at: 'store', offset: [-3, -3] } },
      { thing: 'torch', count: 1, chance: 1, place: { at: 'centre', offset: [2, 2] } },
      { thing: 'crate', count: 2, chance: 0.8, place: { at: 'centre', offset: [3, -2] } },
      { thing: 'fishRack', count: 3, chance: 0.9, place: { at: 'ring', min: 8, max: 30 } },
      { thing: 'alarmBell', count: 1, chance: 1, place: { at: 'centre', offset: [-3, 3] } },
      { thing: 'holdingPost', count: 1, chance: 1, place: { at: 'centre', offset: [-5, -3] } },
    ],
  },
  /** A hamlet nobody lives in any more: tumbledown stone cottages, rubble and brush. */
  hamlet: {
    chance: 0.05,
    ground: [2, 90],
    // Deserted hamlets in out-of-the-way woods and hills.
    biomes: { weights: { forest: 1.6, highland: 1.6, snow: 1.2, steppe: 0.6, meadow: 0.5 } },
    radius: 46,
    name: ['Old {base}', 'Little {base}'],
    relief: { keep: [0.5, 0.9], most: 5, reach: [0.6, 1.2] },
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
    // Peat fens are marshland.
    biomes: { weights: { marsh: 4 }, elsewhere: 0.15 },
    radius: 16,
    name: ['{a}mere Fen', '{base} Fen', '{a} Marsh'],
    layout: { shape: 'clearing', inner: 11, innerTile: T.Peat, clear: 14, floor: T.Brush, strew: { tile: tileCode('nightshade'), chance: 0.07 } },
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
    name: ['{base}'],
    relief: { keep: [0.35, 0.7], most: 8, reach: [0.3, 0.52] },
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
          { structure: 'church', at: [-22, 3], must: true },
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
      grounds: { count: [3, 5], kinds: CITY_GROUNDS },
      terrace: { levels: [0, 3], step: 2, reach: 0.45, ramp: 4, wobble: 0.2 },
    },
    staffed: 32,
    rumour: 'the great walled city of {name}, with a great house in its heart and a hundred chimneys',
    mood: { settlement: 1, wonder: 0.3 },
    way: { grade: 'highroad', links: 4 },
    under: { hall: 7, reach: 130, density: 0.97, cavern: { size: 1.15, height: [16, 26] }, ruin: 0.6, folk: { roles: ['scavenger'], share: 0.08, room: 40, hearth: 'firePit', store: { thing: 'storehouse', apart: 45 }, beds: { crop: 'caveCaps', reach: 4, count: 4 } } },
    verb: 'came to the gates of',
    villagers: ['trader', 'guard', 'tailor', 'carpenter', 'brewer', 'smith', 'farmer', 'trader', 'alchemist', 'healer', 'guard', 'elder', 'innkeeper'],
    population: [
      { thing: 'storehouse', count: 1, chance: 1, place: { at: 'store', offset: [-3, -3] } },
      { thing: 'oilBarrel', count: 10, chance: 1, place: { at: 'ring', min: 8, max: 120 } },
      { thing: 'crate', count: 14, chance: 1, place: { at: 'ring', min: 8, max: 120 } },
      { thing: 'torch', count: 16, chance: 1, place: { at: 'ring', min: 6, max: 120 } },
      { thing: 'alarmBell', count: 1, chance: 1, place: { at: 'store', offset: [4, 3] } },
      { thing: 'holdingPost', count: 1, chance: 1, place: { at: 'store', offset: [6, 4] } },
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
    name: ['{base}'],
    relief: { keep: [0.3, 0.6], most: 14, reach: [0.34, 0.53] },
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
          { structure: 'church', at: [-22, 3], must: true },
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
      grounds: { count: [22, 30], kinds: CITY_GROUNDS },
      terrace: { levels: [1, 5], step: 3, reach: 0.4, ramp: 5, wobble: 0.25 },
      quarters: { heart: 110, spacing: 104, kinds: WARD_KINDS },
    },
    staffed: 320,
    rumour: 'the vast city of {name}, a dozen quarters wide, where a stranger can walk a day and not see the same street twice',
    mood: { settlement: 1, wonder: 0.3 },
    way: { grade: 'highroad', links: 5 },
    under: { hall: 7, reach: 215, density: 0.97, cavern: { size: 1.1, height: [16, 26] }, ruin: 0.6, folk: { roles: ['scavenger'], share: 0.03, room: 40, hearth: 'firePit', store: { thing: 'storehouse', apart: 45 }, beds: { crop: 'caveCaps', reach: 4, count: 4 } } },
    verb: 'beheld the vastness of',
    villagers: ['trader', 'guard', 'tailor', 'carpenter', 'brewer', 'smith', 'farmer', 'trader', 'alchemist', 'healer', 'guard', 'elder', 'innkeeper'],
    population: [
      { thing: 'storehouse', count: 1, chance: 1, place: { at: 'store', offset: [-3, -3] } },
      { thing: 'oilBarrel', count: 120, chance: 1, place: { at: 'ring', min: 8, max: 680 } },
      { thing: 'crate', count: 150, chance: 1, place: { at: 'ring', min: 8, max: 680 } },
      { thing: 'torch', count: 240, chance: 1, place: { at: 'ring', min: 6, max: 680 } },
      { thing: 'alarmBell', count: 1, chance: 1, place: { at: 'store', offset: [4, 3] } },
      { thing: 'holdingPost', count: 1, chance: 1, place: { at: 'store', offset: [6, 4] } },
    ],
  },
  ...WONDER_SITES,
};
