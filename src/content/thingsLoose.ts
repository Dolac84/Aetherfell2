// Things lying about: a dropped item, and the bag a fallen player leaves where they fell (merged into THINGS)
import type { ThingDef, ThingId } from '../types';

export const LOOSE_THINGS: Record<ThingId, ThingDef> = {
  looseItem: {
    name: 'item',
    body: { radius: 0.18, height: 0.25, mass: 0.5, solid: false },
    material: 'glass',
    carry: true,
    despawn: 260,
    sprite: 'item',
  },
  /** A rope let down over an edge (item `rope`): its foot is the rope itself, picked up to take it back; no `despawn`, it hangs till then. */
  hungRope: {
    name: 'rope',
    body: { radius: 0.18, height: 0.25, mass: 2.5, solid: false },
    material: 'cloth',
    links: { art: 'ropeTwist', every: 0.12 },
    sprite: 'item',
  },
  // No `despawn`: it waits however far away its owner wakes.
  fallenBag: {
    name: 'fallen bag',
    body: { radius: 0.3, height: 0.45, mass: 8, solid: false },
    material: 'cloth',
    store: { slots: 999, spent: true },
    sprite: 'sack',
  },
};
