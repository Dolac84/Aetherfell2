// Places far from everyone sleep: their people and things leave the live world (no work per tick or frame) and come back as they were.
/**
 * What belongs to a place (`Entity.site`) and stands further than `rules.sites.keep` from every player is moved, as it
 * is, into `state.asleep` under its place (with whatever it holds); within `rules.sites.fill` of a player it is back,
 * wounds, loot and all. So the live world holds only what is round the party, however far they explore. `asleep` is
 * only an index: saves and realm changes put the sleepers back among the entities, and they fall asleep again here.
 */
import type { Entity, SimContext } from '../../types';

/** How often (ticks) sleepers are looked at. */
const EVERY = 20;

export function sleepFarPlaces(ctx: SimContext, players: readonly Entity[]): void {
  const { state } = ctx;
  if (state.tick % EVERY !== 0 || !players.length) return;
  const { keep, fill } = ctx.content.rules.sites;
  const near = (x: number, y: number, r: number): boolean => players.some((p) => (p.pos.x - x) ** 2 + (p.pos.y - y) ** 2 < r * r);
  // Back: each sleeping place someone is near, the sleepers within reach.
  for (const loc of state.locations) {
    const list = state.asleep.get(loc.id);
    if (!list || !near(loc.pos.x, loc.pos.y, loc.radius + fill)) continue;
    const stay: Entity[] = [];
    for (const e of list) {
      if (!near(e.pos.x, e.pos.y, fill)) {
        stay.push(e);
        continue;
      }
      state.entities.set(e.id, e);
    }
    if (stay.length) state.asleep.set(loc.id, stay);
    else state.asleep.delete(loc.id);
  }
  // Away: what belongs to a place and nobody is near, then whatever those hold.
  const slept = new Map<number, number>();
  for (const e of state.entities.values()) {
    if (e.site === undefined || e.player || e.dead || e.heldBy !== null || near(e.pos.x, e.pos.y, keep)) continue;
    slept.set(e.id, e.site);
  }
  if (!slept.size) return;
  for (const e of state.entities.values()) if (e.heldBy !== null && slept.has(e.heldBy)) slept.set(e.id, slept.get(e.heldBy) as number);
  for (const [id, site] of slept) {
    const e = state.entities.get(id) as Entity;
    state.entities.delete(id);
    let list = state.asleep.get(site);
    if (!list) state.asleep.set(site, (list = []));
    list.push(e);
  }
}

/** Every sleeper back among the entities (before a save or leaving the realm, which keep only the entities). */
export function wakeAll(state: { entities: Map<number, Entity>; asleep: Map<number, Entity[]> }): void {
  for (const list of state.asleep.values()) for (const e of list) state.entities.set(e.id, e);
  state.asleep.clear();
}
