// Where a kit raises its building in front of someone (door toward them, its middle size): shared by the sim and the ghost outline drawn before it
import type { Entity, StructureDef } from '../types';
import { turnCell } from '../types';

/** Quarter turns that face a structure's front (local -y) toward `e`. */
export function facingRot(e: Entity): number {
  const lookX = Math.cos(e.angle);
  const lookY = Math.sin(e.angle);
  const fronts: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  let rot = 0;
  let best = -Infinity;
  fronts.forEach(([fx, fy], r) => {
    const score = -(fx * lookX + fy * lookY);
    if (score > best) {
      best = score;
      rot = r;
    }
  });
  return rot;
}

/** A kit always comes out its middle size, so the outline shown before is the building raised. */
export const kitSize = (def: StructureDef): [number, number] => [Math.round((def.width[0] + def.width[1]) / 2), Math.round((def.depth[0] + def.depth[1]) / 2)];

/** The cell before its door, its turn, and the cells it covers (x0..x1, y0..y1 inclusive) when raised `distance` m ahead of `e`. */
export function kitSite(def: StructureDef, e: Entity, distance: number): { x: number; y: number; rot: number; x0: number; y0: number; x1: number; y1: number } {
  const rot = facingRot(e);
  const x = Math.floor(e.pos.x + Math.cos(e.angle) * distance);
  const y = Math.floor(e.pos.y + Math.sin(e.angle) * distance);
  const [W, D] = kitSize(def);
  const [dx, dy] = turnCell(Math.floor(W / 2), -1, W, D, rot);
  const [ex, ey] = turnCell(W - 1, D - 1, W, D, rot);
  const [ox, oy] = turnCell(0, 0, W, D, rot);
  const cx = x - dx;
  const cy = y - dy;
  return { x, y, rot, x0: cx + Math.min(ox, ex), y0: cy + Math.min(oy, ey), x1: cx + Math.max(ox, ex), y1: cy + Math.max(oy, ey) };
}
