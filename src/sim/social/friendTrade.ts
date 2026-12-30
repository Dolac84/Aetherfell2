// The trade box between two travellers: what you put in goes to your friend at once; ask for something back and it waits as an offer they take or turn down
import type { DialogueOption, DialogueView, Entity, ItemStack, SimContext, TradeView } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { fillText, itemDef } from '../../content';

function names(ctx: SimContext, stacks: readonly ItemStack[]): string {
  return stacks.map((s) => `${s.count > 1 ? `${s.count} ` : ''}${itemDef(ctx.content, s.id)?.name.toLowerCase() ?? s.id}`).join(', ') || 'nothing';
}

/** Their bag as goods and yours as bids, each at what it is worth, so the box shows how even a swap is. */
function boxOf(ctx: SimContext, friend: Entity, pl: Entity): TradeView {
  const worth = (id: string): number => itemDef(ctx.content, id)?.value ?? 0;
  const bids: Record<string, number> = {};
  for (const s of bagOf(pl)) bids[s.id] = worth(s.id);
  return { goods: bagOf(friend).map((s) => ({ id: s.id, count: s.count, ask: worth(s.id) })), bids };
}

/** Opening the box on a friend: what they offered you (if anything) to take or turn down, and the box itself. */
export function friendView(ctx: SimContext, friend: Entity, pl: Entity, said?: string): DialogueView {
  const W = ctx.content.talk.friend;
  const text = said ?? W.open;
  const options: DialogueOption[] = [];
  const o = pl.player?.offer;
  if (o && o.from === friend.id) options.push({ label: fillText(W.take, { give: names(ctx, o.give), take: names(ctx, o.take) }), action: 'accept' }, { label: W.decline, action: 'decline' });
  options.push({ label: W.farewell, action: 'farewell' });
  return { speaker: friend.id, speakerName: friend.player?.name ?? 'Friend', role: W.role, mood: '', text, options, log: [], trade: boxOf(ctx, friend, pl) };
}

function held(want: readonly ItemStack[], bag: readonly ItemStack[]): boolean {
  return want.every((s) => s.count > 0 && countItem(bag, s.id) >= s.count);
}

function move(from: Entity, to: Entity, stacks: readonly ItemStack[]): void {
  for (const s of stacks) if (removeItem(bagOf(from), s.id, s.count)) addItem(bagOf(to), s.id, s.count);
}

/** The box's offer: a gift goes over now; asking for something back leaves an offer on your friend to answer. */
export function friendDeal(ctx: SimContext, friend: Entity, pl: Entity, give: readonly ItemStack[], take: readonly ItemStack[]): string {
  const W = ctx.content.talk.friend;
  const fp = friend.player;
  if (!fp || !held(give, bagOf(pl))) return '';
  if (take.length === 0) {
    move(pl, friend, give);
    ctx.emit({ type: 'notice', player: friend.id, text: `${pl.player?.name ?? 'Your friend'} hands you ${names(ctx, give)}.` });
    return W.given;
  }
  if (!held(take, bagOf(friend))) return W.gone;
  fp.offer = { from: pl.id, give: give.map((s) => ({ ...s })), take: take.map((s) => ({ ...s })) };
  ctx.emit({ type: 'notice', player: friend.id, text: `${pl.player?.name ?? 'Your friend'} offers ${names(ctx, give)} for ${names(ctx, take)}. Face them and press E to answer.` });
  return W.offered;
}

/** Answering a friend's offer: both sides change hands at once, only if both still hold their part. */
export function friendChoice(ctx: SimContext, friend: Entity, pl: Entity, action: string): DialogueView | null {
  const W = ctx.content.talk.friend;
  const p = pl.player;
  if (!p) return null;
  if (action === 'farewell') return null;
  const o = p.offer;
  delete p.offer;
  if (!o || o.from !== friend.id) return friendView(ctx, friend, pl);
  if (action === 'decline') {
    ctx.emit({ type: 'notice', player: friend.id, text: `${p.name} turns down your offer.` });
    return friendView(ctx, friend, pl, W.turned);
  }
  if (!held(o.give, bagOf(friend)) || !held(o.take, bagOf(pl))) return friendView(ctx, friend, pl, W.gone);
  move(friend, pl, o.give);
  move(pl, friend, o.take);
  ctx.emit({ type: 'dealt', a: friend.id, b: pl.id, coin: [...o.give, ...o.take].some((s) => s.id === ctx.content.rules.currency), x: pl.pos.x, y: pl.pos.y, z: pl.z });
  ctx.emit({ type: 'notice', player: friend.id, text: `${p.name} takes your offer.` });
  return friendView(ctx, friend, pl, W.done);
}
