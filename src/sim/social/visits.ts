// Visitors who came to trade deal with the folk of the place for real: they offer their goods aloud, barter them for the seller's coin, then buy what they came for
import type { Entity, SimContext } from '../../types';
import { bagOf, countItem, plainest } from '../../types';
import { fillText, itemDef } from '../../content';
import { barter, tradeView } from './trade';
import { shortAt } from '../stores';

const nameOf = (ctx: SimContext, id: string): string => itemDef(ctx.content, id)?.name ?? id;

/** Their name to sell under: the company or band they are with. */
function companyOf(ctx: SimContext, e: Entity): string {
  const G = ctx.state.groups?.list;
  const g = G?.find((o) => (e.ai?.band !== undefined && o.id === e.ai.band) || (e.crew !== undefined && o.live?.[0] === e.crew.craft));
  return g?.name ?? 'road';
}

/**
 * One offer from a visitor standing by the one they deal with (each `rules.groups.deal.every` ticks): a stack of their goods
 * for the seller's coin at the seller's own bid (as much as the seller can pay), else one of what they came to buy at the
 * seller's ask. Both say their lines; nothing left to do, the deal is done. The seller's rack (or bag) gets the goods.
 */
function deal(ctx: SimContext, e: Entity): void {
  const d = e.ai?.deal;
  const s = d ? ctx.state.entities.get(d.with) : undefined;
  const R = ctx.content.rules.groups.deal;
  if (!d || !e.ai) return;
  if (!s || s.dead || !s.npc) {
    delete e.ai.deal;
    return;
  }
  if (Math.hypot(s.pos.x - e.pos.x, s.pos.y - e.pos.y) > R.near || (ctx.state.tick + e.id) % R.every) return;
  const coin = ctx.content.rules.currency;
  const T = ctx.content.talk.trade;
  const pick = (lines: readonly string[]): string => lines[(ctx.state.tick + e.id) % Math.max(1, lines.length)] ?? '';
  const say = (who: Entity, text: string): void => {
    if (text) ctx.emit({ type: 'say', speaker: who.id, text });
  };
  const v = tradeView(ctx, s, e);
  // (Half the till stays for the folk and travellers who come after.)
  const purse = countItem(bagOf(s), coin) + Math.floor(countItem(s.npc.stock, coin) / 2);
  for (const kind of d.sells) {
    const { id, count: have } = plainest(bagOf(e), kind) ?? { id: kind, count: 0 };
    const each = v.bids[id] ?? 0;
    const n = Math.min(have, each > 0 ? Math.floor(purse / each) : 0);
    if (n <= 0) continue;
    const price = Math.floor(each * n);
    say(e, fillText(pick(T.visit.offer), { item: nameOf(ctx, id), n, price, name: companyOf(ctx, e) }));
    say(s, barter(ctx, s, e, [{ id, count: n }], [{ id: coin, count: price }]));
    return;
  }
  for (const id of d.buys) {
    const g = v.goods.find((o) => o.id === id && o.count > 0);
    // Never what the place is short of itself (a hungry town's bread).
    if (!g || g.ask > countItem(bagOf(e), coin) || countItem(bagOf(e), id) >= 4 || shortAt(ctx.state, ctx.content, s, id) > 1) continue;
    say(e, fillText(pick(T.visit.ask), { item: nameOf(ctx, id) }));
    say(s, barter(ctx, s, e, [{ id: coin, count: Math.ceil(g.ask) }], [{ id, count: 1 }]));
    return;
  }
  delete e.ai.deal;
}

/** Every visitor dealing now, a look each tick (cheap: the few who are about and dealing). */
export function visitDeals(ctx: SimContext): void {
  for (const e of ctx.query.lively()) if (e.ai?.deal && !e.dead) deal(ctx, e);
}
