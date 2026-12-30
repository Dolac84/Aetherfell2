// Horses that belong to someone: a mounted band's beasts, each keeping by its own rider, and loose for whoever can sit them once that rider is gone
import type { Content, Entity, Group, MountsDef, SimContext, SimState, ThingId } from '../types';
import { thingDef } from '../content';

/** Whose beast this is, while they live. */
export function keeperOf(state: SimState, m: Entity): Entity | undefined {
  const k = m.ai?.keeper === undefined ? undefined : state.entities.get(m.ai.keeper);
  return k && !k.dead ? k : undefined;
}

/** Whether this band goes on horseback: some of its kind do (always the same ones), as long as there is a beast for each of them. */
export function mounted(c: Content, g: Group): boolean {
  const m = c.groups[g.kind]?.mounts;
  if (!m) return false;
  const has = g.horses ?? (((Math.imul(g.id + 11, 0x9e3779b1) >>> 0) / 2 ** 32) < m.chance ? (g.size ?? 1) : 0);
  return has > 0 && has >= (g.size ?? 1);
}

/** A beast for each of these, set down beside them (`up`: they sit on it already); the ids of the beasts. */
export function giveSteeds(ctx: SimContext, riders: readonly Entity[], def: MountsDef, up: boolean): number[] {
  const ids: number[] = [];
  for (const [i, e] of riders.entries()) {
    if (!e.ai) continue;
    const x = e.pos.x + (up ? 0 : 1.8 * Math.cos(i * 2.4));
    const y = e.pos.y + (up ? 0 : 1.8 * Math.sin(i * 2.4));
    if (ctx.tiles.blocked(x, y) || ctx.tiles.info(x, y).liquid) continue;
    const z = ctx.tiles.ground(x, y);
    const m = ctx.spawn(def.thing, x, y, { z, prevZ: z });
    if (!m.ai) continue;
    m.faction = e.faction;
    m.ai.keeper = e.id;
    e.ai.mount = m.id;
    m.angle = e.angle;
    if (up) {
      e.seat = m.id;
      m.rider = e.id;
    }
    ids.push(m.id);
  }
  return ids;
}

/** Beasts of burden led on foot, `n` of them, each by one of these people: they come along behind, and trust the hands that load them. */
export function leadHerd(ctx: SimContext, people: readonly Entity[], thing: ThingId, n: number): number[] {
  const ids: number[] = [];
  for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
    const by = people[i % Math.max(1, people.length)];
    if (!by) break;
    const [x, y] = [by.pos.x + (1.5 + tries * 0.2) * Math.cos(tries * 2.4), by.pos.y + (1.5 + tries * 0.2) * Math.sin(tries * 2.4)];
    if (ctx.tiles.blocked(x, y) || ctx.tiles.info(x, y).liquid) continue;
    const z = ctx.tiles.ground(x, y);
    const m = ctx.spawn(thing, x, y, { z, prevZ: z, faction: by.faction });
    if (!m.ai) break;
    m.ai.keeper = by.id;
    ids.push(m.id);
    i++;
  }
  return ids;
}

/** Nobody's any more: half wild again, but it has carried a rider before, so it is soon won over. */
export function freeSteed(ctx: SimContext, m: Entity): void {
  if (!m.ai) return;
  delete m.ai.keeper;
  const def = thingDef(ctx.content, m.def);
  m.faction = def.faction ?? 'wild';
  m.broken = (def.saddle?.breaks ?? 0) * ctx.content.rules.riding.feed.last;
}
