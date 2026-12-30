// After a raid or a fight: each place sends its folk to its fires, noises and dead, mends what fire and blows took of it, and looks out for its stolen goods (rules.after)
import type { Content, Entity, ItemId, Location, PlaceBook, SimContext, SimState } from '../../types';
import { act } from '../acting';
import { rouse } from '../rest';
import { GROUND_Z, bagOf, removeItem, plainest, ungraded } from '../../types';
import { bearing, handTaken, itemDef, dayPart, seasonWarmth, taleOf, ticksPerHour, yearIn } from '../../content';
import { dueFlowers, handOf, oldGraves } from '../graves';
import { familyName } from '../kin';
import { makeRng } from '../rng';
import { storeNear } from '../stores';
import { ripeOf } from '../hearts';
import { atDaybreak, bellOf, turnOut } from './bells';
import { ownerOf, placeAt } from '../whose';
import { booksHere, laidBy } from '../homes';
import { freeFolk, isFree } from '../gathering';
import { gaveWood } from '../hearthwood';
import { seenBy } from '../witness';
import { lockup } from './lockup';

/**
 * What happens there this tick (fires lit and burnt out, things smashed, deaths: ctx.heard and the kills) is sorted to
 * the place it happened in; every `rules.after.every` ticks each place with trouble sends the nearest of its free folk
 * (sim/ai/tending.ts does the job). Fires and noises are only kept in memory (they are over in minutes); the dead to
 * bury and the burnt spots to mend are kept in the place's record. Nothing happens unless something happened.
 */
interface Alarm {
  job: 'douse' | 'look' | 'ring';
  /** Ring: strokes still to come, whoever's hand. */
  n?: number;
  x: number;
  y: number;
  z: number;
  at: number;
}

const ALARMS = new WeakMap<SimState, Map<number, Alarm[]>>();
const ALARM_LIFE = 20 * 120;
const MOST_ALARMS = 6;

export function aftermath(ctx: SimContext, bookOf: (place: number) => PlaceBook | undefined): void {
  const { state, content } = ctx;
  const A = content.rules.after;
  if (ctx.heard.length || state.queues.kills.length || state.queues.places.length) heard(ctx, bookOf);
  if (state.tick % A.every !== 0) return;
  const alarms = ALARMS.get(state);
  if (alarms) for (const [place, list] of alarms) send(ctx, place, list, alarms);
  lockup(ctx);
  for (const l of atDaybreak(ctx)) toll(ctx, l);
  for (const [id, b] of booksHere(state, content)) {
    if (b.dead?.length) bury(ctx, id, b);
    keepGraves(ctx, id, b);
    gather(ctx, id, b);
    if (b.inHand) takeBack(ctx, b);
    if (b.burnt?.length && (b.mendAt ?? 0) <= state.tick) mend(ctx, id, b);
  }
}

/** This tick's fires, smashes and deaths, sorted to the places they happened in. */
function heard(ctx: SimContext, bookOf: (place: number) => PlaceBook | undefined): void {
  const { state, content } = ctx;
  const A = content.rules.after;
  const folkSide = content.rules.factions.folk;
  let alarms = ALARMS.get(state);
  const raise = (job: Alarm['job'], x: number, y: number, z: number): void => {
    const place = placeAt(ctx, x, y);
    if (place < 0) return;
    if (!alarms) ALARMS.set(state, (alarms = new Map()));
    const list = alarms.get(place) ?? [];
    if (list.some((a) => a.job === job && Math.abs(a.x - x) + Math.abs(a.y - y) < 6)) return;
    if (list.length >= MOST_ALARMS) list.shift();
    list.push({ job, x, y, z, at: state.tick });
    alarms.set(place, list);
  };
  for (const ev of ctx.heard) {
    if (ev.type === 'ignited') raise('douse', ev.x, ev.y, ev.z ?? GROUND_Z);
    else if (ev.type === 'rung' && ev.alarm) {
      const place = placeAt(ctx, ev.x, ev.y);
      const l = state.locations[place];
      if (!l) continue;
      const call = alarms?.get(place)?.find((a) => a.job === 'ring');
      if (call) call.n = (call.n ?? A.ring.strokes) - 1;
      // Rung with nothing wrong: someone comes to see why.
      if (!turnOut(ctx, l, ev)) raise('look', Math.floor(ev.x), Math.floor(ev.y), ev.z);
    } else if (ev.type === 'horn' && ev.says === 'charge') {
      // A raiders' horn over the fields is as good as the bell.
      const far = content.rules.senses.loud.horn ?? 0;
      for (const [id] of booksHere(state, content)) {
        const l = state.locations[id];
        if (l && Math.hypot(l.pos.x - ev.x, l.pos.y - ev.y) < l.radius + far) turnOut(ctx, l, l.pos);
      }
    } else if (ev.type === 'tileBroken') {
      // A crop cut where it will not grow back by itself (reaped wheat) is sown again; ground dug stays ground; what grows back by itself (mown grass) is nobody's loss; anything else broken is looked into.
      const was = content.tiles[ev.tile];
      if (was?.sown !== undefined) {
        if (was.breaksInto !== undefined && !content.tiles[was.breaksInto]?.later) burnt(ctx, bookOf, ev.x, ev.y, ev.z ?? GROUND_Z, 0, ev.tile, null);
      } else if (!handTaken(was) && was?.breaksInto !== ev.tile && content.tiles[was?.breaksInto ?? -1]?.later?.into !== ev.tile) {
        raise('look', ev.x, ev.y, ev.z ?? GROUND_Z);
        // What a traveller laid is theirs to mend.
        if (ownerOf(ctx, ev.x, ev.y, ev.z ?? GROUND_Z, ev.tile) >= 0) {
          const g = ev.gone ?? [ev.x, ev.y, GROUND_Z, 0];
          for (let i = 0; i < g.length; i += 4) burnt(ctx, bookOf, g[i] ?? 0, g[i + 1] ?? 0, g[i + 2] ?? 0, g[i + 3] ?? 0, ev.tile, 'broken');
        }
      }
    } else if (ev.type === 'took') stolen(ctx, bookOf, ev);
    else if (ev.type === 'returned') {
      broughtBack(ctx, bookOf, ev);
      gaveWood(ctx, ev);
    }
    else if (ev.type === 'burntOut' && ev.tile !== undefined) burnt(ctx, bookOf, ev.x, ev.y, ev.z ?? GROUND_Z, ev.shape ?? 0, ev.tile);
  }
  // A band at the edge of the place for real: someone runs to the bell.
  for (const n of state.queues.places) {
    const l = n.byHand && n.foe !== undefined ? state.locations[n.place] : undefined;
    const bell = l && bellOf(ctx, l);
    if (bell) raise('ring', Math.floor(bell.pos.x), Math.floor(bell.pos.y), bell.z);
  }
  for (const k of state.queues.kills) {
    const v = state.entities.get(k.victim);
    if (!v) continue;
    const at = { x: Math.floor(v.pos.x), y: Math.floor(v.pos.y), z: Math.floor(v.z) };
    if (v.npc && (v.faction === folkSide || v.npc.hired) && v.npc.name && placeAt(ctx, at.x, at.y) === v.npc.locationId) {
      const b = bookOf(v.npc.locationId);
      if (!b) continue;
      const dead = (b.dead ??= []);
      if (dead.length >= A.bury.most) dead.shift();
      const killer = handOf(ctx, k.killer);
      dead.push({ name: v.npc.name, ...at, role: v.npc.role, day: state.weather.day, how: k.burnt || (!v.actor?.lastAttacker && (v.status.burning ?? 0) > 0) ? 'burnt' : 'killed', ...(killer ? { killer } : {}) });
    } else raise('look', at.x, at.y, at.z);
  }
}

/** Raiders carrying off a place's goods by hand: it knows what it is missing. (What a traveller takes is the law's.) */
function stolen(ctx: SimContext, bookOf: (place: number) => PlaceBook | undefined, ev: { entity: number; place: number; item: ItemId; count: number; x: number; y: number; z: number }): void {
  const by = ctx.state.entities.get(ev.entity);
  const b = by && !by.player && !by.npc?.hired ? bookOf(ev.place) : undefined;
  if (!b || !by) return;
  cryStores(ctx, by, ev);
  const m = (b.missing ??= {});
  m[ev.item] = (m[ev.item] ?? 0) + ev.count;
  const kinds = Object.keys(m);
  if (kinds.length > ctx.content.rules.after.missing) delete m[kinds[0] ?? ''];
}

const CRIED = new WeakMap<SimState, Map<number, number>>();

/** Whoever sees the first of it shouts, and the watch leaves the street for the stores. */
function cryStores(ctx: SimContext, by: Entity, ev: { place: number; x: number; y: number; z: number }): void {
  const { state, content } = ctx;
  let cried = CRIED.get(state);
  if (!cried) CRIED.set(state, (cried = new Map()));
  const l = state.locations[ev.place];
  if (!l || state.tick - (cried.get(ev.place) ?? -Infinity) < ALARM_LIFE) return;
  const w = seenBy(ctx, ev.x, ev.y, ev.z, by, content.rules.factions.folk);
  if (!w) return;
  cried.set(ev.place, state.tick);
  const lines = content.talk.after.stores;
  ctx.emit({ type: 'say', speaker: w.id, text: lines[ctx.rng.int(lines.length)] ?? '' });
  act(state, w, 'shout', 2.5);
  turnOut(ctx, l, ev);
}

/**
 * Stolen goods let fall in or by the place (a raider cut down on the way off), and whatever has lain about its streets
 * with nobody's hand on it for `litter` hours (a dead man's purse, a burnt-out torch): the nearest free one of its folk
 * takes it to the store by hand, of an evening when the day's work is done.
 */
function gather(ctx: SimContext, place: number, b: PlaceBook): void {
  const { state, content } = ctx;
  const loc = state.locations[place];
  if (!loc || !ctx.tiles.loaded(loc.pos.x, loc.pos.y)) return;
  const old = dayPart(content.rules.day, state.weather) === 'evening' ? content.rules.after.litter * ticksPerHour(content) : Infinity;
  if (!b.missing && (old === Infinity || state.tick % (content.rules.after.every * 2) !== 0)) return;
  for (const o of ctx.query.near(loc.pos.x, loc.pos.y, loc.radius + content.rules.after.answer)) {
    // (What was laid by a grave stays there.)
    if (!o.item || o.dead || o.heldBy !== null || (o.item.id === content.rules.graves.flowers && byGrave(ctx, o)) || taleOf(state.ledger?.tales, o.item.id)?.laid) continue;
    if (!b.missing?.[o.item.id] && (laidBy(state, o) || o.age < old || Math.hypot(o.pos.x - loc.pos.x, o.pos.y - loc.pos.y) > loc.radius)) continue;
    const near = ctx.query.near(o.pos.x, o.pos.y, content.rules.after.answer);
    if (near.some((e) => e.ai?.tend?.from === o.id || e.ai?.raid)) continue;
    const st = storeNear(state, content, place, o.pos.x, o.pos.y, true);
    const e = freeFolk(ctx, place, o.pos.x, o.pos.y, 1)[0];
    if (!st || !e?.ai) continue;
    e.ai.tend = { job: 'gather', place, x: Math.floor(st.pos.x), y: Math.floor(st.pos.y), z: st.z, item: o.item.id, from: o.id, until: state.tick + 20 * 120 };
    e.ai.think = 0;
    return;
  }
}

/** Goods put into a place's store: if they are what it is missing (half of it or more), whoever brought them has its thanks. */
function broughtBack(ctx: SimContext, bookOf: (place: number) => PlaceBook | undefined, ev: { entity: number; place: number; item: ItemId; count: number; x: number; y: number }): void {
  const { state, content } = ctx;
  const by = state.entities.get(ev.entity)?.player?.name;
  const b = bookOf(ev.place);
  const lost = b?.missing?.[ev.item] ?? 0;
  if (!b?.missing || !lost) return;
  if (by === undefined) {
    if (ev.count >= lost) delete b.missing[ev.item];
    else b.missing[ev.item] = lost - ev.count;
    return;
  }
  if (ev.count * 2 < lost) b.missing[ev.item] = lost - ev.count;
  else {
    delete b.missing[ev.item];
    if (!Object.keys(b.missing).length) delete b.missing;
    state.queues.places.push({ place: ev.place, what: 'returned', by, got: `the ${itemDef(content, ev.item)?.name.toLowerCase() ?? 'goods'}` });
  }
  const saw = freeFolk(ctx, ev.place, ev.x, ev.y, 1)[0];
  const T = content.talk.after.thanks;
  if (saw) ctx.emit({ type: 'say', speaker: saw.id, text: T[saw.id % T.length] ?? '' });
}

/** A building part (or a crop) burnt out or broken in a place: kept to mend (or sow again, if its material can be) and told of. */
function burnt(ctx: SimContext, bookOf: (place: number) => PlaceBook | undefined, x: number, y: number, z: number, shape: number, burned: number, told: 'burnt' | 'broken' | null = 'burnt'): void {
  const { content } = ctx;
  const crop = content.tiles[burned]?.sown;
  const tile = crop ?? burned;
  const inf = content.tiles[tile];
  if (!inf || !(inf.material in content.rules.after.mend.cost) || (crop === undefined && z === GROUND_Z && inf.shape !== 'block' && inf.shape !== 'door')) return;
  // The fallen walls below stay fallen: only their beds are tended.
  if (crop === undefined && content.realms[ctx.state.realm]?.ground !== 'surface') return;
  const place = placeAt(ctx, x, y);
  const b = place >= 0 ? bookOf(place) : undefined;
  if (!b) return;
  const spots = (b.burnt ??= []);
  if (told && !damaged(content, spots)) ctx.state.queues.places.push({ place, what: told });
  if (spots.length / 5 < content.rules.after.mend.most) spots.push(x, y, z, shape, tile);
  b.mendAt ??= ctx.state.tick + ticksPerHour(content) / content.rules.after.mend.per;
}

/** Has a tool of this kind about them. */
export const carries = (ctx: SimContext, e: Entity, tool: string): boolean => (e.actor?.weapon ? itemDef(ctx.content, e.actor.weapon)?.tool === tool : false) || bagOf(e).some((s) => itemDef(ctx.content, s.id)?.tool === tool);

/** Fires and noises: up to `douse.crew` folk to a fire, one to see what a noise was. */
function send(ctx: SimContext, place: number, list: Alarm[], all: Map<number, Alarm[]>): void {
  const { state, content } = ctx;
  const A = content.rules.after;
  for (const a of [...list]) {
    const working = ctx.query.near(a.x + 0.5, a.y + 0.5, A.answer).filter((e) => e.ai?.tend?.place === place && e.ai.tend.job === a.job && Math.abs(e.ai.tend.x - a.x) + Math.abs(e.ai.tend.y - a.y) < 8).length;
    const want = a.job === 'douse' ? A.douse.crew : 1;
    const still = a.job === 'look' || (a.job === 'ring' ? (a.n ?? 1) > 0 : ctx.matter.get('fire', a.x, a.y, a.z) > 0 || working > 0);
    if (state.tick - a.at > ALARM_LIFE || !still || (a.job === 'look' && working > 0)) {
      list.splice(list.indexOf(a), 1);
      continue;
    }
    for (const e of freeFolk(ctx, place, a.x, a.y, want - working, a.job !== 'look', a.job === 'douse' ? (o) => carries(ctx, o, 'draw') : undefined)) {
      if (!e.ai) continue;
      rouse(ctx, e);
      const bell = a.job === 'ring' ? state.locations[place] && bellOf(ctx, state.locations[place]!) : undefined;
      if (a.job === 'ring' && !bell) continue;
      e.ai.tend = { job: a.job, place, x: a.x, y: a.y, z: a.z, until: state.tick + 20 * 90, ...(bell ? { from: bell.id, n: a.n ?? A.ring.strokes, stance: 'haul' } : {}) };
      e.ai.think = 0;
    }
    if (a.job === 'look' && working === 0) list.splice(list.indexOf(a), 1);
  }
  if (!list.length) all.delete(place);
}

/** Day breaks: whoever is nearest the bell gives it a few strokes. */
function toll(ctx: SimContext, l: Location): void {
  const bell = bellOf(ctx, l);
  const e = bell && freeFolk(ctx, l.id, bell.pos.x, bell.pos.y, 1, true)[0];
  if (!bell || !e?.ai) return;
  rouse(ctx, e);
  e.ai.tend = { job: 'ring', place: l.id, x: Math.floor(bell.pos.x), y: Math.floor(bell.pos.y), z: bell.z, from: bell.id, n: ctx.content.rules.after.ring.hour, hour: true, stance: 'haul', until: ctx.state.tick + 20 * 90 };
  e.ai.think = 0;
}

/** The first of a place's dead nobody has gone to: the nearest free one of its folk goes to them, then to their grave. */
function bury(ctx: SimContext, place: number, b: PlaceBook): void {
  const { state } = ctx;
  const loc = state.locations[place];
  if (!loc) return;
  for (const d of b.dead ?? []) {
    const by = d.by !== undefined ? state.entities.get(d.by) : undefined;
    if (by?.ai?.tend?.job === 'bury' && by.ai.tend.name === d.name) continue;
    // In the ground this very tick, only not yet written down.
    if (state.queues.places.some((n) => n.place === place && n.what === 'buried' && n.by === d.name)) continue;
    const e = freeFolk(ctx, place, d.x, d.y, 1, false, (o) => carries(ctx, o, 'dig'))[0];
    const spot = e ? graveSpot(ctx, loc, d.plot ?? b.graves ?? 0) : undefined;
    if (!e?.ai || !spot) return;
    // Taken over from another: the same grave.
    d.plot = spot.k;
    b.graves = Math.max(b.graves ?? 0, spot.k + 1);
    d.by = e.id;
    e.ai.tend = { job: 'bury', place, x: d.x, y: d.y, z: d.z, name: d.name, gx: spot.x, gy: spot.y, until: state.tick + 20 * 240 };
    e.ai.think = 0;
    return;
  }
}

/** Its old graves are there from the first; by day the kin of someone lying there go and pick flowers for them, where any are in bloom. */
function keepGraves(ctx: SimContext, place: number, b: PlaceBook): void {
  const { state, content } = ctx;
  const loc = state.locations[place];
  if (!loc || !ctx.tiles.loaded(loc.pos.x, loc.pos.y)) return;
  if (!b.plots) return void oldGraves(ctx, loc, (k) => graveSpot(ctx, loc, k));
  if (state.tick % (content.rules.after.every * 15) !== 0 || dayPart(content.rules.day, state.weather) === 'night') return;
  const R = content.rules.graves;
  for (const g of b.plots) {
    if (!dueFlowers(ctx, g)) continue;
    const kin = ctx.query.near(loc.pos.x, loc.pos.y, loc.radius + 20).filter((e) => !!e.npc && familyName(e.npc.name) === familyName(g.name));
    if (kin.some((e) => e.ai?.tend?.job === 'flowers')) return;
    // (Not on an empty belly, nor dead on their feet, nor halfway through their work.)
    const e = kin.find((o) => isFree(ctx, o, place) && !o.ai?.chore && !Object.values(o.actor?.sheet.needs ?? {}).some((n) => n > 0.6));
    const at = e && bloomNear(ctx, g.x, g.y, R.pick);
    if (!e?.ai || !at) continue;
    e.ai.tend = { job: 'flowers', place, name: g.name, x: at.x, y: at.y, z: GROUND_Z, gx: g.x, gy: g.y, until: state.tick + 20 * 200 };
    e.ai.think = 0;
    return;
  }
}

/** The nearest thing in flower to (x, y) that can be picked by hand (well in bloom: a fading one mostly gives nothing, and the walk is made again and again). */
function bloomNear(ctx: SimContext, x: number, y: number, r: number): { x: number; y: number } | undefined {
  const { tiles, content, state } = ctx;
  const F = content.rules.graves.flowers;
  let best: { x: number; y: number } | undefined;
  let bd = r * r;
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const d = i * i + j * j;
    if (d >= bd || !tiles.loaded(x + i, y + j)) continue;
    const inf = tiles.info(x + i, y + j);
    if (!handTaken(inf) || !inf.yield || !content.loot[inf.yield.loot]?.entries.some((l) => l.item === F)) continue;
    if (bearing(inf.yield.turn, state.weather, tiles.heat(x + i, y + j) - seasonWarmth(state.weather), yearIn(content.realms, state.realm)) > 0.6) [best, bd] = [{ x: x + i, y: y + j }, d];
  }
  return best;
}

/** Laid by a grave: nobody tidies it away. */
const byGrave = (ctx: SimContext, o: Entity): boolean => {
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (ctx.tiles.info(o.pos.x + i, o.pos.y + j).epitaph) return true;
  return false;
};

/** Where a place's next grave goes: rows past its edge, the way its seed picks, on open ground (`bury.on`). */
export function graveSpot(ctx: SimContext, loc: Location, from: number): { x: number; y: number; k: number } | undefined {
  const { tiles, content, state } = ctx;
  const B = content.rules.after.bury;
  const ang = makeRng({ rng: (state.seed ^ Math.imul(loc.id + 1, 0x3a8f05c5)) | 0 }).range(0, Math.PI * 2);
  const [ox, oy] = [Math.cos(ang), Math.sin(ang)];
  for (let k = from; k < from + B.row * 4; k++) {
    const r = loc.radius + B.out + Math.floor(k / B.row) * B.gap * 1.4;
    const side = ((k % B.row) - (B.row - 1) / 2) * B.gap;
    const x = Math.floor(loc.pos.x + ox * r - oy * side);
    const y = Math.floor(loc.pos.y + oy * r + ox * side);
    if (!tiles.loaded(x, y)) return undefined;
    const kind = tiles.kind(x, y);
    if (!B.on.some((n) => content.tileIds[n] === kind) || ctx.matter.solid(x, y, Math.floor(tiles.ground(x + 0.5, y + 0.5)))) continue;
    return { x, y, k };
  }
  return undefined;
}

/** What fell off a broken wall and still lies by it. */
const fallen = (ctx: SimContext, x: number, y: number, id: ItemId): Entity | undefined => ctx.query.near(x + 0.5, y + 0.5, ctx.content.rules.after.loose).find((o) => o.item && ungraded(o.item.id) === id && !o.dead && o.heldBy === null);

/** One burnt or reaped spot mended or sown by someone sent to fetch its cost from the store and do it; days behind with nobody about, the rest at once. */
function mend(ctx: SimContext, place: number, b: PlaceBook): void {
  const { state, content } = ctx;
  const M = content.rules.after.mend;
  const spots = b.burnt ?? [];
  const gap = ticksPerHour(content) / M.per;
  const behind = Math.floor((state.tick - (b.mendAt ?? state.tick)) / gap);
  // A spot that cannot be done yet (its ground not here, nothing in store for it) waits its turn at the back.
  let waits = 0;
  for (let n = 0; n <= behind && spots.length && waits < spots.length / 5; ) {
    const [x = 0, y = 0, z = 0, shape = 0, tile = 0] = spots;
    const cost = costOf(content, tile);
    // What a heart has already brought up again is not sown over.
    if (!cost || (z === GROUND_Z && ctx.tiles.loaded(x, y) && ripeOf(content, ctx.tiles.kind(x, y)) === ctx.tiles.kind(x, y)) || (z !== GROUND_Z && ctx.tiles.loaded(x, y) && ctx.matter.kind(x, y, z) !== -1)) {
      spots.splice(0, 5);
      continue;
    }
    const live = n === 0 && behind < 2;
    const store = ctx.tiles.loaded(x, y) ? storeNear(state, content, place, x, y, live) : undefined;
    // Nothing in store for it: what fell from it, if it still lies there, goes back up.
    const fell = !plainest(store?.stored ?? [], cost) && live ? fallen(ctx, x, y, cost) : undefined;
    const from = fell ?? store;
    const use = fell?.item?.id ?? plainest(store?.stored ?? [], cost)?.id;
    if (!from || !use) {
      spots.push(...spots.splice(0, 5));
      waits++;
      continue;
    }
    if (live) {
      const e = freeFolk(ctx, place, x, y, 1)[0];
      if (!e?.ai) {
        // The whole street asleep: it waits for the morning, not done by nobody.
        if (ctx.query.near(x, y, content.rules.after.answer).some((o) => o.ai?.asleep && o.npc?.locationId === place)) b.mendAt = state.tick;
        return;
      }
      // A field is sown again (what grows by itself), a building mended; what it takes is fetched from the store by hand.
      e.ai.tend = { job: content.tiles[tile]?.later ? 'sow' : 'mend', place, x, y, z, shape, tile, item: use, from: from.id, until: state.tick + 20 * 120 };
      e.ai.think = 0;
      (b.inHand ??= []).push(x, y, z, shape, tile, e.id);
    } else {
      ctx.matter.restore(x, y, z, shape, tile);
      removeItem(from.stored ?? [], use, 1);
    }
    spots.splice(0, 5);
    b.mendAt = state.tick + gap;
    n++;
    waits = 0;
  }
  if (!spots.length) {
    delete b.burnt;
    delete b.mendAt;
  }
  // Told once the last spot fire or blows took stands again (fields still to sow after the reaping are no news, and no reason to wait).
  if (!damaged(content, spots)) {
    let hurt = false;
    for (const e of b.log) if (e.what === 'burnt' || e.what === 'broken' || e.what === 'mended') hurt = e.what !== 'mended';
    if (hurt) state.queues.places.push({ place, what: 'mended' });
  }
}

/** What was set out for and let go before it was done (called away, struck down, nothing left in store) goes back on the list. */
function takeBack(ctx: SimContext, b: PlaceBook): void {
  const { state } = ctx;
  const list = b.inHand ?? [];
  const on: number[] = [];
  for (let i = 0; i < list.length; i += 6) {
    const [x = 0, y = 0, z = 0, shape = 0, tile = 0, who = 0] = list.slice(i, i + 6);
    const e = state.entities.get(who);
    const t = e?.ai?.tend;
    if (!e?.dead && t && t.x === x && t.y === y && t.z === z && state.tick < t.until) on.push(x, y, z, shape, tile, who);
    else if (ctx.tiles.loaded(x, y) && !stands(ctx, x, y, z, tile)) {
      (b.burnt ??= []).push(x, y, z, shape, tile);
      b.mendAt ??= state.tick;
    }
  }
  if (on.length) b.inHand = on;
  else delete b.inHand;
}

/** Is it there again: the wall itself, or a field at any stage of growing? */
function stands(ctx: SimContext, x: number, y: number, z: number, tile: number): boolean {
  const now = ctx.matter.kind(x, y, z);
  const ripe = ripeOf(ctx.content, tile);
  return now === tile || (ripe !== null && ripeOf(ctx.content, now) === ripe);
}

/** Is any of these spots part of a building (not a field to sow)? */
function damaged(c: Content, spots: readonly number[]): boolean {
  for (let i = 4; i < spots.length; i += 5) if (!c.tiles[spots[i] ?? 0]?.later) return true;
  return false;
}

const costOf = (c: Content, tile: number): ItemId | undefined => {
  const m = c.tiles[tile]?.material;
  return m ? c.rules.after.mend.cost[m] : undefined;
};

/** What a place's store wants on hand to mend what fire took of it (one of its material's cost a spot). */
export function mendWants(c: Content, b: PlaceBook | undefined): Map<ItemId, number> {
  const out = new Map<ItemId, number>();
  const s = b?.burnt ?? [];
  for (let i = 4; i < s.length; i += 5) {
    const id = costOf(c, s[i] ?? 0);
    if (id) out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}
