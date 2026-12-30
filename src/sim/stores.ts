// Town stores: a place's common stores (real chests its folk fill and take from by hand), what its folk want on hand and how short of it they are
import type { Content, CountryFolk, Entity, ItemId, ItemStack, SimState } from '../types';
import { addItem, bareKind, countItem, countKind, plainest, removeItem } from '../types';
import { hash3, itemDef, rackOf, thingDef, waysBy, waysOf, worthIn } from '../content';
import { homeRealm } from './homes';

/** What the folk of a place want on hand: their racks as their roles keep them (and what their recipes take), and a larder of food. */
export interface PlaceWants {
  folk: Entity[];
  want: Map<ItemId, number>;
  larder: number;
}

export function wantsOf(c: Content, folk: Entity[], ways?: CountryFolk): PlaceWants {
  const want = new Map<ItemId, number>();
  for (const f of folk) for (const [id, n] of rackWants(c, f, ways)) want.set(id, (want.get(id) ?? 0) + n);
  return { folk, want, larder: Math.ceil(folk.length * c.rules.places.goods.eat * c.rules.places.goods.larder) };
}

/** How many of a ware a place wants on hand, whatever its quality. */
export function wantOf(w: PlaceWants, id: ItemId): number {
  const kind = bareKind(id);
  const own = w.want.get(kind);
  if (own !== undefined || !kind.startsWith('gear:')) return own ?? 0;
  let n = 0;
  for (const [k, v] of w.want) if (bareKind(k) === kind) n += v;
  return n;
}

/** What one seller keeps on the rack: their role's stock, and enough of what their recipes take to make `keep` of each. */
export function rackWants(c: Content, f: Entity, ways?: CountryFolk): Map<ItemId, number> {
  const want = new Map<ItemId, number>();
  const role = f.npc ? c.roles[f.npc.role] : undefined;
  for (const s of rackOf(c, f.npc?.role, ways, f.npc?.ward)) want.set(s.id, (want.get(s.id) ?? 0) + s.count);
  for (const id of role?.tools ?? []) if (itemDef(c, id)?.burns) want.set(id, (want.get(id) ?? 0) + 1);
  const mk = role?.trade?.make;
  for (const id of mk?.recipes ?? []) {
    for (const t of c.recipes[id]?.takes ?? []) {
      // A recipe taking a kind (any grain) asks for the first raw item of that kind.
      const item = t.item ?? (t.tag ? firstOfTag(c, t.tag) : undefined);
      if (item && mk) want.set(item, Math.max(want.get(item) ?? 0, t.count * mk.keep));
    }
  }
  return want;
}

const tagged = new WeakMap<Content, Map<string, ItemId | undefined>>();
function firstOfTag(c: Content, tag: string): ItemId | undefined {
  let m = tagged.get(c);
  if (!m) tagged.set(c, (m = new Map()));
  if (!m.has(tag)) m.set(tag, Object.keys(c.items).find((id) => c.items[id]?.tags?.includes(tag) && c.items[id]?.category !== 'food'));
  return m.get(tag);
}

/** What feeds someone: it eases hunger (a jug of cider does not). */
export const isFood = (c: Content, id: ItemId): boolean => !!itemDef(c, id)?.use?.some((f) => f.type === 'sate' && f.need === 'hunger');

/** Food in a store, in portions. */
export function foodIn(c: Content, goods: readonly ItemStack[]): number {
  let n = 0;
  for (const s of goods) if (isFood(c, s.id)) n += s.count;
  return n;
}

/** Portions of food a store has room for: `cap` larders for the folk it was built for, however many live there since. */
export function roomIn(c: Content, store: Entity): number {
  const G = c.rules.places.goods;
  return Math.max(G.loose, Math.round(((store.founded ?? 0) / c.rules.places.purse) * G.eat * G.larder * G.cap));
}

// Every place's stores, found once a second (awake and asleep alike: a far place's store still fills and empties).
const index = new WeakMap<SimState, { tick: number; by: Map<number, Entity[]> }>();

/** A place's common stores (things with `store.common` that belong to it), standing now. */
export function storesOf(state: SimState, c: Content, place: number): Entity[] {
  let ix = index.get(state);
  if (!ix || state.tick - ix.tick >= 20 || state.tick < ix.tick) {
    const by = new Map<number, Entity[]>();
    const add = (e: Entity): void => {
      if (e.site === undefined || e.dead || !e.stored || !thingDef(c, e.def).store?.common) return;
      const l = by.get(e.site);
      if (l) l.push(e);
      else by.set(e.site, [e]);
    };
    for (const e of state.entities.values()) add(e);
    for (const l of state.asleep.values()) for (const e of l) add(e);
    ix = { tick: state.tick, by };
    index.set(state, ix);
  }
  return (ix.by.get(place) ?? []).filter((e) => !e.dead);
}

/** The store of a place nearest a spot; `awake` only one standing in the world now (one folk can walk to). */
export function storeNear(state: SimState, c: Content, place: number, x: number, y: number, awake = false, fit?: (store: Entity) => boolean): Entity | undefined {
  let best: Entity | undefined;
  let bd = Infinity;
  for (const e of storesOf(state, c, place)) {
    if ((awake && state.entities.get(e.id) !== e) || (fit && !fit(e))) continue;
    const d = (e.pos.x - x) ** 2 + (e.pos.y - y) ** 2;
    if (d < bd) [best, bd] = [e, d];
  }
  return best;
}

/** All that a place's stores standing in the world now hold, together (`all`: those out of sight too). */
export function goodsOf(state: SimState, c: Content, place: number, all = false): ItemStack[] {
  const out: ItemStack[] = [];
  for (const e of storesOf(state, c, place)) if (all || state.entities.get(e.id) === e) for (const s of e.stored ?? []) addItem(out, s.id, s.count);
  return out;
}

/** The silver in all of a place's stores (its purse). */
export function purseOf(state: SimState, c: Content, place: number): number {
  let n = 0;
  for (const e of storesOf(state, c, place)) n += countItem(e.stored ?? [], c.rules.currency);
  return n;
}

/** The silver a seller keeps in the till (on the rack, with their wares), out of this store; none for those who sell nothing. */
export function tillOf(c: Content, store: Entity, f: Entity): number {
  const T = c.rules.places.till;
  return c.roles[f.npc?.role ?? '']?.stock.length ? Math.max(T.range[0], Math.min(T.range[1], Math.round((store.founded ?? 0) * T.share))) : 0;
}

/** What a store can spare for buying in goods: all but the last of its founding silver. */
export const spareIn = (c: Content, store: Entity): number => Math.max(0, countItem(store.stored ?? [], c.rules.currency) - Math.ceil((store.founded ?? 0) * c.rules.places.till.keep));

/** Wares on a seller's rack beyond what their trade keeps there (bought in from travellers), oldest first; with `made`, what they made for it as well. */
export function boughtIn(c: Content, f: Entity, ways?: CountryFolk, made = false): ItemStack[] {
  const want = new Map<ItemId, number>();
  for (const [id, n] of rackWants(c, f, ways)) want.set(bareKind(id), Math.max(n, want.get(bareKind(id)) ?? 0));
  if (!made) for (const id of c.roles[f.npc?.role ?? '']?.trade?.make?.recipes ?? []) {
    const r = c.recipes[id];
    if (r?.makes.item) want.set(bareKind(r.makes.item), Math.max(want.get(bareKind(r.makes.item)) ?? 0, (c.roles[f.npc?.role ?? '']?.trade?.make?.keep ?? 1) * (r.makes.count ?? 1)));
  }
  const out: ItemStack[] = [];
  for (const s of f.npc?.stock ?? []) {
    if (s.id === c.rules.currency) continue;
    const k = bareKind(s.id);
    const keep = Math.min(s.count, want.get(k) ?? 0);
    want.set(k, (want.get(k) ?? 0) - keep);
    if (s.count > keep) out.push({ id: s.id, count: s.count - keep });
  }
  return out;
}

/** How well off a place is before anyone has seen it (some towns do well, some scrape by), and in a city, by the `quarter`'s own standing (0 poor .. 1 rich). */
export function fortuneOf(state: SimState, c: Content, place: number, quarter?: number): number {
  const [lo, hi] = c.rules.places.fortune;
  const luck = hash3(state.seed ^ 0x3f0d, place, 7, 0);
  return lo + (hi - lo) * (quarter === undefined ? luck : luck * 0.4 + quarter * 0.6);
}

/** A place's wealth: the silver in its stores against what is usual for its folk (its `fortuneOf` where no store has been filled yet). */
export function wealthOf(state: SimState, c: Content, place: number): number {
  let n = 0;
  let base = 0;
  for (const e of storesOf(state, c, place)) {
    n += countItem(e.stored ?? [], c.rules.currency);
    base += e.founded ?? 0;
  }
  return base > 0 ? n / base : fortuneOf(state, c, place);
}

/** Takes up to `n` of a thing, however well made, out of a place's stores (fullest first, plain ones first) and puts them `into` some goods; returns how many came out. */
export function takeFrom(state: SimState, c: Content, place: number, id: ItemId, n: number, into?: ItemStack[]): number {
  let got = 0;
  for (const e of storesOf(state, c, place).sort((a, z) => countKind(z.stored ?? [], id) - countKind(a.stored ?? [], id))) {
    for (let s = plainest(e.stored ?? [], id); s && got < n; s = plainest(e.stored ?? [], id)) {
      const k = Math.min(n - got, s.count);
      if (!removeItem(e.stored ?? [], s.id, k)) break;
      if (into) addItem(into, s.id, k);
      got += k;
    }
    if (got >= n) break;
  }
  return got;
}

/** What a place wants of a thing (food: its larder), and what it has of it (in store, and on its folk's racks for wares). */
export function shortage(c: Content, goods: readonly ItemStack[], w: PlaceWants, id: ItemId): { want: number; have: number } {
  if (isFood(c, id)) return { want: w.larder, have: foodIn(c, goods) };
  let have = countKind(goods, id);
  for (const f of w.folk) have += countKind(f.npc?.stock ?? [], id);
  return { want: wantOf(w, id), have };
}

/** How dear a thing is from how short of it the place is: 1 when they have what they want or keep none of it. */
export function scarcity(c: Content, goods: readonly ItemStack[], w: PlaceWants, id: ItemId): number {
  if (id === c.rules.currency) return 1;
  const G = c.rules.places.goods;
  const { want, have } = shortage(c, goods, w, id);
  if (want <= 0) return 1;
  return Math.max(G.price[0], Math.min(G.price[1], ((want + 1) / (have + 1)) ** G.bite));
}

// One look over the folk and stores per place per tick, however many prices are asked (a trade box prices every line).
const seen = new WeakMap<SimState, { tick: number; place: number; w: PlaceWants; goods: ItemStack[] }>();

/** The wants of the folk of a place who are about now (none: a place out of sight). */
export function wantsAt(state: SimState, c: Content, place: number): PlaceWants {
  return lookAt(state, c, place).w;
}

function lookAt(state: SimState, c: Content, place: number): { w: PlaceWants; goods: ItemStack[] } {
  const s = seen.get(state);
  if (s && s.tick === state.tick && s.place === place) return s;
  const folk: Entity[] = [];
  for (const e of state.entities.values()) if (e.npc && !e.dead && e.npc.locationId === place && e.site !== undefined) folk.push(e);
  const out = { tick: state.tick, place, w: wantsOf(c, folk, waysOf(c, state.locations[place])), goods: goodsOf(state, c, place) };
  seen.set(state, out);
  return out;
}

/** How full the larder of the place a person lives in is (1: all its folk want put by); undefined where no store stands. */
export function larderAt(state: SimState, c: Content, npc: Entity): number | undefined {
  if (!npc.npc || homeRealm(c, npc) !== state.realm || !storesOf(state, c, npc.npc.locationId).length) return undefined;
  const { w, goods } = lookAt(state, c, npc.npc.locationId);
  return foodIn(c, goods) / Math.max(1, w.larder);
}

/** `more`: as if so many more of it lay there already (what a seller would bring in), so nobody gains by emptying a rack and selling it back. */
/** The price factor for a thing at the place a person lives: what it is worth in that country, and how short of it they are. */
export function dearAt(state: SimState, c: Content, npc: Entity, id: ItemId, more = 0): number {
  return id === c.rules.currency ? 1 : worthIn(c, waysBy(c, state, npc), id) * shortAt(state, c, npc, id, more);
}

/** How short of a thing the place a person lives is, as a price factor (1 where no store stands). */
export function shortAt(state: SimState, c: Content, npc: Entity, id: ItemId, more = 0): number {
  if (!npc.npc || homeRealm(c, npc) !== state.realm || !storesOf(state, c, npc.npc.locationId).length) return 1;
  const { w, goods } = lookAt(state, c, npc.npc.locationId);
  return scarcity(c, more > 0 ? [...goods, { id, count: more }] : goods, w, id);
}
