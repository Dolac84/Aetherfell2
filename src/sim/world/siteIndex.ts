// Finds a place's planned buildings by spot: its plan sorted into 16 m buckets once, read per cell by ground and checks.
import type { PlannedStructure } from '../../types';

/** Only the plan is read, so any place-shaped value works. */
interface Indexed {
  index: Map<number, PlannedStructure[]>;
}

/** A raised mound's ground (inclusive box) and how far its slope runs out. */
interface MoundBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  skirt: number;
}
const MOUND_CELL = 32;
const moundIndex = new WeakMap<readonly MoundBox[], Map<number, MoundBox[]>>();
const NO_MOUNDS: MoundBox[] = [];

/** The mounds whose slopes could reach (x, y): a vast city has hundreds, and the ground asks at every sample. */
export function moundsAt<M extends MoundBox>(mounds: readonly M[], x: number, y: number): readonly M[] {
  if (mounds.length < 8) return mounds;
  let m = moundIndex.get(mounds);
  if (!m) {
    m = new Map();
    for (const d of mounds) {
      for (let by = Math.floor((d.y0 - d.skirt) / MOUND_CELL); by <= Math.floor((d.y1 + d.skirt) / MOUND_CELL); by++) {
        for (let bx = Math.floor((d.x0 - d.skirt) / MOUND_CELL); bx <= Math.floor((d.x1 + d.skirt) / MOUND_CELL); bx++) {
          const k = bucketKey(bx, by);
          const list = m.get(k);
          if (list) list.push(d);
          else m.set(k, [d]);
        }
      }
    }
    moundIndex.set(mounds, m);
  }
  return (m.get(bucketKey(Math.floor(x / MOUND_CELL), Math.floor(y / MOUND_CELL))) ?? NO_MOUNDS) as M[];
}

const BUCKET = 16;
const bucketKey = (bx: number, by: number): number => (bx + 65536) * 131072 + (by + 65536);

export function indexPlan(plan: readonly PlannedStructure[]): Map<number, PlannedStructure[]> {
  const out = new Map<number, PlannedStructure[]>();
  for (const s of plan) {
    for (let by = Math.floor(s.y / BUCKET); by <= Math.floor((s.y + s.fy - 1) / BUCKET); by++) {
      for (let bx = Math.floor(s.x / BUCKET); bx <= Math.floor((s.x + s.fx - 1) / BUCKET); bx++) {
        const k = bucketKey(bx, by);
        const list = out.get(k);
        if (list) list.push(s);
        else out.set(k, [s]);
      }
    }
  }
  return out;
}

/** The planned structures touching a box of world cells (inclusive). */
export function structuresIn(site: Indexed, x0: number, y0: number, x1: number, y1: number): PlannedStructure[] {
  const out: PlannedStructure[] = [];
  for (let by = Math.floor(y0 / BUCKET); by <= Math.floor(y1 / BUCKET); by++) {
    for (let bx = Math.floor(x0 / BUCKET); bx <= Math.floor(x1 / BUCKET); bx++) {
      for (const s of site.index.get(bucketKey(bx, by)) ?? []) if (!out.includes(s) && s.x <= x1 && s.x + s.fx > x0 && s.y <= y1 && s.y + s.fy > y0) out.push(s);
    }
  }
  return out;
}
