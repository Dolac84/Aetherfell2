// Town furniture as things: signposts at crossings and the signs hung by shop doors (each reads its own `label`).
import type { ThingDef, ThingId } from '../types';

export const TOWN_THINGS: Record<ThingId, ThingDef> = {
  /** Points the way: names the quarter or the places down each street. Wood, so it burns and breaks like any post. */
  signpost: {
    name: 'signpost',
    body: { radius: 0.15, height: 2.3, mass: 40, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 30, armor: 0 },
    use: { effects: [], text: 'The sign is too weathered to read.', cooldown: 0 },
    sprite: 'signpost',
  },
  /** Hung in the open where all can get at it: rung when a raid falls, and at daybreak. */
  alarmBell: {
    name: 'alarm bell',
    body: { radius: 0.3, height: 2.3, mass: 90, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 60, armor: 1 },
    rings: { note: 415, far: 380 },
    sprite: 'alarmBell',
  },
  /** Stands in the open where all can see: the watch ties its prisoners to the rings. */
  holdingPost: {
    name: 'holding post',
    body: { radius: 0.22, height: 1.9, mass: 160, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 70, armor: 1 },
    holds: true,
    sprite: 'holdingPost',
  },
  /** The great bell up in a bell tower: it carries over a whole city. */
  towerBell: {
    name: 'great bell',
    body: { radius: 0.6, height: 2.2, mass: 900, solid: true, anchored: true },
    material: 'metal',
    rings: { note: 185, far: 900 },
    sprite: 'towerBell',
  },
  /** A painted board hung from a bracket beside a shop's door: what is made and sold inside. */
  shopSign: {
    name: 'shop sign',
    body: { radius: 0.15, height: 2.4, mass: 30, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 25, armor: 0 },
    use: { effects: [], text: 'The paint has worn off the board.', cooldown: 0 },
    sounds: 'hangs',
    sprite: 'shopSign',
  },
};
