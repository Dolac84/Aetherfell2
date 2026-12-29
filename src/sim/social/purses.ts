// Words with whoever has just had your purse and been run down (sim/ai/filching.ts): the silver back, or let them have it and be done with thieving
import type { DialogueOption, Entity, SimContext } from '../../types';
import { TICK_RATE, addItem, bagOf, countItem, removeItem } from '../../types';
import { fillText, sway, wardOf } from '../../content';
import { act } from '../acting';
import { well } from './goodDeeds';

/** The silver of `pl`'s they still have on them. */
export function caughtWith(npc: Entity, pl: Entity): number {
  const s = npc.ai?.filch?.who === pl.id && npc.ai.filch.got ? npc.ai.swag?.[0] : undefined;
  return s ? Math.min(s.count, countItem(bagOf(npc), s.id)) : 0;
}

export function purseOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const n = caughtWith(npc, pl);
  const T = ctx.content.talk.filch;
  return n ? [{ label: fillText(T.take, { n }), action: 'filched', arg: 'take' }, { label: fillText(T.keep, { n }), action: 'filched', arg: 'keep' }] : [];
}

/** Handed back, or left with them: forgiven, they never lift a purse again and do not forget who it was. */
export function settlePurse(ctx: SimContext, npc: Entity, pl: Entity, keep: boolean): string {
  const n = caughtWith(npc, pl);
  const { ai } = npc;
  const T = ctx.content.talk.filch;
  if (!n || !ai) return '';
  const coin = ctx.content.rules.currency;
  delete ai.swag;
  ai.filch = { who: pl.id, at: ctx.state.tick, rest: ctx.state.tick + 1200 * TICK_RATE };
  if (keep) {
    delete ai.likes?.filch;
    sway(ctx.state.factions, ctx.content.rules.people.remember, npc, pl, 0.5 * (wardOf(ctx.content, npc)?.thanks ?? 1));
    well(ctx, pl, 'gave', npc.pos, 1, npc);
    return T.kept;
  }
  removeItem(bagOf(npc), coin, n);
  addItem(bagOf(pl), coin, n);
  act(ctx.state, npc, 'offer', 1.2);
  ctx.emit({ type: 'dealt', a: npc.id, b: pl.id, coin: true, x: pl.pos.x, y: pl.pos.y, z: pl.z });
  return T.took;
}
