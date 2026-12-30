// Fills a city along its streets: landmarks by its plazas, then houses and shops lining every street, fronts to it, yards behind.
import type { Companion, DistrictDef, Landmark, PlannedStructure, StructureDef } from '../../types';
import { turnToward } from '../../types';
import { CONTENT } from '../../content';
import { structureSize } from '../../content/structures';
import { type CellGrid, type Outline, depthIn, lengthOf, pointAt } from './cityLines';
import { planned, weighted } from './cityParts';
import type { Pt, StreetRun } from './sites';

/** Marks in the street grid: a plaza (landmarks may stand there), a side street, a main street. */
export const PLAZA = 1;
export const STREET = 2;
export const MAIN = 3;

export interface Lots {
  o: Outline;
  /** Streets and plazas as laid (PLAZA / STREET / MAIN). */
  grid: CellGrid;
  /** Ground taken by buildings (and signs): 1. */
  taken: CellGrid;
  /** How far in from the wall's face buildings keep. */
  keepIn: number;
  district: (x: number, y: number) => DistrictDef | undefined;
  push: (s: PlannedStructure) => boolean;
  roll: (k: number, a?: number, b?: number) => number;
}

/** Is the box clear of streets (plazas too, unless `onPlaza`), of other buildings by a metre, and well inside the wall? */
function clear(L: Lots, x0: number, y0: number, x1: number, y1: number, onPlaza: boolean): boolean {
  if (L.grid.any(x0, y0, x1, y1, onPlaza ? STREET : PLAZA)) return false;
  if (L.taken.any(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 1)) return false;
  return inside(L, x0, y0, x1, y1);
}

/** Do all four corners of the box keep `keepIn` metres inside the wall? */
export function inside(L: Lots, x0: number, y0: number, x1: number, y1: number): boolean {
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] as const) if (depthIn(L.o, x + 0.5, y + 0.5) < L.keepIn) return false;
  return true;
}

function take(L: Lots, s: PlannedStructure): boolean {
  if (!L.push(s)) return false;
  L.taken.fill(s.x, s.y, s.x + s.fx - 1, s.y + s.fy - 1, 1);
  return true;
}

/**
 * Landmarks at offsets from a plaza's middle (fronts towards it), each nudged up to a few metres off a street that runs
 * where it would stand; one that cannot fit is left out. Returns the ones raised.
 */
export function landmarks(L: Lots, mx: number, my: number, list: readonly Landmark[], salt: number): PlannedStructure[] {
  const out: PlannedStructure[] = [];
  // Companions wait until every landmark of the plaza stands, so a castle's walls never push its neighbours out.
  const after: (() => void)[] = [];
  list.forEach((m, i) => {
    const def = CONTENT.structures[m.structure];
    if (!def) return;
    const [w, d] = structureSize(def, L.roll(salt + i, 1), L.roll(salt + i, 2));
    const px = mx + m.at[0];
    const py = my + m.at[1];
    const rot = m.rot ?? turnToward(px, py, mx, my);
    const fx = rot & 1 ? d : w;
    const fy = rot & 1 ? w : d;
    for (const [ox, oy] of [[0, 0], [0, 3], [3, 0], [0, -3], [-3, 0], [3, 3], [-3, -3], [0, 6], [6, 0], [0, -6], [-6, 0]] as const) {
      const x0 = Math.round(px - fx / 2) + ox;
      const y0 = Math.round(py - fy / 2) + oy;
      if (!clear(L, x0, y0, x0 + fx - 1, y0 + fy - 1, true)) continue;
      const s = planned(m.structure, x0, y0, rot, w, d, Math.floor(L.roll(salt + i, 3) * 2147483647));
      if (!take(L, s)) return;
      out.push(s);
      def.companions?.forEach((c, k) =>
        after.push(() => {
          const t = companion(L, c, x0 + fx / 2, y0 + fy / 2, rot, salt * 31 + i * 7 + k);
          if (t) out.push(t);
        }),
      );
      return;
    }
  });
  for (const f of after) f();
  return out;
}

/**
 * A landmark's companion (StructureDef.companions) at its offset in the main building's frame, facing as it does; a wall
 * longer than it is deep turns to run along its length. It may touch its own landmark but not overlap anything, and keeps
 * off streets; left out where it will not fit.
 */
function companion(L: Lots, c: Companion, mx: number, my: number, rot: number, salt: number): PlannedStructure | null {
  const def = CONTENT.structures[c.structure];
  if (!def) return null;
  const [sw, sd] = c.size ?? structureSize(def, L.roll(salt, 1), L.roll(salt, 2));
  // Front normals by turn (types/structures.ts turnToward); the right hand is the front turned a quarter clockwise.
  const F = [[0, -1], [1, 0], [0, 1], [-1, 0]][rot & 3] as [number, number];
  const px = mx - F[1] * c.at[0] + F[0] * c.at[1];
  const py = my + F[0] * c.at[0] + F[1] * c.at[1];
  const turn = def.form === 'wall' && sw < sd;
  const r = turn ? (rot + 1) & 3 : rot;
  const [w, d] = turn ? [sd, sw] : [sw, sd];
  const fx = r & 1 ? d : w;
  const fy = r & 1 ? w : d;
  const x0 = Math.round(px - fx / 2);
  const y0 = Math.round(py - fy / 2);
  const x1 = x0 + fx - 1;
  const y1 = y0 + fy - 1;
  if (L.grid.any(x0, y0, x1, y1, STREET) || L.taken.any(x0, y0, x1, y1, 1) || !inside(L, x0, y0, x1, y1)) return null;
  const s = planned(c.structure, x0, y0, r, w, d, Math.floor(L.roll(salt, 3) * 2147483647));
  return take(L, s) ? s : null;
}

/** Sets a building by a street at `p`, on the side `n` points to: front square to the street, as near it as the ground allows. */
function besides(L: Lots, id: string, def: StructureDef, p: Pt, n: Pt, hw: number, r: (k: number) => number): PlannedStructure | null {
  // The rolled size first; where that will not fit, the recipe's smallest (a narrow house squeezed into a gap).
  const sizes = [structureSize(def, r(1), r(2)), [def.width[0], def.depth[0]] as const];
  // The front faces back across to the street.
  const rot = Math.abs(n.x) > Math.abs(n.y) ? (n.x > 0 ? 3 : 1) : n.y > 0 ? 0 : 2;
  let crowded = false;
  for (const [w, d] of sizes) {
    crowded = false;
    const fx = rot & 1 ? d : w;
    const fy = rot & 1 ? w : d;
    // Its nearest corner on the street's edge, then stepped straight away from the street until clear of the paving.
    const reach = hw + (Math.abs(n.x) * fx + Math.abs(n.y) * fy) / 2;
    for (let step = -1; step < 6; step++) {
      const x0 = Math.round(p.x + n.x * (reach + step) - fx / 2);
      const y0 = Math.round(p.y + n.y * (reach + step) - fy / 2);
      if (L.grid.any(x0, y0, x0 + fx - 1, y0 + fy - 1, PLAZA) || !inside(L, x0, y0, x0 + fx - 1, y0 + fy - 1)) continue;
      if (clear(L, x0, y0, x0 + fx - 1, y0 + fy - 1, false)) return planned(id, x0, y0, rot, w, d, Math.floor(r(3) * 2147483647));
      // Off the paving but against another building: try the smaller size.
      crowded = true;
      break;
    }
    if (!crowded) return null;
  }
  return null;
}

/**
 * Walks each street (in the order given: main streets first) down both sides, setting a building of the district there
 * every few metres where the ground is free; a roll over the district's `fill` leaves a garden or yard instead. Returns the
 * buildings raised.
 */
export function* lineStreets(L: Lots, streets: readonly StreetRun[]): Generator<void, { s: PlannedStructure; def: StructureDef }[]> {
  const out: { s: PlannedStructure; def: StructureDef }[] = [];
  let work = 0;
  for (const [si, st] of streets.entries()) {
    const len = lengthOf(st.pts);
    const hw = st.w / 2;
    for (const side of [-1, 1] as const) {
      let t = 2;
      for (let k = 0; t < len - 2 && k < 6000; k++) {
        // A slice of work done: a big city is planned over several steps (see sites.ts siteStep).
        if (++work % 100 === 0) yield;
        const { p, dir } = pointAt(st.pts, t);
        const n = { x: -dir.y * side, y: dir.x * side };
        const r = (j: number): number => L.roll(400 + j, si * 2 + (side > 0 ? 1 : 0), k);
        const dist = L.district(Math.floor(p.x + n.x * (hw + 5)), Math.floor(p.y + n.y * (hw + 5)));
        if (!dist) {
          t += 4;
          continue;
        }
        if (r(4) >= dist.fill) {
          t += 3 + r(5) * 4;
          continue;
        }
        const big = dist.block && r(6) < dist.block.chance * 0.3;
        const id = weighted(big && dist.block ? dist.block.buildings : dist.lots, r(7));
        const def = id ? CONTENT.structures[id] : undefined;
        const s = id && def ? besides(L, id, def, p, n, hw, r) : null;
        if (!s || !def || !take(L, s)) {
          t += 1.5;
          continue;
        }
        if (dist.materials) s.look = dist.materials;
        out.push({ s, def });
        // On past it: its width along the street, and a metre of alley.
        t += Math.abs(dir.x) * s.fx + Math.abs(dir.y) * s.fy + 1 + (r(8) < 0.25 ? 1 : 0);
      }
    }
  }
  return out;
}
