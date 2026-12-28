// Guest: rebuilds the host's world from updates that carry only changes, and says which one it has (the next is built on it)
import type { Entity, EntitySnapshot, SnapDelta, WireThing } from '../types';
import { craftOf, foreseen } from '../sim/foresight';
import { applyPatch, thingFrom } from './wire';
import { placeAboard } from './riders';

/** Updates kept to build on (the host builds on the newest we said we have; a few seconds' worth covers a slow answer). */
const KEEP = 40;

interface Made {
  wire: WireThing;
  e: Entity;
}

export class GuestFeed {
  /** What the host sent, as sent, per update (never handed to the game, so later updates can build on it). */
  private have = new Map<number, Map<number, WireThing>>();
  /** Our live copy of each thing and the sent thing it was made from. */
  private made = new Map<number, Made>();
  /** The newest update built (sent back to the host with our inputs). */
  newest = -1;

  reset(): void {
    this.have.clear();
    this.made.clear();
    this.newest = -1;
  }

  /**
   * An update as the game takes it, or null when it is older than ours or builds on one we do not have (lost on the
   * fast road: the host builds the next one on what we said we have). `playerId` is our own traveller.
   */
  take(d: SnapDelta, playerId: string): EntitySnapshot | null {
    if (d.tick <= this.newest) return null;
    const base = d.base < 0 ? new Map<number, WireThing>() : this.have.get(d.base);
    if (!base) return null;
    const things = new Map(base);
    for (const id of d.gone) things.delete(id);
    for (const w of d.put) things.set(w.id, w);
    for (const [id, set, drop] of d.patch) {
      const w = things.get(id);
      if (w) things.set(id, applyPatch(w, set, drop));
    }
    this.have.set(d.tick, things);
    for (const t of this.have.keys()) if (t < d.tick && this.have.size > KEEP) this.have.delete(t);
    this.newest = d.tick;
    return { tick: d.tick, entities: this.live(things, d, playerId), weather: d.weather, players: d.players };
  }

  /**
   * Live things for the game. One the host did not change keeps our same copy (no copying thousands of still things
   * each update), put back where the host has it, unless our own foresight moves it (we, what we hold, our craft and
   * all aboard): those are made afresh, since foresight has moved our copy since.
   */
  private live(things: Map<number, WireThing>, d: SnapDelta, playerId: string): Entity[] {
    const me = d.players[playerId];
    const craft = craftOf(me !== undefined ? this.made.get(me)?.e : undefined);
    const out: Entity[] = [];
    const made = new Map<number, Made>();
    for (const [id, w] of things) {
      const m = this.made.get(id);
      let e: Entity;
      if (m && m.wire === w && id !== me && (me === undefined || m.e.heldBy !== me) && !foreseen(m.e, craft)) {
        e = m.e;
        unpresent(e, w);
        e.age = d.tick - w.born;
      } else e = thingFrom(w, d.tick);
      made.set(id, { wire: w, e });
      out.push(e);
    }
    this.made = made;
    const lost = placeAboard(out);
    return lost.size ? out.filter((e) => !lost.has(e)) : out;
  }
}

/** Puts back what the guest's timeline moves between updates (`Timeline.present`), so a kept copy is the host's again. */
function unpresent(e: Entity, w: WireThing): void {
  e.pos.x = w.pos.x;
  e.pos.y = w.pos.y;
  e.z = w.z;
  e.angle = w.angle;
  if (e.craft && w.craft) {
    e.craft.prevYaw = w.craft.prevYaw;
    for (const k of ['tilt', 'wasTilt'] as const) {
      const t = w.craft[k];
      if (t) e.craft[k] = [t[0], t[1]];
      else delete e.craft[k];
    }
  }
  if (e.actor && w.actor) {
    e.actor.swing = w.actor.swing ? { ...w.actor.swing } : null;
    if (w.actor.charge !== undefined) e.actor.charge = w.actor.charge ? { ...w.actor.charge } : null;
    else delete e.actor.charge;
  }
}
