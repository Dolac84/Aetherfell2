// Thing definitions for the airship and its deck fixtures: hull controls, hold, lamp, anchor, ladder and propeller.
import type { ThingDef, ThingId } from '../types';
import { AIRSHIP } from './crafts';


/** The ship's own things (things.ts spreads these in): a rune-driven airship and everything worked on its deck. */
export const SHIP_THINGS: Record<ThingId, ThingDef> = {
  /** A rune-driven airship: its hull is cells of the 3D layer flown as one frame (content/crafts.ts). A horn calls it. */
  airship: {
    name: 'airship',
    body: { radius: 1, height: 1, mass: 5000, solid: false, ghost: true },
    material: 'wood',
    craft: AIRSHIP,
    sprite: 'airshipFar',
    far: 1500,
  },
  shipWheel: {
    name: 'ship\'s wheel',
    body: { radius: 0.45, height: 1.4, mass: 120, solid: false, anchored: true },
    material: 'wood',
    station: { channel: 'helm', axis: 'strafe', rate: 1.2, decay: 1.4, seat: [-0.9, 0], text: 'Take the wheel', gauge: 9 },
    sprite: 'shipWheel',
  },
  throttleLever: {
    name: 'throttle',
    body: { radius: 0.35, height: 1.2, mass: 60, solid: false, anchored: true },
    material: 'wood',
    station: { channel: 'throttle', axis: 'forward', rate: 0.8, decay: 0.6, seat: [0.9, 0], text: 'Work the throttle', gauge: 9 },
    sprite: 'throttleLever',
  },
  altitudeLever: {
    name: 'altitude lever',
    body: { radius: 0.35, height: 1.2, mass: 60, solid: false, anchored: true },
    material: 'wood',
    station: { channel: 'lift', axis: 'forward', rate: 1, decay: 1.4, seat: [0.9, 0], text: 'Work the altitude lever', gauge: 9 },
    sprite: 'altitudeLever',
  },
  anchorWinch: {
    name: 'anchor winch',
    body: { radius: 0.35, height: 1.2, mass: 60, solid: false, anchored: true },
    material: 'wood',
    station: { channel: 'weigh', axis: 'forward', rate: 1, decay: 2, seat: [0.9, 0], text: 'Work the anchor winch (forward hauls it in)', gauge: 9 },
    sprite: 'anchorWinch',
  },
  fuelTank: {
    name: 'aether tank',
    body: { radius: 0.45, height: 1.3, mass: 200, solid: false, anchored: true },
    material: 'metal',
    station: { channel: 'fuel', text: 'Feed it a rune shard', feed: { item: 'runeShard', amount: 300, max: 1500 }, gauge: 9 },
    light: { r: 0.4, g: 0.9, b: 0.85, radius: 4, flicker: 0.05, flame: false, at: 0.9 },
    sprite: 'fuelTank',
  },
  shipHold: {
    name: 'ship\'s hold',
    body: { radius: 0.5, height: 0.8, mass: 150, solid: false, anchored: true },
    material: 'wood',
    store: { slots: 24 },
    sprite: 'chest',
  },
  shipLamp: {
    name: 'ship\'s lantern',
    body: { radius: 0.15, height: 0.5, mass: 3, solid: false, anchored: true },
    material: 'metal',
    light: { r: 1, g: 0.72, b: 0.38, radius: 8, flicker: 0.04, flame: false, at: 0.25 },
    sprite: 'shipLamp',
  },
  windsock: {
    name: 'windsock',
    body: { radius: 0.2, height: 2.4, mass: 4, solid: false, anchored: true },
    material: 'cloth',
    vane: true,
    sprite: 'windsock',
  },
  shipAnchor: {
    name: 'anchor',
    body: { radius: 0.4, height: 0.9, mass: 55, solid: false },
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
};
