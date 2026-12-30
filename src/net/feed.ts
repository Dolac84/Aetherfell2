// Host: what each friend is sent, only what changed since an update they have, nearest first within a budget per update
import type { Entity, SimState, Vec2 } from '../types';
import { alwaysSent } from './messages';
import { CONTENT, thingDef } from '../content';
import { sentPlace } from './riders';
import { type ThingRec, packJson, patchJson, recordThing, thingJson } from './wire';

/** How updates to friends are shaped. Sizes are bytes of JSON before squeezing (about 6x smaller on the line). */
export const FEED = {
  /** Things this far (m) round a friend are sent to them (drawn up to 160 m); kept on until `radius + keep`, so the edge does not flicker. */
  radius: 220,
  keep: 20,
  /** Within this (m) of any friend a thing is looked over every update; further out, only when it moved and on its turn. */
  near: 48,
  /** Further out, every thing is looked over at least once in this many updates (a lid opening far off shows up to a second late). */
  recheck: 10,
  /** Most JSON in one update to one friend: the rest (furthest first) waits for the next, so walking into a city fills it in nearest first. */
  budget: 64 * 1024,
  /** Updates bigger than this (squeezed) go by the sure road: on the fast one, one lost packet of many loses it all. */
  fastMax: 16 * 1024,
  /** Updates a friend may leave unanswered before the next goes by the sure road (then it is sure to reach them). */
  ahead: 30,
};

interface Slot {
  rec: ThingRec;
  e: Entity;
  /** Sent to every friend, wherever they are (travellers and what they carry). */
  always: boolean;
  /** What is cheap to look at: when none of it changed, a far thing is only looked over on its turn. */
  look: number[];
}

function glance(e: Entity, into: number[], all: ReadonlyMap<number, Entity>): number[] {
  const a = e.actor;
  const p = sentPlace(e, all);
  into[0] = p ? p.x : e.pos.x;
  into[1] = p ? p.y : e.pos.y;
  into[2] = p ? p.z : e.z;
  into[3] = p ? p.angle : e.angle;
  into[4] = e.hp;
  into[5] = e.heldBy ?? -1;
  into[6] = a?.swing?.t ?? -1;
  into[7] = a?.charge?.t ?? -1;
  return into;
}

/** Whether what `glance` saw is unchanged (no garbage made for the thousands of things that are). */
function glancesSame(look: number[], e: Entity, all: ReadonlyMap<number, Entity>): boolean {
  const a = e.actor;
  const p = e.ride || e.aboard != null ? sentPlace(e, all) : null;
  return look[0] === (p ? p.x : e.pos.x) && look[1] === (p ? p.y : e.pos.y) && look[2] === (p ? p.z : e.z) && look[3] === (p ? p.angle : e.angle) && look[4] === e.hp && look[5] === (e.heldBy ?? -1) && look[6] === (a?.swing?.t ?? -1) && look[7] === (a?.charge?.t ?? -1);
}

/**
 * The host's record of every thing any friend may be sent, made once per update for all friends together. Its cost
 * follows what lies round the friends (a city each, if they are in four cities), never the size of the world.
 */
export class ThingBook {
  slots = new Map<number, Slot>();
  private turn = 0;

  refresh(state: SimState, centers: readonly Vec2[]): void {
    const reach = (FEED.radius + FEED.keep) ** 2;
    const near = FEED.near ** 2;
    const old = this.slots;
    const next = new Map<number, Slot>();
    this.turn++;
    for (const e of state.entities.values()) {
      if (e.dead) continue;
      const always = alwaysSent(state, e);
      if (!always && thingDef(CONTENT, e.def).unshared) continue;
      let d2 = Infinity;
      for (const c of centers) d2 = Math.min(d2, (e.pos.x - c.x) ** 2 + (e.pos.y - c.y) ** 2);
      if (!always && d2 > reach) continue;
      const was = old.get(e.id);
      const still = !!was && was.e === e && glancesSame(was.look, e, state.entities);
      const look = was && still ? was.look : glance(e, was?.look ?? [], state.entities);
      const fresh = !still || d2 <= near || (e.id + this.turn) % FEED.recheck === 0;
      let rec = was?.rec;
      if (fresh || !rec) {
        if (!rec || rec.json !== thingJson(e, state.tick, state.entities)) rec = recordThing(e, state.tick, state.entities);
      }
      next.set(e.id, { rec, e, always, look });
    }
    this.slots = next;
  }
}

/** One update to one friend, ready to send, and whether it has to go by the sure road. */
export interface FeedUpdate {
  tick: number;
  bytes: Uint8Array;
  sure: boolean;
}

/**
 * One friend's updates. Each is built on the newest update the friend said it has (or one sent by the sure road,
 * which is bound to arrive), so a lost update costs nothing: the next one carries its changes too.
 */
export class FriendFeed {
  /** What the friend has after each update we sent (tick -> thing -> record as sent). */
  private sent = new Map<number, Map<number, ThingRec>>();
  private acked = -1;
  private sureAt = -1;

  /** The friend has built update `tick`. */
  ack(tick: number): void {
    if (tick > this.acked && this.sent.has(tick)) this.acked = tick;
    const base = this.base();
    for (const t of this.sent.keys()) if (t < base) this.sent.delete(t);
  }

  /** The update `tick` went by the sure road after all (the fast one was full or closed). */
  wentSure(tick: number): void {
    if (this.sent.has(tick) && tick > this.sureAt) this.sureAt = tick;
  }

  private base(): number {
    const b = Math.max(this.acked, this.sureAt);
    return this.sent.has(b) ? b : -1;
  }

  /**
   * The next update for `playerId`, or null when the road it needs has no room (then nothing is counted as sent).
   * The first one carries everything, by the sure road; later ones only what changed, nearest first within the budget.
   */
  next(book: ThingBook, state: SimState, playerId: string, room: { fast: boolean; sure: boolean }): FeedUpdate | null {
    const baseTick = this.base();
    const base = this.sent.get(baseTick) ?? new Map<number, ThingRec>();
    const mustSure = baseTick < 0 || this.sent.size > FEED.ahead;
    if (mustSure && !room.sure) return null;
    if (!room.fast && !room.sure) return null;
    const id = state.players[playerId];
    const me = id !== undefined ? state.entities.get(id) : undefined;
    const r2 = FEED.radius ** 2;
    const kept = (FEED.radius + FEED.keep) ** 2;
    const have = new Map<number, ThingRec>();
    const todo: { slot: Slot; d2: number; was: ThingRec | undefined }[] = [];
    for (const [tid, slot] of book.slots) {
      const was = base.get(tid);
      const d2 = me ? (slot.e.pos.x - me.pos.x) ** 2 + (slot.e.pos.y - me.pos.y) ** 2 : 0;
      if (!slot.always && d2 > (was ? kept : r2)) continue;
      if (was === slot.rec) have.set(tid, was);
      else todo.push({ slot, d2: slot.always ? -1 : d2, was });
    }
    todo.sort((a, b) => a.d2 - b.d2);
    const put: string[] = [];
    const patch: string[] = [];
    let spent = 0;
    const budget = baseTick < 0 ? Infinity : FEED.budget;
    for (const { slot, d2, was } of todo) {
      const p = was ? patchJson(was, slot.rec) : null;
      const cost = p?.length ?? slot.rec.json.length;
      if (d2 >= 0 && spent + cost > budget) {
        // Over budget: the friend keeps what it has of this thing, and it is offered again next time.
        if (was) have.set(slot.rec.id, was);
        continue;
      }
      spent += cost;
      if (p) patch.push(p);
      else put.push(slot.rec.json);
      have.set(slot.rec.id, slot.rec);
    }
    const gone: number[] = [];
    for (const tid of base.keys()) if (!have.has(tid)) gone.push(tid);
    const json = `{"t":"snap","snap":{"tick":${state.tick},"base":${baseTick},"put":[${put.join(',')}],"patch":[${patch.join(',')}],"gone":[${gone.join(',')}],"weather":${JSON.stringify(state.weather)},"players":${JSON.stringify(state.players)}}}`;
    const bytes = packJson(json);
    const sure = mustSure || bytes.length > FEED.fastMax || !room.fast;
    if (sure && !room.sure) return null;
    this.sent.set(state.tick, have);
    if (sure) this.sureAt = state.tick;
    const now = this.base();
    for (const t of this.sent.keys()) if (t < now) this.sent.delete(t);
    return { tick: state.tick, bytes, sure };
  }
}
