// How a fight stands, as anyone in it would judge: the life left on each side (less what bleeding will still take) and who holds a weapon
import type { Entity, SimContext } from '../types';
import { thingDef } from '../content';

/** Health that wounds, fire and poison already on a body will take from it if nothing is done. */
export function draining(ctx: SimContext, e: Entity): number {
  let n = 0;
  for (const [id, left] of Object.entries(e.status)) {
    for (const ev of ctx.content.statuses[id]?.every ?? []) {
      if (ev.at !== 'self') continue;
      for (const f of ev.effects) if (f.type === 'damage') n += f.amount * Math.floor(left / ev.ticks);
    }
  }
  return n;
}

const might = (ctx: SimContext, e: Entity): number => Math.max(0, e.hp - draining(ctx, e)) * (thingDef(ctx.content, e.def).wears && !e.actor?.weapon ? 0.5 : 1);

/** 0 (lost) .. 1 (won) for `me` against `foe`, counting whoever of either side still stands within `near` m. */
export function odds(ctx: SimContext, me: Entity, foe: Entity, near = 14): number {
  let ours = might(ctx, me);
  let theirs = might(ctx, foe);
  for (const o of ctx.query.near(me.pos.x, me.pos.y, near)) {
    if (o === me || o === foe || o.dead || !o.actor || o.ai?.yielded || o.ai?.bound || o.ai?.mode === 'flee' || (o.player?.downed ?? 0) > 0) continue;
    if (o.faction === me.faction) ours += might(ctx, o);
    else if (o.faction === foe.faction) theirs += might(ctx, o);
  }
  return ours + theirs > 0 ? ours / (ours + theirs) : 0.5;
}
