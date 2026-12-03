import type { Entity, SpatialQuery } from '../../types';
import { packKey } from '../../types';

const CELL = 4;
/**
 * How many scratch answer arrays `near()` cycles through. A query made inside another (`hitBody` reaching a
 * queued effect that itself asks what is near) must not overwrite the answer the outer loop is still walking,
 * so each call takes the next of these rather than a fresh array. Eight covers any nesting the sim does.
 */
const OUT_POOL = 8;
const lively = (e: Entity): boolean => !!e.actor || e.vel.x !== 0 || e.vel.y !== 0 || e.vz !== 0 || !!e.kb;

/** Uniform grid of entities, rebuilt once per tick. Answers "what is near here?" cheaply. */
export class SpatialHash implements SpatialQuery {
  private cells = new Map<number, Entity[]>();
  /** Bucket arrays left over from last tick, emptied and reused instead of being allocated again. */
  private spare: Entity[][] = [];
  /** The answer arrays `near()` hands out in turn (see OUT_POOL). */
  private readonly outs: Entity[][] = Array.from({ length: OUT_POOL }, () => []);
  private nextOut = 0;
  /** Things that move or think this tick; the systems that need motion walk this rather than the whole set. */
  private busy: Entity[] = [];

  rebuild(entities: Iterable<Entity>): void {
    // Empty last tick's buckets into the spare pile; the map is refilled below with exactly the cells in use now,
    // so it never grows to remember cells nobody is in any more (which is why upstream's empty-cell prune is not
    // needed here: after a rebuild the map holds no empty list at all).
    for (const list of this.cells.values()) {
      list.length = 0;
      this.spare.push(list);
    }
    this.cells.clear();
    this.busy.length = 0;
    for (const e of entities) {
      if (e.dead) continue;
      if (lively(e)) this.busy.push(e);
      const k = packKey(Math.floor(e.pos.x / CELL), Math.floor(e.pos.y / CELL));
      const list = this.cells.get(k);
      if (list) list.push(e);
      else {
        const fresh = this.spare.pop() ?? [];
        fresh.push(e);
        this.cells.set(k, fresh);
      }
    }
  }

  /** A thing made mid-tick joins the lively list at once (as iterating every thing would have met it). */
  track(e: Entity): void {
    if (lively(e)) this.busy.push(e);
  }

  lively(): readonly Entity[] {
    return this.busy;
  }

  near(x: number, y: number, r: number): Entity[] {
    const out = this.outs[this.nextOut] as Entity[];
    this.nextOut = (this.nextOut + 1) % OUT_POOL;
    out.length = 0;
    const x0 = Math.floor((x - r) / CELL);
    const x1 = Math.floor((x + r) / CELL);
    const y0 = Math.floor((y - r) / CELL);
    const y1 = Math.floor((y + r) / CELL);
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const list = this.cells.get(packKey(cx, cy));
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
