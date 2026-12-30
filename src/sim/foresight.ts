// A guest's foresight: one tick of its own traveller, what its hands do and the creatures close by, by the host's own systems
import { CONTENT, bodyOf, isCreature, itemDef, thingDef } from '../content';
import { PRESSES, type Entity, type InputSnapshot, type MatterAccess, type SimContext, type SimEvent, type SimState, type EffectRequest, GROUND_Z, emptyQueues, hasPress } from '../types';
import { SpatialHash, physicsSystem } from './physics';
import { makeEntity } from './templates';
import { makeRng } from './simState';
import { playerSystem } from './player';
import { rideStep } from './ai';
import { craftMotion } from './craft';
import { meleeSystem } from './melee';
import { applyToEntity } from './effects/entityEffects';
import { magicSystem } from './magic';
import { useThings } from './interaction';
import { channels, handsOfPlayer, liftAll, takeUsed, throwFor } from './rpg';

/**
 * Besides a guest's own traveller and what it holds, these move in its foresight: the craft it is on, what is fixed
 * aboard it, and whoever and whatever stands on it, so a deck and everything on it keep together and keep up with the
 * guest. Other crafts are only drawn between the host's updates (foreseeing one someone else steers drifted every update).
 */
export function foreseen(o: Entity, craft: number | undefined): boolean {
  if (craft === undefined) return false;
  return o.id === craft || o.ride?.craft === craft || o.aboard === craft;
}

/** Creatures this near (m) are foreseen with us, and let go again a little further off. */
export const NEAR = 9;
export const NEAR_LEAVE = 12;
/** Solid things this near (m, each way) are there to bump into; things this near can be reached. */
const BUMP = 3;
const REACH = 4;
/** One creature coming for another stops about this far (m) from touching it; foresight takes it no nearer. */
const STAND_OFF = 0.7;

/** What the guest's view tells one tick of foresight. */
export interface Foreseeing {
  /** The host's tick at which it will play this input. */
  tick: number;
  /** Creatures foreseen with us (drawn in our own present, not behind). */
  near: ReadonlySet<number>;
  /** Played again after an update: what was done to the ground the first time still stands. */
  again: boolean;
  /** Our hand moves a door. */
  door(x: number, y: number, z: number, open: boolean): void;
}

/** Things foresight has moved or changed: the next update makes them afresh from what the host sent (net/guestFeed.ts). */
export const stirred = new WeakSet<Entity>();

/** What we threw or cast and still flies on its own course (a sprite picks its own): ours to foresee from hand to mark. */
export function ourShot(o: Entity, me: number): boolean {
  return o.id < 0 || o.thrownBy === me || (o.projectile?.owner === me && o.projectile.mode !== 'sprite');
}

/** The world as foresight sees it: read as it is, never written (a foreseen blow on a copy must not stain the real ground). */
function still(m: MatterAccess, door: Foreseeing['door']): MatterAccess {
  const v: MatterAccess = Object.create(m);
  v.set = () => {};
  v.setKind = () => {};
  v.restore = () => {};
  v.setDoor = door;
  return v;
}

/** The craft a traveller is on, if any. */
export function craftOf(e: Entity | undefined): number | undefined {
  return e?.aboard ?? e?.ride?.craft;
}

/** Presses that wait for the host: talk, trade, crafting, building, rest and ways elsewhere change more than our own hands. */
const HOSTS_OWN = { rest: PRESSES.rest, choice: PRESSES.choice, barter: PRESSES.barter, craft: PRESSES.craft, click: PRESSES.click, turnPiece: PRESSES.turnPiece, mapGo: PRESSES.mapGo } as const;

/** The input as foresight plays it: an item whose use reaches past our own body and hands waits for the host too. */
function foreseeable(input: InputSnapshot): InputSnapshot {
  const d = input.useItem === null || input.useItem === '@throwable' ? undefined : itemDef(CONTENT, input.useItem);
  const wait = d && !(d.armour || d.weapon || d.rod || d.plays || d.places || d.thrown || (d.use && !d.picks));
  return { ...input, ...HOSTS_OWN, ...(wait ? { useItem: null } : {}) };
}

/** A creature on its way to someone keeps coming at them and stops at arm's length, as its brain (which only the host runs) would have it. */
function comeOn(ctx: SimContext, o: Entity): void {
  const to = o.ai?.target != null ? ctx.state.entities.get(o.ai.target) : undefined;
  const v = Math.hypot(o.vel.x, o.vel.y);
  if (!to || to === o || v < 0.1) return;
  const dx = to.pos.x - o.pos.x;
  const dy = to.pos.y - o.pos.y;
  const d = Math.hypot(dx, dy) || 1;
  // Circling, backing off or going round something: it holds its course.
  if ((o.vel.x * dx + o.vel.y * dy) / (v * d) < 0.7) return;
  const room = d - bodyOf(ctx.content, ctx.state.tick, o).radius - bodyOf(ctx.content, ctx.state.tick, to).radius - STAND_OFF;
  const go = Math.max(0, Math.min(v, room / ctx.dt));
  o.vel.x = (dx / d) * go;
  o.vel.y = (dy / d) * go;
}

/**
 * A blow or shot between us and a creature close by, felt at once by whoever it lands on (theirs on us too: it can break
 * off our own blow). Whether it kills or fells is the host's to say.
 */
function strikeNear(ctx: SimContext, o: Entity, r: EffectRequest): void {
  const c = structuredClone(o);
  applyToEntity(ctx, c, r);
  if (!c.dead && !c.player?.downed) Object.assign(o, c);
}

/**
 * One tick of our own traveller, its hands, what it holds, threw or rides, the craft it is on and the creatures close by.
 * Returns what of it `rules.coop.foresee` and `rules.coop.hands` let a guest see and hear at once (a swing, a step, a hand on a door…).
 */
export function foresee(base: SimContext, state: SimState, playerId: string, input: InputSnapshot, how: Foreseeing): SimEvent[] {
  const real = state;
  const id = real.players[playerId];
  const e = id !== undefined ? real.entities.get(id) : undefined;
  const heard: SimEvent[] = [];
  const p = e?.player;
  // On the last tick down the host says where we come to.
  if (!e || !p || p.downed === 1) return heard;
  const { foresee: moves, hands } = base.content.rules.coop;
  const all = new Map<number, Entity>([[e.id, e]]);
  const craft = craftOf(e);
  const play = foreseeable(input);
  const reaching = hasPress(play);
  const bumps = new Map<number, Entity>();
  for (const o of real.entities.values()) {
    if (o.dead || o === e) continue;
    const ours = foreseen(o, craft) || how.near.has(o.id) || ourShot(o, e.id) || o.heldBy === e.id || o.id === e.seat || o.id === e.actor?.towing || (o.stuck?.in !== undefined && (o.stuck.in === e.id || how.near.has(o.stuck.in))) || (o.heldBy !== null && how.near.has(o.heldBy));
    const far = Math.max(Math.abs(o.pos.x - e.pos.x), Math.abs(o.pos.y - e.pos.y));
    if (ours || (reaching && far < REACH && !o.actor)) all.set(o.id, o);
    else if (far < BUMP && thingDef(CONTENT, o.def).body.solid) bumps.set(o.id, o);
  }
  for (const o of all.values()) stirred.add(o);
  // Whoever else stands close is only there to bump into: a body that stays where it is drawn.
  for (const o of bumps.values()) {
    const { actor: _a, kb: _k, ...rest } = o;
    all.set(o.id, { ...rest, pos: { ...o.pos }, prev: { ...o.pos }, vel: { x: 0, y: 0 }, vz: 0 });
  }
  // Held for somebody's words, as the host holds us.
  if (p.scene?.still) {
    for (const o of all.values()) Object.assign(o, { prev: { ...o.pos }, prevZ: o.z });
    return heard;
  }
  const mini: SimState = { ...real, tick: how.tick, entities: all, players: { [playerId]: e.id }, queues: emptyQueues(), tileChanges: new Set(), journal: [] };
  const query = new SpatialHash();
  let made = 0;
  let handsOn = false;
  const ctx: SimContext = {
    ...base,
    state: mini,
    query,
    rng: makeRng({ ...mini, rng: how.tick }),
    matter: still(base.matter, how.door),
    emit: (ev) => {
      const who = 'entity' in ev ? ev.entity : 'source' in ev ? ev.source : 'player' in ev ? ev.player : undefined;
      if (moves.includes(ev.type) ? who === e.id || (ev.type === 'swing' && how.near.has(ev.entity)) || (ev.type === 'hit' && ev.target === e.id) : hands.includes(ev.type) && (who === undefined ? handsOn : who === e.id || who < 0 || (handsOn && !all.get(who)?.actor))) heard.push(ev);
    },
    heard: [],
    spawn: (thing, x, y, init) => {
      const o = makeEntity(CONTENT, -(input.seq * 100 + ++made), thing, x, y, init);
      if (init?.z === undefined) o.z = o.prevZ = base.tiles.ground(x, y);
      // Only what leaves our own hands is there at once; the host gives it its real place in the world.
      if ((handsOn || o.thrownBy === e.id || o.projectile?.owner === e.id) && o.projectile?.mode !== 'sprite') {
        all.set(o.id, o);
        real.entities.set(o.id, o);
      }
      return o;
    },
    dropItems: () => {},
    breakItem: () => {},
  };
  for (const o of all.values()) {
    o.prev.x = o.pos.x;
    o.prev.y = o.pos.y;
    o.prevZ = o.z;
    const a = o.actor;
    if (!a || o === e) continue;
    // A brain's guard stays as the host last had it.
    a.wantGuard = a.guard !== null;
    a.wantGuardAngle = a.guardAngle ?? null;
    a.wantSwing = null;
    a.wantCast = false;
    comeOn(ctx, o);
  }
  p.input = play;
  query.rebuild(all.values());
  playerSystem(ctx);
  const mount = e.seat !== undefined ? all.get(e.seat) : undefined;
  if (mount && isCreature(mount)) rideStep(ctx, mount);
  meleeSystem(ctx);
  magicSystem(ctx);
  physicsSystem(ctx);
  handsOn = true;
  mini.queues.use = mini.queues.use.filter((u) => ourHands(ctx, u, how.again));
  useThings(ctx);
  takeUsed(ctx);
  liftAll(ctx);
  throwFor(ctx, e);
  handsOfPlayer(ctx, e, p);
  channels(ctx);
  handsOn = false;
  craftMotion(ctx);
  for (const r of mini.queues.effects) {
    if (r.target.kind !== 'entity' || r.source === null) continue;
    const { id: at } = r.target;
    const o = r.source === e.id ? (how.near.has(at) ? all.get(at) : undefined) : r.swing && at === e.id && how.near.has(r.source) ? e : undefined;
    if (o) strikeNear(ctx, o, r);
  }
  for (const o of all.values()) if (o.dead && !o.player && !o.actor && !bumps.has(o.id)) real.entities.delete(o.id);
  return heard;
}

/** Whether a hand's reach is foreseen: things picked up, opened or worked, and doors no lock is on. Friends, beds, ways elsewhere and what grows wait for the host. */
function ourHands(ctx: SimContext, u: SimState['queues']['use'][number], again: boolean): boolean {
  if (u.entity !== null) {
    const o = ctx.state.entities.get(u.entity);
    if (!o || o.actor || o.player) return false;
    const d = thingDef(ctx.content, o.def);
    return !!o.item || !!d.container || !!d.store || d.linked?.pull !== undefined;
  }
  const z = u.z ?? GROUND_Z;
  return !again && ctx.matter.doorOpen(u.tileX, u.tileY, z) !== null && !ctx.matter.info(u.tileX, u.tileY, z)?.lock;
}
