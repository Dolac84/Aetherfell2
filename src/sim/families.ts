// Families living on: courting, weddings, births, children grown into work, orphans taken in; as often as food, room and company allow
import type { Content, Entity, Kin, Location, PlaceBook, Rng, RoleDef, SimContext, Vec2 } from '../types';
import { addItem } from '../types';
import { dayPart, isFollower, isYoung, itemDef, thingDef, ticksPerHour } from '../content';
import { BORN, type HouseSpot, bondOf, familyName, givenName, headsIn, houseOf, livedIn, newGiven, newSeat, related, roomOf, seatName, setBond } from './kin';
import { giverGone } from './quests';
import { foodIn, goodsOf, storesOf } from './stores';
import { makeRng } from './rng';
import { dress } from './templates';
import { fileAway } from './world/placeSleep';
import { lineFor, utter } from './social/barks';
import { act, embrace } from './acting';
import { guestsTo } from './gathering';

const seatOf = (e: Entity): number => e.npc?.seat ?? -1;
const asleep = (ctx: SimContext, e: Entity): boolean => ctx.state.entities.get(e.id) !== e;
const note = (ctx: SimContext, place: number, what: string, by: string): void => void ctx.state.queues.places.push({ place, what, by });
const say = (ctx: SimContext, e: Entity, moment: string, who?: Entity): void => {
  if (!asleep(ctx, e)) utter(ctx, e, lineFor(ctx, e, moment, who) ?? '');
};
/** Two people in one breath: "Tam and Wren Barrow", or both names in full. */
export function both(a: string, z: string): string {
  return familyName(a) === familyName(z) ? `${givenName(a)} and ${z}` : `${a} and ${z}`;
}

/**
 * One look at a place's families, with its records' upkeep (a place out of sight, a day at a time). Nothing here sets
 * how many people there are: couples wait while they are hungry, the larder is low or the house is full, and the hungry
 * die (needs, placeGoods.ts), so numbers go up and down with what the place can feed.
 */
export function familyLife(ctx: SimContext, id: number, b: PlaceBook, folk: readonly Entity[]): void {
  const { state, content } = ctx;
  const loc = state.locations[id];
  if (!loc || loc.id !== id || !folk.length) return;
  const F = content.rules.family;
  const G = content.rules.places.goods;
  const perDay = ticksPerHour(content) * 24;
  const days = Math.min(G.most, (state.tick - (b.kinAt ?? state.tick)) / perDay);
  if (b.kinAt !== undefined && days < 1 && folk.every((f) => asleep(ctx, f))) return;
  b.kinAt = state.tick;
  if (days <= 0) return;
  const kin = (b.kin ??= {});
  const by = new Map(folk.map((f) => [seatOf(f), f]));
  const r = makeRng({ rng: (state.seed ^ Math.imul(id + 1, 0x51ed270b) ^ state.tick) | 0 });
  const plenty = Math.min(1, foodIn(content, goodsOf(state, content, id, true)) / Math.max(1, folk.length * G.eat * G.larder));
  for (const f of folk) {
    if (!isYoung(f)) continue;
    if (state.tick - (f.npc?.born ?? 0) >= F.grown * perDay) growUp(ctx, loc, b, f, folk, plenty, r.next());
    else takeIn(b, f, folk);
  }
  for (const f of folk) if (!isYoung(f) && f.npc?.seat !== undefined && !f.errand) {
    const k = (kin[f.npc.seat] ??= {});
    const old = !!content.roles[f.npc.role]?.old;
    // Those whose birth nobody here saw may be of any age their work allows.
    k.until ??= state.tick + Math.round(perDay * (old ? r.range(0, F.old.days) : r.range(F.old.days, F.span[1])));
    if (state.tick >= k.until) passAway(ctx, b, f);
    else if (!old && state.tick >= k.until - F.old.days * perDay && !isFollower(content, f) && !f.actor?.working) growOld(ctx, k, f);
  }
  turnToLand(ctx, b, folk.filter((f) => !f.dead), plenty, r);
  comeIn(ctx, loc, b, folk.filter((f) => !f.dead), plenty, days, r);
  for (const [s, k] of Object.entries(kin)) {
    const [e, o] = [by.get(Number(s)), k.fond ? by.get(k.fond.seat) : undefined];
    if (!e?.npc || !o?.npc || e.dead || o.dead || !k.fond || Number(s) > k.fond.seat || e.errand || o.errand) continue;
    if (!k.fond.wed) {
      if (asleep(ctx, e) && asleep(ctx, o)) court(ctx, b, e, o, F.unseen * days);
      continue;
    }
    if (k.due !== undefined) {
      if (state.tick >= k.due) birth(ctx, loc, b, e, o, k, r.next());
      continue;
    }
    if (hungry(e) >= F.fed || hungry(o) >= F.fed || headsIn(b, houseOf(b, Number(s))) + 1 > roomOf(e.npc, F.space)) continue;
    if (!r.chance(Math.min(1, F.child * plenty ** 2 * days))) continue;
    k.due = state.tick + Math.round(F.carry * perDay);
    say(ctx, e, 'family.due', o);
    embrace(ctx, e, o, 4);
  }
  // Out of sight, single people meet too (up close it comes of real talk: social/familyTalk.ts).
  const single = folk.filter((f) => !f.dead && f.npc?.seat !== undefined && asleep(ctx, f) && !f.errand && !isYoung(f) && !kin[seatOf(f)]?.fond);
  for (let n = single.length >> 1; n > 0 && single.length > 1; n--) {
    const [a, z] = [single.splice(r.int(single.length), 1)[0], single.splice(r.int(single.length), 1)[0]];
    if (a && z && !related(b, seatOf(a), seatOf(z)) && r.chance(Math.min(1, F.take * F.unseen * days))) court(ctx, b, a, z, F.spark);
  }
}

const hungry = (e: Entity): number => e.actor?.sheet.needs?.['hunger'] ?? 0;

/** Two people grow fonder (or less) by `d`: talk of the town once it shows, and wed when it is full. */
export function court(ctx: SimContext, b: PlaceBook, e: Entity, o: Entity, d: number): void {
  if (!e.npc || !o.npc) return;
  const was = bondOf(b, seatOf(e), seatOf(o))?.n ?? 0;
  const n = was + d;
  setBond(b, seatOf(e), seatOf(o), n);
  const shows = ctx.content.rules.family.court;
  if (n >= 1) return wed(ctx, b, e, o);
  if (was >= shows || n < shows) return;
  note(ctx, e.npc.locationId, 'courting', both(e.npc.name, o.npc.name));
  say(ctx, e, 'family.court', o);
  embrace(ctx, e, o, 3);
}

/** One name and one house from now on: an empty one if theirs are full, else the roomier of the two. */
function wed(ctx: SimContext, b: PlaceBook, e: Entity, o: Entity): void {
  const { state, content } = ctx;
  if (!e.npc || !o.npc) return;
  note(ctx, e.npc.locationId, 'wed', both(e.npc.name, o.npc.name));
  say(ctx, e, 'family.wed', o);
  if (!asleep(ctx, e) && !asleep(ctx, o)) guestsTo(ctx, e.npc.locationId, e, o);
  setBond(b, seatOf(e), seatOf(o), 1, true);
  const space = content.rules.family.space;
  const spare = (p: Entity): number => (p.npc ? roomOf(p.npc, space) - headsIn(b, houseOf(b, seatOf(p))) : 0);
  const [host, guest] = spare(o) > spare(e) ? [o, e] : [e, o];
  const free = spare(host) < 2 ? freeHouse(b, space) : undefined;
  const family = familyName(host.npc?.name ?? '');
  if (guest.npc) {
    guest.npc.name = `${givenName(guest.npc.name)} ${family}`;
    ((b.kin ??= {})[seatOf(guest)] ??= {}).family = family;
  }
  const all = [...state.entities.values(), ...[...state.asleep.values()].flat()].filter((f) => f.npc?.locationId === host.npc?.locationId && !f.dead);
  if (free !== undefined) {
    const spot = b.houses?.[free];
    if (spot) for (const p of [host, guest]) moveHome(b, p, free, spot, all);
  } else if (host.npc) moveHome(b, guest, houseOf(b, seatOf(host)), host.npc, all);
}

function freeHouse(b: PlaceBook, space: number): number | undefined {
  let best: number | undefined;
  for (const [s, h] of Object.entries(b.houses ?? {})) if (!livedIn(b, Number(s)) && (best === undefined || roomOf(h, space) > roomOf(b.houses?.[best] ?? {}, space))) best = Number(s);
  return best;
}

/** Someone's home is this house now; the one they leave is remembered if nobody else lives there. */
function moveHome(b: PlaceBook, e: Entity, house: number, to: HouseSpot, folk: readonly Entity[]): void {
  const n = e.npc;
  if (!n) return;
  const from = houseOf(b, seatOf(e));
  if (from !== house && from < BORN && !folk.some((f) => f !== e && f.npc?.home.x === n.home.x && f.npc.home.y === n.home.y)) (b.houses ??= {})[from] = { home: { ...n.home }, ...(n.door ? { door: n.door } : {}) };
  ((b.kin ??= {})[seatOf(e)] ??= {}).home = house;
  n.home = { ...to.home };
  n.haunts['home'] = { ...to.home };
  if (to.door) n.door = to.door;
  else delete n.door;
}

/** Born at home, beside whichever parent is there to be asked for the name. */
function birth(ctx: SimContext, loc: Location, b: PlaceBook, e: Entity, o: Entity, k: Kin, roll: number): void {
  if (!e.npc || !o.npc) return;
  const near = asleep(ctx, e) ? o : e;
  if (!asleep(ctx, near) && !ctx.tiles.loaded(e.npc.home.x, e.npc.home.y)) return;
  delete k.due;
  const seat = newSeat(b);
  const child: Kin = { given: newGiven(ctx.content, loc, roll), family: familyName(e.npc.name), home: houseOf(b, seatOf(e)), of: [seatOf(e), seatOf(o)], born: ctx.state.tick };
  (b.kin ??= {})[seat] = child;
  const baby = addFolk(ctx, loc, seat, `${child.given} ${child.family}`, child, 'child', near, near.npc?.haunts ?? {}, e.npc);
  act(ctx.state, baby, 'wail', 7);
  embrace(ctx, e, o, 5);
  note(ctx, loc.id, 'born', both(e.npc.name, o.npc.name));
  say(ctx, near, 'family.born', near === e ? o : e);
}

/** A new person of a place, in the world or asleep as `near` is, living at `house`; `at` left out: at home. */
function addFolk(ctx: SimContext, loc: Location, seat: number, name: string, k: Kin, role: string, near: Entity, haunts: Record<string, Vec2>, house: HouseSpot, at?: Entity): Entity {
  const { state, content } = ctx;
  const body = content.roles[role]?.body ?? 'villager';
  const home = { ...house.home };
  const away = asleep(ctx, near);
  const p = at?.pos ?? home;
  const z = at ? at.z : away ? near.z : state.volume.standAt(home.x, home.y, ctx.tiles.ground(home.x, home.y), thingDef(content, body).body.height);
  const e = ctx.spawn(body, p.x, p.y, {
    z, prevZ: z, site: loc.id,
    npc: { name, role, home, haunts: { ...haunts, home: { ...home } }, ...(house.door ? { door: house.door } : {}), locationId: loc.id, questId: null, stock: [], seat, ...(near.npc?.realm ? { realm: near.npc.realm } : {}), ...(role === 'child' && k.born !== undefined ? { born: k.born } : {}) },
  });
  for (const t of content.roles[role]?.tools ?? []) if (e.actor) addItem(e.actor.inventory, t, 1);
  if (away) {
    state.entities.delete(e.id);
    e.sleptAt = state.tick;
    fileAway(state, e, content.rules.life.area);
  }
  return e;
}

/** The trade someone can teach: their own, or an elder's old one. */
const craftOf = (b: PlaceBook, o: Entity): string => b.kin?.[seatOf(o)]?.was ?? o.npc?.role ?? '';

/** A trade whose day's work fills others too (a jug of cider or a healer's few mushrooms feeds nobody). */
const feeds = (c: Content, role: string): boolean =>
  (c.roles[role]?.yields ?? []).reduce((n, y) => n + y.count * (itemDef(c, y.id)?.use ?? []).reduce((m, f) => m + (f.type === 'sate' && f.need === 'hunger' ? f.amount : 0), 0), 0) >= 0.4;

/** How many more hands the land of a place's stores has work for, by trade. */
function roomOnLand(ctx: SimContext, folk: readonly Entity[]): Record<string, number> {
  const room: Record<string, number> = {};
  for (const s of storesOf(ctx.state, ctx.content, folk[0]?.npc?.locationId ?? -1)) for (const [k, n] of Object.entries(s.land ?? {})) room[k] = (room[k] ?? 0) + n;
  for (const f of folk) if (f.npc && f.npc.role in room) room[f.npc.role] = (room[f.npc.role] ?? 0) - 1;
  return room;
}

/** With an empty larder and nobody left who grows food, one of the hungry leaves their trade for the fields. */
function turnToLand(ctx: SimContext, b: PlaceBook, folk: readonly Entity[], plenty: number, r: Rng): void {
  const { state, content } = ctx;
  const room = roomOnLand(ctx, folk);
  if (plenty > 0.5 || folk.some((f) => f.npc && f.npc.role in room && feeds(content, f.npc.role))) return;
  const trades = Object.keys(room).filter((k) => (room[k] ?? 0) > 0 && feeds(content, k));
  const hands = folk.filter((f) => f.npc?.seat !== undefined && !isYoung(f) && !content.roles[f.npc.role]?.old && !!content.roles[f.npc.role]?.trade && !feeds(content, f.npc.role) && !isFollower(content, f) && !f.errand && !f.actor?.working);
  const f = hands[r.int(hands.length)];
  const trade = trades[r.int(trades.length)];
  if (!f?.npc || !trade) return;
  f.npc.role = (((b.kin ??= {})[seatOf(f)] ??= {}).role = trade);
  const store = storesOf(state, content, f.npc.locationId)[0];
  if (store) for (const s of f.npc.stock) addItem((store.stored ??= []), s.id, s.count);
  f.npc.stock = [];
  note(ctx, f.npc.locationId, 'fields', f.npc.name);
  say(ctx, f, 'family.fields');
}

/** Whose trade a newly grown (or newly come) person takes up: one that feeds the place when the larder is low, else one only elders still know, else more often a parent's. */
function masterFor(ctx: SimContext, b: PlaceBook, folk: readonly Entity[], plenty: number, roll: number, of?: readonly number[]): { role: string; haunts: Record<string, Vec2>; near: Entity } | undefined {
  const { content } = ctx;
  const role = (o: Entity): RoleDef | undefined => content.roles[craftOf(b, o)];
  const masters = folk.filter((o) => !isYoung(o) && !!(role(o)?.trade || role(o)?.yields || role(o)?.body));
  // Hungry times send them where the food comes from, while there is land left for another pair of hands.
  const room = roomOnLand(ctx, folk);
  const growers = masters.filter((o) => (room[craftOf(b, o)] ?? 0) > 0 && feeds(content, craftOf(b, o)));
  const parents = masters.filter((o) => of?.includes(seatOf(o)));
  const plied = new Set(folk.map((o) => o.npc?.role));
  const lost = masters.filter((o) => !plied.has(craftOf(b, o)));
  const pool = plenty < roll * 1.5 && growers.length ? growers : lost.length ? lost : roll < 0.6 && parents.length ? parents : masters;
  const near = pool[Math.floor(((roll * 7) % 1) * pool.length)] ?? folk[0];
  if (!near?.npc) return undefined;
  // Nobody left who works the land that feeds them: the hungry take it up untaught.
  const fallow = growers.length || plenty >= roll * 1.5 ? [] : Object.keys(room).filter((k) => (room[k] ?? 0) > 0 && feeds(content, k));
  const trade = fallow[Math.floor(((roll * 7) % 1) * fallow.length)] ?? (pool.length ? craftOf(b, near) : undefined);
  return trade ? { role: trade, haunts: near.npc.haunts, near } : undefined;
}

/** Old age: in their own bed at night if anyone is there to see (their folk bury them), else by the clock. */
function passAway(ctx: SimContext, b: PlaceBook, f: Entity): void {
  const { state, content } = ctx;
  if (!f.npc) return;
  if (!asleep(ctx, f)) {
    if (dayPart(content.rules.day, state.weather) !== 'night' || Math.hypot(f.pos.x - f.npc.home.x, f.pos.y - f.npc.home.y) > 4) {
      if (b.kin && f.npc.seat !== undefined) (b.kin[f.npc.seat] ??= {}).until = state.tick;
      return;
    }
    keepHouse(b, f);
    state.queues.effects.push({ target: { kind: 'entity', id: f.id }, effects: [{ type: 'damage', amount: f.maxHp * 20, kind: 'want' }], source: null, from: null });
    note(ctx, f.npc.locationId, 'passed', f.npc.name);
    return;
  }
  dieAway(ctx, b, f, 'passed');
}

/** The house of someone gone is remembered, for whoever comes to live there next. */
function keepHouse(b: PlaceBook, f: Entity): void {
  const h = houseOf(b, seatOf(f));
  if (f.npc && h >= 0 && h < BORN) (b.houses ??= {})[h] ??= { home: { ...f.npc.home }, ...(f.npc.door ? { door: f.npc.door } : {}) };
}

/** Someone dies with nobody near (of `what`): their seat given up, and left for whoever remains to bury. */
export function dieAway(ctx: SimContext, b: PlaceBook, f: Entity, what: string): void {
  const { state, content } = ctx;
  if (!f.npc) return;
  f.dead = true;
  giverGone(ctx, f.id);
  keepHouse(b, f);
  dropOut(ctx, f);
  const place = f.npc.locationId;
  state.queues.places.push({ place, what: 'died', ...(f.npc.seat === undefined ? {} : { seat: f.npc.seat }) });
  note(ctx, place, what, f.npc.name);
  const at = f.npc.door?.out ?? f.npc.home;
  const dead = (b.dead ??= []);
  if (dead.length >= content.rules.after.bury.most) dead.shift();
  dead.push({ role: f.npc.role, day: state.weather.day, how: what, name: f.npc.name, x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(ctx.tiles.loaded(at.x, at.y) ? ctx.tiles.ground(at.x, at.y) : f.z) });
}

/** Someone from elsewhere moves into an empty house of a place that feels safe and has bread: they take up a trade it has. */
function comeIn(ctx: SimContext, loc: Location, b: PlaceBook, folk: readonly Entity[], plenty: number, days: number, r: Rng): void {
  const { content } = ctx;
  const S = content.rules.places.settle;
  const house = b.empty.find((s) => b.houses?.[s] && !livedIn(b, s));
  const spot = house === undefined ? undefined : b.houses?.[house];
  if (house === undefined || !spot || !r.chance(Math.min(1, S.perDay * plenty * Math.min(1, b.safety / S.safety) * days))) return;
  const trade = masterFor(ctx, b, folk, plenty, r.next());
  if (!trade || (!asleep(ctx, trade.near) && !ctx.tiles.loaded(spot.home.x, spot.home.y))) return;
  b.empty.splice(b.empty.indexOf(house), 1);
  (loc.kin ??= {})[house] = (loc.kin[house] ?? 0) + 1;
  const k: Kin = { role: trade.role };
  (b.kin ??= {})[house] = k;
  addFolk(ctx, loc, house, seatName(content, loc, b, house), k, trade.role, trade.near, trade.haunts, spot);
  note(ctx, loc.id, 'settled', seatName(content, loc, b, house));
}

/** A child no longer: they learn a trade from someone in the place (one that feeds it when the larder is low, else more often a parent's), and take an empty house if there is one. */
function growUp(ctx: SimContext, loc: Location, b: PlaceBook, f: Entity, folk: readonly Entity[], plenty: number, roll: number): void {
  const { state, content } = ctx;
  const F = content.rules.family;
  const k = b.kin?.[seatOf(f)];
  if (!k || !f.npc) return;
  const master = masterFor(ctx, b, folk, plenty, roll, k.of);
  if (!master) return;
  k.role = master.role;
  delete k.born;
  k.until = state.tick + Math.round((F.span[0] + (F.span[1] - F.span[0]) * ((roll * 31) % 1)) * 24 * ticksPerHour(content));
  const e = addFolk(ctx, loc, seatOf(f), f.npc.name, k, k.role, f, master.haunts, f.npc, f);
  if (e.ai && f.ai) {
    if (f.ai.feels) e.ai.feels = f.ai.feels;
    if (f.ai.news) e.ai.news = f.ai.news;
  }
  for (const s of f.actor?.inventory ?? []) if (e.actor) addItem(e.actor.inventory, s.id, s.count);
  dropOut(ctx, f);
  const free = freeHouse(b, content.rules.family.space);
  const spot = free === undefined ? undefined : b.houses?.[free];
  if (free !== undefined && spot) moveHome(b, e, free, spot, folk);
  note(ctx, loc.id, 'grown', f.npc.name);
  say(ctx, e, 'family.grown');
}

/** Too old to work: they put their trade down for good (their wares go to the store) and are an elder of the place from now on. */
function growOld(ctx: SimContext, k: Kin, f: Entity): void {
  const { state, content } = ctx;
  if (!f.npc) return;
  const role = content.rules.family.old.role;
  k.was = f.npc.role;
  k.role = f.npc.role = role;
  const store = storesOf(state, content, f.npc.locationId)[0];
  if (store) for (const s of f.npc.stock) addItem((store.stored ??= []), s.id, s.count);
  f.npc.stock = [];
  const body = content.roles[role]?.body ?? 'villager';
  if (f.def !== body) {
    f.def = body;
    if (f.ai) {
      delete f.ai.likes;
      delete f.ai.arrest;
    }
    dress(content, f, ctx.rng);
  }
  note(ctx, f.npc.locationId, 'retired', f.npc.name);
  say(ctx, f, 'family.old');
}

function dropOut(ctx: SimContext, e: Entity): void {
  const { state } = ctx;
  if (state.entities.get(e.id) === e) {
    state.entities.delete(e.id);
    return;
  }
  for (const [key, l] of state.asleep) {
    const i = l.indexOf(e);
    if (i < 0) continue;
    l.splice(i, 1);
    if (!l.length) state.asleep.delete(key);
    return;
  }
}

/** A child with nobody grown left at home is taken in: by a couple if there is one, under their roof, keeping its own name. */
function takeIn(b: PlaceBook, f: Entity, folk: readonly Entity[]): void {
  const k = b.kin?.[seatOf(f)];
  const n = f.npc;
  if (!k || !n || folk.some((o) => !isYoung(o) && (k.of?.includes(seatOf(o)) || (o.npc?.home.x === n.home.x && o.npc.home.y === n.home.y)))) return;
  const grown = folk.filter((o) => o.npc?.seat !== undefined && !isYoung(o) && !o.errand);
  const to = grown.find((o) => b.kin?.[seatOf(o)]?.fond?.wed) ?? grown[0];
  if (!to?.npc) return;
  const mate = b.kin?.[seatOf(to)]?.fond;
  k.of = [seatOf(to), mate?.wed ? mate.seat : seatOf(to)];
  moveHome(b, f, houseOf(b, seatOf(to)), to.npc, folk);
}
