// Travelling groups by the clock, sky or ground: their needs pick a journey, a leg takes them there, and far from anyone one roll at each arrival says how it went
import { mounted } from './steeds';
import type { Content, Entity, Group, Groups, SimContext, SimState, Vec2 } from '../types';
import { thingDef, ticksPerHour } from '../content';
import type { makeRng } from './rng';
import { castAway, peril, takenBy } from './adrift';
import { type Leg, choose, clearHome, dice } from './groupChoice';
import { landRealm } from './homes';
import { herdLeft, herdTake } from './herds';
import { digUp, fallHere, fallThere, sellFinds, takeFinds } from './delving';
import { byTrail, planTrail, sellAbove, tellAbove } from './trailMarks';
import { hallOff, stairOff } from './world/underRoute';
import { tellHome } from './groupMarks';
import { berthFree, landfall, route, seafaring } from './groupRoutes';
import { loadCargo } from './groupGoods';
import { readyUp } from './rivalArms';
import { askAround, moveOn, quarryAt, traceOf, wayNote } from './rivals';

/** The whole leg as points: from, along its road (if it keeps to one), to. */
const legOf = (g: Group, a: Vec2, b: Vec2): Vec2[] => [a, ...(g.via ?? []), b];

function lengthOf(pts: readonly Vec2[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot((pts[i] as Vec2).x - (pts[i - 1] as Vec2).x, (pts[i] as Vec2).y - (pts[i - 1] as Vec2).y);
  return d;
}

/** Metres of its leg still to go from `at`: along what is left of its road, then to its end. */
export const leftOf = (g: Group, at: Vec2): number => lengthOf(legOf(g, at, g.to));

/** Where a group is along its leg by the clock (there: at its end), and how many road points it has passed. */
export function legAt(g: Group, tick: number): { at: Vec2; passed: number } {
  if (g.stage === 'there' || g.end <= g.start) return { at: { x: g.to.x, y: g.to.y }, passed: 0 };
  const k = Math.max(0, Math.min(1, (tick - g.start) / (g.end - g.start)));
  const pts = legOf(g, g.from, g.to);
  let left = lengthOf(pts) * k;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Vec2;
    const b = pts[i] as Vec2;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= d || i === pts.length - 1) {
      const t = d > 0 ? Math.min(1, left / d) : 1;
      return { at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, passed: i - 1 };
    }
    left -= d;
  }
  return { at: { x: g.to.x, y: g.to.y }, passed: 0 };
}

/** Where a group far from anyone is now: along its leg by the clock (there: at its end). */
export function groupAt(g: Group, tick: number): Vec2 {
  return legAt(g, tick).at;
}

/** Ticks a group takes from a to b (along its road) far off: its kind's pace, or its ship's full speed times rules.groups.ship.pace. */
export function legTicks(ctx: SimContext, g: Group, a: Vec2, b: Vec2): number {
  const { content } = ctx;
  const def = content.groups[g.kind];
  const ship = def?.ship ? thingDef(content, def.ship.thing).craft?.thrust.speed : undefined;
  const pace = def?.pace ?? (ship ?? 6) * content.rules.groups.ship.pace;
  const ride = def?.mounts && mounted(content, g) ? def.mounts.pace : 1;
  return Math.max(1, Math.round(lengthOf(legOf(g, a, b)) / (pace * ride) / ctx.dt));
}

/** It keeps to the way there is for its kind from `at` to its leg's end (roads on foot, lanes at sea; none: straight across). */
export function keepRoad(ctx: SimContext, g: Group, at: Vec2): void {
  const via = g.stage === 'out' ? (byTrail(ctx, g, at) ?? route(ctx, g.kind, at, g.to)) : null;
  if (via?.length) g.via = via.map((p) => ({ x: p.x, y: p.y }));
  else delete g.via;
}

const hours = (c: Content, span: readonly [number, number], r: ReturnType<typeof makeRng>): number => Math.round(r.range(span[0], span[1]) * ticksPerHour(c));

/** Sets a group off on a journey from `at`. */
export function setOff(ctx: SimContext, g: Group, leg: Leg, at: Vec2): void {
  g.journey = leg.id;
  g.stage = 'out';
  delete g.hit;
  delete g.chase;
  delete g.stall;
  delete g.dug;
  g.from = { ...at };
  g.to = leg.to;
  if (leg.target === undefined) delete g.target;
  else g.target = leg.target;
  keepRoad(ctx, g, at);
  planTrail(ctx, g);
  g.start = ctx.state.tick;
  g.end = ctx.state.tick + legTicks(ctx, g, at, leg.to);
  loadCargo(ctx, g);
  // Some ships' legs are flown up in the clouds (raiders hide there; traders ride the calmer, faster air).
  const ship = ctx.content.groups[g.kind]?.ship;
  const r = dice(ctx.state, g.id, g.start ^ 0x5c1d);
  const [lo, hi] = ctx.content.rules.groups.ship.clouds;
  if (ship && r.next() < ship.clouds) g.high = Math.round(lo + r.next() * (hi - lo));
  else delete g.high;
}

/**
 * Arrived: it stays as long as the journey's dice say, its note on the place's record. Far from anyone (`far`) one
 * roll says how it went: it may lose some (or all) of its number, or catch its prey; a raid on a place a traveller is
 * near is left to the live raid (sim/world/raids.ts). Near a traveller a raid's note is the raid's own.
 */
export function arrive(ctx: SimContext, g: Group, far: boolean, players: readonly Entity[] = []): void {
  const { state, content } = ctx;
  const j = content.journeys[g.journey];
  const def = content.groups[g.kind];
  const r = dice(state, g.id, g.end);
  // Lost on the way, she lies somewhere along it.
  const lost = far ? legAt({ ...g, start: 0, end: 1000 }, 300 + r.int(500)).at : undefined;
  g.stage = 'there';
  delete g.via;
  // Out fishing far off: the net fills by the dice (up close, by the shoals they find).
  if (far && j?.catches) {
    const c = j.catches;
    const id = r.pick(c.goods);
    const sea = landRealm(content);
    // No more than the grounds can give: a stretch fished hard sends its boats home light.
    const n = Math.min(c.count[0] + r.int(c.count[1] - c.count[0] + 1), Math.floor(herdLeft(ctx, id, g.to.x, g.to.y, sea) * 0.5));
    if (n > 0) {
      (g.cargo ??= []).push({ id, count: n });
      herdTake(ctx, id, g.to.x, g.to.y, n, sea);
    }
  }
  g.start = state.tick;
  g.end = state.tick + (j ? hours(content, j.stay, r) : 0);
  g.came = (g.came ?? 0) + 1;
  g.seen = !far;
  setDown(ctx, g);
  if (!j) return;
  if (j.camps) g.home = { ...g.to };
  const loc = (j.to === 'place' || j.to === 'quarry') && g.target !== undefined ? state.locations[g.target] : undefined;
  if (far && j.raid && loc && players.some((p) => Math.hypot(p.pos.x - loc.pos.x, p.pos.y - loc.pos.y) < loc.radius + content.rules.groups.raid.near)) return;
  if (far && j.to === 'prey') {
    // The hunt: only a prey that is there too (far off as well) can be caught; it may be lost, else it is robbed.
    const prey = state.groups?.list.find((o) => o.id === g.target);
    const p = prey ? groupAt(prey, state.tick) : undefined;
    if (!prey || !p || prey.lost || prey.live || Math.hypot(p.x - g.to.x, p.y - g.to.y) > (j.near ?? 200)) return;
    const bound = prey.target !== undefined ? state.locations[prey.target] : undefined;
    const fails = content.journeys[prey.journey]?.fails;
    if (r.chance(j.risk)) {
      lose(ctx, prey, p, 'foes');
      delete prey.cargo;
      tellHome(ctx, g, j.tells);
    } else {
      for (const [k, w] of Object.entries(j.robs ?? {})) if (k in prey.needs) prey.needs[k] = Math.min(1, (prey.needs[k] ?? 0) + w);
      for (const s of prey.cargo ?? []) s.count -= Math.ceil(s.count * (j.takes ?? 0));
      if (prey.cargo) prey.cargo = prey.cargo.filter((s) => s.count > 0);
    }
    // The place its goods were bound for hears they won't all come.
    if (bound && fails && (prey.lost || j.takes)) state.queues.places.push({ place: bound.id, what: fails, by: prey.name });
    return;
  }
  // On guard since it set out (another band got there first): it turns back with nothing.
  if (far && loc && j.wary !== undefined && (state.ledger?.books[loc.id]?.safety ?? 1) < j.wary) {
    g.end = state.tick;
    return;
  }
  const mishap = j.risk * peril(ctx, g, lost ?? g.to);
  // One with a score is never lost to the dice: how that ends is between them and the traveller.
  if (far && !def?.lone && r.chance(mishap)) {
    if (j.finds && loc) return fallThere(ctx, g, loc, j.finds, r);
    if (j.fails && loc) state.queues.places.push({ place: loc.id, what: j.fails, by: g.name, band: g.id });
    if (g.size === undefined) lose(ctx, g, lost, lost && takenBy(ctx, g, lost, r.next()));
    else if ((g.size -= 1 + r.int(2)) <= 0) lose(ctx, g);
    return;
  }
  if (far && j.finds && loc) takeFinds(ctx, g, loc, j.finds);
  if (far && j.digs) digUp(ctx, g, j.digs, r);
  if (far && j.raid) delete g.looted;
  // Far off a show draws as many as the place feels safe enough to send out.
  if (j.show) g.crowd = far && loc ? Math.round(j.show.most * (state.ledger?.books[loc.id]?.safety ?? 1)) : 0;
  // Far off its goods go into the place's store as it trades; up close its people sell them to the folk themselves.
  const goods = far && j.cargo && loc && g.cargo?.length ? sellFinds(ctx, g, loc) : undefined;
  if (j.note && loc && !(j.raid && !far)) state.queues.places.push({ place: loc.id, what: (def?.lone && wayNote(ctx, g)) || j.note, by: g.name, band: g.id, ...(g.size !== undefined && def ? { foe: def.member, n: g.size } : {}), ...(goods ? { goods } : {}), ...(far ? {} : { byHand: true as const }), ...(def?.lone ? traceOf(ctx, g) : {}) });
  if (j.asks && loc) askAround(ctx, g, loc);
  // Come to wait for someone who has gone on since: no longer than it takes to hear it.
  if (j.to === 'quarry' && quarryAt(ctx, g) !== loc) g.end = Math.min(g.end, state.tick + ticksPerHour(content));
  if (j.word && loc) passWord(ctx, g, loc.id);
  if (j.show && g.song && loc) state.queues.places.push({ place: loc.id, what: content.rules.tunes.sung, by: g.song });
}

/** A group that carries word tells a place the bad deeds it heard of at its last stop, and takes this place's fresh ones on (rules.law). */
export function passWord(ctx: SimContext, g: Group, place: number): void {
  const { state, content } = ctx;
  const L = content.rules.law;
  for (const w of g.word ?? []) {
    const row = L.heard[w.what];
    if (row) state.queues.places.push({ place, what: row, by: w.by, of: w.of });
  }
  const since = state.weather.day - content.rules.places.fresh;
  const word: NonNullable<Group['word']> = [];
  for (const e of state.ledger?.books[place]?.log ?? []) {
    const what = L.deeds[e.what];
    if (what && e.by !== undefined && e.of !== undefined && e.day >= since) word.push({ what, by: e.by, of: e.of });
  }
  if (word.length) g.word = word.slice(-L.carry);
  else delete g.word;
}

/** Done there: the needs it came for are eased (up close, a trade by as much as it really sold: `left` goods of those it came in with) and it sets off from `at` on the journey its needs call for most. */
export function finish(ctx: SimContext, g: Group, at: Vec2, left?: number): void {
  const j = ctx.content.journeys[g.journey];
  // A show's take is its crowd.
  const crowd = j?.show ? Math.min(1, (g.crowd ?? 0) / j.show.most) : 1;
  const sold = j?.cargo && left !== undefined && g.brought ? Math.max(0, 1 - left / g.brought) : j?.catches && g.seen ? Math.min(1, (g.cargo ?? []).reduce((n, s) => n + s.count, 0) / j.catches.count[0]) : 1;
  delete g.brought;
  // Worked with a traveller by for part of it, and alone after.
  if (!g.live && j?.digs && g.dug !== undefined) digUp(ctx, g, j.digs, dice(ctx.state, g.id, g.end ^ 0xd16));
  // A wait cut short, off after them again, takes little of the heat out of it.
  const waited = j?.to === 'quarry' ? Math.max(0.3, Math.min(1, (g.end - g.start) / (j.stay[0] * ticksPerHour(ctx.content)))) : 1;
  if (j) for (const [k, w] of Object.entries(j.eases)) if (k in g.needs) g.needs[k] = Math.max(0, Math.min(1, (g.needs[k] ?? 0) - w * (k === j.show?.need ? crowd : sold) * waited));
  // Through its stay whole: word home.
  if (j && j.to !== 'prey' && (!j.finds || g.haul?.length)) tellHome(ctx, g, j.tells);
  if (j?.show && g.target !== undefined && (g.crowd ?? 0) > 0) ctx.state.queues.places.push({ place: g.target, what: j.show.note, by: g.name, n: g.crowd ?? 0 });
  delete g.crowd;
  const place = j?.arms && g.target !== undefined ? ctx.state.locations[g.target] : undefined;
  if (place) readyUp(ctx, g, place);
  if (j?.to === 'home' && !g.live && ctx.content.groups[g.kind]?.marks) sellAbove(ctx, g);
  moveOn(ctx, g);
  setOff(ctx, g, g.ahead ?? choose(ctx, g, at), at);
  delete g.ahead;
  delete g.held;
}

/** Gone (sunk, taken, killed to the last, scattered): a new group of its kind takes its place at its home after its `renew` hours. `at`: where, far from anyone; a ship is left adrift there (`by`: what did it, 'foes' or a creature). */
export function lose(ctx: SimContext, g: Group, at?: Vec2, by?: string): void {
  if (!g.lost) {
    tellHome(ctx, g, ctx.content.journeys[g.journey]?.missed, at ?? groupAt(g, ctx.state.tick), by);
    if (at) castAway(ctx, g, at, by);
    if (at && ctx.content.groups[g.kind]?.realm) fallHere(ctx, g, at);
    if (ctx.content.groups[g.kind]?.marks) tellAbove(ctx, g, { what: 'crewLost', by: g.name });
  }
  g.lost = true;
  if (g.size !== undefined) g.size = 0;
  delete g.live;
  g.start = ctx.state.tick;
  g.end = ctx.state.tick + Math.round((ctx.content.groups[g.kind]?.renew ?? 48) * ticksPerHour(ctx.content));
}

/** A new group at `home`: a name no group about has (all taken: any), needs part grown, its number rolled, waiting there a while before its first journey. */
export function newGroup(ctx: SimContext, id: number, kind: string, home: Vec2): Group {
  const { content, state } = ctx;
  const def = content.groups[kind];
  const r = dice(state, id, state.tick + 7);
  const needs: Record<string, number> = {};
  for (const k of Object.keys(def?.needs ?? {})) needs[k] = r.range(0, 0.6);
  const all = def?.names ?? [];
  const free = all.filter((n) => !state.groups?.list.some((o) => !o.lost && o.name === n));
  const name = free.length ? r.pick(free) : all.length ? r.pick(all) : kind;
  const size = def?.size ? def.size[0] + r.int(def.size[1] - def.size[0] + 1) : undefined;
  return {
    id, kind, name, home: { ...home }, needs, journey: 'home', stage: 'there', from: { ...home }, to: { ...home },
    start: state.tick, end: state.tick + Math.round(r.range(0.1, 2) * ticksPerHour(content)), ...(size === undefined ? {} : { size }),
  };
}

/** New groups for kinds short of their number, each with its home out past the edge of a known place of its kinds. */
export function muster(ctx: SimContext, G: Groups, players: readonly Entity[] = []): void {
  const { state, content } = ctx;
  // Saves from before groups went by realm can hold the land's below it.
  if (G.list.some((g) => (content.groups[g.kind]?.realm ?? landRealm(content)) !== state.realm)) G.list = G.list.filter((g) => (content.groups[g.kind]?.realm ?? landRealm(content)) === state.realm);
  for (const [kind, def] of Object.entries(content.groups)) {
    if ((def.realm ?? landRealm(content)) !== state.realm) continue;
    let have = 0;
    for (const g of G.list) if (g.kind === kind) have++;
    if (have >= def.count) continue;
    if (def.near) {
      // One look in five, and one kind's camp at a time: finding a hall for it is a walk through the rock.
      if (!players.length || Math.floor(state.tick / content.rules.groups.every) % 5 !== Object.keys(content.groups).indexOf(kind) % 5) continue;
      const r = dice(state, G.next, state.tick);
      const p = r.pick(players).pos;
      const home = (def.near.stair ? stairOff : hallOff)(state.seed, p, def.near.span, r.int(1e6));
      const sees = (def.near.span[0] * 2) / 3;
      if (home && players.every((o) => Math.hypot(o.pos.x - home.x, o.pos.y - home.y) > sees) && !G.list.some((o) => Math.hypot(o.home.x - home.x, o.home.y - home.y) < 30)) G.list.push(newGroup(ctx, G.next++, kind, home));
      continue;
    }
    const sea = seafaring(ctx, kind);
    const homes = state.locations.filter((l) => def.homes.includes(l.kind) && (!sea || berthFree(ctx, kind, l)));
    for (; have < def.count && homes.length; have++) {
      const id = G.next++;
      const r = dice(state, id, 1);
      const l = r.pick(homes);
      const lies = landfall(ctx, kind, l)?.at;
      if (lies) {
        homes.splice(homes.indexOf(l), 1);
        G.list.push(newGroup(ctx, id, kind, lies));
        continue;
      }
      const a = r.range(0, Math.PI * 2);
      const d = l.radius + r.range(def.out[0], def.out[1]);
      G.list.push(newGroup(ctx, id, kind, clearHome(ctx, kind, { x: l.pos.x + Math.cos(a) * d, y: l.pos.y + Math.sin(a) * d })));
    }
  }
}

/** The nearest group of a kind within `reach` of a spot (none: no record, or none about). */
export function groupNear(state: SimState, kind: string, at: Vec2, reach: number): Group | undefined {
  let best: Group | undefined;
  let bd = reach;
  for (const g of state.groups?.list ?? []) {
    if (g.lost || g.kind !== kind) continue;
    const p = groupAt(g, state.tick);
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < bd) [best, bd] = [g, d];
  }
  return best;
}

/** A raid has fallen near a spot a group wards: it makes for it now, on its warding journey, from where it is (about: its people's middle), to fight it out there. */
export function answer(ctx: SimContext, g: Group, spot: Vec2): void {
  const { state, content } = ctx;
  if (g.lost || (g.stage === 'out' && Math.hypot(g.to.x - spot.x, g.to.y - spot.y) < 20)) return;
  const id = content.journeys[g.journey]?.wards ? g.journey : content.groups[g.kind]?.journeys.find((k) => content.journeys[k]?.wards);
  if (!id) return;
  let at = groupAt(g, state.tick);
  const people = (g.live ?? []).map((i) => state.entities.get(i)).filter((e): e is Entity => !!e && !e.dead && e.ai?.band === g.id);
  if (people.length) at = { x: people.reduce((n, e) => n + e.pos.x, 0) / people.length, y: people.reduce((n, e) => n + e.pos.y, 0) / people.length };
  setOff(ctx, g, { id, to: { x: spot.x, y: spot.y } }, at);
  for (const e of people) if (e.ai) e.ai.trek = { ...(g.via?.[0] ?? g.to) };
}

/** A live raid by a group on a place near a traveller (sim/world/raids.ts): it stays there a while, its stash full again, then goes on as if it had come by the clock. */
export function struck(ctx: SimContext, g: Group, place: number): void {
  const { content } = ctx;
  const id = content.groups[g.kind]?.journeys.find((k) => content.journeys[k]?.raid);
  const j = id ? content.journeys[id] : undefined;
  const at = groupAt(g, ctx.state.tick);
  g.journey = id ?? g.journey;
  g.target = place;
  g.stage = 'there';
  delete g.via;
  g.from = at;
  g.to = at;
  g.hit = true;
  delete g.looted;
  g.start = ctx.state.tick;
  g.end = ctx.state.tick + Math.round((j?.stay[0] ?? 1) * ticksPerHour(content));
}

/** One of a group was killed (one about for real is counted where it stands): a group killed to the last is gone. */
export function fell(ctx: SimContext, G: Groups, id: number, who: number): void {
  const g = G.list.find((x) => x.id === id && !x.lost);
  if (!g || g.size === undefined || g.live?.includes(who)) return;
  if (--g.size <= 0) lose(ctx, g);
}

/** A traveller's key in `state.players`, as their body now (alive). */
function bodyOf(state: SimState, key: string): Entity | undefined {
  const id = state.players[key];
  const e = id !== undefined ? state.entities.get(id) : undefined;
  return e && !e.dead ? e : undefined;
}

/** With the group: aboard its ship, or within its way's `board` metres of it. */
export function withGroup(ctx: SimContext, g: Group, e: Entity, at: Vec2): boolean {
  const way = ctx.content.groups[g.kind]?.way ?? '';
  const board = ctx.content.rules.groups.ways[way]?.board ?? 0;
  return (e.aboard !== undefined && !!g.live?.includes(e.aboard)) || Math.hypot(e.pos.x - at.x, e.pos.y - at.y) <= board;
}

/** Come to a stop: those who paid to come this far are told so, and their fare is done. */
function setDown(ctx: SimContext, g: Group): void {
  const { state, content } = ctx;
  if (!g.fares?.length || g.target === undefined) return;
  const place = state.locations[g.target];
  const at = groupAt(g, state.tick);
  for (const f of g.fares) {
    const e = f.to === g.target ? bodyOf(state, f.by) : undefined;
    if (e && place && withGroup(ctx, g, e, at)) ctx.emit({ type: 'notice', player: e.id, text: content.talk.passage.come.replace('{place}', place.name) });
  }
  g.fares = g.fares.filter((f) => f.to !== g.target);
  if (!g.fares.length) delete g.fares;
}

/**
 * Time to go, but someone who paid is still about and not with it: it waits a while longer (`rules.groups.fares`), and
 * past its patience sets off without them (their fare is lost). True while it waits.
 */
export function waitsForFare(ctx: SimContext, g: Group, at: Vec2): boolean {
  const { state, content } = ctx;
  const F = content.rules.groups.fares;
  if (!g.fares?.length) return false;
  const late = g.fares.filter((f) => {
    const e = bodyOf(state, f.by);
    return !!e && Math.hypot(e.pos.x - at.x, e.pos.y - at.y) < F.wait && !withGroup(ctx, g, e, at);
  });
  if (!late.length) return false;
  const hour = ticksPerHour(content);
  if ((g.held ?? 0) < F.hold * hour) {
    const step = Math.max(1, Math.round((F.step / 60) * hour));
    g.held = (g.held ?? 0) + step;
    g.end = state.tick + step;
    return true;
  }
  const to = g.ahead?.target ?? g.target;
  const place = to !== undefined ? state.locations[to]?.name ?? 'the road' : 'the road';
  for (const f of late) {
    const e = bodyOf(state, f.by);
    if (e) ctx.emit({ type: 'notice', player: e.id, text: content.talk.passage.left.replace('{name}', g.name).replace('{place}', place) });
  }
  g.fares = g.fares.filter((f) => !late.includes(f));
  if (!g.fares.length) delete g.fares;
  return false;
}
