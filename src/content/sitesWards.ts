// City districts and megacity wards as data: what each quarter builds, what it is built of, how it is paved and how its lanes run.
import type { DistrictDef, DistrictRiver, WardDef } from '../types';

/** Rough country walls and roofs: the poor edge of a town and the farms. */
const RUSTIC = { wall: ['daub', 'woodWall', 'logWall', 'fieldstone'], roof: ['thatch', 'turfRoof', 'shingles'], floor: ['rushFloor', 'woodFloor'] };

/** The rich: dressed stone quays walling the river in, and broad arched bridges with marble or sandstone parapets. */
const GRAND: DistrictRiver = {
  wall: { block: 'ashlar' },
  bridges: [
    { deck: 'flagstone', rail: 'marble', post: 'ashlar', edge: 'parapet', newel: 'pillarCorner', pier: 'cube', arches: true, every: 3, lift: 1, wider: 2 },
    { deck: 'flagstone', rail: 'sandstone', post: 'sandstone', edge: 'parapet', pier: 'columnWide', arches: true, every: 4, lift: 1, wider: 2 },
  ],
};
/** Comfortable homes: plain stone banks, the town's own bridges. */
const WALLED: DistrictRiver = { wall: { block: 'stoneWall' } };
/** The poor: muddy banks, rickety plank bridges on posts, and many streets that just end at the water. */
const POOR: DistrictRiver = {
  bank: { tile: 'mud', within: 3 },
  ford: 0.4,
  bridges: [
    { deck: 'darkPlanks', rail: 'fence', post: 'logWall', pier: 'post', every: 2 },
    { deck: 'woodFloor', rail: 'logWall', post: 'logWall', edge: 'beamLow', pier: 'postThin', every: 2 },
  ],
};

/** The districts of a walled city (and the first ward of a megacity), from the plaza out to the wall. */
export const CITY_DISTRICTS: DistrictDef[] = [
  // Round the plaza: the best houses, inns and shops, timber-framed and washed in colour, on paved ground.
  { name: 'market', wealth: 0.8, river: GRAND, sign: 'Market quarter. Inns, shops and the finest houses.', from: 0, to: 0.55, lots: { townhouse: 4, workshop: 3, manor: 1 }, fill: 0.9, block: { chance: 0.2, buildings: { tavern: 3, manor: 1 } },
    materials: { wall: ['halfTimber', 'plaster', 'ochrePlaster', 'brickWall'], roof: ['roofTile', 'slate'] }, tiles: { street: 'setts', ground: 'cobble' } },
  // East and west: makers and sellers in brick and timber, yards of beaten earth.
  { name: 'craft quarter', wealth: 0.45, sign: 'Craft quarter. Smiths and makers. Work done cheap.', from: 0.55, to: 0.85, sides: ['e', 'w'], lots: { workshop: 4, smithy: 2, townhouse: 3, cottage: 2 }, fill: 0.85, block: { chance: 0.15, buildings: { warehouse: 2, tavern: 1 } },
    materials: { wall: ['brickWall', 'woodWall', 'halfTimber', 'fieldstone'], roof: ['roofTile', 'shingles'] }, tiles: { street: 'cobble', ground: 'trail' } },
  // North: quiet homes in pale and rose washes, gardens between.
  { name: 'residential', wealth: 0.65, river: WALLED, sign: 'Residential quarter. Quiet homes. No strangers after dark.', from: 0.55, to: 0.85, sides: ['n'], lots: { cottage: 5, townhouse: 3, manor: 1 }, fill: 0.85, block: { chance: 0.08, buildings: { manor: 1 } },
    materials: { wall: ['plaster', 'rosePlaster', 'ochrePlaster', 'halfTimber'], roof: ['roofTile', 'slate'] } },
  // South, by the road to the world: brick stores and barracks round gravel yards.
  { name: 'trade quarter', wealth: 0.4, sign: 'Trade quarter. Stores, yards and the barracks.', from: 0.55, to: 0.85, sides: ['s'], lots: { workshop: 3, townhouse: 2, cottage: 2 }, fill: 0.8, block: { chance: 0.25, buildings: { warehouse: 3, barracks: 1 } },
    materials: { wall: ['brickWall', 'woodWall', 'stoneWall'], roof: ['slate', 'shingles'] }, tiles: { ground: 'gravel' } },
  // Along the walls: the poor, and the farms that feed the city, on dirt lanes.
  { name: 'outskirts', wealth: 0.15, river: POOR, sign: 'The outskirts. Poor folk and farms.', from: 0.85, to: 2, lots: { hovel: 4, cottage: 3, farmhouse: 1 }, fill: 0.65, block: { chance: 0.1, buildings: { barn: 1, warehouse: 1 } },
    materials: RUSTIC, tiles: { street: 'trail' } },
];

/** The kinds of ward a megacity grows: each its own buildings, materials, paving and street pattern. */
export const WARD_KINDS: WardDef[] = [
  {
    name: 'merchant ward',
    weight: 3,
    plaza: 11,
    landmarks: [{ structure: 'tavern', at: [0, -20] }],
    districts: [
      { name: 'bazaar', wealth: 0.7, river: GRAND, sign: 'The bazaar. Buy, sell and haggle.', from: 0, to: 0.62, lots: { workshop: 4, townhouse: 3, tavern: 1 }, fill: 0.9, block: { chance: 0.2, buildings: { warehouse: 2, tavern: 1 } },
        materials: { wall: ['halfTimber', 'ochrePlaster', 'brickWall'], roof: ['roofTile', 'shingles'] }, tiles: { street: 'setts', ground: 'cobble' } },
      { name: 'merchant homes', wealth: 0.8, river: WALLED, sign: 'Merchant homes. Shut to strangers after dark.', from: 0.62, to: 2, lots: { townhouse: 4, cottage: 3, workshop: 2 }, fill: 0.8,
        materials: { wall: ['plaster', 'rosePlaster', 'halfTimber'], roof: ['roofTile', 'slate'] } },
    ],
  },
  {
    name: 'temple ward',
    weight: 1.5,
    plaza: 11,
    landmarks: [{ structure: 'church', at: [-17, 0] }, { structure: 'belfry', at: [17, 0] }],
    // Broad straight ways for processions.
    streets: { every: 36, width: 5, main: 7 },
    districts: [{ name: 'cloister', wealth: 0.7, river: WALLED, sign: 'The cloister. Speak softly. Nobody is taken by force in here.', from: 0, to: 2, lots: { townhouse: 3, cottage: 3, manor: 1 }, fill: 0.7,
      materials: { wall: ['ashlar', 'sandstone', 'plaster'], roof: ['slate', 'copperRoof'], floor: ['tiledFloor', 'flagstone'] }, tiles: { street: 'setts', ground: 'gravel' } }],
  },
  {
    name: 'garrison ward',
    weight: 1,
    plaza: 10,
    landmarks: [{ structure: 'barracks', at: [0, 18] }],
    streets: { every: 28, width: 3, main: 7, bend: 2 },
    districts: [{ name: 'garrison', wealth: 0.45, sign: 'The garrison. Soldiers only past the gate.', from: 0, to: 2, lots: { cottage: 3, smithy: 2, townhouse: 1 }, fill: 0.75, block: { chance: 0.25, buildings: { barracks: 2, warehouse: 1 } },
      materials: { wall: ['basalt', 'stoneWall', 'brickWall'], roof: ['slate'] }, tiles: { ground: 'gravel' } }],
  },
  {
    name: 'craft ward',
    weight: 3,
    plaza: 9,
    landmarks: [],
    districts: [{ name: 'workshops', wealth: 0.4, sign: 'The workshops. Cheapest work in the city. Mind the sparks.', from: 0, to: 2, lots: { workshop: 4, smithy: 3, cottage: 2, townhouse: 1 }, fill: 0.88, block: { chance: 0.15, buildings: { warehouse: 3 } },
      materials: { wall: ['brickWall', 'woodWall', 'halfTimber'], roof: ['shingles', 'roofTile'] }, tiles: { street: 'cobble', ground: 'trail' } }],
  },
  {
    name: 'noble ward',
    weight: 1,
    plaza: 12,
    landmarks: [],
    // Wide boulevards between walled gardens.
    streets: { every: 44, width: 5, main: 9, jitter: 6, bend: 5 },
    districts: [{ name: 'estates', wealth: 1, river: GRAND, sign: 'The estates. Private grounds.', from: 0, to: 2, lots: { manor: 3, townhouse: 3 }, fill: 0.7, block: { chance: 0.3, buildings: { manor: 1 } },
      materials: { wall: ['ashlar', 'marble', 'rosePlaster', 'plaster'], trim: ['ashlar'], roof: ['slate', 'copperRoof'], floor: ['tiledFloor', 'darkPlanks', 'marble'] }, tiles: { street: 'setts' } }],
  },
  {
    name: 'old town',
    weight: 3,
    plaza: 8,
    landmarks: [],
    // Tight twisting lanes.
    streets: { every: 18, width: 3, main: 5, jitter: 6, bend: 7 },
    districts: [{ name: 'tenements', wealth: 0.3, sign: 'Old town. Mind your purse.', from: 0, to: 2, lots: { cottage: 4, hovel: 3, workshop: 1, tavern: 1 }, fill: 0.85, block: { chance: 0.1, buildings: { tavern: 1, warehouse: 1 } },
      materials: { wall: ['halfTimber', 'daub', 'plaster', 'fieldstone'], roof: ['roofTile', 'thatch', 'shingles'] }, tiles: { street: 'cobble', ground: 'trail' } }],
  },
  {
    name: 'shanties',
    weight: 2.5,
    plaza: 6,
    landmarks: [],
    streets: { every: 16, width: 3, main: 5, jitter: 5, bend: 8 },
    districts: [{ name: 'shanties', wealth: 0.05, river: POOR, sign: 'The shanties.', from: 0, to: 2, lots: { hovel: 5, cottage: 1 }, fill: 0.7,
      materials: { wall: ['daub', 'woodWall', 'logWall'], roof: ['thatch', 'turfRoof'], floor: ['rushFloor'] }, tiles: { street: 'mud', ground: 'trail' } }],
  },
  {
    name: 'farms',
    weight: 1.5,
    plaza: 6,
    landmarks: [],
    streets: { every: 45, width: 3, main: 5, jitter: 12, bend: 10 },
    districts: [{ name: 'farmland', wealth: 0.2, river: POOR, sign: 'Farmland.', from: 0, to: 2, lots: { farmhouse: 2, barn: 2, hovel: 1 }, fill: 0.45, materials: RUSTIC, tiles: { street: 'trail' } }],
  },
];
