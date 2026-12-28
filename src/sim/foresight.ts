// A guest's foresight: one tick of its own traveller (and the craft it is on) by the host's rules, touching nothing else
import { CONTENT, isCreature } from '../content';
import { type Entity, type InputSnapshot, type MatterAccess, type SimContext, type SimEvent, type SimState, emptyQueues } from '../types';
import { SpatialHash, physicsSystem } from './physics';
import { makeEntity } from './templates';
import { makeRng } from './simState';
import { playerSystem } from './player';
import { rideStep } from './ai';
import { craftMotion } from './craft';
import { meleeSystem } from './melee';
import { applyToEntity } from './effects/entityEffects';

/**
 * Besides a guest's own traveller and what it holds, these move in its foresight: the craft it is on, what is fixed
 * aboard it, and whoever and whatever stands on it, so a deck and everything on it keep together and keep up with the
 * guest. Other crafts are only drawn between the host's updates (foreseeing one someone else steers drifted every update).
 */
export function foreseen(o: Entity, craft: number | undefined): boolean {
  if (craft === undefined) return false;
  return o.id === craft || o.ride?.craft === craft || o.aboard === craft;
}

/** How far round a swinging traveller (m, each way) bodies are copied into its foresight. */
const NEAR = 6;

/** The world as foresight sees it: read as it is, never written (a foreseen blow on a copy must not stain the real ground). */
function still(m: MatterAccess): MatterAccess {
  const v: MatterAccess = Object.create(m);
  v.set = () => {};
  v.setDoor = () => {};
  v.setKind = () => {};
  v.restore = () => {};
  return v;
}

/** The craft a traveller is on, if any. */
export function craftOf(e: Entity | undefined): number | undefined {
  return e?.aboard ?? e?.ride?.craft;
}

/** Returns what our own traveller did this tick that `rules.coop.foresee` lets a guest hear at once (a swing, a step…). */
export function foresee(base: SimContext, state: SimState, playerId: string, input: InputSnapshot): SimEvent[] {
  const real = state;
  const id = real.players[playerId];
  const e = id !== undefined ? real.entities.get(id) : undefined;
  const heard: SimEvent[] = [];
  if (!e?.player) return heard;
  const kinds = base.content.rules.coop.foresee;
  const own = new Map<number, Entity>([[e.id, e]]);
  const held = e.actor?.holding != null ? real.entities.get(e.actor.holding) : undefined;
  if (held) own.set(held.id, held);
  const craft = craftOf(e);
  for (const o of real.entities.values()) if (foreseen(o, craft)) own.set(o.id, o);
  // In the saddle: the mount is foreseen with us, stepped by our reins.
  const mount = e.seat !== undefined ? real.entities.get(e.seat) : undefined;
  if (mount) own.set(mount.id, mount);
  // Held for somebody's words, as the host holds us.
  if (e.player.scene?.still) {
    for (const o of own.values()) Object.assign(o, { prev: { ...o.pos }, prevZ: o.z });
    return heard;
  }
  // Mid-swing, copies of the bodies within reach stand in the foresight too, so a blow on them is felt at once (the copies are thrown away).
  const near = new Map<number, Entity>();
  if (e.actor?.swing) {
    for (const o of real.entities.values()) {
      if (own.has(o.id) || o.dead || !o.actor || Math.abs(o.pos.x - e.pos.x) > NEAR || Math.abs(o.pos.y - e.pos.y) > NEAR) continue;
      near.set(o.id, structuredClone(o));
    }
  }
  const all = near.size ? new Map([...own, ...near]) : own;
  const mini: SimState = { ...real, entities: all, players: { [playerId]: e.id }, queues: emptyQueues(), tileChanges: new Set() };
  const query = new SpatialHash();
  const ctx: SimContext = {
    ...base,
    state: mini,
    query,
    rng: makeRng({ ...mini, rng: real.tick }),
    matter: still(base.matter),
    emit: (ev) => {
      if (kinds.includes(ev.type) && (('entity' in ev && ev.entity === e.id) || ('source' in ev && ev.source === e.id))) heard.push(ev);
    },
    heard: [],
    spawn: (thing, x, y, init) => makeEntity(CONTENT, -1, thing, x, y, init),
    dropItems: () => {},
    breakItem: () => {},
  };
  for (const o of own.values()) {
    o.prev.x = o.pos.x;
    o.prev.y = o.pos.y;
    o.prevZ = o.z;
  }
  // Moving and swinging are foreseen (a blow's harm is only queued here and thrown away). Presses (use, grab, talk…) wait for the host's answer.
  e.player.input = { ...input, interact: false, grab: false, cast: false, prepare: null, useItem: null, dropItem: null, throwItem: null, pickUp: null, wear: null, choice: null, stow: null, mapGo: null };
  query.rebuild(all.values());
  playerSystem(ctx);
  if (mount && isCreature(mount)) rideStep(ctx, mount);
  meleeSystem(ctx);
  physicsSystem(ctx);
  craftMotion(ctx);
  for (const r of mini.queues.effects) {
    const o = r.swing && r.source === e.id && r.target.kind === 'entity' ? near.get(r.target.id) : undefined;
    if (o) applyToEntity(ctx, o, r);
  }
  return heard;
}
