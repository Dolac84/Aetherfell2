import type { WorldGenDef } from '../types';

/**
 * World-wide generation choices. The land is the sum of its layers (continents, hills, ridged
 * mountains, small bumps); moisture picks wet or dry biomes; woodland patches make forests clump.
 * Salts pick different noise patterns; changing any number reshapes every world.
 */
export const WORLD: WorldGenDef = {
  // Far countries (content/countries.ts) begin about two kilometres out: a plain cell round the start, then one or another each way.
  countries: { cell: 4000, stray: 0.14, warp: { by: 420, scale: 1300, salt: 260 }, fade: 480, edge: 0.3, plain: 0.3, steady: 0.65, salt: 300 },
  land: [
    // Continents and seas.
    { noise: 'fbm', salt: 0, scale: 2600, octaves: 4, centre: 0.44, amount: 260 },
    // Rolling hills, fading out on dry plains and on low coastal flats (steppe, marsh and beach lie flat).
    { noise: 'fbm', salt: 50, scale: 380, octaves: 4, centre: 0.5, amount: 44, mask: [{ field: 'moisture', from: 0.42, to: 0.62 }, { field: 'land', from: 0, to: 26 }] },
    // Dry tablelands: wide flats broken by low escarpments.
    { noise: 'fbm', salt: 120, scale: 900, octaves: 2, centre: 0.5, amount: 42, steps: { count: 4, rise: 0.4 }, mask: { field: 'moisture', from: 0.46, to: 0.34 } },
    // Wet uplands: broken knolls, cut by gullies, where woods grow.
    { noise: 'fbm', salt: 130, scale: 110, octaves: 2, centre: 0.5, amount: 22, nearOnly: 3, mask: [{ field: 'moisture', from: 0.5, to: 0.6 }, { field: 'land', from: 6, to: 20 }] },
    { noise: 'ridge', salt: 140, scale: 210, octaves: 3, centre: 0.33, amount: -14, nearOnly: 3, mask: [{ field: 'moisture', from: 0.52, to: 0.62 }, { field: 'land', from: 8, to: 22 }] },
    // Ridged mountain ranges, only where the range mask rises.
    { noise: 'ridge', salt: 70, scale: 640, octaves: 5, centre: 0, amount: 300, mask: { salt: 90, scale: 1500, octaves: 3, from: 0.5, to: 0.72 } },
    // The far countries' own shapes, each rising from its shore: where the sea lay it lies still, so they have coasts to sail to.
    // The White Mountains stand high, under ranges with their heads in the snow clouds.
    { noise: 'fbm', salt: 160, scale: 1, octaves: 1, centre: 0, amount: 0, level: { to: 70, keep: 0.8 }, mask: [{ field: 'country', of: 'mountains', from: 0, to: 0.9 }, { field: 'land', from: 0, to: 14 }] },
    { noise: 'ridge', salt: 161, scale: 620, octaves: 4, centre: 0.2, amount: 330, mask: [{ field: 'country', of: 'mountains', from: 0.15, to: 0.9 }, { field: 'land', from: 3, to: 22 }] },
    // The Great Desert lies low and open, under rows of dunes.
    { noise: 'fbm', salt: 163, scale: 1, octaves: 1, centre: 0, amount: 0, level: { to: 20, keep: 0.3 }, mask: [{ field: 'country', of: 'desert', from: 0, to: 0.9 }, { field: 'land', from: 0, to: 12 }] },
    { noise: 'ridge', salt: 164, scale: 120, octaves: 2, centre: 0.35, amount: 20, mask: [{ field: 'country', of: 'desert', from: 0.2, to: 0.8 }, { salt: 165, scale: 700, octaves: 2, from: 0.4, to: 0.55 }, { field: 'land', from: 2, to: 14 }] },
    // Rocky tors on high ground.
    { noise: 'ridge', salt: 150, scale: 80, octaves: 2, centre: 0.3, amount: 10, nearOnly: 3, mask: { field: 'land', from: 70, to: 110 } },
    // Islands out at sea: knolls and long ridges that rise off the deep bed, thick in some waters and none in others.
    { noise: 'fbm', salt: 170, scale: 300, octaves: 4, centre: 0, amount: 190, mask: [{ field: 'land', from: -12, to: -34 }, { salt: 180, scale: 520, octaves: 3, from: 0.52, to: 0.72 }] },
    // Small bumps you feel underfoot (close up only).
    { noise: 'fbm', salt: 33, scale: 24, octaves: 2, centre: 0.5, amount: 2.2, nearOnly: 5 },
  ],
  moisture: { salt: 200, scale: 1100, octaves: 3 },
  // Warm and cold lands some kilometres across; height cools them, so the snow line rises in warm lands and falls in cold.
  heat: { salt: 230, scale: 5000, octaves: 3, contrast: 1.6, mid: 0.55, lapse: 0.0026 },
  woods: { salt: 300, scale: 90, from: 0.38, to: 0.66, min: 0.3, gain: 1.6 },
  // Ways join the places of the world: each place keeps a grade (content/sites.ts `way`) and a link is as good as the lesser end.
  roads: {
    above: 0.15,
    reach: 640,
    farthest: 64,
    sight: 256,
    lowest: 0.8,
    highest: 120,
    wet: 0.05,
    grades: {
      trail: { rank: 1, tile: 'trail', width: 1.6, wander: 0.14, bridge: [
        { deck: 'woodFloor', rail: 'fence', post: 'post', pier: 'post', newel: 'postCorner' },
        { deck: 'woodFloor', rail: 'fence', post: 'logWall', pier: 'column', every: 2 },
      ] },
      road: { rank: 2, tile: 'road', width: 3, wander: 0.1, bridge: [
        { deck: 'woodFloor', rail: 'fence', post: 'post', pier: 'column', newel: 'postCorner', every: 3 },
        { deck: 'woodFloor', rail: 'fence', post: 'stoneWall', pier: 'columnWide', newel: 'postCorner', every: 4 },
        { deck: 'flagstone', rail: 'fieldstone', post: 'fieldstone', edge: 'parapet', pier: 'cube', arches: true, every: 3, lift: 1 },
      ] },
      // Bridges (all ways): `edge`, `newel` and `pier` are shapes (content/shapeTable.ts); `arches` makes a stone arch bridge.
      highroad: { rank: 3, tile: 'cobble', width: 4, wander: 0.06, bridge: [
        { deck: 'flagstone', rail: 'stoneSill', post: 'stoneWall', edge: 'parapet', newel: 'pillarCorner', pier: 'cube', arches: true, every: 3, lift: 1 },
        { deck: 'flagstone', rail: 'ashlar', post: 'ashlar', edge: 'parapet', pier: 'columnWide', arches: true, every: 4, lift: 1, wider: 1 },
        { deck: 'flagstone', rail: 'brickWall', post: 'brickWall', edge: 'parapet', newel: 'pillarCorner', pier: 'cube', arches: true, every: 3, lift: 1 },
      ] },
    },
  },
  // Towns and cities seen from afar: their plans baked into 8 m squares, shown on far ground cells up to 256 m; every
  // place within `reach` m (at the usual view distance; it scales with the setting) is printed in the background, nearest first.
  places: { sight: 256, cell: 8, paint: 4, reach: 8000, wonders: 16000 },
  // Rivers and lakes carve their beds out of the land (sim/world/water.ts); ways cross them on bridges, ports grow piers (sim/world/crossings.ts).
  water: {
    farthest: 256,
    // Rivers are traced from springs downhill (sim/world/rivers.ts); widths are full widths in metres.
    rivers: {
      salt: 610, octaves: 2, cell: 1000, tries: 10, source: 65, chance: 0.9, reach: 9000,
      step: 22, jitter: 0.6, ease: 300, mouth: -0.3, climb: 4, escape: [40, 320], fill: 50, below: 1, lip: 0.45, gorge: 0.9,
      width: [2.5, 24], size: [0.3, 1.7], spring: 1, grow: 2.8, wobble: 500, depth: 3.2, bank: 16, pool: [22, 80],
      wet: { from: 0.22, to: 0.42 },
      branch: { after: 1500, chance: 0.004, delta: 14, deltaChance: 0.05, share: 0.6, most: 3 },
    },
    lakes: { salt: 640, cell: 700, chance: 0.38, radius: [45, 150], depth: [3, 6], bank: 20, lowest: 1.2, highest: 95, rimDrop: 22, wetter: 0.42 },
    town: { sink: 1.5, bank: 5, bridge: [
      { deck: 'flagstone', rail: 'stoneSill', post: 'stoneWall', edge: 'parapet', newel: 'pillarCorner', pier: 'cube', arches: true, every: 3, lift: 1 },
      { deck: 'flagstone', rail: 'ashlar', post: 'ashlar', edge: 'parapet', pier: 'columnWide', arches: true, every: 4, lift: 1 },
      { deck: 'flagstone', rail: 'brickWall', post: 'basalt', edge: 'parapet', newel: 'pillarCorner', pier: 'cube', arches: true, every: 3, lift: 1 },
      { deck: 'woodFloor', rail: 'fence', post: 'stoneWall', pier: 'columnWide', newel: 'postCorner', every: 3 },
    ] },
    shore: [
      { within: 1.6, tile: 'sand', chance: 1 },
      { within: 3, tile: 'reeds', chance: 0.12 },
      { within: 3.5, tile: 'sedge', chance: 0.5 },
    ],
    lip: 0.45,
    span: 34,
    approach: { flat: 3, blend: 6 },
    harbour: {
      sites: ['megacity', 'city', 'village', 'haven'],
      reach: 150,
      pier: { deck: 'woodFloor', rail: 'fence', post: 'post', pier: 'post', newel: 'postCorner', length: [10, 20], width: 3 },
      quay: 'cobble',
      piers: [1, 3],
      channel: { depth: 2.6, width: 18, far: 420 },
      boats: { taken: 0.8, kinds: { haven: [['rowboat', 3], ['smack', 4]], village: [['rowboat', 3], ['smack', 2]], city: [['rowboat', 2], ['smack', 3], ['seaCog', 1]], megacity: [['rowboat', 1], ['smack', 3], ['seaCog', 2]] } },
    },
  },
  far: { rock: [122, 118, 110], steep: 0.78, snow: [228, 234, 244], road: [128, 108, 76] },
};
