// Who pulls a cart: whether someone has hold of it now, which horse of yours it would go behind, and the cart at your call
import type { Content, Entity, SimState } from '../types';
import { thingDef } from '../content';

const pullerOf = (state: SimState, cart: Entity): Entity | undefined => {
  const by = cart.towedBy === undefined ? undefined : state.entities.get(cart.towedBy);
  return by && !by.dead && by.actor?.towing === cart.id ? by : undefined;
};

/** Whoever died, left the game or went to another realm let go of it, whatever the cart still says. */
export const isTowed = (state: SimState, cart: Entity): boolean => !!pullerOf(state, cart);

/** A beast broken to the saddle that goes with this one. */
const ownBeast = (c: Content, e: Entity, o: Entity): boolean => !o.dead && o.faction === e.faction && !!thingDef(c, o.def).saddle;

/** Who has hold of the cart, if it is this one or a beast of theirs (they may let it go). */
export function looses(state: SimState, c: Content, e: Entity, cart: Entity): Entity | undefined {
  const by = pullerOf(state, cart);
  return by && (by === e || ownBeast(c, e, by)) ? by : undefined;
}

/** The beast of theirs it goes behind: the one they ride, else a free one standing by it. */
export function beastFor(c: Content, near: readonly Entity[], e: Entity, cart: Entity): Entity | undefined {
  if (e.seat !== undefined) return near.find((o) => o.id === e.seat && ownBeast(c, e, o));
  return near.find((o) => ownBeast(c, e, o) && o.rider === undefined && o.actor?.towing == null && Math.hypot(o.pos.x - cart.pos.x, o.pos.y - cart.pos.y) < 4);
}

/** The cart at this person's call: the one they pull, or behind the beast they ride or stand by. */
export function pulledBy(state: SimState, c: Content, e: Entity): Entity | undefined {
  const own = state.entities.get(e.actor?.towing ?? -1);
  if (own) return own.dead ? undefined : own;
  for (const o of state.entities.values()) {
    if (o.towedBy === undefined || o.dead || Math.abs(o.pos.x - e.pos.x) > 5 || Math.abs(o.pos.y - e.pos.y) > 5) continue;
    if (looses(state, c, e, o)) return o;
  }
  return undefined;
}
