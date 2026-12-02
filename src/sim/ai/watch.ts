// Keepers tend their doors (tile `watch`: a city gate and its guards): shut them at nightfall, open them by day.
import type { Creature, SimContext } from '../../types';
import { KEEPERS, isNight, keptDoorNear } from '../../content';

/**
 * A keeper (a role some door tile names as its `watch`) standing within a few metres of one of its doors uses it the
 * way anyone does: shuts it at night (unless they agreed to let someone through) and opens it by day. Nobody near, it
 * stays as it was: a gate whose guards are dead stays open all night.
 */
export function tendDoors(ctx: SimContext, e: Creature): void {
  const n = e.npc;
  if (!n || !KEEPERS.has(n.role)) return;
  const night = isNight(ctx.content.rules.day, ctx.state.weather.time);
  if (night && (n.letThrough ?? 0) > ctx.state.tick) return;
  // Still on the way to their post (perhaps through this very door): they see to it once there.
  if ((e.ai?.path?.length ?? 0) > 0) return;
  const spot = keptDoorNear(ctx.matter, e.pos.x, e.pos.y, Math.floor(e.z), 4, n.role, night);
  if (spot) ctx.state.queues.use.push({ player: e.id, tileX: spot[0], tileY: spot[1], z: spot[2], entity: null });
}
