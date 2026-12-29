// Moving the party between realms: travel through a way down or up, and a party wipe carrying them to the surface.
import { landing } from './recall';
import { dropBag } from './quests';
import { CONTENT, fillText, isFollower } from '../content';
import { postChoice } from './social/party';
import { raiseUp } from './rescue';
import type { Departure, Entity, PassageRef, SimContext, TravelTicket } from '../types';
import { interactionSystem } from './interaction';
import { openFloorNear, swapRealm } from './world/realms';
import { comeThrough } from './fallThrough';
import { rememberPlaces } from './wayfaring';
import { meetTwin } from './world/passageTwin';
import type { SpatialHash } from './physics';
import type { WorldTiles } from './world';
import { nearestTown } from './player/playerSystem';

/** A party wipe where the realm says so (the underworld) sends the survivors to the surface instead of waking them one by one. */
export function checkWipe(ctx: SimContext): void {
  const { state } = ctx;
  const to = CONTENT.realms[state.realm]?.wipe;
  if (to === undefined) return;
  const party = Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e && !!e.player);
  if (party.length === 0 || !party.every((e) => (e.player?.downed ?? 0) > 0)) return;
  let x = 0;
  let y = 0;
  for (const e of party) {
    x += e.pos.x / party.length;
    y += e.pos.y / party.length;
  }
  state.queues.travel.push({ to, x, y, by: party[0]?.id ?? 0, wiped: true });
  for (const e of party) {
    if (!e.player) continue;
    dropBag(ctx, e);
    raiseUp(ctx, e, 0.5);
    ctx.emit({ type: 'notice', player: e.id, text: 'Darkness takes you… and you wake on the surface. Your bag lies below, where you fell.' });
  }
  state.journal.push({ tick: state.tick, day: state.weather.day, text: 'The party was lost in the underworld and carried back to the surface.' });
}

/**
 * What the sim asks when a party may part (`Simulation.crossing`): `swap` takes the realm along as ever (the travellers
 * are all of it), `out` hands them over (`departures`) for wherever their realm runs; the others stay and play on.
 */
export type Crossing = (t: TravelTicket, goers: string[]) => 'swap' | 'out';

/** Takes the party into another realm: the world around them is swapped, they are set down together at the same spot. */
export function travel(ctx: SimContext, tiles: WorldTiles, query: SpatialHash, crossing?: Crossing, out?: Departure[]): void {
  const { state } = ctx;
  catchingUp(ctx);
  const tickets = state.queues.travel;
  state.queues.travel = [];
  // A party that may part: each way taken this tick takes whoever is near it (one ticket a traveller).
  if (crossing && out) {
    for (const t of tickets) {
      if (!CONTENT.realms[t.to] || (t.to === state.realm && !t.magic)) continue;
      if (t.to === state.realm) {
        moveParty(ctx, tiles, query, t);
        continue;
      }
      const goers = goersOf(ctx, t);
      if (goers.length === 0) continue;
      if (crossing(t, goers) === 'swap') {
        moveParty(ctx, tiles, query, t);
        return;
      }
      state.queues.use = [];
      out.push(depart(ctx, query, t, goers));
    }
    return;
  }
  const t = tickets[0];
  if (!t || (t.to === state.realm && !t.magic) || !CONTENT.realms[t.to]) return;
  moveParty(ctx, tiles, query, t);
}

function moveParty(ctx: SimContext, tiles: WorldTiles, query: SpatialHash, t: TravelTicket): void {
  const { state } = ctx;
  const here = t.to === state.realm;
  state.queues.use = [];
  if (!here) rememberPlaces(ctx, Object.values(state.players));
  const elapsed = here ? 0 : swapRealm(state, t.to);
  if (!here) tiles.resetCache();
  const at = setDown(ctx, tiles, t, here && t.near ? nearOf(ctx, t) : partyOf(state));
  catchUp(ctx, query, elapsed);
  if (!here) ctx.emit({ type: 'realmChanged', realm: t.to, x: at.x, y: at.y });
}

/** Goes where the party goes: in somebody's pay or company, not told to wait, and not at odds with them. */
const comes = (e: Entity): boolean => isFollower(CONTENT, e) && !e.ai?.post && !(e.bond && !CONTENT.stances.rows[e.bond.stage].follows);

/** Everyone who goes with the party: the travellers and whoever they hired and did not tell to wait. */
function partyOf(state: SimContext['state']): Entity[] {
  const party: Entity[] = Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e);
  for (const e of state.entities.values()) if (comes(e)) party.push(e);
  return party;
}

/** Those of the party close enough to a scroll's reader to be taken along. */
function nearOf(ctx: SimContext, t: TravelTicket): Entity[] {
  const m = mouthOf(ctx, t);
  const party = partyOf(ctx.state).filter((e) => e.id === t.by || Math.hypot(e.pos.x - m.x, e.pos.y - m.y) <= m.gather);
  const by = ctx.state.entities.get(t.by);
  // Hands out of reach stay where they are, on the traveller's list of who waits, and the reader is told so.
  if (by?.player) for (const e of partyOf(ctx.state)) {
    if (e.player || party.includes(e) || (e.npc?.hired && e.npc.hired.by !== by.player.peerId)) continue;
    postChoice(ctx, e, by, 'wait');
    ctx.emit({ type: 'notice', player: by.id, text: fillText(CONTENT.talk.scroll.left, { name: e.npc?.name ?? e.called ?? 'Your companion' }) });
  }
  return party.sort((a, b) => Number(b.id === t.by) - Number(a.id === t.by));
}

/** Where a way takes people from, and how near counts: its mouth, or whoever reads or casts it (its spot is the far end). */
function mouthOf(ctx: SimContext, t: TravelTicket): { x: number; y: number; gather: number } {
  const by = t.magic ? ctx.state.entities.get(t.by)?.pos : undefined;
  return { x: by?.x ?? t.x, y: by?.y ?? t.y, gather: CONTENT.realms[ctx.state.realm]?.gather ?? 8 };
}

/**
 * Sets travellers down where the way brought them, in the realm now active: on through a passage's twin, on a spot
 * (a spell's), or together on clear floor round the way's mouth, raising the way back there. Returns the spot.
 */
function setDown(ctx: SimContext, tiles: WorldTiles, t: TravelTicket, party: Entity[]): { x: number; y: number } {
  const { state } = ctx;
  const lamp = t.lamp !== undefined ? state.hearts?.[t.lamp] : undefined;
  if (lamp) t = { ...t, ...landing(ctx, lamp) };
  if (t.passage && walkOn(ctx, tiles, t.passage, party)) return { x: t.x, y: t.y };
  if (t.through) {
    // Still in the air: only the level changes. (Asking for the ground grows it, so there is something to land on.)
    const inIt = t.through;
    const ground = tiles.ground(t.x, t.y);
    const down = CONTENT.realms[t.to]?.ground === 'lattice';
    for (const e of party) if (inIt.includes(e.id)) comeThrough(state.seed, e, down ? null : tiles.ground(e.pos.x, e.pos.y));
    for (const e of party) if (e.heldBy !== null && inIt.includes(e.heldBy)) e.z = e.prevZ = ground;
    party = party.filter((e) => !inIt.includes(e.id) && e.heldBy === null);
  }
  const def = CONTENT.realms[t.to];
  const spot = t.z !== undefined;
  const vol = state.volume;
  // Carried up out of a fall below, they come to where any fall on the surface wakes them: home, else a place they know, else the road.
  const lost = t.wiped ? party.find((e) => e.player) : undefined;
  if (lost) {
    Object.assign(lost.pos, { x: t.x, y: t.y });
    t = { ...t, ...(nearestTown(ctx, lost)?.at ?? lost.player?.respawn) };
  }
  const base = spot ? { x: t.x, y: t.y } : openFloorNear(tiles, t.x, t.y, 40, vol);
  // On any low floor there (a slab, a deck), never inside it.
  const stand = (x: number, y: number): number => vol.standAt(x, y, tiles.ground(x, y), 1.8);
  const z0 = t.z ?? stand(base.x, base.y);
  // The way back stands where they arrive.
  const marker = t.wiped || t.magic || t.through ? undefined : def?.arrival?.thing;
  if (marker !== undefined) {
    let have = false;
    for (const e of state.entities.values()) if (e.def === marker && Math.hypot(e.pos.x - base.x, e.pos.y - base.y) < 3) have = true;
    if (!have) ctx.spawn(marker, base.x, base.y, { z: z0, prevZ: z0 });
  }
  // The travellers and whoever they hired: everyone `swapRealm` brought along is set down around the spot.
  party.forEach((e, k) => {
    const a = (k / Math.max(1, party.length)) * Math.PI * 2 + 0.6;
    // Set down on a spot (an inn's floor), they stand close: anywhere else may be inside a wall.
    const r = spot ? (k === 0 ? 0 : 0.5) : k === 0 ? 1.4 : 1.8;
    const at = spot ? { x: base.x + Math.cos(a) * r, y: base.y + Math.sin(a) * r } : openFloorNear(tiles, base.x + Math.cos(a) * r, base.y + Math.sin(a) * r, 6, vol);
    const z = spot ? z0 + 0.05 : stand(at.x, at.y);
    e.pos.x = at.x;
    e.pos.y = at.y;
    e.prev.x = at.x;
    e.prev.y = at.y;
    e.z = z;
    e.prevZ = z;
    e.vel.x = 0;
    e.vel.y = 0;
    e.vz = 0;
    if (e.player) {
      e.player.gliding = false;
      e.player.station = null;
    }
    if (spot || t.magic) bring(state, e);
    if (e.ai) {
      e.ai.path = undefined;
      e.ai.aim = undefined;
    }
  });
  return base;
}

/** Set down on a spot, a body has what it rides and what it pulls there with it. */
function bring(state: SimContext['state'], e: Entity): void {
  for (const id of [e.seat, e.actor?.towing]) {
    const o = id == null ? undefined : state.entities.get(id);
    if (!o) continue;
    o.pos = { ...e.pos };
    o.prev = { ...e.pos };
    o.z = o.prevZ = e.z;
    o.vel = { x: 0, y: 0 };
    o.vz = 0;
    if (id === e.seat) bring(state, { ...o, seat: undefined });
  }
}

/** The players a way takes: who took it, and everyone near its mouth (a wipe: everyone). */
function goersOf(ctx: SimContext, t: TravelTicket): string[] {
  const { state } = ctx;
  const m = mouthOf(ctx, t);
  const out: string[] = [];
  for (const [pid, id] of Object.entries(state.players)) {
    const e = state.entities.get(id);
    if (!e) continue;
    if (t.through ? t.through.includes(id) : t.wiped || id === t.by || Math.hypot(e.pos.x - m.x, e.pos.y - m.y) <= m.gather) out.push(pid);
  }
  return out;
}

/** Takes the travellers out of this realm (see `Departure`): with them go hired folk near the way and what any of them hold. */
function depart(ctx: SimContext, query: SpatialHash, t: TravelTicket, goers: string[]): Departure {
  const { state } = ctx;
  const m = mouthOf(ctx, t);
  rememberPlaces(ctx, goers.map((pid) => state.players[pid] ?? -1));
  const going = new Set<number>();
  const players: Record<string, Entity> = {};
  for (const pid of goers) {
    const id = state.players[pid];
    const e = id !== undefined ? state.entities.get(id) : undefined;
    if (!e) continue;
    players[pid] = e;
    going.add(e.id);
  }
  for (const e of state.entities.values()) if (comes(e) && (t.wiped || Math.hypot(e.pos.x - m.x, e.pos.y - m.y) <= m.gather)) going.add(e.id);
  // What they hold goes with them (and what that holds); what holds one of them lets go.
  const held = (e: Entity): boolean => {
    for (let h = e.heldBy, n = 0; h !== null && n < 8; n++) {
      if (going.has(h)) return true;
      h = state.entities.get(h)?.heldBy ?? null;
    }
    return false;
  };
  for (const e of state.entities.values()) if (!going.has(e.id) && held(e)) going.add(e.id);
  const things: Entity[] = [];
  for (const id of going) {
    const e = state.entities.get(id);
    if (!e) continue;
    if (e.heldBy !== null && !going.has(e.heldBy)) e.heldBy = null;
    if (e.actor?.holding != null && !going.has(e.actor.holding)) e.actor.holding = null;
    if (e.player) e.player.station = null;
    state.entities.delete(id);
    if (!e.player) things.push(e);
  }
  for (const pid of Object.keys(players)) delete state.players[pid];
  for (const e of state.entities.values()) if (e.heldBy !== null && going.has(e.heldBy)) e.heldBy = null;
  query.rebuild(state.entities.values());
  if (t.through) t = { ...t, through: [...t.through, ...things.filter((e) => e.heldBy !== null).map((e) => e.id)] };
  return { ticket: t, from: state.realm, tick: state.tick, players, things };
}

/**
 * Travellers from another realm (a `Departure`) come into this one, the active realm, and are set down where their way
 * brought them. Their characters wait set aside there (`absent`, `leftIn` this realm) until each traveller joins.
 */
export function arrive(ctx: SimContext, tiles: WorldTiles, query: SpatialHash, d: Departure): void {
  const { state } = ctx;
  const all = [...Object.values(d.players), ...d.things];
  for (const e of all) state.entities.set(e.id, e);
  setDown(ctx, tiles, { ...d.ticket, to: state.realm }, all);
  for (const [pid, e] of Object.entries(d.players)) {
    state.entities.delete(e.id);
    if (e.player) e.player.leftIn = state.realm;
    state.absent[pid] = e;
  }
  query.rebuild(state.entities.values());
}

/** Catch-up passes run each tick: all at once they stalled the arrival by a frame or more (70 ms back from a short delve). */
const CATCH_PER_TICK = 10;

/** Time went on where they were not: fire kept burning and rain kept drying, within limits (run over the next ticks). */
function catchUp(ctx: SimContext, query: SpatialHash, elapsed: number): void {
  if (elapsed > 0) ctx.state.catchUp = Math.min(elapsed, 200);
  else delete ctx.state.catchUp;
  query.rebuild(ctx.state.entities.values());
}

function catchingUp(ctx: SimContext): void {
  const { state } = ctx;
  const left = state.catchUp ?? 0;
  if (left <= 0) return;
  // Uses queued this tick are the players' own, not the catch-up's: kept aside so they are not done twice.
  const use = state.queues.use;
  state.queues.use = [];
  for (let i = 0; i < Math.min(left, CATCH_PER_TICK); i++) interactionSystem(ctx);
  state.queues.use = use;
  if (left > CATCH_PER_TICK) state.catchUp = left - CATCH_PER_TICK;
  else delete state.catchUp;
}

/**
 * Through a passage: its twin here is the same hallway at the same spot, so whoever is in the hallway walks on unchanged,
 * only lifted to the twin's level (the step, speed and last tick's motion go on, so the view never stalls); anyone else of
 * the party is set down a step past its way, on the side they arrive on (the twin's way faces back, so they cross nothing).
 */
function walkOn(ctx: SimContext, tiles: WorldTiles, from: PassageRef, party: Entity[]): boolean {
  const { state } = ctx;
  const twin = meetTwin(ctx, tiles, from);
  const P = CONTENT.structures[from.id]?.passage;
  if (!twin || !P) return false;
  const lift = twin.z - from.z;
  const fx = from.rot & 1 ? from.d : from.w;
  const fy = from.rot & 1 ? from.w : from.d;
  let way: Entity | undefined;
  for (const e of state.entities.values()) if (e.passage === twin) way = e;
  party.forEach((e, k) => {
    const inside = e.pos.x >= from.x && e.pos.x < from.x + fx && e.pos.y >= from.y && e.pos.y < from.y + fy && e.z <= from.z + 0.6 && e.z >= from.z - P.down[0] - P.down[1] - 1;
    if (!inside && way) {
      const ax = Math.cos(way.angle);
      const ay = Math.sin(way.angle);
      const across = (k % 3) * 0.4 - 0.4;
      e.pos.x = e.prev.x = way.pos.x - ax * 1 - ay * across;
      e.pos.y = e.prev.y = way.pos.y - ay * 1 + ax * across;
      e.z = e.prevZ = way.z + 0.05;
      e.vel.x = e.vel.y = e.vz = 0;
    } else {
      e.z += lift;
      e.prevZ += lift;
    }
    if (e.ai) {
      e.ai.path = undefined;
      e.ai.aim = undefined;
    }
  });
  return true;
}
