// Uniform grid of things rebuilt each tick (counting sort into flat arrays), plus the lively and resting-turn lists
import type { Entity, SpatialQuery } from '../../types';
import { CONTENT } from '../../content';

const CELL = 4;
const lively = (e: Entity): boolean => !!e.actor || e.vel.x !== 0 || e.vel.y !== 0 || e.vz !== 0 || !!e.kb || e.heldBy !== null || e.thrownBy !== null || !!e.projectile || !!e.craft || e.stuck?.in !== undefined || !!e.alight;
const reacts = new Map<string, boolean>();
/** Its kind does something by itself where it stands (content traits), so interactionSystem must look at it every step. */
function reactsByItself(id: string): boolean {
  let r = reacts.get(id);
  if (r === undefined) {
    const d = CONTENT.things[id];
    reacts.set(id, (r = !!d && !!(d.mote || d.drips || d.contact || d.use || d.linked || d.rings)));
  }
  return r;
}
/** A small-integer key for a grid cell; cells 131 km apart share one, and near() checks distance anyway. */
const key = (cx: number, cy: number): number => (cx & 0x7fff) * 0x8000 + (cy & 0x7fff);

/**
 * Answers "what is near here?" cheaply. Each tick every thing is sorted by its cell into one flat list (an open-addressed
 * table of typed arrays finds a cell's run): thousands of Map look-ups and array pushes a tick were the sim's biggest
 * single cost in a megacity.
 */
export class SpatialHash implements SpatialQuery {
  private bits = 10;
  private keys = new Int32Array(1 << 10);
  private stamp = new Int32Array(1 << 10);
  private start = new Int32Array(1 << 10);
  private count = new Int32Array(1 << 10);
  private now = 0;
  private ents: Entity[] = [];
  private slotOf = new Int32Array(1024);
  private sorted: Entity[] = [];
  /** Things made mid-tick (since the last rebuild): near() looks through these too. */
  private extra: Entity[] = [];
  private busy: Entity[] = [];
  private due: Entity[] = [];
  private react: Entity[] = [];
  private tied: Entity[] = [];
  private astir: Entity[] = [];

  private slot(k: number, make: boolean): number {
    const mask = (1 << this.bits) - 1;
    let h = Math.imul(k, 0x9e3779b1) >>> (32 - this.bits);
    for (;;) {
      if (this.stamp[h] !== this.now) {
        if (!make) return -1;
        this.stamp[h] = this.now;
        this.keys[h] = k;
        this.count[h] = 0;
        return h;
      }
      if (this.keys[h] === k) return h;
      h = (h + 1) & mask;
    }
  }

  /** `turn` and `rest`: things at rest whose turn it is ((turn + id) % rest === 0) are listed in `resting()`. */
  rebuild(entities: Iterable<Entity>, turn = 0, rest = 1): void {
    const ents = this.ents;
    ents.length = 0;
    this.busy.length = 0;
    this.due.length = 0;
    this.react.length = 0;
    this.tied.length = 0;
    this.astir.length = 0;
    this.extra.length = 0;
    for (const e of entities) {
      if (e.dead) {
        this.astir.push(e);
        continue;
      }
      ents.push(e);
      this.sort(e);
      if (lively(e)) {
        this.busy.push(e);
        this.astir.push(e);
        continue;
      }
      if ((turn + e.id) % rest === 0) this.due.push(e);
      if (e.pos.x !== e.prev.x || e.pos.y !== e.prev.y || e.z !== e.prevZ) this.astir.push(e);
    }
    const n = ents.length;
    // At most half full, so probes stay short.
    if (n * 2 > 1 << this.bits) {
      while (n * 2 > 1 << this.bits) this.bits++;
      const size = 1 << this.bits;
      this.keys = new Int32Array(size);
      this.stamp = new Int32Array(size);
      this.start = new Int32Array(size);
      this.count = new Int32Array(size);
      this.now = 0;
    }
    if (this.slotOf.length < n) this.slotOf = new Int32Array(n * 2);
    // A fresh stamp empties the table without clearing it.
    this.now = (this.now + 1) | 0 || 1;
    const used: number[] = [];
    for (let i = 0; i < n; i++) {
      const e = ents[i] as Entity;
      const h = this.slot(key(Math.floor(e.pos.x / CELL), Math.floor(e.pos.y / CELL)), true);
      if (this.count[h] === 0) used.push(h);
      this.count[h] = (this.count[h] ?? 0) + 1;
      this.slotOf[i] = h;
    }
    let at = 0;
    for (const h of used) {
      this.start[h] = at;
      at += this.count[h] ?? 0;
      this.count[h] = 0;
    }
    const sorted = this.sorted;
    sorted.length = n;
    for (let i = 0; i < n; i++) {
      const h = this.slotOf[i] ?? 0;
      const c = this.count[h] ?? 0;
      sorted[(this.start[h] ?? 0) + c] = ents[i] as Entity;
      this.count[h] = c + 1;
    }
  }

  private sort(e: Entity): void {
    if (reactsByItself(e.def)) this.react.push(e);
    if (e.tether) this.tied.push(e);
  }
  reacting(): readonly Entity[] {
    return this.react;
  }
  tethered(): readonly Entity[] {
    return this.tied;
  }

  /** A thing made mid-tick joins the lively list and near() at once (as iterating every thing would have met it). */
  track(e: Entity): void {
    if (lively(e)) this.busy.push(e);
    this.astir.push(e);
    this.sort(e);
    // near() sees it at once too, so things set down in one tick never land on each other.
    this.extra.push(e);
  }

  /** Everything that is not where it stood a step ago, or may not stay where it is: all the rest needs no new `prev`. */
  stirring(): readonly Entity[] {
    return this.astir;
  }

  lively(): readonly Entity[] {
    return this.busy;
  }

  resting(): readonly Entity[] {
    return this.due;
  }

  near(x: number, y: number, r: number): Entity[] {
    r = Math.abs(r); // a radius is a distance: -6 means within 6
    const out: Entity[] = [];
    const x0 = Math.floor((x - r) / CELL);
    const x1 = Math.floor((x + r) / CELL);
    const y0 = Math.floor((y - r) / CELL);
    const y1 = Math.floor((y + r) / CELL);
    const r2 = r * r;
    const sorted = this.sorted;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const h = this.slot(key(cx, cy), false);
        if (h < 0) continue;
        const s = this.start[h] ?? 0;
        const end = s + (this.count[h] ?? 0);
        for (let i = s; i < end; i++) {
          const e = sorted[i] as Entity;
          const dx = e.pos.x - x;
          const dy = e.pos.y - y;
          if (dx * dx + dy * dy <= r2 && !e.dead) out.push(e);
        }
      }
    }
    for (const e of this.extra) {
      const dx = e.pos.x - x;
      const dy = e.pos.y - y;
      if (dx * dx + dy * dy <= r2 && !e.dead) out.push(e);
    }
    return out;
  }
}
