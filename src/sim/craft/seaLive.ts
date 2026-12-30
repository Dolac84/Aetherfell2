// The sea way of a travelling group: near a player its boat and crew are built where its record is, sailed along its journey for real (in to pier or beach, the net shot and hauled), and folded back into the record once nobody is near
import type { CraftDef, Entity, Group, GroupWay, Landfall, SimContext, Vec2 } from '../../types';
import { addItem } from '../../types';
import { thingDef } from '../../content';
import { foul } from '../adrift';
import { arrive, legAt } from '../groupClock';
import { gather } from '../groupGoods';
import { landfall } from '../groupRoutes';
import { berthAt } from '../hullRoom';
import { companyOf, fold, leaves, manHelm, shareOut, shore, watched } from './company';
import { buildCraft } from './craftBuild';
import { crewShip } from './crewBuild';
import { poleOff } from './mooring';
import { fishIn, holdOf, landNet, netOut, troll } from './netting';
import { beset, hunt } from './seaChase';
import { haulIn, letGo } from './tether';

/** Within these of a point on her way she makes for the next, of a pier's end she is taken in hand to a post, of a fishing ground she shoots her net (m). */
const PASSED = 25;
const COME_IN = 18;
const GROUNDS = 45;
/** How far round the end of her way a free post is looked for, and how far up a beach she is run (m). */
const POSTS = 26;
const INLAND = 6;
/** Metres of shore a boat run up it takes, and how many such strips either way are looked along for a clear one. */
const STRIP = 7;
const STRIPS = 3;
/** Fish aboard and in the net past which a catch is enough. */
const CATCH = 70;
/** Ticks before it is time to go that the net comes in. */
const HAUL_BY = 500;

/** Where she comes in at the spot her leg ends, and which way she lies there: some place's pier or beach; undefined: open water. */
function lieAt(ctx: SimContext, f: Group): Landfall | undefined {
  for (const l of ctx.state.locations) {
    const at = landfall(ctx, f.kind, l);
    if (at && Math.hypot(at.at.x - f.to.x, at.at.y - f.to.y) < 4) return at;
  }
  return undefined;
}

/** The clear strip of a beach nearest where she is bound: her own place on it, or further along past boats that lie there already. */
function strand(ctx: SimContext, lie: Landfall, ship?: Entity): Vec2 {
  const boats = ctx.query.near(lie.at.x, lie.at.y, STRIPS * STRIP + 20).filter((o) => o !== ship && !o.dead && o.craft && thingDef(ctx.content, o.def).craft?.float);
  const [nx, ny] = [-Math.sin(lie.yaw), Math.cos(lie.yaw)];
  const base = ctx.tiles.ground(lie.at.x, lie.at.y);
  for (let i = 0; i <= STRIPS * 2; i++) {
    const k = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * STRIP;
    const p = { x: lie.at.x + nx * k, y: lie.at.y + ny * k };
    if (i && ctx.tiles.loaded(p.x, p.y) && (Math.abs(ctx.tiles.ground(p.x, p.y) - base) > 1.5 || ctx.tiles.blocked(p.x, p.y))) continue;
    if (!boats.some((o) => Math.abs((o.pos.x - p.x) * nx + (o.pos.y - p.y) * ny) < STRIP - 1 && Math.hypot(o.pos.x - p.x, o.pos.y - p.y) < 14)) return p;
  }
  return lie.at;
}

/** Her cargo goes down into the hold (no hold: it stays on the record). */
function stow(ctx: SimContext, f: Group, ship: Entity): void {
  const hold = f.cargo?.length ? holdOf(ctx, ship) : undefined;
  if (!hold) return;
  for (const s of f.cargo ?? []) addItem((hold.stored ??= []), s.id, s.count);
  delete f.cargo;
}

/** What is in her hold (and her net) goes back on the record. */
function unstow(ctx: SimContext, f: Group, ship: Entity): void {
  const net = netOut(ctx, ship);
  if (net) landNet(ctx, ship, net);
  const hold = holdOf(ctx, ship);
  for (const s of hold?.stored ?? []) if (s.count > 0) addItem((f.cargo ??= []), s.id, s.count);
  if (hold) hold.stored = [];
}

/** Ties her up at the free post nearest where she is; false: none has room. */
function berth(ctx: SimContext, f: Group, ship: Entity, cd: CraftDef): boolean {
  if (!ship.craft) return false;
  const taken = new Set<number>();
  for (const o of ctx.query.lively()) if (o.craft?.moor) taken.add(o.craft.moor.post);
  const p = ship.pos;
  const posts = ctx.query.near(f.to.x, f.to.y, POSTS).filter((o) => thingDef(ctx.content, o.def).moors && !o.dead && !taken.has(o.id));
  for (const post of posts.sort((a, b) => Math.hypot(a.pos.x - p.x, a.pos.y - p.y) - Math.hypot(b.pos.x - p.x, b.pos.y - p.y))) {
    const at = berthAt(ctx, post, ship.angle, cd, ship.z, p);
    if (!at) continue;
    ship.craft.moor = { post: post.id, ...at };
    delete ship.craft.course;
    ctx.emit({ type: 'station', entity: ship.id, station: post.id, act: 'moor' });
    return true;
  }
  return false;
}

/** Builds a company's boat and crew where its record is now, hands at tiller, oars and net, bound where its journey takes it. */
function make(ctx: SimContext, f: Group): boolean {
  const { content, state } = ctx;
  const crew = content.groups[f.kind]?.ship;
  const cd = crew ? thingDef(content, crew.thing).craft : undefined;
  if (!crew || !cd?.float) return false;
  const { at, passed } = legAt(f, state.tick);
  const lie = f.stage === 'there' ? lieAt(ctx, f) : undefined;
  const known = ctx.tiles.loaded(at.x, at.y);
  // Come in to land out past what is loaded: she is seen there once the shore is.
  if (lie && !known) return false;
  if (f.stage === 'out' && f.via) f.via.splice(0, passed);
  const next = f.via?.[0] ?? f.to;
  const yaw = lie ? lie.yaw : Math.atan2(next.y - at.y, next.x - at.x);
  const up = lie && crew.lands === 'beach' ? 1.5 : 0;
  const on = lie && crew.lands === 'beach' ? strand(ctx, lie) : at;
  const spot = { x: on.x + Math.cos(yaw) * up, y: on.y + Math.sin(yaw) * up };
  const lvl = known ? ctx.tiles.waterLevel(at.x, at.y) : 0;
  const z = Math.max(lvl - cd.float.draught, known ? ctx.tiles.ground(spot.x, spot.y) + cd.clearance : -Infinity);
  const ship = buildCraft(ctx, crew.thing, spot.x, spot.y, z, yaw);
  if (!ship) return false;
  const hands = crewShip(ctx, ship, f.kind);
  manHelm(ctx, ship, hands);
  f.live = [ship.id];
  if (f.stage === 'there' && lie) shareOut(ctx, f, hands);
  else stow(ctx, f, ship);
  return true;
}

/** On her way: past each point of it in turn, then in to pier, beach or fishing ground. */
function sail(ctx: SimContext, f: Group, ship: Entity, hands: readonly Entity[]): void {
  const c = ship.craft;
  if (!c) return;
  const p = ship.pos;
  const off = (q: Vec2): number => Math.hypot(q.x - p.x, q.y - p.y);
  const beach = ctx.content.groups[f.kind]?.ship?.lands === 'beach';
  while (f.via?.length) {
    const a = f.via[0] as Vec2;
    const b = f.via[1] ?? f.to;
    // The last mark off a beach is come right up to: from there she runs straight in.
    if (off(a) > (beach && f.via.length === 1 ? PASSED / 3 : PASSED) && off(b) > Math.hypot(b.x - a.x, b.y - a.y)) break;
    f.via.shift();
  }
  if (f.via && !f.via.length) delete f.via;
  const lie = f.via ? undefined : lieAt(ctx, f);
  const next = f.via?.[0] ?? f.to;
  const on = lie && beach ? strand(ctx, lie, ship) : f.to;
  const D = off(on);
  const v = Math.hypot(c.vel.x, c.vel.y);
  if (lie && beach) {
    c.course = { x: on.x + Math.cos(lie.yaw) * INLAND, y: on.y + Math.sin(lie.yaw) * INLAND, land: true };
    const high = ctx.tiles.loaded(p.x, p.y) && ship.z > ctx.tiles.waterLevel(p.x, p.y) - (thingDef(ctx.content, ship.def).craft?.float?.draught ?? 0) + 0.3;
    if (D > 14 || (v > 0.15 && !high)) return;
  } else {
    c.course = { x: next.x, y: next.y, land: false, ...(lie && D < 70 ? { slow: Math.max(0.8, D * 0.06) } : {}) };
    if (f.via || D > (lie ? COME_IN : GROUNDS)) return;
  }
  // There: what is in the hold is what they have to sell.
  if (lie) {
    unstow(ctx, f, ship);
    delete c.course;
  }
  arrive(ctx, f, false);
  if (lie) shareOut(ctx, f, hands);
}

/** There till its stay is up: tied up or run ashore, its hands about their business; or out on the fishing ground, the net astern. */
function stay(ctx: SimContext, f: Group, ship: Entity, cd: CraftDef, hands: readonly Entity[]): void {
  const c = ship.craft;
  if (!c) return;
  const v = ctx.content.journeys[f.journey];
  const lie = lieAt(ctx, f);
  if (lie) {
    if (!ctx.tiles.loaded(ship.pos.x, ship.pos.y)) return;
    if (ctx.content.groups[f.kind]?.ship?.lands === 'pier' && !c.moor && !berth(ctx, f, ship, cd)) return;
    if (!hands.some((h) => h.crew?.ashore)) shore(ctx, f, ship, true);
    return;
  }
  if (!v?.catches) {
    c.course = { x: f.to.x, y: f.to.y, land: false, slow: 0.8 };
    return;
  }
  const net = netOut(ctx, ship);
  const caught = (net ? fishIn(net) : 0) + (holdOf(ctx, ship)?.stored ?? []).reduce((n, s) => n + s.count, 0);
  // Enough, late, or a sky they do not like: they draw the net and make for home.
  const last = ctx.state.tick > f.end - HAUL_BY || caught >= CATCH || foul(ctx, ship.pos) > ctx.content.rules.groups.adrift.keepsIn;
  if (last && f.end - ctx.state.tick > HAUL_BY) f.end = ctx.state.tick + HAUL_BY;
  c.course = { ...troll(ctx, ship), land: false, slow: ctx.content.rules.fishing.net.speed };
  if (net) {
    if (last) haulIn(ctx, ship, net.def);
    return;
  }
  if (last) return;
  for (const h of hands) {
    const drum = h.crew?.fit !== undefined ? ctx.state.entities.get(h.crew.fit) : undefined;
    const lets = drum && drum.control?.by === h.id ? thingDef(ctx.content, drum.def).station?.lets : undefined;
    if (drum && lets && thingDef(ctx.content, lets).nets) letGo(ctx, h, drum, lets);
  }
}

/** One look at a company whose boat is about: a chase if it is after someone (or someone after it), else its journey moved on; folded once nobody is near. False once it is a record again (or lost). */
function keep(ctx: SimContext, f: Group, players: readonly Entity[]): boolean {
  const co = companyOf(ctx, f);
  if (!co) return false;
  const { ship, cd, hands } = co;
  if (!hunt(ctx, f, ship, hands, players)) {
    if (f.stage === 'there' && !lieAt(ctx, f) && ctx.state.tick < f.end && beset(ctx, ship)) f.end = ctx.state.tick;
    if (f.stage === 'out') sail(ctx, f, ship, hands);
    else if (ctx.state.tick < f.end) stay(ctx, f, ship, cd, hands);
    else {
      const net = netOut(ctx, ship);
      // Out at sea what she caught is on the books before she picks where to take it.
      if (!net && !lieAt(ctx, f)) unstow(ctx, f, ship);
      if (net) haulIn(ctx, ship, net.def);
      else if (leaves(ctx, f, ship, hands)) {
        // Whatever did not sell goes back down with what she loads for the next leg.
        gather(ctx, f, hands);
        stow(ctx, f, ship);
        poleOff(ctx, ship);
      }
    }
  }
  if (watched(ctx, f, ship, players)) return true;
  unstow(ctx, f, ship);
  fold(ctx, f, ship);
  return false;
}

/** Boats and their crews, for the travelling groups of the sea. */
export const seaWay: GroupWay = { make, keep };
