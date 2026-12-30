// Robbers at sea: a ship that lives by it gives chase to what sails near, lays alongside, throws her grapnel, and once nobody aboard stands against her boarders takes what is in the hold
import type { Entity, Group, ItemStack, JourneyDef, SimContext } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { fillText, itemDef, thingDef } from '../../content';
import { act } from '../acting';
import { livedIn } from '../homes';
import { foul } from '../adrift';
import { aboard, offHull } from '../hullRoom';
import { hullLight, litSight } from '../lightAt';
import { tellAboard } from './floating';
import { heave, heldFast } from './grapnel';
import { holdOf } from './netting';
import { haulIn } from './tether';

/** Seen by her this far off when she is out for it, and when only passing; past `LOST` she gives a chase up (m). */
const EYE = 330;
const GLANCE = 170;
const LOST = 380;
/** The share of that a ship showing no light is seen from after dark: shutter the lamps and slip away. */
const UNLIT = 0.3;
/** And the share left in the thickest rain: steer into a squall and be gone. */
const RAIN = 0.35;
/** Ticks she keeps up a chase, and a fight once she has hold. */
const CHASE = 3600;
const FIGHT = 2400;
/** Gap between the hulls her grapnel is thrown over, and how near the hold a boarder stands to empty it (m). */
const THROW = 9;
const HAND = 3.2;
/** She hails a craft with a traveller aboard from this near, goes for goods floating within `BAIT` worth `WORTH`, and never comes within `HARBOUR` of a lived-in place's edge after one (m). */
const HAIL = 45;
const BAIT = 50;
const WORTH = 12;
const HARBOUR = 120;

/** The journey of its kind that preys on others, if it is that sort. */
const preys = (ctx: SimContext, f: Group): JourneyDef | undefined => ctx.content.groups[f.kind]?.journeys.map((id) => ctx.content.journeys[id]).find((j) => j?.to === 'prey');

/** How far off a robber makes her out now, of `m` metres by day. */
const seen = (ctx: SimContext, q: Entity, m: number): number => m * litSight(UNLIT, hullLight(ctx, q)) * (1 - (1 - RAIN) * foul(ctx, q.pos));

const groupOf = (ctx: SimContext, q: Entity): Group | undefined => ctx.state.groups?.list.find((g) => g.live?.[0] === q.id);

const travellers = (q: Entity, players: readonly Entity[]): Entity[] => players.filter((p) => p.aboard === q.id && !p.dead);

/** Under the eyes of a place's people. */
const harboured = (ctx: SimContext, q: Entity): boolean => ctx.state.locations.some((l) => Math.hypot(l.pos.x - q.pos.x, l.pos.y - q.pos.y) < l.radius + HARBOUR && livedIn(ctx.state, ctx.content, l));

/** Whether she is one to go after: a trader's or fisher's boat under way, or any other with a traveller in it. */
function fair(ctx: SimContext, q: Entity, j: JourneyDef, players: readonly Entity[]): boolean {
  const cd = q.craft && !q.dead && !q.craft.moor && (q.craft.flood ?? 0) < 0.8 ? thingDef(ctx.content, q.def).craft : undefined;
  if (!cd?.float) return false;
  // One drawn up on the land is nobody's prize.
  if (ctx.tiles.loaded(q.pos.x, q.pos.y) && ctx.tiles.ground(q.pos.x, q.pos.y) > ctx.tiles.waterLevel(q.pos.x, q.pos.y) - 0.2) return false;
  const g = groupOf(ctx, q);
  return g ? !!j.prey?.includes(g.kind) : travellers(q, players).length > 0 && !harboured(ctx, q);
}

/** Someone is after her: the ship that is. */
export function beset(ctx: SimContext, ship: Entity): Entity | undefined {
  return ctx.query.lively().find((o) => o.craft?.course?.by === ship.id && !o.dead);
}

/** Done with her: her line is let go, and she is left. */
function leave(ctx: SimContext, f: Group, ship: Entity): void {
  f.hit = true;
  for (const k of ['chase', 'terms', 'bait', 'many'] as const) delete f[k];
  for (const o of ctx.query.lively()) if (o.ai?.terms !== undefined && o.ai.terms === ship.craft?.course?.by) delete o.ai.terms;
  if (ship.craft?.course) delete ship.craft.course.by;
}

/** Near enough to shout: goods for lives. While nobody strikes one of hers, hers strike nobody aboard. */
function hail(ctx: SimContext, f: Group, ship: Entity, q: Entity, hands: readonly Entity[]): void {
  const L = ctx.content.talk.sea;
  const head = hands.filter((h) => h.aboard === ship.id).sort((a, b) => Math.hypot(a.pos.x - q.pos.x, a.pos.y - q.pos.y) - Math.hypot(b.pos.x - q.pos.x, b.pos.y - q.pos.y))[0];
  if (!head) return;
  f.terms = 'offered';
  f.many = hands.length;
  for (const h of hands) {
    if (h.ai) h.ai.terms = q.id;
    if (h.actor) h.actor.lastAttacker = null;
  }
  head.angle = Math.atan2(q.pos.y - head.pos.y, q.pos.x - head.pos.x);
  act(ctx.state, head, 'shout', 2.5);
  ctx.emit({ type: 'say', speaker: head.id, text: L.hail[ctx.rng.int(L.hail.length)] ?? '' });
  tellAboard(ctx, q, L.terms);
}

/** One of hers struck by someone of the other craft, or fewer of them than there were: no more terms. */
function spurned(ctx: SimContext, f: Group, q: Entity, hands: readonly Entity[]): void {
  const by = hands.find((h) => {
    const o = ctx.state.entities.get(h.actor?.lastAttacker ?? -1);
    return !!o && (!!o.player || o.aboard === q.id) && o.faction !== h.faction;
  });
  if (!by && hands.length >= (f.many ?? 0)) return;
  f.terms = 'broken';
  for (const h of hands) if (h.ai) delete h.ai.terms;
  const L = ctx.content.talk.sea.broken;
  const says = by ?? hands[0];
  if (says) ctx.emit({ type: 'say', speaker: says.id, text: L[ctx.rng.int(L.length)] ?? '' });
}

/** Goods thrown over the side to her, still afloat: she turns off the chase and fishes them out. */
function baited(ctx: SimContext, f: Group, ship: Entity, q: Entity, hands: readonly Entity[]): Entity | undefined {
  const near = (o: Entity): number => Math.hypot(o.pos.x - ship.pos.x, o.pos.y - ship.pos.y);
  const afloat = (o: Entity | undefined): o is Entity => !!o?.item && !o.dead && o.heldBy === null && o.aboard === undefined && near(o) < BAIT && o.z > ctx.tiles.waterLevel(o.pos.x, o.pos.y) - 1 && !!ctx.tiles.info(o.pos.x, o.pos.y).liquid;
  const was = ctx.state.entities.get(f.bait ?? -1);
  let o = afloat(was) ? was : undefined;
  if (!o) {
    delete f.bait;
    o = ctx.query.near(ship.pos.x, ship.pos.y, BAIT).filter((e) => afloat(e) && (itemDef(ctx.content, e.item?.id ?? '')?.value ?? 0) * (e.item?.count ?? 0) >= WORTH).sort((a, b) => near(a) - near(b))[0];
    if (!o) return undefined;
    f.bait = o.id;
    tellAboard(ctx, q, ctx.content.talk.sea.bait);
  }
  const cd = thingDef(ctx.content, ship.def).craft;
  // The same hook on a line draws it in.
  if (!o.item || !cd || offHull(ship, cd, o.pos.x, o.pos.y) > THROW) return o;
  const at = o.pos;
  const hand = hands.filter((h) => h.aboard === ship.id).sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.y - at.y) - Math.hypot(b.pos.x - at.x, b.pos.y - at.y))[0];
  if (hand) act(ctx.state, hand, 'reach', 1.4);
  const hold = holdOf(ctx, ship);
  if (hold) addItem((hold.stored ??= []), o.item.id, o.item.count);
  o.dead = true;
  delete f.bait;
  return undefined;
}

/** What they take from those who stood aside: the best of the hold, half its worth, and half the silver on each traveller. */
function toll(ctx: SimContext, ship: Entity, q: Entity, from: Entity | undefined, to: Entity | undefined, players: readonly Entity[]): ItemStack[] {
  const worth = (s: ItemStack): number => s.count * (itemDef(ctx.content, s.id)?.value ?? 1);
  const goods = (from?.stored ?? []).filter((s) => s.count > 0).sort((a, b) => worth(b) - worth(a));
  const all = goods.reduce((n, s) => n + worth(s), 0);
  const took: ItemStack[] = [];
  let had = 0;
  for (const s of goods) {
    if (had * 2 >= all) break;
    took.push({ ...s });
    had += worth(s);
  }
  if (from && to) for (const s of took) if (removeItem(from.stored ?? [], s.id, s.count)) addItem((to.stored ??= []), s.id, s.count);
  const coin = ctx.content.rules.currency;
  for (const p of travellers(q, players)) {
    const n = Math.floor(countItem(bagOf(p), coin) / 2);
    if (n < 1 || !removeItem(bagOf(p), coin, n)) continue;
    if (to) addItem((to.stored ??= []), coin, n);
    took.push({ id: coin, count: n });
    ctx.emit({ type: 'dealt', a: ship.id, b: p.id, coin: true, x: p.pos.x, y: p.pos.y, z: p.z });
  }
  return took;
}

/** Everything in her hold (or what the terms were) goes over into theirs; the place she was bound for hears of it. */
function rob(ctx: SimContext, f: Group, ship: Entity, q: Entity, j: JourneyDef, players: readonly Entity[]): void {
  const from = holdOf(ctx, q);
  const to = holdOf(ctx, ship);
  const kept = f.terms === 'offered';
  const took = kept ? toll(ctx, ship, q, from, to, players) : (from?.stored ?? []).filter((s) => s.count > 0);
  if (!kept && from && to) {
    for (const s of took) addItem((to.stored ??= []), s.id, s.count);
    from.stored = [];
  }
  const g = groupOf(ctx, q);
  const L = ctx.content.talk.sea;
  tellAboard(ctx, q, took.length ? (kept ? L.spared : L.robbed) : L.nothing);
  if (g) {
    for (const [k, w] of Object.entries(j.robs ?? {})) if (k in g.needs) g.needs[k] = Math.min(1, (g.needs[k] ?? 0) + w);
    const note = ctx.content.journeys[g.journey]?.fails;
    const place = g.target ?? undefined;
    if (note && place !== undefined && ctx.state.locations[place]) ctx.state.queues.places.push({ place, what: note, by: g.name });
  }
  // Taken in passing, it still fills their want.
  if (ctx.content.journeys[f.journey] !== j) for (const [k, w] of Object.entries(j.eases)) if (k in f.needs) f.needs[k] = Math.max(0, (f.needs[k] ?? 0) - w);
}

/** One look of a robber's: true while a chase, a boarding or getting her people back has her, and her journey waits. */
export function hunt(ctx: SimContext, f: Group, ship: Entity, hands: readonly Entity[], players: readonly Entity[]): boolean {
  const j = preys(ctx, f);
  const c = ship.craft;
  if (!j || !c || c.moor) return false;
  const { state } = ctx;
  const p = ship.pos;
  const far = (o: Entity): number => Math.hypot(o.pos.x - p.x, o.pos.y - p.y);
  const held = heldFast(ctx, ship);
  const boards = (h: Entity): boolean => !!ctx.content.crewPosts[h.crew?.post ?? '']?.boards;
  if (f.hit) {
    if (held === undefined) return false;
    // Her people first, then the line.
    if (f.chase === undefined) f.chase = state.tick;
    c.course = { x: p.x, y: p.y, land: false, slow: 0 };
    if (hands.some((h) => h.aboard === held) && state.tick - f.chase < CHASE / 6) return true;
    for (const o of ctx.query.near(p.x, p.y, 40)) if (o.tether?.craft === ship.id && o.tether.bit) o.tether.reel = true;
    delete f.chase;
    return false;
  }
  if (!hands.some(boards)) return false;
  const had = c.course?.by === undefined ? undefined : state.entities.get(c.course.by);
  let q = had && (held === had.id || (far(had) < seen(ctx, had, LOST) && fair(ctx, had, j, players))) ? had : undefined;
  if (had && !q) {
    if (far(had) < LOST) tellAboard(ctx, had, fillText(ctx.content.talk.sea[harboured(ctx, had) ? 'harbour' : foul(ctx, had.pos) > 0.4 ? 'squall' : 'slipped'], { ship: thingDef(ctx.content, ship.def).name }));
    leave(ctx, f, ship);
    return false;
  }
  if (!q) {
    const eye = ctx.content.journeys[f.journey] === j ? EYE : GLANCE;
    let bd = eye;
    for (const o of ctx.query.lively()) if (o !== ship && o.craft && far(o) < bd && fair(ctx, o, j, players) && far(o) < seen(ctx, o, eye) && !beset(ctx, o)) [q, bd] = [o, far(o)];
    if (!q) return false;
    f.chase = state.tick;
    tellAboard(ctx, q, fillText(ctx.content.talk.sea.chased, { ship: thingDef(ctx.content, ship.def).name }));
  }
  const qd = thingDef(ctx.content, q.def).craft;
  if (!qd) return false;
  const own = travellers(q, players).length > 0;
  if (own && f.terms === undefined && held !== q.id && offHull(q, qd, p.x, p.y) < HAIL) hail(ctx, f, ship, q, hands);
  if (f.terms === 'offered') spurned(ctx, f, q, hands);
  const bait = own && held !== q.id ? baited(ctx, f, ship, q, hands) : undefined;
  c.course = { x: (bait ?? q).pos.x, y: (bait ?? q).pos.y, land: false, by: q.id };
  if (bait) return true;
  // The stroke they row to, once she is close enough to mean it.
  if (held !== q.id && far(q) < HAIL * 4 && hands[0]) ctx.emit({ type: 'drum', entity: hands[0].id, x: p.x, y: p.y, z: ship.z + 1 });
  const long = state.tick - (f.chase ?? state.tick);
  if (held !== q.id) {
    if (long > CHASE) {
      leave(ctx, f, ship);
      return false;
    }
    // A hook that missed is wound in for another throw.
    const hook = ctx.query.near(p.x, p.y, 40).find((o) => o.tether?.craft === ship.id && thingDef(ctx.content, o.def).hooks);
    if (hook && hook.aboard !== ship.id && !hook.tether?.reel && Math.abs(hook.vz) < 1) haulIn(ctx, ship, hook.def);
    // (With all her boarders over already, whoever is left aboard throws.)
    const off = (h: Entity): number => offHull(q, qd, h.pos.x, h.pos.y);
    const thrower = hands.filter((h) => h.aboard === ship.id && off(h) < THROW).sort((a, b) => Number(boards(b)) - Number(boards(a)) || off(a) - off(b))[0];
    if (thrower) {
      const deck = [...(qd.walk?.points ?? [])].map((w) => ({ ...aboard(q, qd, w[0], w[1]), z: q.z + w[2] + 0.2 })).sort((a, b) => Math.hypot(a.x - thrower.pos.x, a.y - thrower.pos.y) - Math.hypot(b.x - thrower.pos.x, b.y - thrower.pos.y))[0];
      if (deck && heave(ctx, ship, thrower, { ...deck, vx: q.craft?.vel.x ?? 0, vy: q.craft?.vel.y ?? 0 })) f.chase = Math.max(f.chase ?? 0, state.tick - CHASE + FIGHT);
    }
    return true;
  }
  const over = hands.filter((h) => h.aboard === q.id);
  const stands = f.terms !== 'offered' && ctx.query.near(q.pos.x, q.pos.y, 20).some((o) => o.aboard === q.id && !o.dead && (!!o.player || o.crew?.craft === q.id));
  const hold = holdOf(ctx, q);
  if (over.length && ((!stands && (!hold || over.some((h) => Math.hypot(h.pos.x - hold.pos.x, h.pos.y - hold.pos.y) < HAND))) || long > CHASE)) {
    rob(ctx, f, ship, q, j, players);
    leave(ctx, f, ship);
  } else if (long > CHASE) leave(ctx, f, ship);
  return true;
}
