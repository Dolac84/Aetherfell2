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
  /** A painted board hung from a bracket beside a shop's door: what is made and sold inside. */
  shopSign: {
    name: 'shop sign',
    body: { radius: 0.15, height: 2.4, mass: 30, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 25, armor: 0 },
    use: { effects: [], text: 'The paint has worn off the board.', cooldown: 0 },
    sprite: 'shopSign',
  },
};
