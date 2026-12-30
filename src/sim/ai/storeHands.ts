// Hands on things while at work: into a store (seen, and its lid heard), and a tool of a kind out of the bag
import type { Entity, SimContext } from '../../types';
import { itemDef } from '../../content';
import { act } from '../acting';
import { takeInHand } from './chores';
import type { Senses } from './senses';

/** Turned to a store, its lid up and an arm in it. */
export function openStore(s: Senses, st: Entity): void {
  const { me, ctx } = s;
  me.angle = Math.atan2(st.pos.y - me.pos.y, st.pos.x - me.pos.x);
  if (st.item) return act(ctx.state, me, 'reach', 0.8);
  act(ctx.state, me, 'reach', 1.4);
  ctx.emit({ type: 'containerOpened', entity: st.id, x: st.pos.x, y: st.pos.y });
}

/** A tool of this kind in the hands, if they have one. */
export function takeTool(ctx: SimContext, e: Entity, tool: string): boolean {
  const held = e.actor?.weapon ? itemDef(ctx.content, e.actor.weapon) : undefined;
  if (held?.tool === tool) return true;
  const own = e.actor?.inventory.find((st) => itemDef(ctx.content, st.id)?.tool === tool);
  if (own) takeInHand(ctx, e, own.id);
  return !!own;
}
