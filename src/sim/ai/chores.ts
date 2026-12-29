// Work done by hand with real things: reaping ripe crops with the tool for them, carrying the yield (and spare food) to the place's store, fetching the rack's stock from it, and going over to the bench or fire their craft wants
import type { BehaviourDef, Entity, ItemId, SimContext } from '../../types';
import { atWork } from '../rpg/crafting';
import { addItem, countItem, removeItem, countKind, plainest } from '../../types';
import { dirAngle, fireIn, hauntNow, isNight, itemDef, madeCount, shortOf, spotYield, thingDef, waysBy, workplaceIn, yieldsOf } from '../../content';
import { isFood, rackWants, spareIn, storeNear } from '../stores';
import { fishable } from '../shoals';
import { fishFrom, rodOn } from './anglers';
import { openStore } from './storeHands';
import { chop, isTimber, stoke, woodChore } from './woodwork';
import { armUp, bank, nurse, nurseNow, shopNow } from './shopHands';
import { type Senses, go, goVia } from './senses';

type Def = Extract<BehaviourDef, { do: 'chores' }>;
const HUNGER = 'hunger';

export type Chore = NonNullable<Entity['ai']>['chore'];

/**
 * One job at a time (`ai.chore`), each seen through with real things in the hands:
 * - reap: by a ripe crop near where the day has them (tiles with `sown` and a `yield`), with the tool it yields to taken
 *   in hand, they stand off it and swing until it gives, then pick up what fell;
 * - angle: at water with a rod, they cast out over it and fish until they have a load;
 * - haul: carrying `load` of what their job yields (or some, once nothing is left to reap), they walk it to the nearest
 *   store of their place holding one in hand and put it all in;
 * - fetch: at their work with the rack short of what their role keeps (or their recipes take) and the store holding
 *   it, they walk there, take it, and carry it back in hand to the rack.
 * - feed: hungry with no food on them, they walk to the nearest store that has some and take what they keep on them.
 * - bank, nurse, arm: a seller's takings and bought-in wares to the store, a healer's draught to the badly hurt, a guard's pick of the racks (shopHands.ts).
 * Done, or past `until`, the hands go back to what they held before.
 */
export function chores(s: Senses, b: Def): boolean {
  const { me, ctx } = s;
  const n = me.npc;
  if (!n || me.errand || atWork(ctx, me) || me.actor.holding !== null || me.ai.tend) return false;
  const c = me.ai.chore;
  const night = isNight(ctx.content.rules.day, ctx.state.weather);
  // The fire at home is seen to at any hour they are up.
  if (!c && ctx.rng.chance(b.chance)) {
    const w = woodChore(ctx, me, night);
    if (w) return start(s, w);
  }
  // Night is for going home: a chore under way is put down (what was carried stays carried) and none starts.
  if (night && c?.job !== 'stoke') {
    if (c) end(ctx, me);
    return false;
  }
  if (c && ctx.state.tick < c.until) {
    const done = doing(s, c);
    if (done !== false) return true;
  }
  if (c) end(ctx, me);
  // Hungry with nothing of their own to eat: a portion out of the store comes before any work.
  if ((me.actor.sheet.needs?.[HUNGER] ?? 0) >= b.hungry && !me.actor.inventory.some((it) => isFood(ctx.content, it.id))) {
    const st = storeNear(ctx.state, ctx.content, n.locationId, me.pos.x, me.pos.y, true, (o) => !!o.stored?.some((it) => isFood(ctx.content, it.id)));
    if (st) return start(s, { job: 'feed', x: st.pos.x, y: st.pos.y, store: st.id, until: ctx.state.tick + 20 * 150 });
  }
  const sick = nurseNow(s);
  if (sick) return start(s, sick);
  const carried = yieldsIn(s);
  // A full load, or food past their own (bought in), goes to the store straight away; other work starts now and then.
  const due = carried >= b.load || carried > yieldsOnly(s);
  if (!due && !ctx.rng.chance(b.chance)) return false;
  const spot = n.haunts[hauntNow(ctx.content, ctx.state, me)] ?? n.home;
  const rod = carried < b.load && Math.hypot(spot.x - me.pos.x, spot.y - me.pos.y) < 9 && rodOn(ctx, me) ? fishable(ctx, me.pos.x, me.pos.y) : null;
  if (rod !== null && !due) return start(s, { job: 'angle', x: me.pos.x + Math.cos(rod) * 7, y: me.pos.y + Math.sin(rod) * 7, until: ctx.state.tick + 20 * 240 });
  const crop = carried < b.load ? ripeNear(ctx, me, spot.x, spot.y, b.field) : undefined;
  if (crop && !due) return start(s, { job: 'reap', x: crop.x, y: crop.y, until: ctx.state.tick + 20 * 60 });
  if (carried > 0) {
    const st = storeNear(ctx.state, ctx.content, n.locationId, me.pos.x, me.pos.y, true);
    if (st && Math.hypot(st.pos.x - me.pos.x, st.pos.y - me.pos.y) <= b.reach) return start(s, { job: 'haul', x: st.pos.x, y: st.pos.y, store: st.id, until: ctx.state.tick + 20 * 120 });
  }
  if (Math.hypot(spot.x - me.pos.x, spot.y - me.pos.y) > 3) return false;
  const shop = shopNow(s, b.reach, spot);
  if (shop) return start(s, shop);
  const bench = benchNow(ctx, me);
  if (bench) return start(s, { job: 'make', x: bench.pos.x, y: bench.pos.y, store: bench.id, until: ctx.state.tick + 20 * 20 });
  const st = storeNear(ctx.state, ctx.content, n.locationId, me.pos.x, me.pos.y, true);
  if (!st || Math.hypot(st.pos.x - me.pos.x, st.pos.y - me.pos.y) > b.reach) return false;
  for (const [id, want] of rackWants(ctx.content, me, waysBy(ctx.content, ctx.state, me))) {
    const from = plainest(st.stored ?? [], id);
    const k = Math.min(want - countKind(n.stock, id), from?.count ?? 0);
    if (from && k > 0) return start(s, { job: 'fetch', x: spot.x, y: spot.y, item: from.id, n: k, store: st.id, until: ctx.state.tick + 20 * 150 });
  }
  return false;
}

const doing = (s: Senses, c: NonNullable<Chore>): boolean =>
  c.job === 'stoke' ? stoke(s, c) : c.job === 'chop' ? chop(s, c, reap) : c.job === 'reap' ? reap(s, c) : c.job === 'angle' ? fishFrom(s, c) : c.job === 'haul' ? haul(s, c) : c.job === 'feed' ? feed(s, c) : c.job === 'make' ? toBench(s, c) : c.job === 'bank' ? bank(s, c) : c.job === 'nurse' ? nurse(s, c) : c.job === 'arm' ? armUp(s, c) : fetch(s, c);

function start(s: Senses, c: NonNullable<Chore>): boolean {
  s.me.ai.chore = c;
  const done = doing(s, c);
  return done !== false || go(s, 'idle', null);
}

/** At the crop: tool in hand, stand off it so the swing comes down on it, swing; once it gives, pick up what fell. */
function reap(s: Senses, c: NonNullable<Chore>): boolean {
  const { me, ctx } = s;
  const to = { x: c.x + 0.5, y: c.y + 0.5 };
  const timber = c.job === 'chop';
  const goods = timber ? new Set([ctx.content.rules.firewood.log]) : yields(ctx, me);
  if (!(timber ? isTimber(ctx, c.x, c.y) : isRipe(ctx, c.x, c.y))) {
    const fell = ctx.query.near(to.x, to.y, timber ? 3.5 : 2).find((o) => o.item && !o.dead && o.heldBy === null && goods.has(o.item.id));
    if (!fell) return false;
    if (Math.hypot(fell.pos.x - me.pos.x, fell.pos.y - me.pos.y) > 1) return goVia(s, 'goto', { x: fell.pos.x, y: fell.pos.y });
    me.actor.wantPick = fell.id;
    return go(s, 'idle', null);
  }
  const tool = spotYield(ctx.content, ctx.tiles.info(c.x, c.y))?.tool;
  const own = tool ? [...me.actor.inventory.map((st) => st.id), ...(me.actor.weapon ? [me.actor.weapon] : [])].find((id) => itemDef(ctx.content, id)?.tool === tool) : undefined;
  if (!own) return false;
  const dx = me.pos.x - to.x;
  const dy = me.pos.y - to.y;
  const d = Math.hypot(dx, dy) || 1;
  // The swing bites the ground 1.2 m ahead: anywhere it lands in the crop's square will do.
  if (Math.abs(d - 1.2) > 0.4) return goVia(s, 'goto', { x: to.x + (dx / d) * 1.2, y: to.y + (dy / d) * 1.2 });
  takeInHand(ctx, me, own);
  const toward = Math.atan2(to.y - me.pos.y, to.x - me.pos.x);
  // The body turns at its own pace: a stroke begun before it has come round lands on whatever is there.
  const facing = Math.cos(me.angle - toward) > 0.95;
  me.angle = toward;
  const a = me.actor;
  // Never with someone in the way of the blade.
  const clear = !s.seen.some((o) => o.d < 2.4 && Math.cos(Math.atan2(o.e.pos.y - me.pos.y, o.e.pos.x - me.pos.x) - me.angle) > 0.3);
  // Somebody standing there: round to another side of it.
  if (!clear && !a.swing) {
    const round = Math.atan2(dy, dx) + 0.9;
    return goVia(s, 'goto', { x: to.x + Math.cos(round) * 1.2, y: to.y + Math.sin(round) * 1.2 });
  }
  if (clear && facing && !a.swing && !a.charge && a.wantSwing === null) {
    a.wantSwing = dirAngle('right');
    a.wantCharge = 0;
  }
  return go(s, 'idle', null);
}

/** One of the load in hand, to the store, and all of it in. */
function haul(s: Senses, c: NonNullable<Chore>): boolean {
  const { me, ctx } = s;
  const st = ctx.state.entities.get(c.store ?? -1);
  const mine = yields(ctx, me);
  const goes = forStore(ctx, me);
  const first = me.actor.inventory.find((it) => goes.has(it.id));
  // What is in hand on the way there is for the store (a yield, or spare food taken up for it).
  const held = me.actor.weapon !== null && (mine.has(me.actor.weapon) || isFood(ctx.content, me.actor.weapon));
  if (!st?.stored || st.dead || (!first && !held)) return false;
  if (first && !held) takeInHand(ctx, me, first.id);
  const reach = thingDef(ctx.content, st.def).body.radius + 1.1;
  if (Math.hypot(st.pos.x - me.pos.x, st.pos.y - me.pos.y) > reach) return goVia(s, 'goto', { x: st.pos.x, y: st.pos.y });
  me.angle = Math.atan2(st.pos.y - me.pos.y, st.pos.x - me.pos.x);
  openStore(s, st);
  for (const [id, n] of goes) {
    if (!removeItem(me.actor.inventory, id, n)) continue;
    addItem(st.stored, id, n);
    // Told off against the day's work they would else come home with (sim/places/placeGoods.ts).
    if (me.npc && mine.has(id)) (me.npc.brought ??= {})[id] = (me.npc.brought[id] ?? 0) + n;
  }
  if (me.actor.weapon && (mine.has(me.actor.weapon) || isFood(ctx.content, me.actor.weapon))) {
    addItem(st.stored, me.actor.weapon, 1);
    me.actor.weapon = null;
    ctx.emit({ type: 'equip', entity: me.id, item: null });
  }
  return false;
}

/** To the store for something to eat, the plainest first. */
function feed(s: Senses, c: NonNullable<Chore>): boolean {
  const { me, ctx } = s;
  const st = ctx.state.entities.get(c.store ?? -1);
  const food = (st?.stored ?? []).filter((it) => isFood(ctx.content, it.id)).sort((a, z) => (itemDef(ctx.content, a.id)?.value ?? 0) - (itemDef(ctx.content, z.id)?.value ?? 0))[0];
  if (!st?.stored || st.dead || !food) return false;
  if (Math.hypot(st.pos.x - me.pos.x, st.pos.y - me.pos.y) > thingDef(ctx.content, st.def).body.radius + 1.1) return goVia(s, 'goto', { x: st.pos.x, y: st.pos.y });
  me.angle = Math.atan2(st.pos.y - me.pos.y, st.pos.x - me.pos.x);
  const n = Math.min(food.count, ctx.content.rules.places.goods.own);
  openStore(s, st);
  if (removeItem(st.stored, food.id, n)) addItem(me.actor.inventory, food.id, n);
  return false;
}

/** To the store, take what the rack lacks (one in hand), back to the rack with it. */
function fetch(s: Senses, c: NonNullable<Chore>): boolean {
  const { me, ctx } = s;
  const id = c.item;
  if (!id || !me.npc) return false;
  if (!c.got) {
    const st = ctx.state.entities.get(c.store ?? -1);
    if (!st?.stored || st.dead) return false;
    const reach = thingDef(ctx.content, st.def).body.radius + 1.1;
    if (Math.hypot(st.pos.x - me.pos.x, st.pos.y - me.pos.y) > reach) return goVia(s, 'goto', { x: st.pos.x, y: st.pos.y });
    // (Silver: never the last the town keeps, whoever else has been at it since.)
    const k = Math.min(c.n ?? 1, id === ctx.content.rules.currency ? spareIn(ctx.content, st) : countItem(st.stored, id));
    if (k <= 0 || !removeItem(st.stored, id, k)) return false;
    c.n = k;
    openStore(s, st);
    addItem(me.actor.inventory, id, k);
    takeInHand(ctx, me, id);
    c.got = true;
  }
  if (Math.hypot(c.x - me.pos.x, c.y - me.pos.y) > 1.5) return goVia(s, 'goto', { x: c.x, y: c.y });
  // (Of silver only what was fetched: the rest in the bag is their own.)
  const have = id === ctx.content.rules.currency ? Math.min(countItem(me.actor.inventory, id), (c.n ?? 1) - (me.actor.weapon === id ? 1 : 0)) : countItem(me.actor.inventory, id);
  delete c.got;
  if (have > 0 && removeItem(me.actor.inventory, id, have)) addItem(me.npc.stock, id, have);
  if (me.actor.weapon === id) {
    addItem(me.npc.stock, id, 1);
    me.actor.weapon = null;
    ctx.emit({ type: 'equip', entity: me.id, item: null });
  }
  return false;
}

/** Metres off their spot a crafter looks for the bench, pot or fire their work wants. */
const BENCH = 10;
/** Close enough to work at it. */
const AT_BENCH = 1.6;

/** The bench, pot or fire of the first thing they could make now for their rack, when they do not stand at one already. */
function benchNow(ctx: SimContext, e: Entity): Entity | undefined {
  const mk = e.npc ? ctx.content.roles[e.npc.role]?.trade?.make : undefined;
  if (!mk || !e.npc) return undefined;
  let near: Entity[] | undefined;
  for (const id of mk.recipes) {
    const r = ctx.content.recipes[id];
    if (!r || (!r.at && !r.heat) || madeCount(ctx.content, e.npc.stock, r, id) >= mk.keep || shortOf(ctx.content, e.npc.stock, r)) continue;
    near ??= ctx.query.near(e.pos.x, e.pos.y, BENCH).sort((a, b) => Math.hypot(a.pos.x - e.pos.x, a.pos.y - e.pos.y) - Math.hypot(b.pos.x - e.pos.x, b.pos.y - e.pos.y));
    const o = r.at ? workplaceIn(ctx.content, near, e, r.at) : near.find((n) => fireIn(ctx.content, [n], e));
    if (o) return Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > AT_BENCH + thingDef(ctx.content, o.def).body.radius ? o : undefined;
  }
  return undefined;
}

/** Over to it, and there until the work takes hold (sim/rpg/crafting.ts crafterWork). */
function toBench(s: Senses, c: NonNullable<Chore>): boolean {
  const o = s.ctx.state.entities.get(c.store ?? -1);
  if (!o || o.dead) return false;
  if (Math.hypot(o.pos.x - s.me.pos.x, o.pos.y - s.me.pos.y) > AT_BENCH + thingDef(s.ctx.content, o.def).body.radius) return goVia(s, 'goto', { x: o.pos.x, y: o.pos.y });
  return go(s, 'idle', null);
}

/** The chore over: what is left in hand goes in the bag and the hand takes back what was put away for it. */
function end(ctx: SimContext, e: Entity): void {
  const c = e.ai?.chore;
  // Called away with the town's silver or a ware off the rack on them: it is still the rack's.
  if (c?.got && c.item && e.npc && e.actor) {
    let n = c.n ?? 1;
    if (e.actor.weapon === c.item) {
      addItem(e.npc.stock, c.item, 1);
      e.actor.weapon = null;
      n--;
    }
    const k = Math.min(n, countItem(e.actor.inventory, c.item));
    if (k > 0 && removeItem(e.actor.inventory, c.item, k)) addItem(e.npc.stock, c.item, k);
  }
  if (e.ai) delete e.ai.chore;
  emptyHand(ctx, e);
}

/** Takes an item from the bag into the hand; a weapon held goes to the hip (to come back after), anything else into the bag. */
export function takeInHand(ctx: SimContext, e: Entity, id: ItemId): void {
  const a = e.actor;
  if (!a || a.weapon === id || !removeItem(a.inventory, id, 1)) return;
  if (a.weapon) {
    if (!a.sheathed && itemDef(ctx.content, a.weapon)?.category === 'weapon') a.sheathed = a.weapon;
    else addItem(a.inventory, a.weapon, 1);
  }
  a.weapon = id;
  ctx.emit({ type: 'equip', entity: e.id, item: id });
}

/** What is held goes in the bag (a weapon stays), and a weapon put away for the work is drawn again. */
export function emptyHand(ctx: SimContext, e: Entity): void {
  const a = e.actor;
  if (!a) return;
  if (a.weapon && itemDef(ctx.content, a.weapon)?.category !== 'weapon') {
    addItem(a.inventory, a.weapon, 1);
    a.weapon = null;
  }
  if (!a.weapon && a.sheathed) {
    a.weapon = a.sheathed;
    a.sheathed = null;
  }
  ctx.emit({ type: 'equip', entity: e.id, item: a.weapon });
}

/** What their job brings into the store (their role's `yields`). */
function yields(ctx: SimContext, e: Entity): Set<ItemId> {
  return new Set((e.npc ? yieldsOf(ctx.content, e.npc.role, waysBy(ctx.content, ctx.state, e)) : []).map((y) => y.id));
}

/** What they carry that goes to the store: their job's yields, and food past the `own` portions they keep to eat (bought off a traveller, say). */
function forStore(ctx: SimContext, e: Entity): Map<ItemId, number> {
  const mine = yields(ctx, e);
  const out = new Map<ItemId, number>();
  let keep = ctx.content.rules.places.goods.own;
  for (const it of e.actor?.inventory ?? []) {
    // A traveller's food is their provisions, never the town's.
    if (isFood(ctx.content, it.id)) {
      if (e.ai?.band !== undefined && !mine.has(it.id)) continue;
      const k = Math.min(keep, it.count);
      keep -= k;
      if (it.count > k) out.set(it.id, (out.get(it.id) ?? 0) + it.count - k);
    } else if (mine.has(it.id)) out.set(it.id, (out.get(it.id) ?? 0) + it.count);
  }
  return out;
}

/** How many of their job's own yields they carry (in hand too). */
function yieldsOnly(s: Senses): number {
  const mine = yields(s.ctx, s.me);
  let k = s.me.actor.weapon && mine.has(s.me.actor.weapon) ? 1 : 0;
  for (const it of s.me.actor.inventory) if (mine.has(it.id)) k += it.count;
  return k;
}

function yieldsIn(s: Senses): number {
  const mine = yields(s.ctx, s.me);
  let k = s.me.actor.weapon && mine.has(s.me.actor.weapon) ? 1 : 0;
  for (const n of forStore(s.ctx, s.me).values()) k += n;
  return k;
}

const isRipe = (ctx: SimContext, x: number, y: number): boolean => {
  const inf = ctx.tiles.info(x + 0.5, y + 0.5);
  return inf.sown !== undefined && !!spotYield(ctx.content, inf) && !ctx.matter.cellAt(x + 0.5, y + 0.5, ctx.tiles.ground(x + 0.5, y + 0.5) + 0.2);
};

/** The ripe crop within `r` of a spot nearest the one who would reap it, if they carry the tool it yields to. */
function ripeNear(ctx: SimContext, e: Entity, x: number, y: number, r: number): { x: number; y: number } | undefined {
  const tools = new Set([...(e.actor?.inventory ?? []).map((st) => itemDef(ctx.content, st.id)?.tool), e.actor?.weapon ? itemDef(ctx.content, e.actor.weapon)?.tool : undefined].filter((t): t is string => !!t));
  if (!tools.size || !ctx.tiles.loaded(x, y)) return undefined;
  let best: { x: number; y: number } | undefined;
  let bd = Infinity;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  // One blade to a bed: what a neighbour is at is left to them.
  const taken = new Set(ctx.query.near(x, y, r + 4).flatMap((o) => (o !== e && !o.dead && o.ai?.chore?.job === 'reap' ? [`${o.ai.chore.x},${o.ai.chore.y}`] : [])));
  for (let j = -r; j <= r; j++) {
    for (let i = -r; i <= r; i++) {
      if (!isRipe(ctx, cx + i, cy + j) || taken.has(`${cx + i},${cy + j}`)) continue;
      const t = spotYield(ctx.content, ctx.tiles.info(cx + i + 0.5, cy + j + 0.5))?.tool;
      if (!t || !tools.has(t)) continue;
      const d = (cx + i + 0.5 - e.pos.x) ** 2 + (cy + j + 0.5 - e.pos.y) ** 2;
      if (d < bd) [best, bd] = [{ x: cx + i, y: cy + j }, d];
    }
  }
  return best;
}
