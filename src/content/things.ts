// Thing definitions: every entity archetype (creatures from creatures.ts, plus props, fixtures, items, missiles)
import type { ThingDef, ThingId } from '../types';
import { CREATURES } from './creatures';
import { UNDER_THINGS } from './thingsUnder';
import { SHIP_THINGS } from './thingsShip';

/**
 * Entity archetypes built from traits. Systems act on the traits, never on the id, so a new
 * creature or prop is a new entry here or in creatures.ts (plus a sprite name the renderer knows).
 */
export const THINGS: Record<ThingId, ThingDef> = {
  ...CREATURES,
  barrel: {
    name: 'barrel',
    body: { radius: 0.35, height: 1, mass: 40, solid: true },
    material: 'wood',
    health: { hp: 18, armor: 0 },
    carry: true,
    sprite: 'barrel',
  },
  oilBarrel: {
    name: 'oil barrel',
    body: { radius: 0.35, height: 1, mass: 45, solid: true },
    material: 'wood',
    health: { hp: 18, armor: 0 },
    carry: true,
    onDestroy: { radius: 1.8, effects: [{ type: 'coat', liquid: 'oil', amount: 6 }] },
    sprite: 'oilBarrel',
  },
  crate: {
    name: 'crate',
    body: { radius: 0.4, height: 0.8, mass: 30, solid: true },
    material: 'wood',
    health: { hp: 24, armor: 0 },
    carry: true,
    onDestroy: { loot: 'crate' },
    sprite: 'crate',
  },
  chest: {
    name: 'chest',
    body: { radius: 0.45, height: 0.7, mass: 80, solid: true },
    material: 'wood',
    health: { hp: 60, armor: 2 },
    container: { loot: 'chest' },
    sprite: 'chest',
  },
  bed: {
    name: 'bed',
    body: { radius: 0.5, height: 0.5, mass: 200, solid: true, anchored: true },
    material: 'wood',
    use: { effects: [{ type: 'heal', amount: 25 }, { type: 'restore', stat: 'stamina', amount: 100 }], text: 'You lie down for a while and feel better for it.', cooldown: 400 },
    sprite: 'bed',
  },
  table: {
    name: 'table',
    body: { radius: 0.5, height: 0.75, mass: 150, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 40, armor: 0 },
    sprite: 'table',
  },
  cupboard: {
    name: 'cupboard',
    body: { radius: 0.45, height: 1.1, mass: 120, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 40, armor: 0 },
    container: { loot: 'pantry' },
    sprite: 'cupboard',
  },
  hearth: {
    name: 'hearth',
    body: { radius: 0.5, height: 0.8, mass: 400, solid: true, anchored: true },
    material: 'stone',
    light: { r: 1, g: 0.55, b: 0.2, radius: 8, flicker: 0.3, at: 0.6 },
    smoke: { rise: 0.9, rate: 2.5 },
    // In a house it raises a stone stack up through the roof; its smoke leaves from the top.
    chimney: { tile: 'stoneWall', above: 1.5 },
    sprite: 'hearth',
  },
  ruinChest: {
    name: 'iron-bound chest',
    body: { radius: 0.5, height: 0.8, mass: 120, solid: true },
    material: 'ironWood',
    health: { hp: 120, armor: 4 },
    container: { loot: 'ruinChest', lock: 'ruinKey' },
    sprite: 'ironChest',
  },
  urn: {
    name: 'urn',
    body: { radius: 0.25, height: 0.7, mass: 12, solid: true },
    material: 'clay',
    health: { hp: 5, armor: 0 },
    carry: true,
    onImpact: { minSpeed: 6, radius: 0, effects: [], shatter: true },
    onDestroy: { loot: 'urn' },
    sprite: 'urn',
  },
  keyUrn: {
    name: 'sealed urn',
    body: { radius: 0.25, height: 0.7, mass: 12, solid: true },
    material: 'clay',
    health: { hp: 5, armor: 0 },
    carry: true,
    onImpact: { minSpeed: 6, radius: 0, effects: [], shatter: true },
    onDestroy: { loot: 'keyUrn' },
    sprite: 'urnSealed',
  },
  /** Left at standing stones; often holds a rune stone. */
  offeringUrn: {
    name: 'offering urn',
    body: { radius: 0.25, height: 0.7, mass: 12, solid: true },
    material: 'clay',
    health: { hp: 5, armor: 0 },
    carry: true,
    onImpact: { minSpeed: 6, radius: 0, effects: [], shatter: true },
    onDestroy: { loot: 'stoneCache' },
    sprite: 'urnSealed',
  },
  torch: {
    name: 'torch',
    body: { radius: 0.15, height: 1.6, mass: 2, solid: false, anchored: true },
    material: 'wood',
    health: { hp: 30, armor: 0 },
    carry: true,
    light: { r: 1, g: 0.62, b: 0.28, radius: 9, flicker: 0.25 },
    // A thrown torch lights whatever it lands in.
    onImpact: { minSpeed: 2, radius: 0.7, effects: [{ type: 'heat', amount: 1 }], shatter: false },
    onDestroy: { radius: 0.8, effects: [{ type: 'heat', amount: 1 }] },
    sprite: 'torch',
  },
  /** A torch in a bracket on a wall. Strike it down and you may have a torch to carry. */
  wallTorch: {
    name: 'wall torch',
    body: { radius: 0.12, height: 0.5, mass: 2, solid: false, anchored: true },
    material: 'wood',
    health: { hp: 20, armor: 0 },
    mount: { height: 1.45, flush: 0.065 },
    light: { r: 1, g: 0.62, b: 0.28, radius: 10, flicker: 0.25, at: 0.5 },
    onImpact: { minSpeed: 2, radius: 0.7, effects: [{ type: 'heat', amount: 1 }], shatter: false },
    onDestroy: { loot: 'wallTorch', radius: 0.8, effects: [{ type: 'heat', amount: 1 }] },
    sprite: 'wallTorch',
  },
  campfire: {
    name: 'campfire',
    body: { radius: 0.5, height: 0.5, mass: 300, solid: false, anchored: true },
    material: 'stone',
    light: { r: 1, g: 0.55, b: 0.2, radius: 11, flicker: 0.35 },
    smoke: { rise: 1.2, rate: 3 },
    contact: { minMass: 1, cooldown: 12, reach: 0.55, radius: 0.5, effects: [{ type: 'heat', amount: 1 }, { type: 'damage', amount: 3, kind: 'fire' }] },
    sprite: 'campfire',
  },
  fireTrap: {
    name: 'pressure plate',
    body: { radius: 0.5, height: 0.06, mass: 500, solid: false, anchored: true },
    material: 'stone',
    // Anything heavy stepping on it — a friend, a wolf, a pushed barrel — makes the floor breathe fire.
    contact: { minMass: 15, cooldown: 60, reach: 0.6, radius: 2.4, effects: [{ type: 'heat', amount: 1 }, { type: 'damage', amount: 9, kind: 'fire' }] },
    sprite: 'plate',
  },
  /** A way down: a stair mouth in the ground. The whole party goes together, if all are near. */
  descent: {
    name: 'stair down',
    body: { radius: 0.7, height: 0.2, mass: 900, solid: false, anchored: true },
    material: 'stone',
    portal: { to: 'underworld', text: 'You go down the worn steps into the dark…' },
    light: { r: 0.3, g: 0.2, b: 0.5, radius: 4, flicker: 0.1 },
    sprite: 'stairDown',
  },
  /** The way back up, where you came down. */
  ascent: {
    name: 'stair up',
    body: { radius: 0.7, height: 0.2, mass: 900, solid: false, anchored: true },
    material: 'stone',
    portal: { to: 'overworld', text: 'You climb the steps up into the light…' },
    light: { r: 0.55, g: 0.55, b: 0.7, radius: 9, flicker: 0.05 },
    sprite: 'stairUp',
  },
  ...SHIP_THINGS,
  looseItem: {
    name: 'item',
    body: { radius: 0.18, height: 0.25, mass: 0.5, solid: false },
    material: 'glass',
    carry: true,
    despawn: 260,
    sprite: 'item',
  },
  bolt: {
    name: 'rune bolt',
    body: { radius: 0.2, height: 0.3, mass: 0.2, solid: false, ghost: true },
    material: 'aether',
    sprite: null,
  },
  spark: {
    name: 'spark',
    body: { radius: 0.05, height: 0.1, mass: 0.01, solid: false, ghost: true },
    material: 'aether',
    light: { r: 1, g: 0.6, b: 0.2, radius: 2, flicker: 0.6 },
    mote: { wind: 0.9, life: 90, onLand: [{ type: 'heat', amount: 0.5 }] },
    despawn: 140,
    sprite: null,
  },
  ...UNDER_THINGS,
};
