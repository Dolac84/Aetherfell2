// Shared parts of a city plan: wall piece sizes, the plan a city returns, and helpers to set buildings.
import { type CompassSide, type DistrictDef, type PlannedStructure, type StructureDef, type TileKind, houseGeometry, turnToward } from '../../types';
import type { GatherSpot, House, NamedRect, Pt, Rect, Signpost, StreetRun } from './sites';
import { structureSize } from '../../content/structures';
import { CONTENT } from '../../content';


/**
 * Shared parts of a city plan (sim/world/city.ts): wall piece sizes, the plan it returns, and helpers to set buildings.
 * Pure and deterministic: everything comes from the seed, the region and the layout data (content/sites.ts).
 */

/** Thickness of a wall run: merlons and a three-wide walkway (a run with a stair is one row deeper, inside). */
export const WALL_D = 4;
export const TOWER = 6;
export const GATE_W = 9;
export const GATE_D = 6;
export const MAX_RUN = 14;

export interface CityPlan {
  plan: PlannedStructure[];
  houses: House[];
  paint: (x: number, y: number) => TileKind | null;
  radius: number;
  square: { x: number; y: number };
  /** The heart's plaza and each quarter's, as gathering places. */
  gathers: GatherSpot[];
  /** A common store at the edge of each of those plazas. */
  stores: Pt[];
  /** Where the streets leave the gates: roads from the world meet the city here. */
  mouths: { x: number; y: number }[];
  /** The ground each ward covers (cells), and where its wall's gates open: for things that must fit round a city (water, ports). */
  footprint: Rect[];
  gates: Pt[];
  /** A signpost on each ward's plaza, and every street run (for bridges). */
  signs: Signpost[];
  streets: StreetRun[];
  districtAt: (x: number, y: number) => DistrictDef | undefined;
  /** Open grounds among the houses (parks, commons, closes): their name and whole-cell box. */
  grounds: NamedRect[];
}

export function planned(id: string, x: number, y: number, rot: number, w: number, d: number, seed: number): PlannedStructure {
  const odd = rot & 1;
  return { id, x, y, rot, w, d, seed, fx: odd ? d : w, fy: odd ? w : d };
}

/** A house raised in the 3D layer: where it stands, which way it faces, and where its door and rooms fall. */
export function structuredHouse(id: string, def: StructureDef, rnd: (k: number) => number, mx: number, my: number, sx: number, sy: number): House {
  const [w, d] = structureSize(def, rnd(1), rnd(2));
  const rot = turnToward(mx, my, sx, sy);
  const fx = rot & 1 ? d : w;
  const fy = rot & 1 ? w : d;
  const x0 = Math.round(mx - fx / 2);
  const y0 = Math.round(my - fy / 2);
  return houseFor(planned(id, x0, y0, rot, w, d, Math.floor(rnd(3) * 2147483647)));
}

export function houseFor(s: PlannedStructure): House {
  const g = houseGeometry(s.x, s.y, s.w, s.d, s.rot);
  const room: Rect = { x0: s.x, y0: s.y, x1: s.x + s.fx - 1, y1: s.y + s.fy - 1 };
  const bounds: Rect = { x0: room.x0 - 2, y0: room.y0 - 2, x1: room.x1 + 2, y1: room.y1 + 2 };
  return { ...room, doorX: g.out.x, doorY: g.out.y, building: s.id, bounds, structure: s, geometry: g };
}

export function weighted(w: Readonly<Record<string, number>>, roll: number): string | null {
  let total = 0;
  for (const v of Object.values(w)) total += Math.max(0, v);
  if (total <= 0) return null;
  let upto = 0;
  for (const [id, v] of Object.entries(w)) {
    upto += Math.max(0, v) / total;
    if (roll < upto) return id;
  }
  return Object.keys(w)[0] ?? null;
}

export const ROT_OUT: Record<CompassSide, number> = { n: 0, e: 1, s: 2, w: 3 };

/** Front normals: rot0 faces north (-y), rot1 east, rot2 south, rot3 west. */
export const ROT_OUT_FACE: Record<CompassSide, number> = { n: 0, e: 1, s: 2, w: 3 };

/** Does a house's door open onto land? The cell outside it and the next few metres out (where its steps come down) must be dry. Other forms pass. */
export function doorOnLand(s: PlannedStructure, wet: (x: number, y: number) => boolean): boolean {
  if (CONTENT.structures[s.id]?.form !== 'house') return true;
  const g = houseGeometry(s.x, s.y, s.w, s.d, s.rot);
  const dx = (g.out.x - g.in.x) / 2;
  const dy = (g.out.y - g.in.y) / 2;
  for (let k = 0; k <= 3; k++) if (wet(g.out.x + 0.5 + dx * k, g.out.y + 0.5 + dy * k)) return false;
  return true;
}
