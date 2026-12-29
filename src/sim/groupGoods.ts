// A travelling group's goods: loaded from its home town's stores as it sets off, shared into its people's bags up close, gathered back as it folds, and the folk of the place each one goes to deal with
import { noteHaul, pool } from './delving';
import type { Content, Entity, Group, ItemStack, SimContext } from '../types';
import { fromAfar, itemDef, paysIn, sway, waysOf } from '../content';
import { addItem, bagOf, bareKind, removeItem, countKind, ungraded } from '../types';
import { homeTown } from './groupMarks';
import { dice } from './groupChoice';
import { storesOf, takeFrom } from './stores';
import { unload } from './captives';
import { act } from './acting';
import { keeperOf } from './steeds';
import { speak } from './social/barks';

/**
 * The goods its journey sets out carrying, taken out of its home town's stores (what is left over from before kept): it
 * carries off at most `spare` of each kind its home holds, so a raided or hungry home sends little. A home whose stores
 * were never raised (nobody has been there yet) still holds its first stock from the seed: that is rolled.
 */
export function loadCargo(ctx: SimContext, g: Group): void {
  const { state, content } = ctx;
  const c = content.journeys[g.journey]?.cargo;
  if (!c) return;
  const r = dice(state, g.id, state.tick ^ 0xca76);
  const goods = (g.cargo ??= []);
  const home = homeTown(ctx, g);
  const stores = home ? storesOf(state, content, home.id) : [];
  const has = (id: string): number => stores.reduce((n, e) => n + countKind(e.stored ?? [], id), 0);
  const [here, there] = [waysOf(content, home), waysOf(content, state.locations.find((l) => l.id === g.target))];
  const pays = (id: string): number => paysIn(content, here, there, id);
  // From real stores: the kinds it holds most of first, and those that sell best where it is going; from a seed-fresh home: kinds by the dice.
  const kinds = stores.length ? [...c.goods].sort((a, z) => has(z) * pays(z) - has(a) * pays(a)) : c.goods.filter((id) => pays(id) >= 1 && !fromAfar(content, here, id));
  for (let i = r.int(c.stacks[1] - c.stacks[0] + 1) + c.stacks[0]; i > 0 && kinds.length; i--) {
    const id = (stores.length ? kinds.shift() : kinds.splice(r.int(kinds.length), 1)[0]) as string;
    const want = c.count[0] + r.int(c.count[1] - c.count[0] + 1);
    if (stores.length && home) {
      takeFrom(state, content, home.id, id, Math.min(want, Math.floor(has(id) * content.rules.groups.spare)), goods);
      continue;
    }
    const had = goods.find((s) => s.id === id);
    if (had) had.count += want;
    else goods.push({ id, count: want });
  }
  if (!home) return;
  // Arms the home bought off travellers and none of its own trades deal in go along, to hang on a rack in another town.
  const ours = tradesIn(content);
  let room = ctx.content.rules.groups.arms;
  for (const e of stores) for (const s of [...(e.stored ?? [])]) {
    if (room <= 0) return;
    const kind = itemDef(content, s.id)?.category;
    if ((kind !== 'weapon' && kind !== 'armour') || ours.has(bareKind(s.id)) || !removeItem(e.stored ?? [], s.id, 1)) continue;
    addItem(goods, s.id, 1);
    noteHaul(g, [s.id]);
    room--;
  }
}

const trades = new WeakMap<Content, Set<string>>();
/** Every kind of ware some role keeps on its rack. */
function tradesIn(c: Content): Set<string> {
  let m = trades.get(c);
  if (!m) trades.set(c, (m = new Set(Object.values(c.roles).flatMap((r) => r.stock.map((s) => bareKind(s.id))))));
  return m;
}

/** Its goods go into the bags of those who will carry them (one stack each in turn). */
export function handOut(g: Group, people: readonly Entity[]): void {
  if (!g.cargo?.length || !people.length) return;
  g.cargo.forEach((s, i) => addItem(bagOf(people[i % people.length] as Entity), s.id, s.count));
  delete g.cargo;
}

/** Every kind of goods any journey of its kind carries (what it trades in, whatever journey it is on now). */
function wares(ctx: SimContext, g: Group): Set<string> {
  const out = new Set<string>();
  for (const j of ctx.content.groups[g.kind]?.journeys ?? []) {
    const v = ctx.content.journeys[j];
    for (const id of [...(v?.cargo?.goods ?? []), ...(v?.catches?.goods ?? [])]) out.add(id);
  }
  for (const id of g.haul ?? []) out.add(id);
  return out;
}

/** At camp, whoever is back with a sack takes it to the strongbox and empties it in. */
export function bankSwag(ctx: SimContext, g: Group, people: readonly Entity[]): void {
  const box = ctx.state.entities.get(g.stash ?? -1);
  if (!box || box.dead || box.container?.opened) return;
  for (const e of people) {
    if (!e.ai?.swag || e.ai.raid) continue;
    if (Math.hypot(box.pos.x - e.pos.x, box.pos.y - e.pos.y) > 6.5) e.ai.trek = { x: box.pos.x, y: box.pos.y };
    else if (unload(e, (box.stored ??= []))) {
      delete e.ai.trek;
      act(ctx.state, e, 'reach', 1.4);
      ctx.emit({ type: 'containerOpened', entity: box.id, x: box.pos.x, y: box.pos.y });
    }
  }
}

/** What its people came by goes into the packs of the beast they lead, by whoever stands beside it. */
export function loadUp(ctx: SimContext, g: Group, people: readonly Entity[]): void {
  const beast = beastsOf(ctx, g)[0];
  if (!beast?.stored) return;
  pool(ctx, g, people);
  const goods = wares(ctx, g);
  for (const e of people) {
    if (Math.hypot(beast.pos.x - e.pos.x, beast.pos.y - e.pos.y) > 5 || !shed(e, goods, beast.stored)) continue;
    act(ctx.state, e, 'reach', 1.2);
    ctx.emit({ type: 'containerOpened', entity: beast.id, x: beast.pos.x, y: beast.pos.y });
  }
}

/** Its beasts with packs on, still with their keepers. */
function beastsOf(ctx: SimContext, g: Group): Entity[] {
  return (g.live ?? []).flatMap((id) => {
    const m = ctx.state.entities.get(id);
    return m?.stored && !m.dead && keeperOf(ctx.state, m)?.ai?.band === g.id ? [m] : [];
  });
}

/** Everything in someone's bag that is their group's goods, moved to `to`; whether there was any. */
function shed(e: Entity, goods: ReadonlySet<string>, to: ItemStack[]): boolean {
  const bag = bagOf(e);
  const off = bag.filter((s) => goods.has(ungraded(s.id))).map((s) => ({ ...s }));
  for (const { id, count } of off) {
    removeItem(bag, id, count);
    addItem(to, id, count);
  }
  return off.length > 0;
}

/** Their beast's packs opened, or the beast itself fed away, under their noses: every one of the band who is by takes it ill, and one of them says so. */
export function wronged(ctx: SimContext, beast: Entity, who: Entity): void {
  const band = keeperOf(ctx.state, beast)?.ai?.band;
  if (band === undefined) return;
  const R = ctx.content.rules.people;
  const saw = ctx.query.near(beast.pos.x, beast.pos.y, R.witness).filter((e) => e.ai?.band === band && !e.dead && !e.ai?.asleep);
  for (const e of saw) sway(ctx.state.factions, R.remember, e, who, -R.hurt);
  saw.some((e) => speak(ctx, e, 'trail.robbed', who));
}

/** How many of its goods it has now: in its people's bags and still on its record. */
export function goodsOf(ctx: SimContext, g: Group, people: readonly Entity[]): number {
  const goods = wares(ctx, g);
  let n = 0;
  for (const s of g.cargo ?? []) if (goods.has(ungraded(s.id))) n += s.count;
  for (const e of people) for (const s of bagOf(e)) if (goods.has(ungraded(s.id))) n += s.count;
  return n;
}

/** What is left of its goods in its people's bags goes back on its record (they leave the world next). */
export function gather(ctx: SimContext, g: Group, people: readonly Entity[]): void {
  pool(ctx, g, people);
  for (const e of people) if (e.ai?.swag) unload(e, (g.loot ??= []));
  const goods = wares(ctx, g);
  if (!goods.size) return;
  const cargo = g.cargo ?? [];
  for (const e of people) shed(e, goods, cargo);
  for (const m of beastsOf(ctx, g)) for (const s of m.stored?.splice(0) ?? []) addItem(cargo, s.id, s.count);
  if (cargo.length) g.cargo = cargo;
}

/** Whoever keeps a rack of wares at the place (a role with stock), nearest the spot first. */
function sellersAt(ctx: SimContext, place: number, at: { x: number; y: number }): Entity[] {
  const out: Entity[] = [];
  for (const e of ctx.query.near(at.x, at.y, ctx.content.rules.groups.deal.reach)) {
    if (e.dead || !e.npc || e.npc.locationId !== place || !ctx.content.roles[e.npc.role]?.stock?.length) continue;
    out.push(e);
  }
  return out.sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.y - at.y) - Math.hypot(b.pos.x - at.x, b.pos.y - at.y));
}

/** Come to trade at a place: each of `people` is sent to one of its sellers (in turn), to sell its journey's goods and buy what it came for. */
export function dealAt(ctx: SimContext, g: Group, people: readonly Entity[], place: number, at: { x: number; y: number }): void {
  const j = ctx.content.journeys[g.journey];
  if (!j || (!j.cargo && !j.buys)) return;
  // Goods loaded since it was made (set off again while about) are shared out first, then counted: what it sells is what its take is.
  handOut(g, people);
  if (j.cargo) g.brought = goodsOf(ctx, g, people);
  const sellers = sellersAt(ctx, place, at);
  people.forEach((e, i) => {
    const s = sellers[i % Math.max(1, sellers.length)];
    if (!s || !e.ai) return;
    e.ai.deal = { with: s.id, sells: j.cargo ? [...(g.haul ?? []), ...j.cargo.goods] : [], buys: j.buys ?? [] };
  });
}

/** Done there: nobody deals any more. */
export function endDeals(people: readonly Entity[]): void {
  for (const e of people) if (e.ai) delete e.ai.deal;
}
