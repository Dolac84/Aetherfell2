// Who is in the party: players joining, rejoining, leaving, set aside on load, their inputs, and where newcomers appear
import { type Command, type Entity, type SimContext, type SimEvent, type SimState, emptyInput } from '../types';
import type { Terrain, WorldTiles } from './world';
import { CONTENT } from '../content';
import type { InputQueues } from './inputQueue';
import { newPlayer } from './simState';
import { startKit } from './templates';

/** What the roster touches: handed over by the Simulation each time (events is the tick's list). */
export interface Roster {
  state: SimState;
  ctx: SimContext;
  tiles: WorldTiles;
  terrain: Terrain;
  inputs: InputQueues;
  events: SimEvent[];
}

const NTH = ['second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'];

/** `name`, told apart from every other traveller known here ("Wanderer the second"): places know travellers by name. */
function ownName(state: SimState, name: string): string {
  const taken = new Set<string>();
  for (const id of Object.values(state.players)) taken.add(state.entities.get(id)?.player?.name ?? '');
  for (const e of Object.values(state.absent)) taken.add(e.player?.name ?? '');
  let out = name;
  for (let n = 0; taken.has(out); n++) out = `${name} the ${NTH[n] ?? `${n + 2}th`}`;
  return out;
}

/** A traveller back under another name: what each place holds for or against them goes with them. */
function rename(state: SimState, p: { name: string }, wish: string): void {
  const old = p.name;
  if (!wish || wish === old || NTH.some((n) => old === `${wish} the ${n}`)) return;
  const now = (p.name = ownName(state, wish));
  const moved = <T>(held: Record<string, T> | undefined): void => {
    const v = held?.[old];
    if (!held || v === undefined) return;
    held[now] = v;
    delete held[old];
  };
  for (const b of Object.values(state.ledger?.books ?? {})) {
    moved(b.standing);
    moved(b.wanted);
    moved(b.seen);
    moved(b.cover);
    if (b.pointed) b.pointed = b.pointed.map((n) => (n === old ? now : n));
    for (const l of b.log) for (const k of ['by', 'whom'] as const) if (l[k] === old) l[k] = now;
  }
  // And whoever has a score with them, wherever they are.
  const folk = [...state.entities.values(), ...[...state.asleep.values()].flat(), ...Object.values(state.stash).flatMap((w) => w?.entities ?? [])];
  for (const g of state.groups?.list ?? []) {
    if (g.person) folk.push(g.person);
    for (const w of g.word ?? []) if (w.by === old) w.by = now;
  }
  for (const e of folk) {
    for (const s of e.scores ?? []) if (s.with === old) s.with = now;
    moved(e.ai?.saw);
  }
}

export function joinPlayer(r: Roster, c: Extract<Command, { type: 'join' }>): void {
  const { state } = r;
  const existing = state.players[c.playerId];
  if (existing !== undefined && state.entities.has(existing)) return;
  const back = state.absent[c.playerId];
  if (back?.player) {
    // A traveller we know: they come back exactly as they left, at the same spot.
    delete state.absent[c.playerId];
    rename(state, back.player, c.name);
    // Set aside in another realm than this one (the party went on without them): they join beside the party.
    // Aboard a craft: back on its deck wherever it is now; gone for good (or not about), beside the party too.
    const left = back.player.leftIn;
    const on = back.player.leftOn;
    delete back.player.leftIn;
    delete back.player.leftOn;
    const away = left !== undefined && left !== state.realm;
    const ship = on && !away ? state.entities.get(on.craft) : undefined;
    if (on && ship?.craft && !ship.dead) {
      const [cs, sn] = [Math.cos(ship.angle), Math.sin(ship.angle)];
      back.pos = { x: ship.pos.x + on.x * cs - on.y * sn, y: ship.pos.y + on.x * sn + on.y * cs };
      back.z = ship.z + on.z;
      back.aboard = ship.id;
      back.vel = { x: 0, y: 0 };
      back.vz = 0;
    } else if (away || on) {
      const at = findSpawn(r);
      back.pos = { x: at.x, y: at.y };
      back.z = at.z;
      back.vel = { x: 0, y: 0 };
      back.vz = 0;
    }
    back.prev = { x: back.pos.x, y: back.pos.y };
    back.prevZ = back.z;
    state.entities.set(back.id, back);
    state.players[c.playerId] = back.id;
    r.events.push({ type: 'playerJoined', playerId: c.playerId, name: back.player.name });
    if (state.tick > 1) state.journal.push({ tick: state.tick, day: state.weather.day, text: `${back.player.name} rejoined the party.` });
    return;
  }
  const name = ownName(state, c.name);
  const spawn = findSpawn(r);
  const z = spawn.z;
  const e = r.ctx.spawn('player', spawn.x, spawn.y, { z, prevZ: z, player: newPlayer(c.playerId, name, { x: spawn.x, y: spawn.y }) });
  startKit(CONTENT, e, c.making);
  state.players[c.playerId] = e.id;
  r.events.push({ type: 'playerJoined', playerId: c.playerId, name });
  if (state.tick > 1) state.journal.push({ tick: state.tick, day: state.weather.day, text: `${name} joined the party.` });
}

/** A character whose traveller is not here: hands empty, off any helm, kept with where they were (on a craft, the spot on its deck). */
function setAside(state: SimState, pid: string, e: Entity): void {
  if (e.actor) e.actor.holding = null;
  if (e.player) {
    e.player.dialogue = null;
    delete e.player.scene;
    e.player.input = emptyInput(0, e.player.input.yaw);
    e.player.leftIn = state.realm;
    e.player.station = null;
    const ship = e.aboard !== undefined ? state.entities.get(e.aboard) : undefined;
    if (ship?.craft) {
      const [cs, sn] = [Math.cos(ship.angle), Math.sin(ship.angle)];
      const [dx, dy] = [e.pos.x - ship.pos.x, e.pos.y - ship.pos.y];
      e.player.leftOn = { craft: ship.id, x: dx * cs + dy * sn, y: dy * cs - dx * sn, z: e.z - ship.z };
    }
  }
  delete e.aboard;
  state.absent[pid] = e;
}

export function leavePlayer(r: Roster, c: Extract<Command, { type: 'leave' }>): void {
  const { state } = r;
  const id = state.players[c.playerId];
  if (id !== undefined) {
    const e = state.entities.get(id);
    if (e?.actor?.holding != null) {
      const held = state.entities.get(e.actor.holding);
      if (held) held.heldBy = null;
    }
    if (e) {
      setAside(state, c.playerId, e);
    }
    state.entities.delete(id);
    delete state.players[c.playerId];
    r.inputs.forget(c.playerId);
    r.events.push({ type: 'playerLeft', playerId: c.playerId });
  }
}

/** A player's input waits in their queue (see InputQueues.play). */
export function takeInput(r: Roster, c: Extract<Command, { type: 'input' }>): void {
  const id = r.state.players[c.playerId];
  if (id === undefined) return;
  const p = r.state.entities.get(id)?.player;
  if (!p) return;
  r.inputs.add(c.playerId, c.input, p.input);
}

/**
 * The world was loaded: every character in it is set aside until their traveller joins again,
 * so nobody stands in the world unplayed. Call before the local player joins.
 */
export function parkPlayers(r: Roster): void {
  const { state } = r;
  for (const [pid, id] of Object.entries(state.players)) {
    const e = state.entities.get(id);
    if (e?.player) {
      setAside(state, pid, e);
    }
    state.entities.delete(id);
  }
  state.players = {};
  r.inputs.clear();
}

/** New players start next to a friend, or on a road near the origin. */
export function findSpawn(ro: Roster): { x: number; y: number; z: number } {
  // Beside a friend, on a clear spot (a body standing half in a tree or bush cannot move at all).
  const clear = (x: number, y: number): boolean => {
    for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) {
      if (ro.tiles.blocked(x + dx, y + dy) || ro.tiles.info(x + dx, y + dy).liquid) return false;
    }
    return true;
  };
  const on = (x: number, y: number): { x: number; y: number; z: number } => ({ x, y, z: ro.tiles.ground(x, y) });
  for (const id of Object.values(ro.state.players)) {
    const e = ro.state.entities.get(id);
    if (!e) continue;
    // A friend on a deck, a roof or an upper floor: up there with them, never on the ground (or the sea bed) below.
    if (e.aboard !== undefined || (e.vz === 0 && e.z > ro.tiles.ground(e.pos.x, e.pos.y) + 1)) return { x: e.pos.x, y: e.pos.y, z: e.z };
    const fx = Math.floor(e.pos.x) + 0.5;
    const fy = Math.floor(e.pos.y) + 0.5;
    for (let r = 1; r <= 4; r++) {
      for (let a = 0; a < 8; a++) {
        const x = fx + Math.round(Math.cos((a * Math.PI) / 4) * r);
        const y = fy + Math.round(Math.sin((a * Math.PI) / 4) * r);
        if (clear(x, y)) return on(x, y);
      }
    }
    return { x: e.pos.x, y: e.pos.y, z: e.z };
  }
  for (let r = 0; r < 2000; r += 7) {
    for (let a = 0; a < 6.28; a += 0.4) {
      const x = Math.floor(Math.cos(a) * r) + 0.5;
      const y = Math.floor(Math.sin(a) * r) + 0.5;
      const g = ro.terrain.ground(x, y, 4);
      if (g < 3 || g > 60) continue;
      // On open road, out of every place: a ruin's guards or a deserted hamlet's wolves are no welcome.
      if (ro.terrain.sitesNear(x, y).some((site) => Math.hypot(x - site.cx, y - site.cy) < site.radius + 10)) continue;
      if (ro.terrain.roadAt(x, y, g) > 0.3 && !ro.tiles.blocked(x, y)) return on(x, y);
    }
  }
  return on(0.5, 0.5);
}
