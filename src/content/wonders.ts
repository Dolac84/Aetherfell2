// The wonders on the horizon, as shapes: a giant tree, a lamp tower, a titan's bones, a hanging mountain and a kiln, each a mass of parts (types/defs/mass.ts).
/**
 * Heights are metres over the ground at the middle; every number here is what you see from kilometres off and what you
 * climb. A new wonder is a new entry, a structure of form 'mass' (below) and a site that raises it (content/sites.ts).
 */
import type { MassDef, StructureDef } from '../types';

/** A tree older than the roads: boughs to walk out on all the way up, a hollow in the crown where its heart hangs. */
const greatTree: MassDef = {
  grain: 4,
  parts: [
    { do: 'limb', name: 'trunk', tile: 'greatBark', flute: [11, 0.08], path: [[0, 0, -6, 30], [0, 0, 1, 25], [0, 0, 12, 19], [2, 1, 34, 15.5], [5, -3, 72, 13.5], [2, -7, 118, 12.5], [-3, -3, 160, 11], [0, 2, 196, 9.5], [1, 3, 212, 8.5], [2, 3, 230, 3]] },
    { do: 'roots', round: 'trunk', count: 10, length: [34, 62], thick: 6.5, from: 15, tile: 'greatBark' },
    // The crown's dome, then the hollow under it.
    { do: 'lump', at: [2, 3, 230], size: [37, 37, 20], shell: 3, rough: 0.17, tile: 'greatLeaves', live: true },
    { do: 'lump', at: [22, 3, 214], size: [22, 22, 14], shell: 3, rough: 0.17, tile: 'greatLeaves', live: true, copies: { n: 5, turn: 0.2 } },
    { do: 'lump', at: [1, 3, 209], size: [6.5, 6.5, 6] },
    { do: 'limb', tile: 'greatBark', path: [[1, 3, 199, 6], [1, 3, 204, 6.2]], square: true },
    { do: 'ledge', name: 'stair', round: 'trunk', z: [0.5, 204], width: 3.2, slope: 0.3, tile: 'greatBark', enters: 3, foot: 9 },
    { do: 'boughs', round: 'trunk', ledge: 'stair', count: 19, z: [88, 194], length: [76, 40], thick: [5.5, 3.2], rise: 0.17, walk: 3.4, tile: 'greatBark', leaf: { tile: 'greatLeaves', size: [17, 25], each: 5, shell: 3, rough: 0.18 } },
  ],
  spots: [
    { thing: 'treeHeart', at: [1, 3, 204] },
    { thing: 'heartChest', at: [-2.5, 5, 204] },
    { thing: 'climberChest', along: { ledge: 'stair', z: [60, 180], count: 3 }, aside: 0.9 },
    { thing: 'offeringUrn', along: { ledge: 'stair', z: [6, 60], count: 4 }, aside: 1.2, chance: 0.8 },
    { thing: 'crow', along: { ledge: 'stair', z: [90, 196], count: 8 } },
    { thing: 'finch', along: { ledge: 'stair', z: [90, 196], count: 6 } },
    // Bandits live on the boughs: everything they could want comes to the foot of it.
    { thing: 'raider', along: { ledge: 'stair', z: [92, 178], count: 5 }, chance: 0.8 },
    { thing: 'hexer', along: { ledge: 'stair', z: [180, 194], count: 1 }, chance: 0.6 },
  ],
};

/** A lamp nobody remembers lighting, held in a claw of stone. The way up is inside, round a drop. */
const lampTower: MassDef = {
  grain: 2,
  parts: [
    { do: 'limb', tile: 'greatStone', sides: 4, square: true, path: [[24, 0, -6, 8], [21, 0, 40, 6], [15, 0, 96, 2.5]], copies: { n: 5, turn: 0.2 } },
    { do: 'limb', tile: 'greatStone', sides: 4, square: true, path: [[23, 0, 30, 4.5], [23, 0, 48, 3.5], [23, 0, 66, 0.8]], copies: { n: 5, turn: 0.2 } },
    { do: 'limb', name: 'shaft', tile: 'greatStone', sides: 8, square: true, wall: 3.2, path: [[0, 0, -6, 21], [0, 0, 4, 20], [0, 0, 60, 15.5], [0, 0, 150, 13], [0, 0, 232, 11.5], [0, 0, 254, 21]] },
    // Balconies to look out from, and the floor of the lamp.
    { do: 'limb', tile: 'basalt', sides: 8, square: true, path: [[0, 0, 122, 13.8], [0, 0, 126, 19], [0, 0, 127, 19]] },
    { do: 'limb', tile: 'basalt', sides: 8, square: true, path: [[0, 0, 190, 12.4], [0, 0, 194, 17.5], [0, 0, 195, 17.5]] },
    { do: 'limb', sides: 8, square: true, path: [[0, 0, 121, 10.6], [0, 0, 128, 10.4]] },
    { do: 'limb', sides: 8, square: true, path: [[0, 0, 189, 9.2], [0, 0, 196, 9.1]] },
    { do: 'limb', tile: 'basalt', sides: 8, square: true, path: [[0, 0, 250, 22], [0, 0, 254, 22]] },
    // The claw round the lamp, and the plinth it stands on.
    { do: 'limb', tile: 'greatStone', path: [[19, 0, 246, 4], [25, 0, 266, 3.4], [23, 0, 290, 2.6], [11, 0, 312, 1.6], [3, 0, 322, 0.8]], copies: { n: 5, turn: 0.2 } },
    { do: 'limb', tile: 'basalt', sides: 8, square: true, path: [[0, 0, 253, 4], [0, 0, 255, 3]] },
    // Ways in, narrow windows climbing with the stair, doors onto the balconies, and holes where the weather won.
    { do: 'limb', square: true, path: [[8, 0, 2, 3], [34, 0, 2, 3]], copies: { n: 5, turn: 0.2 } },
    { do: 'limb', square: true, path: [[17, 0, 2, 3], [-34, 0, 2, 3]] },
    { do: 'limb', square: true, path: [[8, 2, 30, 1.3], [26, 2, 30, 1.3]], copies: { n: 24, turn: 0.18, lift: 9 } },
    { do: 'limb', square: true, path: [[7, 5, 129, 1.9], [22, 5, 129, 1.9]], copies: { n: 4, turn: 0.25 } },
    { do: 'limb', square: true, path: [[7, 5, 197, 1.9], [22, 5, 197, 1.9]], copies: { n: 4, turn: 0.25 } },
    { do: 'lump', at: [-12, 8, 98], size: [7, 7, 10], rough: 0.3 },
    { do: 'lump', at: [11, -8, 162], size: [6, 6, 9], rough: 0.3 },
    { do: 'lump', at: [-6, -10, 220], size: [5, 6, 7], rough: 0.3 },
    { do: 'ledge', name: 'stair', round: 'shaft', z: [0.5, 254], width: 3.6, slope: 0.3, inside: true, foot: 18, tile: 'greatStone' },
  ],
  spots: [
    { thing: 'lampHeart', at: [0, 0, 255] },
    { thing: 'heartChest', at: [8, 6, 254] },
    { thing: 'climberChest', at: [17, 0, 127] },
    { thing: 'climberChest', at: [-15.5, 0, 195] },
    { thing: 'bonePile', along: { ledge: 'stair', z: [10, 244], count: 9 }, aside: 1.1, chance: 0.7 },
    { thing: 'bat', along: { ledge: 'stair', z: [30, 240], count: 10 } },
    // It is darkest under the lamp: what fled the light went in at the door.
    { thing: 'paleHunter', along: { ledge: 'stair', z: [40, 236], count: 5 }, chance: 0.85 },
  ],
  beacons: [{ at: [0, 0, 262], lights: 16, reach: 40, color: [0.75, 0.95, 1] }],
};

/** A titan who sat down to rest and never got up, one hand still on its sword. Climb the spine; look out through its eyes. */
const titan: MassDef = {
  grain: 2,
  parts: [
    // The seat of it: hips, then the legs drawn up before it.
    { do: 'lump', at: [15, -4, 12], size: [17, 15, 17], shell: 4, rough: 0.12, tile: 'oldBone', mirror: true },
    { do: 'lump', at: [0, -4, 13], size: [9, 7, 9] },
    { do: 'limb', tile: 'oldBone', path: [[20, 2, 12, 8], [25, 22, 32, 5.5], [30, 46, 56, 5.5], [32, 54, 62, 8]], mirror: true },
    { do: 'limb', tile: 'oldBone', path: [[32, 56, 60, 7.5], [34, 60, 34, 4.8], [35, 62, 8, 5], [35, 66, 0, 7]], mirror: true },
    { do: 'limb', tile: 'oldBone', path: [[35, 62, 1, 6], [36, 80, -1, 5], [36, 92, -3, 3]], mirror: true },
    // Spine and cage.
    { do: 'limb', name: 'spine', tile: 'oldBone', knuckle: [8, 0.32], path: [[0, -8, -4, 10], [0, -14, 14, 9.5], [0, -24, 48, 8], [0, -28, 82, 7.5], [0, -20, 118, 7], [0, -8, 142, 6.5], [0, 0, 158, 6.5]] },
    { do: 'ribs', round: 'spine', count: 9, z: [66, 122], wide: [16, 20], deep: [30, 24], drop: 12, thick: 3.4, tile: 'oldBone' },
    { do: 'limb', tile: 'oldBone', path: [[0, 24, 66, 3], [0, 24, 92, 4.5], [0, 14, 116, 4]] },
    // Shoulders and arms: one hand on its knee, the other on the hilt.
    { do: 'limb', tile: 'oldBone', path: [[2, 8, 124, 3], [24, -2, 130, 3.6], [42, -14, 128, 7]], mirror: true },
    { do: 'lump', at: [26, -26, 114], size: [14, 4, 20], tile: 'oldBone', rough: 0.1, mirror: true },
    { do: 'limb', tile: 'oldBone', path: [[-42, -14, 128, 7], [-50, -4, 100, 4.6], [-52, 8, 76, 6.5]] },
    { do: 'limb', tile: 'oldBone', path: [[-52, 8, 76, 6], [-44, 34, 70, 4], [-34, 54, 72, 4.4], [-30, 66, 66, 3.4]] },
    { do: 'limb', tile: 'oldBone', path: [[42, -14, 128, 7], [62, 0, 112, 4.6], [70, 16, 100, 6.5]] },
    { do: 'limb', tile: 'oldBone', path: [[70, 16, 100, 6], [70, 34, 112, 4], [66, 48, 126, 4.4]] },
    // The sword, driven into the ground beside it.
    { do: 'limb', tile: 'oldIron', sides: 4, square: true, path: [[66, 50, -8, 3.2], [66, 50, 100, 4.4], [66, 50, 112, 4.4]] },
    { do: 'limb', tile: 'oldIron', sides: 4, square: true, path: [[46, 50, 112, 2.8], [86, 50, 112, 2.8]] },
    { do: 'limb', tile: 'oldIron', path: [[66, 50, 112, 2.6], [66, 50, 142, 2.4], [66, 50, 146, 4.5]] },
    { do: 'lump', at: [66, 49, 127], size: [6.5, 7, 7], tile: 'oldBone', rough: 0.2 },
    // The skull, bowed: brow, jaw, sockets, nose.
    { do: 'lump', at: [0, 4, 172], size: [19, 23, 19], tile: 'oldBone', rough: 0.05 },
    { do: 'lump', at: [0, 15, 159], size: [11, 11, 7], tile: 'oldBone', rough: 0.05 },
    { do: 'limb', tile: 'oldBone', path: [[14, 5, 160, 5.5], [12, 16, 151, 5], [0, 24, 148, 5], [-12, 16, 151, 5], [-14, 5, 160, 5.5]] },
    { do: 'lump', at: [0, 3, 173], size: [16.5, 20.5, 16.5], tile: 'oldMarrow' },
    { do: 'lump', at: [0, 2, 173], size: [14.5, 18, 14.5] },
    { do: 'limb', path: [[8, 10, 170, 5.4], [9, 32, 169, 6]], mirror: true, square: true },
    { do: 'limb', path: [[0, 16, 160, 2.4], [0, 32, 157, 4]], square: true },
    { do: 'limb', tile: 'oldBone', path: [[0, 2, 157, 11], [0, 4, 163, 12.5]], square: true },
    { do: 'ledge', name: 'stair', round: 'spine', z: [0.5, 163], width: 3, slope: 0.36, start: 0.75, foot: 9, tile: 'oldBone', enters: 3 },
    // The heart hangs in the cage, off the spine, in what sinew is left.
    { do: 'limb', tile: 'oldSinew', live: true, path: [[2, 0, 98.6, 0.9], [9, 1, 104, 0.6], [15, 0, 116, 0.8]], copies: { n: 6, turn: 1 / 6 } },
    { do: 'limb', tile: 'oldSinew', live: true, path: [[2, 0, 98.6, 0.9], [8, 0, 90, 0.6], [15, 0, 78, 0.8]], copies: { n: 5, turn: 0.2 } },
    { do: 'walk', path: [[0, -16.5, 99.5], [0, -3, 99], [0, 2, 99]], width: 3.6, tile: 'oldBone' },
    { do: 'walk', path: [[0, 2, 163], [7, 12, 164.5], [8.5, 24, 164.5]], width: 3.4, tile: 'oldBone' },
    { do: 'walk', path: [[0, 2, 163], [-7, 12, 164.5], [-8.5, 24, 164.5]], width: 3.4, tile: 'oldBone' },
  ],
  spots: [
    { thing: 'titanHeart', at: [0, 0, 99] },
    { thing: 'heartChest', at: [0, -3, 163] },
    { thing: 'climberChest', along: { ledge: 'stair', z: [40, 150], count: 2 }, aside: 0.8 },
    { thing: 'bonePile', along: { ledge: 'stair', z: [20, 150], count: 5 }, aside: 1, chance: 0.7 },
    { thing: 'crow', along: { ledge: 'stair', z: [20, 158], count: 14 } },
    // Nothing else dares: what lives in the skull is as cold as it is.
    { thing: 'paleHunter', at: [3, 6, 163.5] },
    { thing: 'paleHunter', at: [-4, 5, 163.5] },
  ],
  beacons: [{ at: [0, 0, 102], lights: 14, reach: 34, color: [1, 0.2, 0.08] }, { at: [8.5, 25, 168], lights: 4, reach: 14, color: [1, 0.22, 0.1] }, { at: [-8.5, 25, 168], lights: 4, reach: 14, color: [1, 0.22, 0.1] }],
};

/** A mountain that let go of the ground. The way up is over its own broken pieces, each a leap too far anywhere else. */
const hangingMountain: MassDef = {
  grain: 2,
  parts: [
    { do: 'lump', at: [0, 0, 132], size: [52, 47, 26], rough: 0.14, tile: 'skyRock' },
    { do: 'limb', tile: 'skyRock', flute: [7, 0.12], path: [[0, 0, 128, 40], [3, 2, 104, 27], [-2, 4, 84, 15], [1, 1, 68, 7], [0, 0, 56, 1.2]] },
    { do: 'limb', tile: 'skyRock', flute: [5, 0.12], path: [[-24, 12, 118, 16], [-27, 14, 98, 9], [-26, 13, 84, 1.5]] },
    { do: 'limb', tile: 'skyRock', flute: [5, 0.12], path: [[20, -18, 116, 15], [23, -20, 100, 8], [22, -20, 90, 1.5]] },
    // Its top, cut level by the wind, still in grass.
    { do: 'limb', square: true, path: [[0, 0, 150, 64], [0, 0, 182, 64]] },
    { do: 'limb', tile: 'skyTurf', square: true, path: [[0, 0, 148, 34], [0, 0, 150, 34]] },
    { do: 'lump', at: [-15, -13, 149], size: [12, 10, 7], rough: 0.12, tile: 'skyTurf' },
    { do: 'lump', at: [15, -17, 149], size: [8, 7, 9], rough: 0.2, tile: 'skyRock' },
    { do: 'limb', tile: 'skyRock', sides: 5, path: [[6, 0, 148, 1.5], [7.5, 0, 156, 0.8]], copies: { n: 6, turn: 1 / 6 } },
    // What broke off it, hung round it still; and the lip of the hole it left.
    { do: 'lump', at: [82, 0, 92], size: [8, 7, 9], rough: 0.2, tile: 'skyRock', copies: { n: 5, turn: 0.21, lift: 11 } },
    { do: 'limb', tile: 'skyRock', sides: 5, path: [[70, 10, -4, 5.5], [77, 11, 7, 3.4], [82, 12, 13, 1]], copies: { n: 10, turn: 0.095 } },
    { do: 'limb', tile: 'skyRock', square: true, sides: 6, path: [[58, 0, -1.8, 2.6], [58, 0, 0.4, 4.6]], copies: { n: 72, turn: 0.029, lift: 2.08 } },
    { do: 'walk', path: [[53, 20.6, 148], [31, 12, 150]], width: 4, tile: 'skyRock' },
  ],
  spots: [
    { thing: 'skyHeart', at: [0, 0, 150] },
    { thing: 'heartChest', at: [-9, 4, 150] },
    { thing: 'climberChest', at: [24, 14, 150] },
    { thing: 'coldAsh', at: [20, 17, 150] },
    { thing: 'ibex', at: [-6, 20, 150] },
    { thing: 'ibex', at: [-14, 16, 150] },
    { thing: 'ibex', at: [4, 24, 150] },
    { thing: 'finch', at: [10, 8, 150] },
    { thing: 'finch', at: [12, 10, 150] },
    // Up here a word hangs in the air as long as a stone does: one hermit has had time to learn a few.
    { thing: 'hexer', at: [17, -5, 150], chance: 0.9 },
    { thing: 'offeringUrn', at: [3, -4, 150] },
  ],
};

/** A kiln somebody built to fire something very large, alight ever since. In at a stoke hole, and round the inside over the coals. */
const greatKiln: MassDef = {
  grain: 2,
  parts: [
    { do: 'limb', tile: 'kilnBrick', sides: 4, square: true, path: [[45, 0, -6, 6], [41, 0, 14, 5], [30, 0, 50, 2.5]], copies: { n: 8, turn: 0.125 } },
    { do: 'limb', tile: 'oldIron', square: true, path: [[0, 0, 30, 36.2], [0, 0, 33, 35.6]] },
    { do: 'limb', tile: 'oldIron', square: true, path: [[0, 0, 72, 25.6], [0, 0, 75, 25]] },
    { do: 'limb', tile: 'oldIron', square: true, path: [[0, 0, 106, 17.4], [0, 0, 109, 16.8]] },
    { do: 'limb', name: 'cone', tile: 'kilnBrick', wall: 3.6, square: true, path: [[0, 0, -6, 39], [0, 0, 10, 38], [0, 0, 40, 32.5], [0, 0, 80, 22.5], [0, 0, 112, 15.5], [0, 0, 128, 18.5]] },
    { do: 'limb', square: true, path: [[0, 0, 29, 31], [0, 0, 34, 30]] },
    { do: 'limb', square: true, path: [[0, 0, 71, 21], [0, 0, 76, 20]] },
    { do: 'limb', square: true, path: [[0, 0, 105, 13], [0, 0, 110, 12.2]] },
    // The bed of coals, a walk of brick left clear round it, and the stack of slag in the middle.
    { do: 'limb', tile: 'kilnBrick', square: true, path: [[0, 0, -3, 35.6], [0, 0, 0.4, 35.6]] },
    { do: 'limb', tile: 'kilnCoals', live: true, square: true, path: [[0, 0, -2, 25], [0, 0, 1.4, 25]] },
    { do: 'limb', tile: 'basalt', square: true, path: [[0, 0, -4, 9], [0, 0, 18, 5.5], [0, 0, 52, 3.6], [0, 0, 60, 5], [0, 0, 62, 5.4]] },
    { do: 'limb', tile: 'kilnBrick', square: true, path: [[0, 0, 60.4, 24.6], [0, 0, 62, 24.6]] },
    { do: 'limb', square: true, path: [[0, 0, 59, 18.4], [0, 0, 66, 18.4]] },
    { do: 'limb', tile: 'basalt', square: true, path: [[0, 0, 57, 4.4], [0, 0, 62, 5.4]] },
    // Stoke holes between the buttresses, and the vents that glow from miles off.
    { do: 'limb', square: true, path: [[24, 10, 3.4, 3.6], [47, 19.5, 3.4, 3.6]], copies: { n: 8, turn: 0.125 } },
    { do: 'limb', square: true, path: [[20, 8.3, 46, 1.5], [38, 15.7, 46, 1.5]], copies: { n: 8, turn: 0.125 } },
    { do: 'limb', square: true, path: [[12, 0, 90, 1.6], [30, 0, 90, 1.6]], copies: { n: 7, turn: 1 / 7 } },
    { do: 'walk', path: [[20, 0, 62], [3, 0, 62]], width: 2.8, tile: 'oldIron', copies: { n: 3, turn: 1 / 3 } },
    { do: 'ledge', name: 'stair', round: 'cone', z: [0.5, 62], width: 3.4, slope: 0.27, inside: true, foot: -5, tile: 'kilnBrick' },
  ],
  spots: [
    { thing: 'kilnHeart', at: [0, 0, 62] },
    { thing: 'heartChest', at: [-20.5, 0, 62] },
    { thing: 'climberChest', along: { ledge: 'stair', z: [16, 50], count: 2 }, aside: 1 },
    { thing: 'kilnHound', along: { ledge: 'stair', z: [4, 58], count: 6 } },
    { thing: 'kilnHound', at: [0, 20.5, 62] },
    { thing: 'oilBarrel', along: { ledge: 'stair', z: [8, 56], count: 4 }, aside: 1.1, chance: 0.8 },
    { thing: 'bonePile', along: { ledge: 'stair', z: [6, 56], count: 4 }, aside: 1.1, chance: 0.7 },
  ],
  beacons: [{ at: [0, 0, 128], lights: 18, reach: 44, color: [1, 0.45, 0.12] }, { at: [0, 0, 14], lights: 10, reach: 40, color: [1, 0.4, 0.1] }, { at: [0, 0, 88], lights: 6, reach: 22, color: [1, 0.42, 0.1] }],
};

const wonder = (name: string, mass: MassDef, wall: string): StructureDef => ({ name, form: 'mass', width: [16, 16], depth: [16, 16], dwelling: false, materials: { wall: [wall], floor: [wall], roof: [wall] }, mass });

export const WONDER_STRUCTURES: Record<string, StructureDef> = {
  greatTree: wonder('giant tree', greatTree, 'greatBark'),
  lampTower: wonder('lamp tower', lampTower, 'greatStone'),
  titan: wonder('titan’s bones', titan, 'oldBone'),
  hangingMountain: wonder('hanging mountain', hangingMountain, 'skyRock'),
  greatKiln: wonder('great kiln', greatKiln, 'kilnBrick'),
};
