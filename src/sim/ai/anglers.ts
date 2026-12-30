// Folk fishing: a cast over the water, a bite struck as quick as they are, the fish hauled when it rests and given line when it runs
import type { Entity, ItemId, SimContext } from '../../types';
import { countItem } from '../../types';
import { itemDef } from '../../content';
import { takeInHand } from './chores';
import { type Senses, go } from './senses';

/** The rod someone carries or holds, if any. */
export function rodOn(ctx: SimContext, e: Entity): ItemId | undefined {
  const a = e.actor;
  return a ? [...(a.weapon ? [a.weapon] : []), ...a.inventory.map((s) => s.id)].find((id) => itemDef(ctx.content, id)?.rod) : undefined;
}

/** One stand at the water facing `c`: false once done (a load on them, or the rod gone). */
export function fishFrom(s: Senses, c: { x: number; y: number }, load = 4): boolean {
  const { me, ctx } = s;
  const a = me.actor;
  const own = rodOn(ctx, me);
  const float = a.line?.float !== undefined ? ctx.state.entities.get(a.line.float)?.cast : undefined;
  const caught = Object.keys(ctx.content.fish).reduce((n, id) => n + countItem(a.inventory, id), 0);
  if (!own || (caught >= load && !float)) return false;
  takeInHand(ctx, me, own);
  me.angle = Math.atan2(c.y - me.pos.y, c.x - me.pos.x);
  const f = float?.fish;
  // A pull lasts to their next thought or so, and none is ever left hanging if something calls them away.
  const { tick } = ctx.state;
  if (!float) {
    if (!a.line?.was) a.pullTill = tick + 8 + ctx.rng.int(12);
  } else if (f && !f.on) {
    if (!a.line?.was && ctx.rng.chance(0.5)) a.pullTill = tick + 2;
  } else if (f ? !f.run || (float.strain < 0.35 && f.tired > 0.3) : !float.wet) a.pullTill = tick + 14;
  else a.pullTill = tick;
  return go(s, 'idle', null);
}
