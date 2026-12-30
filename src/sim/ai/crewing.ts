// Ships' crews at their posts: while all is calm a crew member boards their ship by its rope ladder, keeps their post aboard (finding the way round the hatch and up the stairs), and sleeps in a hammock after dark
import type { CraftDef, Creature, CrewPostDef, Entity, SimContext } from '../../types';
import { isDark, thingDef } from '../../content';
import { drive } from './gait';
import { bailers, boarding, cower, menace, seatOf } from './boatCrew';
import { atFind, findFor, takeUp } from '../delving';
import { board, goAshore, ladderOf, release } from './crewAshore';
import { hopping } from './crossing';
import { freeBunk, turnIn, turnOut } from './crewBunk';
import { type P3, deckOf, toLocal, toWorld, walkDeck } from './deckWay';

/** Modes a crew member's own brain may be in and still be left to keep their post (any other is a fight, a flight, a fire). */
const CALM = new Set(['idle', 'wander', 'graze', 'goto']);
/** How far behind a fitting (against the way it faces) its keeper stands. */
const STAND = 0.8;
/** How near its spot by the fitting counts as there (a bulwark or the fitting itself may keep a body a little off it). */
const ARRIVE = 0.55;
/** Where its keeper stands by each fitting (craft metres), found once: the first clear spot of deck round it, behind it first. */
const stands = new WeakMap<Entity, P3>();
function standBy(ctx: SimContext, s: Entity, cd: CraftDef, fit: Entity, z: number): P3 {
  const r = fit.ride;
  const had = stands.get(fit);
  if (had || !r) return had ?? [0, 0, z];
  const seat = seatOf(ctx, fit, z);
  if (seat) {
    stands.set(fit, seat);
    return seat;
  }
  const vol = ctx.state.volume;
  let at: P3 = [r.x - Math.cos(r.face) * STAND, r.y - Math.sin(r.face) * STAND, z];
  // Not on a deck at all (a figurehead out on the bow): the walkway point nearest it.
  const pts = cd.walk?.points ?? [];
  if (Math.abs(r.z - z) > 0.6 && pts.length) {
    at = pts.reduce((b, p) => (Math.hypot(p[0] - r.x, p[1] - r.y, p[2] - r.z) < Math.hypot(b[0] - r.x, b[1] - r.y, b[2] - r.z) ? p : b));
    stands.set(fit, at);
    return at;
  }
  for (let k = 0; k < 8; k++) {
    const a = r.face + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4);
    const lx = r.x + Math.cos(a) * STAND;
    const ly = r.y + Math.sin(a) * STAND;
    const ok = [0, 0.3].every((m) => {
      const p = toWorld(s, cd, r.x + Math.cos(a) * (STAND + m), r.y + Math.sin(a) * (STAND + m));
      return Math.abs(vol.floorOn(s.id, p.x, p.y, s.z + z + 0.4) - s.z - z) < 0.3 && !vol.solidBetween(p.x, p.y, s.z + z + 0.3, s.z + z + 1.6);
    });
    if (ok) {
      at = [lx, ly, z];
      stands.set(fit, at);
      break;
    }
  }
  // None found (or the ship's decks not laid in the world yet): just behind it, and look again next time.
  return at;
}

/** The fitting it is to keep now: its current one while that still suits, else the first free one (a roamer picks any free one). */
function choose(ctx: SimContext, e: Creature, s: Entity, post: CrewPostDef, rest: string, night: boolean, call: readonly string[] | null): Entity | undefined {
  const c = e.crew;
  if (!c) return undefined;
  const want = call ?? (night && !post.night ? [rest] : post.at);
  const now = c.fit !== undefined ? ctx.state.entities.get(c.fit) : undefined;
  const tick = ctx.state.tick;
  if (now && !now.dead && now.ride?.craft === s.id && want.includes(now.def) && (call || c.next === undefined || tick < c.next)) return now;
  release(ctx, e);
  const cd = thingDef(ctx.content, s.def).craft;
  const all = cd ? ctx.query.near(s.pos.x, s.pos.y, Math.hypot(cd.size[0], cd.size[1])) : [];
  const taken = new Set(all.filter((o) => o !== e && o.crew?.craft === s.id && o.crew.fit !== undefined).map((o) => o.crew?.fit));
  const free = all.filter((o) => o.ride?.craft === s.id && want.includes(o.def) && !taken.has(o.id) && o.id !== now?.id);
  const pick = post.roam && !(night && !post.night) ? free[ctx.rng.int(Math.max(1, free.length))] : free.sort((a, b) => want.indexOf(a.def) - want.indexOf(b.def) || a.id - b.id)[0];
  c.fit = pick?.id ?? now?.id;
  c.next = post.roam && !call ? tick + Math.round((post.roam * (0.7 + ctx.rng.next() * 0.6)) / ctx.dt) : undefined;
  c.via = null;
  return pick ?? now;
}

/** Modes that close on a foe on foot. */
const CLOSING = new Set(['chase', 'attack', 'spar']);

/** Her deck has only air or water round it. */
const adrift = (ctx: SimContext, s: Entity): boolean => s.z - ctx.tiles.ground(s.pos.x, s.pos.y) > 2 || (!!thingDef(ctx.content, s.def).craft?.float && ctx.tiles.waterLevel(s.pos.x, s.pos.y) > ctx.tiles.ground(s.pos.x, s.pos.y));

/** A foe it cannot get at from its ship aloft or at sea (on the ground below, over the water, or aboard another ship): it keeps its post rather than run off the deck. */
function outOfReach(ctx: SimContext, e: Creature, s: Entity): boolean {
  // The same over on a ship they boarded: nobody there to fight, and they make back for their own.
  const on = e.aboard === undefined || e.aboard === s.id ? s : ctx.state.entities.get(e.aboard);
  if (!on?.craft || e.aboard !== on.id || !adrift(ctx, on)) return false;
  // Nowhere to run to but the work: until there is someone aboard to run from.
  if (e.ai.mode === 'flee') return !menace(ctx, e, on);
  if (!CLOSING.has(e.ai.mode)) return false;
  const foe = e.ai.target != null ? ctx.state.entities.get(e.ai.target) : undefined;
  return !!foe && foe.aboard !== on.id;
}

/**
 * One tick of a crew member while all is calm (their brain chose nothing pressing): true when this kept them busy, so
 * the rest of their brain's steering is skipped. A fight, a fire or a fall is left to their brain as for anyone.
 */
export function crewStep(ctx: SimContext, e: Creature, base: number): boolean {
  const busy = crewTick(ctx, e, base);
  // On the rope ladder they hold on to it, so they are carried with the ship as it moves (craftMotion.ts).
  const c = e.crew;
  const s = c && (c.climb || c.down) ? ctx.state.entities.get(c.craft) : undefined;
  const cd = s?.craft ? thingDef(ctx.content, s.def).craft : undefined;
  const ladder = s && cd ? ladderOf(ctx, s, cd) : undefined;
  if (ladder) e.clings = ladder.id;
  else delete e.clings;
  return busy;
}

function crewTick(ctx: SimContext, e: Creature, base: number): boolean {
  const c = e.crew;
  if (!c) return false;
  const s = ctx.state.entities.get(c.craft);
  const cd = s?.craft && !s.dead ? thingDef(ctx.content, s.def).craft : undefined;
  if (!s || !cd) {
    release(ctx, e);
    delete e.crew;
    return false;
  }
  if (hopping(ctx, e)) {
    release(ctx, e);
    return true;
  }
  if (!CALM.has(e.ai.mode) && !c.climb && !outOfReach(ctx, e, s)) {
    release(ctx, e);
    if (e.ai.mode === 'flee' && e.aboard === s.id && adrift(ctx, s)) return cower(ctx, e, s, cd, base);
    return false;
  }
  const speed = base * 0.55;
  if (ctx.content.crewPosts[c.post]?.follows) return passenger(ctx, e, s, cd, speed);
  if (ctx.content.crewPosts[c.post]?.boards) {
    const busy = boarding(ctx, e, s, cd, speed * 1.5);
    if (busy !== null) {
      release(ctx, e);
      return busy;
    }
  }
  if (c.ashore || c.down) {
    // Come to trade: to the one they deal with, wherever they stand (sim/social/visits.ts strikes the deal).
    const dealer = e.ai.deal ? ctx.state.entities.get(e.ai.deal.with) : undefined;
    // After what lies in the place: from one find to the next.
    const off = !c.down && e.aboard !== s.id;
    const find = off ? findFor(ctx, e) : undefined;
    const near = find ? atFind(ctx, find) : dealer ? ctx.content.rules.groups.deal.near * 0.8 : 0;
    const busy = goAshore(ctx, e, s, cd, speed, (off ? (dealer ?? find)?.pos : undefined) ?? c.ashore ?? e.pos, near);
    if (busy && find && Math.hypot(find.pos.x - e.pos.x, find.pos.y - e.pos.y) < near) takeUp(ctx, e, find);
    if (busy !== null) return busy;
  }
  if (e.aboard !== s.id) return board(ctx, e, s, cd, speed);
  c.climb = false;
  const post = ctx.content.crewPosts[c.post];
  const crewDef = Object.values(ctx.content.groups).find((k) => k.ship?.thing === s.def)?.ship;
  if (!post) return false;
  const night = isDark(ctx.content, ctx.state.realm, ctx.state.weather);
  const call = post.bails ? bailers(ctx, s, cd, c.fit) : null;
  if (e.ai.asleep) {
    if (!call) return true;
    turnOut(ctx, e);
  }
  const fit = choose(ctx, e, s, post, crewDef?.rest ?? 'hammock', night, call);
  const r = fit?.ride;
  if (!fit || !r) {
    drive(ctx, e, 0, 0);
    return true;
  }
  const to = standBy(ctx, s, cd, fit, deckOf(cd, r.z));
  if (walkDeck(ctx, e, s, cd, to, speed, ARRIVE)) return true;
  if (thingDef(ctx.content, fit.def).sleep) turnIn(ctx, e, fit);
  if (e.ai.asleep) return true;
  // At the post: take the station (unless a player has it), and face the work, or out over the side.
  drive(ctx, e, 0, 0);
  const at = toWorld(s, cd, r.x, r.y);
  if ((post.works || call) && fit.control && (fit.control.by === null || !ctx.state.entities.get(fit.control.by)?.player)) fit.control.by = e.id;
  const held = thingDef(ctx.content, fit.def).station?.held;
  e.angle = held ? fit.angle : post.lookout ? s.angle + (r.y < cd.pivot[1] ? -Math.PI / 2 : Math.PI / 2) : Math.atan2(at.y - e.pos.y, at.x - e.pos.x);
  return true;
}

/** How near the one they follow a passenger keeps on deck (m). */
const BESIDE = 1.8;
/** How far off a ship's rope ladder a party member may be and still go up it after their leader (m). */
const JOIN = 40;

/** The nearest player of its side aboard the ship (the one a passenger keeps with). */
function leadAboard(ctx: SimContext, e: Entity, s: Entity): Entity | undefined {
  let best: Entity | undefined;
  let bd = Infinity;
  for (const id of Object.values(ctx.state.players)) {
    const p = ctx.state.entities.get(id);
    const d = p && !p.dead && p.aboard === s.id && p.faction === e.faction ? Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) : Infinity;
    if (p && d < bd) [best, bd] = [p, d];
  }
  return best;
}

/**
 * A party member riding along (a `follows` post): up the rope ladder after their leader, then about the deck near them,
 * taking no station. Leader gone ashore: down the ladder after them once it reaches the ground (aloft, they wait aboard).
 */
function passenger(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef, speed: number): boolean {
  const c = e.crew;
  if (!c) return false;
  const lead = leadAboard(ctx, e, s);
  if (!lead) {
    if (c.climb) [c.climb, c.down] = [false, true];
    if (e.aboard !== s.id && !c.down) {
      delete e.crew;
      return false;
    }
    const busy = goAshore(ctx, e, s, cd, speed, e.pos);
    if (busy === false) delete e.crew;
    if (busy !== null) return busy;
    drive(ctx, e, 0, 0);
    return true;
  }
  c.down = false;
  if (e.aboard !== s.id) return board(ctx, e, s, cd, speed);
  c.climb = false;
  if (e.ai.asleep) return true;
  const lies = !!lead.player?.rest;
  const bunk = lies ? freeBunk(ctx, e, s, Math.hypot(cd.size[0], cd.size[1])) : undefined;
  c.fit = bunk?.id;
  if (bunk?.ride && walkDeck(ctx, e, s, cd, standBy(ctx, s, cd, bunk, deckOf(cd, bunk.ride.z)), speed * 1.4, ARRIVE)) return true;
  if (bunk) {
    drive(ctx, e, 0, 0);
    turnIn(ctx, e, bunk);
    return true;
  }
  const [lx, ly] = toLocal(s, cd, lead.pos.x, lead.pos.y);
  if (walkDeck(ctx, e, s, cd, [Math.round(lx), Math.round(ly), deckOf(cd, lead.z - s.z)], speed * 1.4, BESIDE)) return true;
  drive(ctx, e, 0, 0);
  if (lies) turnIn(ctx, e, null);
  e.angle = Math.atan2(lead.pos.y - e.pos.y, lead.pos.x - e.pos.x);
  return true;
}

/**
 * A party member whose leader is aboard a ship comes along as a passenger, if the ship's rope ladder hangs down to the
 * ground near enough (crewStep then takes them up it and about the deck). True while they ride along (or are boarding or leaving).
 */
export function boardWith(ctx: SimContext, me: Creature, lead: Entity): boolean {
  if (me.crew) return ctx.content.crewPosts[me.crew.post]?.follows === true;
  const post = Object.keys(ctx.content.crewPosts).find((k) => ctx.content.crewPosts[k]?.follows);
  const s = lead.aboard !== undefined ? ctx.state.entities.get(lead.aboard) : undefined;
  const cd = s?.craft && !s.dead ? thingDef(ctx.content, s.def).craft : undefined;
  if (!post || !s || !cd) return false;
  if (me.aboard !== s.id) {
    const ladder = ladderOf(ctx, s, cd);
    if (!ladder || ladder.z - ctx.tiles.ground(ladder.pos.x, ladder.pos.y) > 1.5 || Math.hypot(ladder.pos.x - me.pos.x, ladder.pos.y - me.pos.y) > JOIN) return false;
  }
  me.crew = { craft: s.id, post };
  return true;
}

/** Whether a crew member stands at their post now (by the spot their fitting is kept from, on its deck). */
export function atPost(ctx: SimContext, e: Entity): boolean {
  const c = e.crew;
  const s = c ? ctx.state.entities.get(c.craft) : undefined;
  const fit = c?.fit !== undefined ? ctx.state.entities.get(c.fit) : undefined;
  const cd = s ? thingDef(ctx.content, s.def).craft : undefined;
  const at = fit && cd ? stands.get(fit) : undefined;
  if (!s || !cd || !at || e.aboard !== s.id) return false;
  const w = toWorld(s, cd, at[0], at[1]);
  return Math.hypot(e.pos.x - w.x, e.pos.y - w.y) < ARRIVE + 0.25 && Math.abs(e.z - s.z - at[2]) < 0.4;
}

