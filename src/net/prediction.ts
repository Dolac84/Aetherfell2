/**
 * A guest's view of the host's world. We, what our hands do and the creatures close by are foreseen: each input is played
 * at once by the host's own rules (Simulation.predict), and each host update is taken as the truth of a few inputs ago,
 * with the inputs it has not seen yet played again on top. So a foe near us stands where the host will have it when our
 * keys arrive: a blow meets what we see, and a guard raised in time is in time. Everything else is drawn a little behind
 * the host, between its last updates (net/timeline.ts). What an update corrects is never jolted: things keep being drawn
 * where they were and glide to where they are. Kept free of the browser so the co-op checks can run it.
 */
import type { Entity, EntitySnapshot, InputSnapshot, MatterAccess, SimEvent, SimState } from '../types';
import { TICK_DT } from '../types';
import { CONTENT } from '../content';
import { type Foreseeing, NEAR, NEAR_LEAVE, craftOf, foreseen, ourShot } from '../sim/foresight';
import { ForeseenDoors } from './foreseenDoors';
import { Timeline } from './timeline';

/** What the guest view needs from the replica simulation. */
export interface Replica {
  state: SimState;
  matter: MatterAccess;
  predict(playerId: string, input: InputSnapshot, how: Foreseeing): SimEvent[];
}

const TICK_MS = TICK_DT * 1000;
/** Inputs kept for replaying at most (three seconds). */
const KEEP = 60;
/** A correction smaller than this (metres) is glided over; bigger ones (a respawn, a way elsewhere) are taken at once. */
const GLIDE_WITHIN = 4;
/** A correction fades by a factor e in this long (ms): ours slowly enough not to be felt, others' sooner. */
const GLIDE_MS = 140;
/** Corrections under this (m) are over. */
const GLID = 0.002;
/** How far round (m) what is drawn is kept from jolting when an update comes. */
const WATCHED = 40;

/** Inputs past the host's answer a felt blow waits for the host's copy (its events can come after the update). */
const FELT_KEEP = 20;

/** What tells an event we foresaw and the host's copy of it apart from others of its kind. */
function feltKey(ev: SimEvent, me: number | undefined): string {
  switch (ev.type) {
    case 'hit':
      return `hit:${ev.target}:${ev.blocked}:${ev.parried}`;
    case 'strike':
      return `strike:${ev.tile}`;
    case 'handled':
      return `handled:${ev.how}`;
    case 'notice':
      return `notice:${ev.text}`;
    case 'doorToggled':
    case 'doorJammed':
      return `${ev.type}:${ev.x}:${ev.y}`;
    case 'pickup':
    case 'equip':
      return `${ev.type}:${ev.item}`;
    case 'runeLinked':
      return `rune:${ev.rune}`;
    // What left our hands has another number at the host's.
    case 'thrown':
    case 'lodge':
      return ev.type;
  }
  const who = 'entity' in ev ? ev.entity : undefined;
  return who === undefined || who === me ? ev.type : `${ev.type}:${who}`;
}

/** A place something is drawn at. */
interface Pose {
  x: number;
  y: number;
  z: number;
  a: number;
}

/** How far from its true place something is drawn, and where foresight itself has it (to put back before the next tick). */
interface Glide extends Pose {
  bare: { x: number; y: number; z: number; px: number; py: number; pz: number; angle: number; prevYaw: number | undefined } | null;
}

const turn = (d: number): number => Math.atan2(Math.sin(d), Math.cos(d));

export class GuestView {
  /** Our inputs the host has not answered yet, oldest first. */
  unanswered: InputSnapshot[] = [];
  private others = new Timeline();
  private me: number | undefined;
  /** The craft we are on (it and all aboard it are foreseen with us). */
  private craft: number | undefined;
  /** Creatures close by, foreseen with us. */
  private near = new Set<number>();
  /** What foresight already showed, by input, until the host's copy is dropped. */
  private felt: { key: string; seq: number }[] = [];
  private readonly doors = new ForeseenDoors();
  private glides = new Map<number, Glide>();
  private glidedAt = 0;
  /** When our last tick ran (ms). */
  private tickedAt = 0;

  reset(): void {
    this.felt = [];
    this.unanswered = [];
    this.others.reset();
    this.me = undefined;
    this.craft = undefined;
    this.near.clear();
    this.doors.reset();
    this.glides.clear();
  }

  /** One of our ticks (at `now`, ms): play our keys now and remember them until the host answers. Returns what we did that we hear at once. */
  tick(sim: Replica, playerId: string, input: InputSnapshot, now = this.tickedAt + TICK_MS): SimEvent[] {
    if (sim.state.players[playerId] === undefined) return [];
    this.settle(sim.state);
    this.unanswered.push(input);
    if (this.unanswered.length > KEEP) this.unanswered.shift();
    const heard = this.play(sim, playerId, input, this.unanswered.length, false);
    for (const ev of heard) if (!this.always(ev)) this.felt.push({ key: feltKey(ev, this.me), seq: input.seq });
    this.tickedAt = now;
    return heard;
  }

  private play(sim: Replica, playerId: string, input: InputSnapshot, ahead: number, again: boolean): SimEvent[] {
    return sim.predict(playerId, input, {
      tick: sim.state.tick + ahead,
      near: this.near,
      again,
      door: (x, y, z, open) => this.doors.move(sim.matter, x, y, z, open, input.seq),
    });
  }

  /** Our own body's kinds (steps, swings…): the host's copies are always dropped, matched or not. */
  private always(ev: SimEvent): boolean {
    return CONTENT.rules.coop.foresee.includes(ev.type) && 'entity' in ev && ev.entity === this.me;
  }

  /** Whether our foresight moves this (so it is drawn by our own clock, not the host's updates). */
  ours(e: Entity): boolean {
    const me = this.me;
    if (me === undefined) return false;
    if (e.id === me || foreseen(e, this.craft) || this.near.has(e.id) || ourShot(e, me) || e.heldBy === me || e.rider === me) return true;
    const on = e.heldBy ?? e.stuck?.in;
    return on !== undefined && (on === me || this.near.has(on));
  }

  /** Before drawing: everything where it should be seen at `now` (ms). */
  present(state: SimState, now: number): void {
    this.settle(state);
    this.others.present(state, now, CONTENT.rules.coop.behind, (e) => this.ours(e));
    const fade = Math.exp(-Math.max(0, now - this.glidedAt) / GLIDE_MS);
    this.glidedAt = Math.max(this.glidedAt, now);
    for (const [id, g] of this.glides) {
      const e = state.entities.get(id);
      g.x *= fade;
      g.y *= fade;
      g.z *= fade;
      g.a *= fade;
      if (!e || Math.abs(g.x) + Math.abs(g.y) + Math.abs(g.z) + Math.abs(g.a) < GLID) {
        this.glides.delete(id);
        continue;
      }
      g.bare = { x: e.pos.x, y: e.pos.y, z: e.z, px: e.prev.x, py: e.prev.y, pz: e.prevZ, angle: e.angle, prevYaw: e.craft?.prevYaw };
      e.pos.x += g.x;
      e.pos.y += g.y;
      e.z += g.z;
      e.prev.x += g.x;
      e.prev.y += g.y;
      e.prevZ += g.z;
      if (id === this.me) continue;
      e.angle += g.a;
      if (e.craft && e.craft.prevYaw !== undefined) e.craft.prevYaw += g.a;
    }
  }

  /** Puts what `present` moved for the eye back where the rules have it. */
  private settle(state: SimState): void {
    for (const [id, g] of this.glides) {
      const e = state.entities.get(id);
      const b = g.bare;
      g.bare = null;
      if (!e || !b) continue;
      e.pos.x = b.x;
      e.pos.y = b.y;
      e.z = b.z;
      e.prev.x = b.px;
      e.prev.y = b.py;
      e.prevZ = b.pz;
      e.angle = b.angle;
      if (e.craft && b.prevYaw !== undefined) e.craft.prevYaw = b.prevYaw;
    }
  }

  /** Where a thing is on screen at `now`, as the last `present` left it. */
  private seen(e: Entity, now: number): Pose {
    const k = Math.max(0, Math.min(1, (now - this.tickedAt) / TICK_MS));
    const yaw = e.craft?.prevYaw;
    return { x: e.prev.x + (e.pos.x - e.prev.x) * k, y: e.prev.y + (e.pos.y - e.prev.y) * k, z: e.prevZ + (e.z - e.prevZ) * k, a: yaw === undefined ? e.angle : yaw + turn(e.angle - yaw) * k };
  }

  /**
   * The host's events: what of ours was already seen and heard is dropped; others' wait to be drawn (`due`), but for
   * creatures close by, which are drawn in our present; what concerns us comes at once.
   */
  events(events: readonly SimEvent[], now: number): SimEvent[] {
    const { foresee, hands } = CONTENT.rules.coop;
    const at: SimEvent[] = [];
    for (const ev of events) {
      if (this.always(ev)) continue;
      if (this.felt.length && (foresee.includes(ev.type) || hands.includes(ev.type)) && (ev.type !== 'hit' || ev.source === this.me || ev.target === this.me)) {
        // The host's copy of what we already saw is dropped; what foresight missed (a dodge, a guard) still shows.
        const key = feltKey(ev, this.me);
        const i = this.felt.findIndex((f) => f.key === key);
        if (i >= 0) {
          this.felt.splice(i, 1);
          continue;
        }
      }
      const who = 'entity' in ev ? ev.entity : undefined;
      if (who !== undefined && who !== this.me && !this.near.has(who)) this.others.later(ev, now, CONTENT.rules.coop.behind);
      else at.push(ev);
    }
    return at;
  }

  /** The host's word of tiles or of the 3D layer (`has`: the stretch it covers) was just taken in. */
  changed(sim: Replica, has: (x: number, y: number, z: number) => boolean): void {
    this.doors.heard(sim.matter, has);
  }

  /** Others' events whose moment has come. */
  due(now: number): SimEvent[] {
    return this.others.due(now);
  }

  /** The creatures foreseen with us from this update on. */
  private closeBy(mine: Entity | undefined, entities: readonly Entity[]): Set<number> {
    const next = new Set<number>();
    if (!mine) return next;
    for (const o of entities) {
      if (!o.actor || o.player || o.dead || o.id === mine.id) continue;
      const d = Math.hypot(o.pos.x - mine.pos.x, o.pos.y - mine.pos.y);
      if (d < NEAR || (d < NEAR_LEAVE && this.near.has(o.id))) next.add(o.id);
    }
    return next;
  }

  /**
   * A host update, arrived at `now` (ms; tests may leave it to the update's own tick). Returns false when it was
   * older than what we have (the fast road may reorder or lose them).
   */
  adopt(sim: Replica, playerId: string, snap: EntitySnapshot, now = snap.tick * TICK_MS): boolean {
    if (snap.tick <= sim.state.tick) return false;
    const myId = snap.players[playerId];
    const mine = myId !== undefined ? snap.entities.find((e) => e.id === myId) : undefined;
    // Where all in sight is on screen this very moment (a thing the host did not change is the same object: read before it is put back).
    const was = this.shown;
    this.shown = null;
    this.me = myId;
    this.craft = craftOf(mine);
    this.near = this.closeBy(mine, snap.entities);
    this.others.heard(snap.tick, snap.entities, now);
    const next = new Map<number, Entity>();
    for (const e of snap.entities) {
      e.prev = { x: e.pos.x, y: e.pos.y };
      e.prevZ = e.z;
      next.set(e.id, e);
    }
    sim.state.entities = next;
    sim.state.weather = snap.weather;
    sim.state.players = snap.players;
    sim.state.tick = snap.tick;
    this.glides.clear();

    const me = myId !== undefined ? next.get(myId) : undefined;
    if (me?.player) {
      const answered = me.player.input.seq;
      this.unanswered = this.unanswered.filter((s) => s.seq > answered);
      this.felt = this.felt.filter((f) => f.seq > answered - FELT_KEEP);
      this.doors.answered(sim.matter, answered);
      this.unanswered.forEach((s, i) => this.play(sim, playerId, s, i + 1, true));
    }
    if (was) this.glideFrom(sim.state, was, now);
    return true;
  }

  private shown: Map<number, Pose & { def: string }> | null = null;

  /** Just before an update is taken in at `now` (its things may be our own live copies, put back where the host has them): notes where all in sight is drawn. */
  before(state: SimState, now: number): void {
    const me = this.me !== undefined ? state.entities.get(this.me) : undefined;
    this.shown = null;
    if (!me) return;
    this.present(state, now);
    const shown = new Map<number, Pose & { def: string }>();
    for (const e of state.entities.values()) {
      if (Math.abs(e.pos.x - me.pos.x) > WATCHED || Math.abs(e.pos.y - me.pos.y) > WATCHED) continue;
      if (e.actor || e.craft || this.ours(e)) shown.set(e.id, { ...this.seen(e, now), def: e.def });
    }
    this.settle(state);
    this.shown = shown;
  }

  /** Everything goes on from where it was drawn: the difference from where it is now fades away as it moves. */
  private glideFrom(state: SimState, was: ReadonlyMap<number, Pose & { def: string }>, now: number): void {
    this.others.present(state, now, CONTENT.rules.coop.behind, (e) => this.ours(e));
    for (const e of state.entities.values()) {
      let s = was.get(e.id);
      // What we threw has its real number now: it carries on from the one foresight threw.
      if (!s && e.id >= 0 && this.me !== undefined && ourShot(e, this.me)) for (const [id, g] of was) if (id < 0 && g.def === e.def && !state.entities.has(id)) s = g;
      if (!s) continue;
      const n = this.seen(e, now);
      const g: Glide = { x: s.x - n.x, y: s.y - n.y, z: s.z - n.z, a: turn(s.a - n.a), bare: null };
      if (Math.hypot(g.x, g.y) >= GLIDE_WITHIN || Math.abs(g.z) >= GLIDE_WITHIN) continue;
      if (Math.abs(g.x) + Math.abs(g.y) + Math.abs(g.z) + Math.abs(g.a) >= GLID) this.glides.set(e.id, g);
    }
    this.glidedAt = now;
  }
}
