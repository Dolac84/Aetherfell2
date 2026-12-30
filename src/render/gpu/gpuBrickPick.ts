// Which bricks the structures pass draws round the eye, and which new ones it copies first: the nearest, so a world swapped in (another realm) fills in from where you stand outward.
import type { VolumeBrick } from '../../types';
import { GRID } from './gpuStructShader';

const GW = GRID.win * 2 + 1;

/** Squared distance from the eye to brick b's box, or -1 when it is empty, outside the page window or past `range` m across. */
export function brickNear(b: VolumeBrick, eye: { x: number; y: number; z: number }, gx0: number, gy0: number, range: number): number {
  const gx = b.bx - gx0;
  const gy = b.by - gy0;
  const gz = b.bz + GRID.zLow;
  if (gx < 0 || gx >= GW || gy < 0 || gy >= GW || gz < 0 || gz >= GRID.zCount || b.count === 0) return -1;
  const nx = Math.max(b.bx * 16 + (b.box[0] ?? 0) - eye.x, 0, eye.x - b.bx * 16 - (b.box[3] ?? 16));
  const ny = Math.max(b.by * 16 + (b.box[1] ?? 0) - eye.y, 0, eye.y - b.by * 16 - (b.box[4] ?? 16));
  const nz = Math.max(b.bz * 16 + (b.box[2] ?? 0) - eye.z, 0, eye.z - b.bz * 16 - (b.box[5] ?? 16));
  const flat = nx * nx + ny * ny;
  return flat > range * range ? -1 : flat + nz * nz;
}

/** The squared distance within which this frame's `budget` of never-copied bricks fit, nearest first (Infinity when all do). */
export function freshReach(bricks: ReadonlyMap<number, VolumeBrick>, copied: (key: number) => boolean, eye: { x: number; y: number; z: number }, gx0: number, gy0: number, range: number, budget: number): number {
  const near: number[] = [];
  for (const [key, b] of bricks) {
    if (copied(key)) continue;
    const d = brickNear(b, eye, gx0, gy0, range);
    if (d >= 0) near.push(d);
  }
  if (near.length <= budget) return Infinity;
  near.sort((p, q) => p - q);
  return near[Math.max(0, budget - 1)] ?? Infinity;
}
