// Town stores caught up for time nobody saw (work's yield in, food eaten, racks filled), notes moving goods and silver, and quests put
import type { Content, Entity, ItemStack, PlaceBook, PlaceEventDef, PlaceNote, SimContext } from '../../types';
import { addItem, bareKind, countItem, removeItem, countKind, plainest } from '../../types';
import { fits, fromAfar, harvest, isYoung, itemDef, rackOf, ticksPerHour, wardOf, waysOf, yieldsOf } from '../../content';
import { makeRng } from '../rng';
import { boughtIn, foodIn, fortuneOf, isFood, roomIn, spareIn, storeNear, storesOf, takeFrom, tillOf, wantOf, wantsOf, type PlaceWants } from '../stores';
import { putQuests } from './placeQuests';
import { mendWants } from './aftermath';
import { catchUp } from '../world/placeSleep';
import { changeRacks } from '../racks';
import { dieAway, familyLife } from '../families';

/**
 * Runs with the records' upkeep (every `rules.places.every` ticks), only for places whose folk are about. A place's
 * stores are real chests (things with `store.common`): while folk are about everything going in or out is carried by
 * hand (sim/ai/chores.ts), so here each store only catches up time nobody saw (a gap past `goods.unseen` game hours,
 * at most `goods.most` days; a place out of sight a day at a time): its folk's yields in, makings made, food eaten, racks filled.
 */
export function keepStores(ctx: SimContext, bookOf: (id: number) => PlaceBook | undefined): void {
  const { state, content } = ctx;
  const homes = new Map<number, Entity[]>();
  for (const e of state.entities.values()) {
    if (!e.npc || e.dead || e.site === undefined || e.errand?.stage === 'lost') continue;
    const at = homes.get(e.npc.locationId);
    if (at) at.push(e);
    else homes.set(e.npc.locationId, [e]);
  }
  // Places out of sight live on too: their folk asleep in memory still work and eat by the clock, a day at a time.
  const about = new Set(homes.keys());
  for (const l of state.asleep.values()) for (const e of l) {
    if (!e.npc || e.dead || e.site === undefined || e.errand?.stage === 'lost') continue;
    const at = homes.get(e.npc.locationId);
    if (at) at.push(e);
    else homes.set(e.npc.locationId, [e]);
  }
  for (const [id, folk] of homes) {
    const b = bookOf(id);
    if (!b) continue;
    // Each store keeps the folk who live nearest it (a city quarter's).
    const by = new Map<Entity, Entity[]>();
    for (const f of folk) {
      const s = storeNear(state, content, id, f.npc?.home.x ?? f.pos.x, f.npc?.home.y ?? f.pos.y);
      if (!s) continue;
      const l = by.get(s);
      if (l) l.push(f);
      else by.set(s, [f]);
    }
    for (const [s, mine] of by) keep(ctx, id, b, s, wantsOf(content, mine, waysOf(content, state.locations[id])), state.entities.get(s.id) !== s);
    if (about.has(id)) homeFromWork(ctx, b, folk.filter((f) => state.entities.get(f.id) === f), by, waysOf(content, state.locations[id]));
    familyLife(ctx, id, b, folk.filter((f) => !f.dead));
    if (about.has(id)) putQuests(ctx, id, b, folk.filter((f) => state.entities.get(f.id) === f));
  }
}

/** How much of a day's yield the season, the state of the fields and a share in the land leave this one. */
function reaps(ctx: SimContext, b: PlaceBook, store: Entity, f: Entity, folk: readonly Entity[], ways: ReturnType<typeof waysOf>): number {
  const { content, state } = ctx;
  const role = f.npc?.role ?? '';
  const fields = content.roles[role]?.fields && ways?.fields !== null ? Math.max(0, 1 - sowing(content, b) * content.rules.places.goods.field) * harvest(state.weather) : 1;
  return fields * (store.land ? Math.min(1, (store.land[role] ?? 0) / (handsOf(content, folk)[role] ?? 1)) : 1);
}

/**
 * Folk with a traveller about work by hand, but their hands do only the part of it that happens in sight (a ripe row, a
 * fish). As the afternoon ends each comes home with the rest of their day's work on their back, and walks it to the store.
 */
function homeFromWork(ctx: SimContext, b: PlaceBook, folk: readonly Entity[], by: ReadonlyMap<Entity, Entity[]>, ways: ReturnType<typeof waysOf>): void {
  const { state, content } = ctx;
  const { day, time } = state.weather;
  if (b.worked === undefined || time < content.rules.day.afternoonUntil || b.worked >= day) {
    b.worked ??= time < content.rules.day.afternoonUntil ? day - 1 : day;
    return;
  }
  b.worked = day;
  for (const [store, mine] of by) for (const f of mine) {
    if (!f.npc || !f.actor || f.errand || !folk.includes(f)) continue;
    const did = f.npc.brought ?? {};
    delete f.npc.brought;
    const share = reaps(ctx, b, store, f, mine, ways);
    for (const y of yieldsOf(content, f.npc.role, ways)) {
      const left = y.count * share - (did[y.id] ?? 0);
      const n = Math.floor(left) + (left > 0 && ctx.rng.chance(left - Math.floor(left)) ? 1 : 0);
      if (n > 0) addItem(f.actor.inventory, y.id, n);
    }
  }
}

function keep(ctx: SimContext, id: number, b: PlaceBook, store: Entity, w: PlaceWants, away: boolean): void {
  const { state, content } = ctx;
  const G = content.rules.places.goods;
  const ways = waysOf(content, state.locations[id]);
  const goods = (store.stored ??= []);
  if (store.fed === undefined) {
    store.fed = state.tick;
    // Bread, or what their country eats, or below the land what its own folk live off.
    const own = w.folk.flatMap((f) => content.roles[f.npc?.role ?? '']?.yields ?? []).find((y) => isFood(content, y.id))?.id;
    put(goods, (content.realms[state.realm]?.ground === 'surface' ? undefined : own) ?? ways?.larder ?? G.food, w.larder);
    for (const [item, n] of w.want) if (!fromAfar(content, ways, item)) put(goods, item, Math.floor(n * G.start));
    store.founded = Math.round(w.folk.length * content.rules.places.purse);
    store.land = handsOf(content, w.folk);
    const q = w.folk.flatMap((f) => wardOf(content, f)?.wealth ?? []);
    put(goods, content.rules.currency, Math.round(store.founded * fortuneOf(state, content, id, q.length ? q.reduce((a, z) => a + z, 0) / q.length : undefined)));
    for (const f of w.folk) if (f.npc && !countItem(f.npc.stock, content.rules.currency)) put(f.npc.stock, content.rules.currency, tillOf(content, store, f));
    return;
  }
  const gap = state.tick - store.fed;
  if (away && gap < 24 * ticksPerHour(content)) return;
  store.fed = state.tick;
  if (gap < G.unseen * ticksPerHour(content)) return;
  const days = Math.min(G.most, gap / (ticksPerHour(content) * 24));
  const r = makeRng({ rng: (state.seed ^ Math.imul(id + 1, 0x165667b1) ^ Math.imul(store.id + 1, 0x2c1b3c6d) ^ state.tick) | 0 });
  // Whole portions only: what a day's work makes, rounded by a roll.
  const some = (n: number): number => Math.floor(n) + (r.chance(n - Math.floor(n)) ? 1 : 0);
  // The fields bring in what the season has ripe; burnt or reaped rows not yet sown again cut it.
  for (const f of w.folk) {
    const share = reaps(ctx, b, store, f, w.folk, ways);
    for (const y of yieldsOf(content, f.npc?.role, ways)) put(goods, y.id, some(y.count * days * share));
  }
  // Those who make to order make food and wares the store is short of from what it holds, `keep` a day each (a baker's bread from its grain).
  for (const f of w.folk) {
    const m = f.npc ? content.roles[f.npc.role]?.trade?.make : undefined;
    for (const rid of m?.recipes ?? []) {
      const rc = content.recipes[rid];
      const out = rc?.makes.item;
      if (!rc || !out || !m) continue;
      const per = rc.makes.count ?? 1;
      const short = isFood(content, out) ? w.larder - foodIn(content, goods) : (w.want.get(out) ?? 0) - countKind(goods, out);
      let times = Math.min(some(m.keep * days), Math.ceil(short / per));
      for (const t of rc.takes) times = Math.min(times, Math.floor(goods.reduce((n, st) => n + (fits(content, t, st.id) ? st.count : 0), 0) / t.count));
      if (times <= 0) continue;
      for (const t of rc.takes) {
        let left = t.count * times;
        for (const st of goods.filter((g) => fits(content, t, g.id))) {
          const k = Math.min(left, st.count);
          removeItem(goods, st.id, k);
          left -= k;
        }
      }
      put(goods, out, per * times);
    }
  }
  const want = some(w.folk.length * G.eat * days);
  const lack = eat(content, goods, want);
  if (lack > 0) state.queues.places.push({ place: id, what: 'hungry' });
  shareOut(ctx, b, w.folk, want > 0 ? lack / want : 0, days, r);
  for (const f of w.folk) {
    const rack = f.npc?.stock;
    if (!rack || !f.npc) continue;
    for (const s of rackOf(content, f.npc.role, ways, f.npc.ward)) {
      for (let from = plainest(goods, s.id); from; from = plainest(goods, s.id)) {
        const n = Math.min(s.count - countKind(rack, s.id), from.count);
        if (n <= 0 || !removeItem(goods, from.id, n)) break;
        addItem(rack, from.id, n);
      }
    }
  }
  // Tills are made up from the store or their takings put in it; wares bought in past what a rack has room for go to the store too.
  const coin = content.rules.currency;
  for (const f of w.folk) {
    const rack = f.npc?.stock;
    const till = tillOf(content, store, f);
    if (!rack || !till) continue;
    const short = Math.max(-countItem(rack, coin), Math.min(till - countItem(rack, coin), spareIn(content, store)));
    if (short > 0 && removeItem(goods, coin, short)) addItem(rack, coin, short);
    else if (short < 0 && removeItem(rack, coin, -short)) addItem(goods, coin, -short);
    const over = boughtIn(content, f, ways);
    for (const o of over.slice(0, Math.max(0, over.length - content.rules.places.till.shelf))) if (removeItem(rack, o.id, o.count)) addItem(goods, o.id, o.count);
  }
  changeRacks(content, w.folk, goods, store.founded ?? 0, days, r);
  // What they use up in their work (a guard's torches) is made up again.
  for (const f of w.folk) for (const id of new Set(f.npc ? content.roles[f.npc.role]?.tools ?? [] : [])) {
    if (!itemDef(content, id)?.burns || !f.actor) continue;
    const want = (content.roles[f.npc?.role ?? '']?.tools ?? []).filter((t) => t === id).length;
    for (let k = countKind(f.actor.inventory, id); k < want && removeItem(goods, id, 1); k++) addItem(f.actor.inventory, id, 1);
  }
  // What fire took is mended from the store: it keeps what that wants.
  for (const [k, n] of mendWants(content, b)) w.want.set(k, (w.want.get(k) ?? 0) + n);
  trim(content, goods, w, roomIn(content, store));
}

/** How many of these do each job that draws on the land. */
function handsOf(c: Content, folk: readonly Entity[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of folk) if (f.npc && c.roles[f.npc.role]?.yields) out[f.npc.role] = (out[f.npc.role] ?? 0) + 1;
  return out;
}

/** Who ate and who went without (the children first at the pot): the fed are eased, the rest grow hungrier, and those long starving weaken and die. */
function shareOut(ctx: SimContext, b: PlaceBook, folk: readonly Entity[], lack: number, days: number, r: ReturnType<typeof makeRng>): void {
  const { state, content } = ctx;
  const S = content.rules.family.starve;
  // What the children were not asked to go without falls on the rest.
  const short = Math.min(1, (lack * folk.length) / Math.max(1, folk.filter((f) => !isYoung(f)).length));
  for (const f of folk) {
    const asleep = state.entities.get(f.id) !== f;
    const hp = f.hp;
    const needs = f.actor?.sheet.needs;
    if (!needs || f.dead) continue;
    // (The meals are what says how hungry the time unseen left them, not the hours.)
    const before = needs.hunger ?? 0;
    if (asleep && !f.errand) catchUp(ctx, f);
    // Shares are uneven: some always find a crust, some never do.
    const less = isYoung(f) ? 0 : Math.min(1, short * r.range(0.6, 1.4));
    needs.hunger = less ? Math.min(1, before + content.rules.places.goods.pang * less * days) : Math.max(0, before - S.ease * days);
    if (!less || !asleep || f.errand || before < S.at || state.cheats?.noNeeds) continue;
    f.hp = Math.min(f.hp, hp) - f.maxHp * S.harm * less * days;
    if (f.hp <= 0) dieAway(ctx, b, f, 'starved');
  }
}

/** Portions eaten from the larder, plainest food first; returns what was still wanted. */
function eat(c: Content, goods: ItemStack[], portions: number): number {
  let left = portions;
  const food = goods.filter((s) => isFood(c, s.id)).sort((a, z) => itemValue(c, a.id) - itemValue(c, z.id));
  for (const s of food) {
    if (left <= 0) break;
    const n = Math.min(left, s.count);
    removeItem(goods, s.id, n);
    left -= n;
  }
  return left;
}

/** A store holds what it has room for: food up to `room`, `cap` times what is wanted of a ware, `loose` of anything nobody keeps (silver is kept). */
function trim(c: Content, goods: ItemStack[], w: PlaceWants, room: number): void {
  const G = c.rules.places.goods;
  let spoil = foodIn(c, goods) - room;
  // Every quality and make of a ware counts together.
  const kept = new Map<string, number>();
  for (const s of [...goods]) {
    if (s.id === c.rules.currency) continue;
    const kind = bareKind(s.id);
    const had = kept.get(kind) ?? 0;
    const over = isFood(c, s.id) ? Math.min(s.count, Math.max(0, spoil)) : Math.min(s.count, had + s.count - Math.max(wantOf(w, s.id) * G.cap, G.loose));
    kept.set(kind, had + s.count - Math.max(0, over));
    if (isFood(c, s.id)) spoil -= over;
    if (over > 0) removeItem(goods, s.id, over);
  }
}

/**
 * A note's goods and silver, in the stores themselves (awake or asleep; a place with none standing yet keeps nothing):
 * brought home (`goods`, into the store nearest the middle), carried off by raiders (`take`: a share of every store),
 * or paid in or out (`coin`, `pay`). Up close (`byHand`) raiders carry off what they really took instead.
 */
export function moveGoods(ctx: SimContext, n: PlaceNote, def: PlaceEventDef): void {
  const { state, content } = ctx;
  const loc = state.locations[n.place];
  const all = storesOf(state, content, n.place);
  const home = loc ? storeNear(state, content, n.place, loc.pos.x, loc.pos.y) : all[0];
  if (!home) return;
  const goods = (home.stored ??= []);
  for (const s of n.goods ?? []) put(goods, s.id, s.count);
  if (def.take && !n.byHand) for (const e of all) for (const s of [...(e.stored ?? [])]) removeItem(e.stored ?? [], s.id, Math.round(s.count * def.take));
  const coin = (def.coin ?? 0) + (n.pay ?? 0);
  if (coin > 0) put(goods, content.rules.currency, coin);
  else if (coin < 0) takeFrom(state, content, n.place, content.rules.currency, -coin);
}

const put = (goods: ItemStack[], id: string, n: number): void => {
  if (n > 0) addItem(goods, id, n);
};
const itemValue = (c: Content, id: string): number => itemDef(c, id)?.value ?? 0;

/** Field spots burnt or reaped in a place and not yet sown again (they grow back once sown: their tile changes `later`). */
export function sowing(c: Content, b: PlaceBook): number {
  const s = b.burnt ?? [];
  let n = 0;
  for (let i = 4; i < s.length; i += 5) if (c.tiles[s[i] ?? 0]?.later) n++;
  return n;
}
