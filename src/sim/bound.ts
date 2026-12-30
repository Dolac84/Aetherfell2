// Where someone on a raid or a band's trip is bound now
import type { Creature, SimContext, Vec2 } from '../types';

/** Where a raid or a band's trip takes it now. */
export function boundFor(ctx: SimContext, me: Creature): Vec2 | undefined {
  const raid = me.ai.raid;
  if (!raid) return me.ai.trek;
  if (ctx.state.tick >= raid.until) return raid.off;
  return (raid.prey !== undefined ? ctx.state.entities.get(raid.prey)?.pos : undefined) ?? me.ai.home;
}
