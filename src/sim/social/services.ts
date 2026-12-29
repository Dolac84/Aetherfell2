// Paid work asked for in talk (role `trade`): a smith's mending, a crafter's lessons, goods made to order, their workplace rented, a healer's tending
import type { DialogueOption, Entity, RecipeDef, SimContext, TradeDef } from '../../types';
import { bagOf, countItem, removeItem } from '../../types';
import { aName, craftName, fillText, fireIn, fits, isNight, learnRecipe, itemDef, meanGrade, mended, shortOf, takeInputs, takeName, thingDef, wardOf, workplaceIn } from '../../content';
import { spareIn, storeNear } from '../stores';
import { askFor, tradeView } from './trade';
import { perkOf } from '../guilds';

const tradeOf = (ctx: SimContext, npc: Entity): TradeDef | undefined => (npc.npc ? ctx.content.roles[npc.npc.role]?.trade : undefined);
const nearOf = (ctx: SimContext, npc: Entity): Entity[] => ctx.query.near(npc.pos.x, npc.pos.y, ctx.content.rules.crafting.heatReach);

/** The workplace they stand by now, of any kind. */
const benchOf = (ctx: SimContext, npc: Entity): Entity | undefined =>
  nearOf(ctx, npc).find((o) => !o.dead && Math.abs(o.z - npc.z) < 1.5 && !!thingDef(ctx.content, o.def).workplace);

type Work = Parameters<typeof perkOf>[3];

/** What their work costs this traveller: their asking price, less for one of their own guild (down to nothing). */
export const feeFor = (ctx: SimContext, npc: Entity, pl: Entity, kind: Work, value: number): number => {
  const off = perkOf(ctx, npc, pl, kind);
  return off >= 1 ? 0 : Math.max(1, Math.round(askFor(ctx, npc, pl, value) * (1 - off) * (wardOf(ctx.content, npc)?.work ?? 1)));
};
/** A label with its price; for nothing where they ask none. */
const priced = (label: string, price: number, words: Record<string, string> = {}): string =>
  fillText(price > 0 ? label : label.replace('({price}c)', '(for nothing, as one of us)'), { ...words, price });

/** Their fee plus what the goods off their rack are worth. */
function orderPrice(ctx: SimContext, npc: Entity, pl: Entity, r: RecipeDef, fee: number): number {
  const rack = npc.npc?.stock ?? [];
  const goods = r.takes.reduce((n, t) => n + t.count * (itemDef(ctx.content, rack.find((s) => fits(ctx.content, t, s.id))?.id ?? t.item ?? '')?.value ?? 0), 0);
  return feeFor(ctx, npc, pl, 'make', fee) + (goods > 0 ? askFor(ctx, npc, pl, goods) : 0);
}

/** A lesson costs by how hard the craft is. */
const lessonPrice = (ctx: SimContext, npc: Entity, pl: Entity, price: number, id: string): number => feeFor(ctx, npc, pl, 'teach', price * (ctx.content.recipes[id]?.level ?? 1));

/** What can be made here now: their recipes whose workplace stands by them. */
function orders(ctx: SimContext, npc: Entity, t: TradeDef): [string, RecipeDef][] {
  const near = nearOf(ctx, npc);
  return (t.make?.recipes ?? []).flatMap((id): [string, RecipeDef][] => {
    const r = ctx.content.recipes[id];
    return r && (!r.at || workplaceIn(ctx.content, near, npc, r.at)) && (!r.heat || fireIn(ctx.content, near, npc)) ? [[id, r]] : [];
  });
}

/** What they would mend of what `pl` holds and wears (their `materials`), each piece's new id and the whole bill. */
function mendBill(ctx: SimContext, npc: Entity, pl: Entity, t: TradeDef): { held: boolean; worn: [string, string][]; price: number } {
  const m = t.mend;
  const out = { held: false, worn: [] as [string, string][], price: 0 };
  if (!m) return out;
  const cost = (id: string): number => {
    const d = itemDef(ctx.content, id);
    const full = d?.durability ?? 0;
    if (!d || full <= 0 || (d.wear ?? full) >= full || (m.materials && !m.materials.includes(d.material ?? ''))) return 0;
    return Math.max(1, Math.round(m.price * (1 - (d.wear ?? full) / full) * (1 + d.value * (m.worth ?? 0))));
  };
  const a = pl.actor;
  const h = a?.weapon ? cost(a.weapon) : 0;
  if (h > 0) {
    out.held = true;
    out.price += h;
  }
  for (const [region, id] of Object.entries(pl.worn ?? {})) {
    const c = cost(id);
    if (c <= 0) continue;
    out.worn.push([region, id]);
    out.price += c;
  }
  if (out.price > 0) out.price = feeFor(ctx, npc, pl, 'mend', out.price);
  return out;
}

/** What a seller can go and fetch from the town's store when a traveller brings something worth more than the till holds (by day, with the store standing by). */
function moreSilver(ctx: SimContext, npc: Entity, pl: Entity): { store: Entity; n: number } | undefined {
  const { state, content } = ctx;
  if (!npc.npc || !npc.ai || npc.ai.chore || npc.actor?.working || npc.errand || !content.roles[npc.npc.role]?.stock.length || isNight(content.rules.day, state.weather)) return undefined;
  const store = storeNear(state, content, npc.npc.locationId, npc.pos.x, npc.pos.y, true);
  const spare = store ? spareIn(content, store) : 0;
  if (!store || spare <= 0 || Math.hypot(store.pos.x - npc.pos.x, store.pos.y - npc.pos.y) > content.rules.places.goods.fetch) return undefined;
  const coin = content.rules.currency;
  const { bids } = tradeView(ctx, npc, pl);
  const dearest = Math.max(0, ...bagOf(pl).filter((s) => s.id !== coin).map((s) => bids[s.id] ?? 0));
  const n = Math.min(spare, dearest - countItem(npc.npc.stock, coin) - countItem(bagOf(npc), coin));
  return n > 0 ? { store, n } : undefined;
}

export function serviceOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const t = tradeOf(ctx, npc);
  if (!t) return [];
  const opts: DialogueOption[] = [];
  const more = moreSilver(ctx, npc, pl);
  if (more) opts.push({ label: fillText(ctx.content.talk.trade.fund.label, { n: more.n }), action: 'fund' });
  const bill = mendBill(ctx, npc, pl, t);
  if (t.mend && bill.price > 0) opts.push({ label: priced(t.mend.label, bill.price), action: 'mend' });
  const T = t.teach;
  const unknown = (T?.recipes ?? []).filter((r) => !pl.actor?.sheet.known?.includes(r));
  // The next plain lesson, and every craft of theirs that is only ever learned from someone.
  const plain = unknown.find((r) => ctx.content.recipes[r]?.discover !== false);
  if (T && plain && !pl.actor?.sheet.hinted?.includes(plain)) opts.push({ label: fillText(T.ask.label, { what: craftName(ctx.content, plain) }), action: 'hint', arg: plain });
  for (const id of unknown) if (T && (id === plain || ctx.content.recipes[id]?.discover === false)) opts.push({ label: priced(T.label, lessonPrice(ctx, npc, pl, T.price, id), { what: craftName(ctx.content, id) }), action: 'teach', arg: id });
  if (t.make) for (const [id, r] of orders(ctx, npc, t)) opts.push({ label: priced(t.make.label, orderPrice(ctx, npc, pl, r, t.make.price), { what: r.name.toLowerCase() }), action: 'order', arg: id });
  const bench = t.rent ? benchOf(ctx, npc) : undefined;
  const rented = pl.actor?.sheet.rent;
  if (t.rent && bench && !(rented?.by === npc.id && rented.until > ctx.state.tick)) opts.push({ label: priced(t.rent.label, feeFor(ctx, npc, pl, 'rent', t.rent.price), { what: thingDef(ctx.content, bench.def).name.toLowerCase() }), action: 'rent' });
  if (t.tend) opts.push({ label: priced(t.tend.label, feeFor(ctx, npc, pl, 'tend', t.tend.price)), action: 'tend' });
  const other = t.tend ? hurtBy(ctx, npc, pl) : undefined;
  if (t.tend && other) opts.push({ label: priced(t.tend.other, feeFor(ctx, npc, pl, 'tend', t.tend.price), { who: calls(ctx, other) }), action: 'tendOther', arg: String(other.id) });
  return opts;
}

const ailing = (o: Entity): boolean => o.hp < o.maxHp * 0.95 || Object.keys(o.severed ?? {}).length > 0 || Object.keys(o.limbHarm ?? {}).length > 0;
const calls = (ctx: SimContext, o: Entity): string => o.npc?.name ?? `the ${thingDef(ctx.content, o.def).name}`;

/** The worst hurt of those who go with a traveller (a hired hand, a horse) and stand close enough to be seen to. */
function hurtBy(ctx: SimContext, npc: Entity, pl: Entity): Entity | undefined {
  return ctx.query
    .near(npc.pos.x, npc.pos.y, 14)
    .filter((o) => o !== pl && !o.player && !o.dead && !!o.ai && o.faction === pl.faction && ailing(o))
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
}

/** What they say to a paid ask (and what it did), or undefined for an option that is not one. */
export function serviceAnswer(ctx: SimContext, npc: Entity, pl: Entity, opt: DialogueOption): string | undefined {
  const t = tradeOf(ctx, npc);
  const a = pl.actor;
  if (!a) return undefined;
  const coin = ctx.content.rules.currency;
  const pay = (price: number): boolean => price <= 0 || removeItem(bagOf(pl), coin, price);
  switch (opt.action) {
    case 'mend': {
      if (!t?.mend) return '';
      const bill = mendBill(ctx, npc, pl, t);
      if (bill.price <= 0) return t.mend.whole ?? '';
      if (!removeItem(bagOf(pl), coin, bill.price)) return t.mend.broke;
      if (bill.held && a.weapon) a.weapon = mended(a.weapon);
      for (const [region, id] of bill.worn) if (pl.worn) pl.worn[region] = mended(id);
      if (bill.worn.length) ctx.emit({ type: 'armour', entity: pl.id, region: bill.worn[0]?.[0] ?? '', item: pl.worn?.[bill.worn[0]?.[0] ?? ''] ?? null });
      return t.mend.done;
    }
    case 'teach': {
      const known = (a.sheet.known ??= []);
      if (!t?.teach || !opt.arg || known.includes(opt.arg)) return '';
      if (!pay(lessonPrice(ctx, npc, pl, t.teach.price, opt.arg))) return t.teach.broke;
      learnRecipe(ctx.content, known, opt.arg);
      return t.teach.done;
    }
    case 'hint': {
      const r = opt.arg ? ctx.content.recipes[opt.arg] : undefined;
      if (!t?.teach || !r || !opt.arg) return '';
      const hinted = (a.sheet.hinted ??= []);
      if (!hinted.includes(opt.arg)) hinted.push(opt.arg);
      const parts = r.takes.map((k) => (!takeName(ctx.content, k).startsWith('any ') ? `${k.count} ${takeName(ctx.content, k)}` : k.count === 1 ? `any ${k.tag ?? ''}` : `${k.count} of any ${k.tag ?? ''}`));
      const needs = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1] ?? ''}` : (parts[0] ?? 'nothing much');
      const at = r.at ? Object.values(ctx.content.things).find((d) => d.workplace === r.at)?.name : undefined;
      const what = r.name.toLowerCase();
      return fillText(t.teach.ask.say, { what, What: r.name, needs, where: at ? `, worked at ${aName(at)}` : r.heat ? ', over a fire' : '' });
    }
    case 'order': {
      const mk = t?.make;
      const r = opt.arg ? ctx.content.recipes[opt.arg] : undefined;
      if (!mk || !r || !opt.arg || !npc.actor || !npc.npc) return '';
      if (npc.actor.working) return mk.busy;
      const short = shortOf(ctx.content, npc.npc.stock, r);
      if (short) return fillText(mk.out, { what: takeName(ctx.content, short) });
      const paid = orderPrice(ctx, npc, pl, r, mk.price);
      if (!pay(paid)) return mk.broke;
      npc.npc.dealt = true;
      const inputs = meanGrade(ctx.content, takeInputs(ctx.content, npc.npc.stock, r));
      const o = r.at ? workplaceIn(ctx.content, nearOf(ctx, npc), npc, r.at) : undefined;
      if (o) npc.angle = Math.atan2(o.pos.y - npc.pos.y, o.pos.x - npc.pos.x);
      npc.actor.working = { recipe: opt.arg, t: 0, x: npc.pos.x, y: npc.pos.y, hp: npc.hp, for: pl.id, paid, inputs };
      return fillText(mk.done, { what: r.name.toLowerCase() });
    }
    case 'fund': {
      const more = moreSilver(ctx, npc, pl);
      if (!more || !npc.ai) return '';
      npc.ai.chore = { job: 'fetch', x: npc.pos.x, y: npc.pos.y, item: coin, n: more.n, store: more.store.id, until: ctx.state.tick + 20 * 150 };
      const go = ctx.content.talk.trade.fund.go;
      return go[npc.id % go.length] ?? '';
    }
    case 'rent': {
      if (!t?.rent) return '';
      if (!pay(feeFor(ctx, npc, pl, 'rent', t.rent.price))) return t.rent.broke;
      a.sheet.rent = { by: npc.id, until: ctx.state.tick + Math.round(t.rent.seconds / ctx.dt) };
      return t.rent.done;
    }
    case 'tend': {
      if (!t?.tend) return '';
      const hurt = pl.hp < pl.maxHp || Object.keys(pl.severed ?? {}).length > 0 || Object.keys(pl.limbHarm ?? {}).length > 0;
      if (!hurt) return t.tend.whole;
      if (!pay(feeFor(ctx, npc, pl, 'tend', t.tend.price))) return t.tend.broke;
      ctx.state.queues.effects.push({ target: { kind: 'entity', id: pl.id }, effects: t.tend.use, source: npc.id, from: null });
      return t.tend.done;
    }
    case 'tendOther': {
      const o = hurtBy(ctx, npc, pl);
      if (!t?.tend || !o) return t?.tend?.whole ?? '';
      if (!pay(feeFor(ctx, npc, pl, 'tend', t.tend.price))) return t.tend.broke;
      ctx.state.queues.effects.push({ target: { kind: 'entity', id: o.id }, effects: t.tend.use, source: npc.id, from: null });
      return fillText(t.tend.doneOther, { who: calls(ctx, o) });
    }
  }
  return undefined;
}
