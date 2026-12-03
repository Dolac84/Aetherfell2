// Keepers tend their doors (tile `watch`: a city gate and its guards): shut them at nightfall, open them by day; one acts at a time.
import type { Creature, SimContext } from '../../types';
import { KEEPERS, isNight, keptDoorNear } from '../../content';

/** How far (m) from a kept door another keeper's hold on it, or their use of it, counts as the same door. */
const HOLD_REACH = 10;

/**
 * A keeper (a role some door tile names as its `watch`) standing within a few metres of one of its doors uses it the
 * way anyone does: shuts it at night (unless they agreed to let someone through) and opens it by day. Nobody near, it
 * stays as it was: a gate whose guards are dead stays open all night. Keepers never undo one another.
 */
export function tendDoors(ctx: SimContext, e: Creature): void {
  const n = e.npc;
  if (!n || !KEEPERS.has(n.role)) return;
  const night = isNight(ctx.content.rules.day, ctx.state.weather.time);
  if (night && (n.letThrough ?? 0) > ctx.state.tick) return;
  // Still on the way to their post (perhaps through this very door): they see to it once there.
  if ((e.ai?.path?.length ?? 0) > 0) return;
  const spot = keptDoorNear(ctx.matter, e.pos.x, e.pos.y, Math.floor(e.z), 4, n.role, night);
  if (!spot) return;
  // The gate is one door: if another keeper already sees to it this tick, or holds it up (agreed to let someone through,
  // or is walking through it), the rest leave it alone rather than undo them.
  const near = (x: number, y: number): boolean => Math.abs(x - spot[0]) + Math.abs(y - spot[1]) <= HOLD_REACH;
  if (ctx.state.queues.use.some((u) => u.entity === null && near(u.tileX, u.tileY))) return;
  const tick = ctx.state.tick;
  if (night && ctx.query.near(spot[0] + 0.5, spot[1] + 0.5, HOLD_REACH).some((o) => o !== e && o.npc?.role === n.role && (o.npc.letThrough ?? 0) > tick)) return;
  ctx.state.queues.use.push({ player: e.id, tileX: spot[0], tileY: spot[1], z: spot[2], entity: null });
}
