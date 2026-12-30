// A building's seeded rolls (materials, storeys, height) shared by the builder and the far view, so the far shape is the building you walk to.
import { tileCode } from '../content/tiles';
import type { PlannedStructure, Rng, StructureDef, TileKind } from '../types';
import { makeRng } from './rng';

/** Metres between one floor and the next. */
export const STOREY = 3;

/** The materials a building rolls, in the builder's order (each a tile code). */
export interface BuildLook {
  wall: TileKind;
  trim: TileKind;
  hasTrim: boolean;
  floor: TileKind;
  roof: TileKind;
  base: TileKind;
}

function pick(rng: Rng, list: readonly string[] | undefined, fallback: readonly string[]): TileKind {
  const l = list && list.length > 0 ? list : fallback;
  return tileCode(rng.pick(l));
}

/** The first rolls of every building: its materials. The builder then rolls its form's own size (`formRoll`). */
export function rollLook(def: StructureDef, rng: Rng): BuildLook {
  const wall = pick(rng, def.materials.wall, def.materials.wall);
  const trim = pick(rng, def.materials.trim, [def.materials.wall[0] ?? 'stoneWall']);
  const floor = pick(rng, def.materials.floor, def.materials.floor);
  const roof = pick(rng, def.materials.roof, def.materials.roof);
  const base = pick(rng, def.materials.foundation, [def.materials.wall[0] ?? 'stoneWall']);
  return { wall, trim, hasTrim: !!def.materials.trim && def.materials.trim.length > 0, floor, roof, base };
}

/** The form's next roll: storeys for a house (1 when too small for stairs), walkway height for a wall, opening for an arch. */
export function formRoll(def: StructureDef, rng: Rng, W: number, D: number): number {
  const between = (r: readonly [number, number]): number => r[0] + rng.int(r[1] - r[0] + 1);
  if (def.form === 'wall') return def.height ? between(def.height) : 6;
  if (def.form === 'arch') return def.opening ? between(def.opening) : 4;
  const s = def.storeys ? between(def.storeys) : 1;
  return W >= 6 && D >= 5 ? s : 1;
}

/** A wall's tower rise after its height roll (`rise`, at least 4 m), or 0. */
export function wallRise(def: StructureDef, rng: Rng): number {
  return def.form === 'wall' && def.rise ? Math.max(4, def.rise[0] + rng.int(def.rise[1] - def.rise[0] + 1)) : 0;
}

/** A planned building as seen from afar: wall top and roof peak (m over its floor), roof kind, and materials. */
export interface FarForm {
  top: number;
  peak: number;
  /** 0 = gable (ridge on the long side), 1 = hip, 2 = flat. */
  roof: number;
  wall: TileKind;
  roofMat: TileKind;
}

/** Rolls a planned building the way the builder will (same seed, same order) and keeps only its outline. */
export function farForm(def: StructureDef, p: PlannedStructure): FarForm {
  const rng = makeRng({ rng: p.seed | 0 });
  const look = rollLook(def, rng);
  const n = formRoll(def, rng, p.w, p.d);
  const kind = def.form !== 'house' ? 2 : def.roof === 'flat' ? 2 : def.roof === 'hip' ? 1 : 0;
  // Walls and arches: a walkway with merlons; houses: storeys, then a roof rising a metre a metre in from the eaves.
  // A passage is a low turf mound over sunk ground (which it hides from afar too).
  const top = def.form === 'wall' ? n + wallRise(def, rng) : def.form === 'arch' ? n + 2 : def.form === 'passage' ? 1 : n * STOREY;
  const peak = kind === 2 ? top + 1 : top + Math.floor(Math.min(p.w, p.d) / 2) + 1;
  return { top, peak, roof: kind, wall: def.form === 'passage' ? look.roof : look.wall, roofMat: kind === 2 && def.form !== 'passage' ? look.wall : look.roof };
}
