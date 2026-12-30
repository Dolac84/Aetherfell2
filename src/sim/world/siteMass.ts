// A wonder as a place: its 16 m squares as planned structures (raised one by one like a city's houses), and where ways reach it.
import { CONTENT } from '../../content';
import type { Content, PlannedStructure, SiteLayoutDef } from '../../types';
import { tileReady } from '../massFill';
import { MASS_TILE, massPlan } from '../massPlan';
import { hash2 } from './noise';

type MassLayout = Extract<SiteLayoutDef, { shape: 'mass' }>;

/** The seed a wonder at (cx, cy) is raised from. */
export const massSeed = (seed: number, cx: number, cy: number): number => Math.floor(hash2(seed + 7703, cx, cy) * 0x3fffffff);

export function massSquares(seed: number, l: MassLayout, cx: number, cy: number): PlannedStructure[] {
  const def = CONTENT.structures[l.structure];
  if (!def?.mass) return [];
  const own = massSeed(seed, cx, cy);
  const T = MASS_TILE;
  return massPlan(def.name, def.mass, own).tiles.map(([tx, ty]) => ({ id: l.structure, x: cx + tx * T, y: cy + ty * T, rot: 0, w: T, d: T, fx: T, fy: T, seed: own, mid: { x: cx, y: cy } }));
}

/** Where ways end: at its feet, in world cells. */
export const massFeet = (l: MassLayout, cx: number, cy: number): { x: number; y: number }[] => l.feet.map(([x, y]) => ({ x: cx + x, y: cy + y }));

/** Works a little on a planned square; true once it can go up at once. `spent`: the wonder's heart is out of it. */
export function massReady(content: Pick<Content, 'structures'>, s: PlannedStructure, spent: boolean): boolean {
  const def = content.structures[s.id];
  if (!def?.mass || !s.mid) return true;
  return tileReady(massPlan(def.name, def.mass, s.seed), Math.floor((s.x - s.mid.x) / MASS_TILE), Math.floor((s.y - s.mid.y) / MASS_TILE), spent);
}
