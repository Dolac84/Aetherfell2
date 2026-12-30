// A shop's errands done by hand (chores.ts): silver between till and town store, bought-in wares to the store, a healer's draught to the badly hurt, a guard's pick of better arms off the racks
import type { Entity, ItemId, SimContext, Vec2 } from '../../types';
import { addItem, countItem, removeItem } from '../../types';
import { fillText, itemDef, taleNo, thingDef, waysBy } from '../../content';
import { boughtIn, spareIn, storeNear, tillOf } from '../stores';
import { act } from '../acting';
import { hold, putOn } from '../rpg/gearHandling';
import { openStore } from './storeHands';
import { type Chore, takeInHand } from './chores';
import { type Senses, go, goVia } from './senses';

type Job = NonNullable<Chore>;
/** Hurt below this share of their health, a healer comes to them, from this far off. */
const SICK = 0.6;
const ROUNDS = 45;
/** How much more a piece must be worth than their own for a guard to change it. */
const BETTER = 1.25;

const near = (a: Vec2, b: Vec2, r: number): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= r;
const say = (ctx: SimContext, e: Entity, lines: readonly string[], item = ''): void => {
  const text = lines[(ctx.state.tick + e.id) % Math.max(1, lines.length)];
  if (text) ctx.emit({ type: 'say', speaker: e.id, text: fillText(text, { item }) });
};
const until = (ctx: SimContext, seconds: number): number => ctx.state.tick + 20 * seconds;

/** Someone of their place badly hurt near by, whom nobody is bringing a draught yet, and a draught on the rack for them. */
export function nurseNow(s: Senses): Job | undefined {
  const { me, ctx } = s;
  const gives = me.npc ? ctx.content.roles[me.npc.role]?.trade?.tend?.gives : undefined;
  if (!gives || !me.npc) return undefined;
  const draught = me.npc.stock.find((i) => i.id === gives || i.id.startsWith(`${gives}^`))?.id;
  if (!draught) return undefined;
  const about = ctx.query.near(me.pos.x, me.pos.y, ROUNDS);
  // One draught at a time: a second while the first still works turns the stomach.
  const works = (itemDef(ctx.content, draught)?.use ?? []).flatMap((f) => (f.type === 'status' ? [f.id] : []));
  const sick = about.find((o) => o !== me && !o.dead && !works.some((id) => (o.status[id] ?? 0) > 0) && o.npc?.locationId === me.npc?.locationId && o.site !== undefined && o.hp < o.maxHp * SICK && o.ai?.mode !== 'attack' && o.ai?.mode !== 'flee' && !about.some((h) => h.ai?.chore?.job === 'nurse' && h.ai.chore.store === o.id));
  return sick ? { job: 'nurse', x: sick.pos.x, y: sick.pos.y, item: draught, n: 1, store: sick.id, until: until(ctx, 60) } : undefined;
}

/** Off the rack into the hand (the first step of carrying a ware anywhere). */
function takeUp(ctx: SimContext, me: Senses['me'], c: Job): boolean {
  if (c.got) return true;
  const n = Math.min(c.n ?? 1, countItem(me.npc?.stock ?? [], c.item ?? ''));
  if (!me.npc || !c.item || n <= 0 || !removeItem(me.npc.stock, c.item, n)) return false;
  addItem(me.actor.inventory, c.item, n);
  takeInHand(ctx, me, c.item);
  [c.n, c.got] = [n, true];
  return true;
}

/** What was carried leaves the hand and the bag; how many there were. */
function putDown(ctx: SimContext, me: Senses['me'], c: Job): number {
  let n = 0;
  if (!c.item) return 0;
  if (me.actor.weapon === c.item) {
    me.actor.weapon = null;
    ctx.emit({ type: 'equip', entity: me.id, item: null });
    n = 1;
  }
  const k = Math.min((c.n ?? 1) - n, countItem(me.actor.inventory, c.item));
  if (k > 0 && removeItem(me.actor.inventory, c.item, k)) n += k;
  delete c.got;
  return n;
}

/** The draught carried to them in hand and given: it does for them what it would do for you. */
export function nurse(s: Senses, c: Job): boolean {
  const { me, ctx } = s;
  const o = ctx.state.entities.get(c.store ?? -1);
  if (!o || o.dead || o.hp >= o.maxHp * 0.9 || !c.item || !takeUp(ctx, me, c)) return false;
  if (!near(o.pos, me.pos, 1.7)) return goVia(s, 'goto', { x: o.pos.x, y: o.pos.y });
  me.angle = Math.atan2(o.pos.y - me.pos.y, o.pos.x - me.pos.x);
  const id = c.item;
  if (putDown(ctx, me, c) <= 0) return false;
  act(ctx.state, me, 'reach', 1.4);
  act(ctx.state, o, 'eat', 2.7);
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: o.id }, effects: itemDef(ctx.content, id)?.use ?? [], source: me.id, from: null });
  ctx.emit({ type: 'consumed', entity: o.id, item: id, x: o.pos.x, y: o.pos.y, z: o.z + thingDef(ctx.content, o.def).body.height * 0.85 });
  say(ctx, me, ctx.content.talk.trade.fund.nurse);
  // (Watching it work, not reaching for the next before it has.)
  c.until = ctx.state.tick;
  return go(s, 'idle', null);
}

/** At their place of work: the till low or full, the rack crowded with what was bought in, or (the watch) a better piece hanging on some rack than their own. */
export function shopNow(s: Senses, reach: number, spot: Vec2): Job | undefined {
  const { me, ctx } = s;
  const { content, state } = ctx;
  const n = me.npc;
  if (!n) return undefined;
  if (content.roles[n.role]?.arms) return pickArms(s, reach);
  const st = storeNear(state, content, n.locationId, me.pos.x, me.pos.y, true);
  const till = st ? tillOf(content, st, me) : 0;
  if (!st || !till || !near(st.pos, me.pos, reach)) return undefined;
  const coin = content.rules.currency;
  const has = countItem(n.stock, coin);
  if (has < till / 2 && spareIn(content, st) > 0) return { job: 'fetch', x: spot.x, y: spot.y, item: coin, n: Math.min(till - has, spareIn(content, st)), store: st.id, until: until(ctx, 150) };
  const bring = (item: ItemId, k: number): Job => ({ job: 'bank', x: st.pos.x, y: st.pos.y, item, n: k, store: st.id, until: until(ctx, 120) });
  if (has > till * 1.5) return bring(coin, has - till);
  const over = boughtIn(content, me, waysBy(content, state, me));
  return over.length > content.rules.places.till.shelf && over[0] ? bring(over[0].id, over[0].count) : undefined;
}

/** To the store with it in hand, and in. */
export function bank(s: Senses, c: Job): boolean {
  const { me, ctx } = s;
  const st = ctx.state.entities.get(c.store ?? -1);
  if (!st?.stored || st.dead || !c.item || !takeUp(ctx, me, c)) return false;
  if (!near(st.pos, me.pos, thingDef(ctx.content, st.def).body.radius + 1.1)) return goVia(s, 'goto', { x: st.pos.x, y: st.pos.y });
  openStore(s, st);
  addItem(st.stored, c.item, putDown(ctx, me, c));
  return false;
}

/** The weapon that is their own, in hand or at the hip. */
const ownArm = (ctx: SimContext, e: Senses['me']): ItemId | null => e.actor.sheathed ?? (e.actor.weapon && itemDef(ctx.content, e.actor.weapon)?.category === 'weapon' ? e.actor.weapon : null);

/** What of theirs this would take the place of, if it is worth the change. */
function swaps(ctx: SimContext, me: Senses['me'], id: ItemId): { old: ItemId | undefined } | undefined {
  const d = itemDef(ctx.content, id);
  if (!d) return undefined;
  // Nothing is worth putting a dead one's own piece on the rack for.
  if (taleNo(me.actor.sheathed) !== undefined || taleNo(me.actor.weapon) !== undefined) return undefined;
  let old: ItemId | undefined;
  if (d.armour && thingDef(ctx.content, me.def).wears?.includes(d.armour.region)) old = me.worn?.[d.armour.region];
  else if (d.category === 'weapon' && d.weapon && !d.weapon.shoots && !d.ammo) old = ownArm(ctx, me) ?? undefined;
  else return undefined;
  return d.value > (old ? (itemDef(ctx.content, old)?.value ?? 0) : 0) * BETTER ? { old } : undefined;
}

function pickArms(s: Senses, reach: number): Job | undefined {
  const { me, ctx } = s;
  for (const o of ctx.query.near(me.pos.x, me.pos.y, reach)) {
    if (o.dead || !o.npc?.stock.length || o.npc.locationId !== me.npc?.locationId || o.errand) continue;
    const best = boughtIn(ctx.content, o, waysBy(ctx.content, ctx.state, o), true)
      .filter((i) => swaps(ctx, me, i.id))
      .sort((a, z) => (itemDef(ctx.content, z.id)?.value ?? 0) - (itemDef(ctx.content, a.id)?.value ?? 0))[0];
    if (best) return { job: 'arm', x: o.pos.x, y: o.pos.y, item: best.id, n: 1, store: o.id, until: until(ctx, 120) };
  }
  return undefined;
}

/** Over to the seller, their pick off the rack and onto the body, the old piece left in its place (the town paid for it when it was bought). */
export function armUp(s: Senses, c: Job): boolean {
  const { me, ctx } = s;
  const o = ctx.state.entities.get(c.store ?? -1);
  const rack = o?.npc?.stock;
  const swap = c.item && rack && countItem(rack, c.item) > 0 ? swaps(ctx, me, c.item) : undefined;
  if (!o || o.dead || !rack || !swap || !c.item) return false;
  if (!near(o.pos, me.pos, 1.9)) return goVia(s, 'goto', { x: o.pos.x, y: o.pos.y });
  me.angle = Math.atan2(o.pos.y - me.pos.y, o.pos.x - me.pos.x);
  if (!removeItem(rack, c.item, 1)) return false;
  act(ctx.state, me, 'reach', 1.4);
  const a = me.actor;
  addItem(a.inventory, c.item, 1);
  if (itemDef(ctx.content, c.item)?.armour) putOn(ctx, me, c.item);
  else {
    if (a.sheathed) addItem(a.inventory, a.sheathed, 1);
    a.sheathed = null;
    hold(ctx, me, c.item);
  }
  if (swap.old && removeItem(a.inventory, swap.old, 1)) addItem(rack, swap.old, 1);
  say(ctx, me, ctx.content.talk.trade.fund.arm, (itemDef(ctx.content, c.item)?.name ?? '').toLowerCase());
  return false;
}
