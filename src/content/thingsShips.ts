// Airships and what is fitted aboard them: hulls (content/crafts.ts), stations, hold, lanterns, anchor, ladder, propeller, plank, deck dressing
import type { CraftDef, ThingDef, ThingId } from '../types';
import { LONGSHIP, ROWBOAT, SEA_COG, SMACK } from './boats';
import { AIRSHIP, SKY_COG, SKY_SKIFF, SKY_SLOOP } from './crafts';

/** A fitting that only dresses the ship (art in content/shipDeckProps.ts): fixed aboard, walked through, never in the way. */
const deck = (name: string, sprite: string, height: number, material: ThingDef['material'] = 'wood', extra: Partial<ThingDef> = {}): ThingDef => ({
  name,
  body: { radius: 0.3, height, mass: 20, solid: false, anchored: true },
  material,
  sprite,
  ...extra,
});

/** What makes a ship look lived in: placed per kind by its plan (content/crafts.ts). */
const DECK_THINGS: Record<ThingId, ThingDef> = {
  shipBell: deck('ship\'s bell', 'shipBell', 0.9, 'metal', { rings: { note: 880, far: 120 } }),
  // Pennants are vanes, like the windsock: they stream downwind.
  pennantRed: deck('pennant', 'pennantRed', 1.8, 'cloth', { vane: true, sounds: 'flaps' }),
  pennantGold: deck('pennant', 'pennantGold', 1.8, 'cloth', { vane: true, sounds: 'flaps' }),
  pennantBlue: deck('pennant', 'pennantBlue', 1.8, 'cloth', { vane: true, sounds: 'flaps' }),
  pennantWhite: deck('pennant', 'pennantWhite', 1.8, 'cloth', { vane: true, sounds: 'flaps' }),
  figurehead: deck('figurehead', 'figurehead', 1),
  skullhead: deck('horned skull', 'skullhead', 1, 'stone'),
  // Rougher rest than a bed ashore.
  hammock: deck('hammock', 'hammock', 0.92, 'cloth', { hangs: 0.2, sleep: { hourly: [{ type: 'sate', need: 'rest', amount: 0.14 }, { type: 'heal', amount: 7 }, { type: 'knit', share: 0.08 }, { type: 'restore', stat: 'stamina', amount: 100 }], text: 'You climb into the hammock and let the ship rock you.', holds: 1, lie: { up: 0.78, along: 0 } } }),
  galleyStove: deck('galley stove', 'galleyStove', 0.8, 'metal', { stance: 'stir', hot: true, smoke: { rise: 2.1, rate: 1.2 }, light: { r: 1, g: 0.6, b: 0.3, radius: 5, flicker: 0.25, flame: true, at: 0.3 } }),
  chartTable: deck('chart table', 'chartTable', 0.95, 'wood', { stance: 'study' }),
  ropeCoil: deck('coil of rope', 'ropeCoil', 0.2, 'cloth', { stance: 'haul' }),
  sandbags: deck('ballast bags', 'sandbags', 1, 'cloth', { stance: 'haul' }),
  cargoNet: deck('netted cargo', 'cargoNet', 0.8, 'cloth', { stance: 'haul' }),
};

/** A ship: its hull is cells of the 3D layer flown as one frame; from afar its picture (`<id>Far`) stands in for them, seen out to 1.5 km. */
const ship = (id: string, name: string, craft: CraftDef, far = 1500, worth = 0): ThingDef => ({
  name,
  body: { radius: 1, height: 1, mass: 5000, solid: false, ghost: true },
  material: 'wood',
  craft,
  sprite: `${id}Far`,
  far,
  ...(worth ? { worth } : {}),
});

const longSweep = (sprite: string): ThingDef => ({
  ...deck('sweep', sprite, 0.6),
  station: { channel: 'oars', axis: 'forward', rate: 1, decay: 1.5, seat: [0.9, 0], text: 'Take the sweep', toil: 16, strokes: 8 },
  stance: 'haul',
});

/** What works a boat: oars, tiller, bucket, cleat, mending chest, and the lines over her side and up her mast. */
const BOAT_THINGS: Record<ThingId, ThingDef> = {
  rowboat: ship('rowboat', 'rowboat', ROWBOAT, 400, 60),
  smack: ship('smack', 'fishing smack', SMACK, 1200, 240),
  longship: ship('longship', 'longship', LONGSHIP, 1500, 600),
  seaCog: ship('seaCog', 'trading cog', SEA_COG, 1500, 1200),
  oars: {
    ...deck('oars', 'oars', 0.6),
    // Pulling is hard work: a strong back rows long, a tired one drifts. A/D pull harder on one side.
    station: { channel: 'oars', axis: 'forward', rate: 1.6, decay: 2, seat: [0.55, 0, 0.5], held: true, text: 'Take the oars', toil: 20, works: [{ channel: 'helm', axis: 'strafe', rate: 2, decay: 2.5 }], strokes: 8 },
    stance: 'row',
    rests: 'sit',
  },
  /** A ship too high-sided for oars creeps in and out of harbour by two long sweeps, one over each rail, each worked standing. */
  sweepPort: longSweep('sweepPort'),
  sweepStar: longSweep('sweepStar'),
  tiller: {
    ...deck('tiller', 'tiller', 1),
    // At the tiller she is in hand: A/D steer, W lets out canvas, S takes it in.
    station: { channel: 'helm', axis: 'strafe', rate: 1.4, decay: 1.6, seat: [-0.5, 0.55], held: true, text: 'Take the tiller', gauge: 9, works: [{ channel: 'sail', axis: 'forward', rate: 0.35, low: 0 }] },
    stance: 'helm',
  },
  /** The line a square sail is let out and taken in by. */
  sheets: {
    ...deck('sail line', 'sheets', 1.1),
    station: { channel: 'sail', axis: 'forward', rate: 0.6, low: 0, decay: 0, seat: [0.8, 0], text: 'Work the sail (forward lets it out)' },
    stance: 'haul',
  },
  bailer: {
    ...deck('bailing bucket', 'bailer', 0.45),
    station: { channel: 'bail', axis: 'forward', rate: 2, decay: 3, low: 0, seat: [-0.5, 0], text: 'Bail her out', toil: 18 },
    stance: 'haul',
  },
  anchorCleat: { ...deck('anchor cleat', 'anchorCleat', 0.35), station: { channel: 'anchor', text: 'Drop or weigh the anchor', lets: 'boatAnchor' } },
  /** A net on its drum: let out over the stern it is towed, and wound in it empties into the hold. */
  netDrum: { ...deck('net drum', 'netDrum', 0.7), station: { channel: 'net', text: 'Let out or haul in the net', lets: 'seineNet' }, stance: 'crank' },
  seineNet: { name: 'net', body: { radius: 0.5, height: 0.4, mass: 12, solid: false }, material: 'cloth', chain: 16, nets: true, links: { art: 'ropeTwist', every: 0.12 }, sprite: 'seineNet' },
  /** Thrown at another craft it bites, and the line draws the two together. Lifted out and thrown clear, it lets go. */
  grapnel: { name: 'grapnel', body: { radius: 0.2, height: 0.4, mass: 4, solid: false, sinks: true }, material: 'metal', carry: true, chain: 14, hooks: true, links: { art: 'ropeTwist', every: 0.12 }, sprite: 'grapnel' },
  mendChest: {
    ...deck('mending chest', 'mendChest', 0.5),
    station: { channel: 'mend', text: 'Mend her', mends: ['patchHull', 'patchSail'] },
  },
  boatAnchor: {
    name: 'anchor',
    body: { radius: 0.3, height: 0.6, mass: 14, solid: false, sinks: true },
    material: 'metal',
    carry: true,
    chain: 26,
    sprite: 'boatAnchor',
  },
  /** Boats tie up here (sim/craft/mooring.ts): a rope runs from it to whichever lies at it. */
  mooringPost: { name: 'mooring post', body: { radius: 0.2, height: 0.7, mass: 90, solid: false, anchored: true }, material: 'wood', moors: { reach: 7 }, links: { art: 'ropeTwist', every: 0.12 }, sprite: 'mooringPost' },
  /** Down a pier's side into the water: the way back up for whoever fell in, or lies below in a boat. */
  pierLadder: { name: 'pier ladder', body: { radius: 0.3, height: 0.3, mass: 40, solid: false, anchored: true }, material: 'wood', chain: 6, links: { art: 'ladderRung', every: 0.3 }, sprite: null },
  /** Hung over a boat's side into the water: how a swimmer gets back aboard. */
  boatLadder: { name: 'boarding ladder', body: { radius: 0.3, height: 0.3, mass: 6, solid: false, anchored: true }, material: 'wood', chain: 6, links: { art: 'ladderRung', every: 0.3 }, sprite: null },
  /** Ropes from a ship's side up to her masthead, stepped to climb: from up there you see far. */
  shroud: { name: 'shrouds', body: { radius: 0.3, height: 0.3, mass: 6, solid: false, anchored: true }, material: 'cloth', chain: 14, links: { art: 'ladderRung', every: 0.45 }, sprite: null },
};

export const SHIP_THINGS: Record<ThingId, ThingDef> = {
  /** A rune-driven airship: its hull is cells of the 3D layer flown as one frame (content/crafts.ts). A horn calls it. */
  airship: ship('airship', 'airship', AIRSHIP),
  /** A trader's cog, a raider's sloop and an adventuring company's skiff: other folk's ships, flown by their crews. */
  skyCog: ship('skyCog', 'trader\'s cog', SKY_COG),
  skySloop: ship('skySloop', 'raider sloop', SKY_SLOOP),
  skySkiff: ship('skySkiff', 'skiff', SKY_SKIFF),
  shipWheel: {
    name: 'ship\'s wheel',
    body: { radius: 0.45, height: 1.4, mass: 120, solid: false, anchored: true },
    material: 'wood',
    // At the wheel the whole ship is in hand: A/D steer, W/S set the throttle (it holds), Space/Shift climb and sink.
    station: {
      channel: 'helm', axis: 'strafe', rate: 1.2, decay: 1.4, seat: [-0.9, 0], text: 'Take the wheel', gauge: 9,
      works: [{ channel: 'throttle', axis: 'forward', rate: 0.5 }, { channel: 'lift', axis: 'rise', rate: 1, decay: 1.4 }],
    },
    stance: 'helm',
    sprite: 'shipWheel',
  },
  throttleLever: {
    name: 'throttle',
    body: { radius: 0.35, height: 1.2, mass: 60, solid: false, anchored: true },
    material: 'wood',
    station: { channel: 'throttle', axis: 'forward', rate: 0.8, decay: 0.6, seat: [0.9, 0], text: 'Work the throttle', gauge: 9 },
    stance: 'lever',
    sprite: 'throttleLever',
  },
  altitudeLever: {
    name: 'altitude lever',
    body: { radius: 0.35, height: 1.2, mass: 60, solid: false, anchored: true },
    material: 'wood',
    station: { channel: 'lift', axis: 'forward', rate: 1, decay: 1.4, seat: [0.9, 0], text: 'Work the altitude lever', gauge: 9 },
    stance: 'lever',
    sprite: 'altitudeLever',
  },
  anchorWinch: {
    name: 'anchor winch',
    body: { radius: 0.35, height: 1.2, mass: 60, solid: false, anchored: true },
    material: 'wood',
    station: { channel: 'weigh', axis: 'forward', rate: 1, decay: 2, seat: [0.9, 0], text: 'Work the anchor winch (forward hauls it in)', gauge: 9 },
    stance: 'crank',
    sprite: 'anchorWinch',
  },
  fuelTank: {
    name: 'aether tank',
    body: { radius: 0.45, height: 1.3, mass: 200, solid: false, anchored: true },
    material: 'metal',
    station: { channel: 'fuel', text: 'Feed it an aether crystal', feed: { item: 'aetherCrystal', amount: 900, max: 1800 }, gauge: 9 },
    light: { r: 0.4, g: 0.9, b: 0.85, radius: 4, flicker: 0.05, flame: false, at: 0.9 },
    stance: 'tend',
    sprite: 'fuelTank',
  },
  shipHold: {
    name: 'ship\'s hold',
    body: { radius: 0.5, height: 0.8, mass: 150, solid: false, anchored: true },
    material: 'wood',
    store: { slots: 24 },
    stance: 'haul',
    sprite: 'chest',
  },
  shipLamp: {
    name: 'ship\'s lantern',
    body: { radius: 0.15, height: 0.5, mass: 3, solid: false, anchored: true },
    material: 'metal',
    light: { r: 1, g: 0.72, b: 0.38, radius: 8, flicker: 0.04, flame: false, at: 0.25 },
    turns: { to: 'shipLampShut', text: 'Shutter the lantern' },
    sprite: 'shipLamp',
    hangs: 0.4,
  },
  shipLampShut: {
    name: 'shuttered lantern',
    body: { radius: 0.15, height: 0.5, mass: 3, solid: false, anchored: true },
    material: 'metal',
    turns: { to: 'shipLamp', text: 'Open the lantern' },
    sprite: 'shipLampShut',
    hangs: 0.4,
  },
  /** The light at a pier's end: boats come home by it, and it is seen from far out (sim/world/farPlaces.ts). */
  pierLamp: {
    name: 'pier light',
    body: { radius: 0.2, height: 3.4, mass: 120, solid: false, anchored: true },
    material: 'wood',
    light: { r: 1, g: 0.78, b: 0.42, radius: 13, flicker: 0.05, flame: false, at: 3 },
    sprite: 'pierLamp',
  },
  windsock: {
    name: 'windsock',
    body: { radius: 0.2, height: 2.4, mass: 4, solid: false, anchored: true },
    material: 'cloth',
    vane: true,
    sounds: 'flaps',
    sprite: 'windsock',
  },
  shipAnchor: {
    name: 'anchor',
    body: { radius: 0.4, height: 0.9, mass: 55, solid: false, sinks: true },
    material: 'metal',
    // Carry it (G) and throw it over the side: lying on the ground it holds the ship; its chain can be climbed. A horn call hauls it back aboard.
    carry: true,
    chain: 40,
    sprite: 'shipAnchor',
  },
  /** A rope ladder over the side, made fast to the deck: climbed like any hanging chain, its rungs drawn along it. */
  ropeLadder: {
    name: 'rope ladder',
    body: { radius: 0.3, height: 0.3, mass: 8, solid: false, anchored: true },
    material: 'wood',
    chain: 8,
    links: { art: 'ladderRung', every: 0.3 },
    sprite: null,
  },
  /** Turns as the ship flies, faster the faster it goes, and leaves a trail of aether behind. */
  shipPropeller: {
    name: 'propeller',
    body: { radius: 0.4, height: 6, mass: 90, solid: false, anchored: true },
    material: 'wood',
    spin: { frames: 6, turn: 3 },
    smoke: { rise: 3, rate: 60, fx: 'propWake', pace: 6, spread: 2.2, seen: 1500 },
    sprite: 'shipPropeller',
  },
  launchPlank: {
    name: 'plank',
    body: { radius: 1.6, height: 0.1, mass: 80, solid: false, anchored: true },
    material: 'wood',
    // Jump from it to be flung out along it and up (open a glider to sail down).
    onJump: [{ type: 'push', force: 10, lift: 9 }],
    sprite: null,
  },
  ...DECK_THINGS,
  ...BOAT_THINGS,
};
