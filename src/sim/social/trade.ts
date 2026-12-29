// The trade box: what a person asks for their goods and gives for yours (regard, favoured goods, needs), and whether a deal is struck
import type { Entity, ItemId, ItemStack, SimContext, TradeView } from '../../types';
import { addItem, bagOf, countItem, countKind, removeItem, unbound } from '../../types';
import { itemDef, sway, wardOf } from '../../content';
import { regard } from '../stances';
import { asksFor } from '../looks';
import { giveThanks } from '../rescue';
import { dearAt, isFood } from '../stores';
import { tradedBack } from './keepsakes';

/** How they take you, held to -1..1 (feeling + charisma - reserve). */
function warmth(ctx: SimContext, npc: Entity, pl: Entity): number {
  return Math.max(-1, Math.min(1, regard(ctx, npc, pl)));
}

/** What the part of a city they trade in lays on every price, both ways (none elsewhere). */
const leanOf = (ctx: SimContext, npc: Entity): number => wardOf(ctx.content, npc)?.asks ?? 0;

/** What they ask for something worth `value`; a pressing want of coin makes them cheaper. */
export function askFor(ctx: SimContext, npc: Entity, pl: Entity, value: number): number {
  const S = ctx.content.talk.trade.sell;
  const want = npc.actor?.sheet.needs?.coin ?? 0;
  const lean = leanOf(ctx, npc);
  return Math.max(1, Math.round(value * (Math.max(1 + Math.max(0, lean), 1 + S.ask + lean + asksFor(ctx, pl) - S.regard * warmth(ctx, npc, pl) - S.need * want))));
}

/** How much one of this would ease their most pressing need it sates (0..1). */
function easing(ctx: SimContext, npc: Entity, id: ItemId): number {
  const needs = npc.actor?.sheet.needs;
  let most = 0;
  for (const f of itemDef(ctx.content, id)?.use ?? []) if (f.type === 'sate' && needs) most = Math.max(most, needs[f.need] ?? 0);
  return most;
}

function ask(ctx: SimContext, npc: Entity, pl: Entity, id: ItemId): number {
  return id === ctx.content.rules.currency ? 1 : askFor(ctx, npc, pl, (itemDef(ctx.content, id)?.value ?? 0) * dearAt(ctx.state, ctx.content, npc, id));
}

export function bid(ctx: SimContext, npc: Entity, pl: Entity, id: ItemId): number {
  if (id === ctx.content.rules.currency) return 1;
  const def = itemDef(ctx.content, id);
  if (!def) return 0;
  const B = ctx.content.talk.trade.buy;
  const favours = (npc.npc && ctx.content.roles[npc.npc.role]?.trade?.favours) ?? [];
  const liked = favours.includes(def.category) || favours.includes(unbound(id));
  const share = B.pay + B.regard * warmth(ctx, npc, pl) + (liked ? B.favoured : 0) + B.need * easing(ctx, npc, id);
  // Scarce at their place: they ask more for it and give more for yours (town stores, sim/stores.ts), all you carry of it counted as theirs already.
  return Math.max(0, Math.round(def.value * Math.min(B.most, share) * (1 + leanOf(ctx, npc)) * dearAt(ctx.state, ctx.content, npc, id, countKind(bagOf(pl), id))));
}

/** All they would part with: the rack first, then their bag (their coin too). */
function goodsOf(npc: Entity): ItemStack[] {
  const out: ItemStack[] = [];
  for (const s of [...(npc.npc?.stock ?? []), ...bagOf(npc)]) if (s.count > 0) addItem(out, s.id, s.count);
  return out;
}

export function tradeView(ctx: SimContext, npc: Entity, pl: Entity): TradeView {
  const bids: Record<ItemId, number> = {};
  for (const s of bagOf(pl)) bids[s.id] = bid(ctx, npc, pl, s.id);
  // Their silver first: it is what you can hope to be paid.
  const coin = ctx.content.rules.currency;
  return { goods: goodsOf(npc).sort((a, z) => Number(z.id === coin) - Number(a.id === coin)).map((s) => ({ id: s.id, count: s.count, ask: ask(ctx, npc, pl, s.id) })), bids };
}

/** Only what is really there, in whole positive numbers, one stack per item. */
function held(wanted: readonly ItemStack[], have: readonly ItemStack[]): ItemStack[] {
  const out: ItemStack[] = [];
  for (const w of wanted) {
    const n = Math.min(Math.floor(w.count), countItem(have, w.id) - countItem(out, w.id));
    if (n > 0) addItem(out, w.id, n);
  }
  return out;
}

/** What lies on both sides of the box is nobody's gain: taken off both before anything is weighed. */
function settle(give: ItemStack[], take: ItemStack[]): void {
  for (const g of [...give]) {
    const n = Math.min(g.count, countItem(take, g.id));
    if (n > 0 && removeItem(take, g.id, n)) removeItem(give, g.id, n);
  }
}

/** Silver's worth given over the price warms them, the less the more they have had of this traveller today. */
function warm(ctx: SimContext, npc: Entity, pl: Entity, over: number): void {
  const T = ctx.content.talk.trade;
  if (!npc.ai || over <= 0) return;
  giveThanks(ctx, npc, pl, over);
  const day = ctx.state.weather.day;
  const had = npc.ai.given?.day === day ? npc.ai.given : (npc.ai.given = { day, by: {} });
  const got = had.by[pl.id] ?? 0;
  const by = Math.min(T.most, over * T.gift) * Math.max(0, 1 - got / T.day);
  had.by[pl.id] = got + by;
  sway(ctx.state.factions, ctx.content.rules.people.remember, npc, pl, by);
}

/**
 * The player puts `give` in the box and asks for `take`. Fair or better, they deal (an overpay warms them); a little short,
 * within their tolerance, they deal but think less of you; further short, they refuse. Returns what they say.
 */
export function barter(ctx: SimContext, npc: Entity, pl: Entity, giveWanted: readonly ItemStack[], takeWanted: readonly ItemStack[]): string {
  const T = ctx.content.talk.trade;
  const give = held(giveWanted, bagOf(pl));
  const goods = goodsOf(npc);
  const take = held(takeWanted, goods);
  settle(give, take);
  if (give.length === 0 && take.length === 0) return '';
  const asked = take.reduce((n, s) => n + ask(ctx, npc, pl, s.id) * s.count, 0);
  const offered = give.reduce((n, s) => n + bid(ctx, npc, pl, s.id) * s.count, 0);
  const pick = (lines: readonly string[]): string => lines[ctx.rng.int(lines.length)] ?? '';
  const remember = ctx.content.rules.people.remember;
  const r = warmth(ctx, npc, pl);
  let said: string;
  if (asked <= 0) {
    warm(ctx, npc, pl, offered);
    said = pick(T.said.glad);
  } else if (offered >= asked) {
    const over = offered / asked - 1;
    warm(ctx, npc, pl, offered - asked);
    said = pick(over > 0.1 ? T.said.glad : T.said.fair);
  } else if (offered >= asked * (1 - Math.max(0, T.tolerance + T.lenience * r))) {
    sway(ctx.state.factions, remember, npc, pl, -(1 - offered / asked) * T.short);
    said = pick(T.said.grudging);
  } else return pick(T.said.no);

  const coin = ctx.content.rules.currency;
  if (npc.npc) npc.npc.dealt = true;
  const rack = npc.npc?.stock ?? [];
  const sells = !!ctx.content.roles[npc.npc?.role ?? '']?.stock.length;
  for (const s of give) {
    removeItem(bagOf(pl), s.id, s.count);
    // A seller's silver goes in the till. Food and what eases a need of theirs they keep about them (food past their own they carry to the town's store: chores.ts); the rest goes on the rack to sell on.
    addItem((s.id === coin && !sells) || isFood(ctx.content, s.id) || easing(ctx, npc, s.id) > 0 || !npc.npc ? bagOf(npc) : rack, s.id, s.count);
  }
  for (const s of take) {
    const fromRack = Math.min(countItem(rack, s.id), s.count);
    if (fromRack > 0) removeItem(rack, s.id, fromRack);
    if (s.count > fromRack) removeItem(bagOf(npc), s.id, s.count - fromRack);
    addItem(bagOf(pl), s.id, s.count);
    if (pl.player) ctx.emit({ type: 'pickup', player: pl.id, item: s.id, count: s.count });
  }
  if (pl.actor) pl.actor.sheet.skills.charisma.xp += T.xp * Math.min(1, Math.min(asked || offered, offered || asked) / T.lesson);
  ctx.emit({ type: 'dealt', a: npc.id, b: pl.id, coin: [...give, ...take].some((s) => s.id === coin), x: npc.pos.x, y: npc.pos.y, z: npc.z });
  return tradedBack(ctx, npc, pl, give, take.length > 0) ?? said;
}

/** What `buyer` would buy from `seller` for a pressing need: the thing that eases it most that the seller can spare and the buyer can pay for. */
export function folkDeal(ctx: SimContext, buyer: Entity, seller: Entity): { id: ItemId; price: number } | undefined {
  const { content } = ctx;
  const P = content.barkRules.pressing;
  const coin = countItem(bagOf(buyer), content.rules.currency);
  let best: { id: ItemId; price: number } | undefined;
  let most = P;
  for (const st of goodsOf(seller)) {
    if (st.id === content.rules.currency) continue;
    const want = easing(ctx, buyer, st.id);
    if (want < most || (st.count < 2 && easing(ctx, seller, st.id) >= P)) continue;
    const price = ask(ctx, seller, buyer, st.id);
    if (price <= coin) [best, most] = [{ id: st.id, price }, want];
  }
  return best;
}

/** The buyer pays the seller's price for one of it, through the same deal a traveller strikes; returns what the seller says. */
export function folkBuy(ctx: SimContext, buyer: Entity, seller: Entity, d: { id: ItemId; price: number }): string {
  return barter(ctx, seller, buyer, [{ id: ctx.content.rules.currency, count: d.price }], [{ id: d.id, count: 1 }]);
}
