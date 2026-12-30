// Ways into other realms: used (a stair mouth) or walked past (a passage's way, mid-hallway); the whole party goes together,
// or, where a party may part (co-op), whoever is near the way.
import type { Entity, SimContext, ThingDef } from '../../types';
import { thingDef } from '../../content';

/**
 * A traveller crossing a walk-in way's line this tick the way it faces (within its reach to either side) takes it. A line,
 * not a ring: the way at the other end faces back, so whoever turns back crosses it again, and a friend walking on behind
 * (or someone stepping back after the party was not all near) crosses nothing: the realm always matches the side they stand on.
 */
export function walkWays(ctx: SimContext): void {
  const { state } = ctx;
  if (state.queues.travel.length > 0 && !ctx.parting) return;
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    if (!p?.player || (p.player.downed ?? 0) > 0 || going(ctx, id)) continue;
    for (const e of ctx.query.near(p.pos.x, p.pos.y, 2)) {
      const way = thingDef(ctx.content, e.def).portal;
      const r = way?.walk;
      if (!way || !r || Math.abs(p.z - e.z) > 1.5) continue;
      const ax = Math.cos(e.angle);
      const ay = Math.sin(e.angle);
      const now = (p.pos.x - e.pos.x) * ax + (p.pos.y - e.pos.y) * ay;
      const was = (p.prev.x - e.pos.x) * ax + (p.prev.y - e.pos.y) * ay;
      const side = Math.abs((p.pos.y - e.pos.y) * ax - (p.pos.x - e.pos.x) * ay);
      if (side <= r && was < 0 && now >= 0) usePortal(ctx, p, e, way);
    }
  }
}

/**
 * A way into another realm. The whole party goes together or not at all: everyone must stand within the
 * realm's `gather` distance of it (so nobody is left behind in a place that is then set aside).
 */
export function usePortal(ctx: SimContext, user: Entity, portal: Entity, way: NonNullable<ThingDef['portal']>): void {
  const { state, content } = ctx;
  if (ctx.parting) {
    // Whoever is near goes along; the others stay where they are and play on.
    if (going(ctx, user.id)) return;
    state.queues.travel.push({ to: way.to, x: portal.pos.x, y: portal.pos.y, by: user.id, ...(portal.passage ? { passage: portal.passage } : {}) });
    ctx.emit({ type: 'notice', player: user.id, text: way.text });
    return;
  }
  if (state.queues.travel.length > 0) return;
  const gather = content.realms[state.realm]?.gather ?? 8;
  const away: string[] = [];
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    if (!p?.player) continue;
    if (Math.hypot(p.pos.x - portal.pos.x, p.pos.y - portal.pos.y) > gather) away.push(p.player.name);
  }
  if (away.length > 0) {
    ctx.emit({ type: 'notice', player: user.id, text: `Wait for ${away.join(' and ')} — the whole party must be near to go together.` });
    return;
  }
  state.queues.travel.push({ to: way.to, x: portal.pos.x, y: portal.pos.y, by: user.id, ...(portal.passage ? { passage: portal.passage } : {}) });
  ctx.emit({ type: 'notice', player: user.id, text: way.text });
}

/** Already on a way this tick: they took one, or stand near one another traveller took (so they go with them). */
function going(ctx: SimContext, id: number): boolean {
  const e = ctx.state.entities.get(id);
  const gather = ctx.content.realms[ctx.state.realm]?.gather ?? 8;
  return ctx.state.queues.travel.some((t) => t.by === id || (!!e && Math.hypot(e.pos.x - t.x, e.pos.y - t.y) <= gather));
}
