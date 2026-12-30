// Open boats from a few measures: a round-bellied hull of planks with a floor above the waterline, sides, thwarts, a mast and its yard
import type { DeckWalk, HullBox } from '../types';
import { sweep } from './hullSweep';
import { mastOf } from './shipPlan';

/**
 * One kind of open boat, in its own metres: x runs stern (0) to stem (`length`), y port to starboard about its keel line
 * `yc`, z up from the keel. Folk stand on its floor, which lies above the waterline of a sound boat, between plank
 * sides up to `rim`. A new kind is a new plan (content/boats.ts), never new code.
 */
export interface BoatPlan {
  length: number;
  /** Half the beam at its widest, and the keel line across. */
  beam: number;
  yc: number;
  floor: number;
  rim: number;
  /** How wide its stern is, as a share of the beam (a transom), and over how many metres bow and stern narrow. */
  stern: number;
  taper: readonly [number, number];
  /** How far stem and stern posts sweep up over the sides (0: none). */
  ends: number;
  /** Rowing benches across it (x of their after edge). */
  thwarts: readonly number[];
  /** A decked-over bow, from this x to the stem, at the rim. */
  foredeck?: number;
  mast?: { x: number; yard: number; half: number };
  mats: { hull: string; trim: string; cloth: string };
}

const box = (from: readonly [number, number, number], to: readonly [number, number, number], shape: string | null, mat?: string, rot?: number): HullBox => ({ from, to, shape, mat, rot, fine: true });

/** Half its width at x. */
export function halfAt(p: BoatPlan, x: number): number {
  const [bow, stern] = p.taper;
  const ahead = x > p.length - bow ? 1 - ((x - (p.length - bow)) / bow) ** 2 : 1;
  const aft = x < stern ? p.stern + (1 - p.stern) * Math.sqrt(x / stern) : 1;
  return p.beam * Math.max(0, Math.min(ahead, aft));
}

/** All its cells. The bottom is solid up to the floor and curves in underneath; the sides are a plank's thickness. */
export function boatCells(p: BoatPlan): HullBox[] {
  const { yc, floor, rim, length: L } = p;
  const { hull, trim } = p.mats;
  const inPlan = (x: number, y: number): boolean => x >= 0 && x < L && Math.abs(y - yc) < halfAt(p, x);
  const section = (z: number): number => (floor > 0.5 ? 0.62 + 0.38 * Math.sqrt(Math.min(1, z / floor)) : 1);
  const side = (x: number, y: number): boolean => inPlan(x, y) && [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([dx = 0, dy = 0]) => !inPlan(x + dx, y + dy));
  // Bow and stern of a longship sweep up past its sides.
  const post = (x: number, y: number, z: number): boolean => p.ends > 0 && Math.abs(y - yc) < 0.5 && (x < 0.5 || x >= L - 0.5) && z < rim + p.ends;
  const top = Math.max(rim, rim + p.ends);
  const out = sweep({
    solid: (x, y, z) => (z < floor ? inPlan(x, yc + (y - yc) / section(z)) : z < rim ? side(x, y) || (p.foredeck !== undefined && x >= p.foredeck && inPlan(x, y)) : post(x, y, z)),
    keep: (_x, _y, z, edge) => edge || z >= floor - 0.5,
    mat: (_x, _y, z) => (z >= rim - 0.5 ? trim : hull),
    from: [0, 0, 0],
    to: [L, yc * 2 + 0.5, top],
  });
  for (const x of p.thwarts) {
    const w = Math.floor((halfAt(p, x + 0.25) - 0.5) * 2) / 2;
    out.push(box([x, yc - w, floor], [x + 0.5, yc + w, floor + 0.5], 'slabLow', trim));
  }
  // The rudder, hung on the stern post.
  out.push(box([-0.5, yc - 0.5, 0], [0, yc, rim - 0.5], 'panel', trim));
  if (p.mast) out.push(...mastOf(p.mast, yc, floor, trim, false));
  return out;
}

/** The way down the middle of her for a crew: a stop on the floorboards between each two benches and round the mast, one after another (a bench is stepped over). */
export function boatWalk(p: BoatPlan): DeckWalk {
  const end = p.foredeck ?? p.length - p.taper[0] * 0.6;
  const cuts = [0.4, ...p.thwarts.filter((x) => x > 0.4).flatMap((x) => [x, x + 0.5]), end];
  const points: [number, number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const [a = 0, b = 0] = [cuts[i], cuts[i + 1]];
    const n = Math.max(1, Math.ceil((b - a) / 2));
    for (let k = 0; k < n; k++) {
      const x = a + ((b - a) * (k + 0.5)) / n;
      const by = p.mast && Math.abs(x - p.mast.x - 0.25) < 1.2 ? 0.85 : 0;
      points.push([x, p.yc + by, p.floor]);
    }
  }
  return { points, links: points.slice(1).map((_, i): [number, number] => [i, i + 1]) };
}
