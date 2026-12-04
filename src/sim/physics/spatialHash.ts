import type { Entity, SpatialQuery } from '../../types';

const CELL = 4;
const lively = (e: Entity): boolean => !!e.actor || e.vel.x !== 0 || e.vel.y !== 0 || e.vz !== 0 || !!e.kb;
/** A small-integer key for a grid cell (fast for Map); cells 131 km apart share one, and near() checks distance anyway. */
const key = (cx: number, cy: number): number => (cx & 0x7fff) * 0x8000 + (cy & 0x7fff);

/** Uniform grid of entities, rebuilt once per tick. Answers "what is near here?" cheaply. */
export class SpatialHash implements SpatialQuery {
  private cells = new Map<number, Entity[]>();
  private busy: Entity[] = [];

  rebuild(entities: Iterable<Entity>): void {
    // Lists are kept and refilled (thousands of things in a city made a heap of fresh arrays every tick).
    for (const list of this.cells.values()) list.length = 0;
    let used = 0;
    this.busy.length = 0;
    for (const e of entities) {
      if (e.dead) continue;
      if (lively(e)) this.busy.push(e);
      const k = key(Math.floor(e.pos.x / CELL), Math.floor(e.pos.y / CELL));
      const list = this.cells.get(k);
      if (!list) this.cells.set(k, [e]);
      else if (list.push(e) > 1) continue;
      used++;
    }
    if (this.cells.size > used * 2 + 64) for (const [k, list] of this.cells) if (list.length === 0) this.cells.delete(k);
  }

  /** A thing made mid-tick joins the lively list at once (as iterating every thing would have met it). */
  track(e: Entity): void {
    if (lively(e)) this.busy.push(e);
  }

  lively(): readonly Entity[] {
    return this.busy;
  }

  near(x: number, y: number, r: number): Entity[] {
    const out: Entity[] = [];
    // A radius is a distance: -6 asks for what is within 6, not for what is within -6 (which is nothing).
    const reach = Math.abs(r);
    const x0 = Math.floor((x - reach) / CELL);
    const x1 = Math.floor((x + reach) / CELL);
    const y0 = Math.floor((y - reach) / CELL);
    const y1 = Math.floor((y + reach) / CELL);
    const r2 = reach * reach;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const list = this.cells.get(key(cx, cy));
        if (!list) continue;
        for (const e of list) {
          const dx = e.pos.x - x;
          const dy = e.pos.y - y;
          if (dx * dx + dy * dy <= r2 && !e.dead) out.push(e);
        }
      }
    }
    return out;
  }
}
