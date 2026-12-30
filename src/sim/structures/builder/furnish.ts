// Furniture spots inside a house: corners, walls, the back wall, the middle, each facing away from its wall
import { type Info, Placer, key } from './placer';
import type { Furnish, Furnishing, Rng } from '../../../types';
import { STOREY } from '../builder';
import { CONTENT, thingDef } from '../../../content';
import { tileCode } from '../../../content/tiles';

/** Picks spots for furniture inside a house and gives each the way it faces. */
export function furnishSpots(list: readonly Furnish[], p: Placer, info: Info, rng: Rng): Furnishing[] {
  const { W, D } = p;
  const used = new Set<number>();
  const out: Furnishing[] = [];
  const doorX = info.doorX;
  const blocked = (lx: number, ly: number, k: number): boolean => {
    if (info.pillars?.has(key(lx, ly, 0))) return true;
    if (info.stairRows && (ly === info.stairRows[0] || ly === info.stairRows[1]) && lx <= 5) return true;
    if (info.stairRows && ly >= D - 4 && lx <= 5) return true;
    return k === 0 && ly <= 2 && Math.abs(lx - doorX) <= 1;
  };
  for (const f of list) {
    if (f.chance !== undefined && rng.next() > f.chance) continue;
    const n = typeof f.count === 'number' ? f.count : f.count[0] + rng.int(f.count[1] - f.count[0] + 1);
    const floors = f.floors ?? 'ground';
    const ks: number[] = [];
    if (floors === 'top') ks.push(info.storeys - 1);
    else if (floors !== 'upper') ks.push(0);
    if (floors === 'upper' || floors === 'any') for (let k = 1; k < info.storeys; k++) ks.push(k);
    for (let i = 0; i < n; i++) {
      const k = ks.length > 0 ? ks[rng.int(ks.length)] ?? 0 : 0;
      // Candidate cells with the direction (local) the thing faces.
      const spare: { lx: number; ly: number; fx: number; fy: number }[] = [];
      const cand: { lx: number; ly: number; fx: number; fy: number }[] = [];
      for (let lx = 1; lx <= W - 2; lx++) {
        for (let ly = 1; ly <= D - 2; ly++) {
          if (blocked(lx, ly, k) || used.has(key(lx, ly, k))) continue;
          const nearX = lx === 1 || lx === W - 2;
          const nearY = ly === 1 || ly === D - 2;
          const fy = ly === 1 ? 1 : ly === D - 2 ? -1 : 0;
          const fx = lx === 1 ? 1 : lx === W - 2 ? -1 : 0;
          spare.push({ lx, ly, fx: nearY ? 0 : fx, fy: nearY || !nearX ? fy || 1 : 0 });
          if (f.at === 'corner' && nearX && nearY) cand.push({ lx, ly, fx: 0, fy });
          else if (f.at === 'wall' && (nearX || nearY) && !(nearX && nearY)) cand.push({ lx, ly, fx: nearY ? 0 : fx, fy: nearY ? fy : 0 });
          else if (f.at === 'back' && ly === D - 2 && !nearX) cand.push({ lx, ly, fx: 0, fy: -1 });
          else if (f.at === 'middle' && !nearX && !nearY) cand.push({ lx, ly, fx: 0, fy: 1 });
        }
      }
      // A small house with stairs may have no such place left: the first of what it can't do without stands wherever there is room.
      const from = cand.length > 0 || i > 0 || f.chance !== undefined ? cand : spare;
      const c = from.length > 0 ? from[rng.int(from.length)] : undefined;
      if (!c) continue;
      used.add(key(c.lx, c.ly, k));
      // Keep a neighbour or two free, so there is room to walk between things.
      used.add(key(c.lx + 1, c.ly, k));
      used.add(key(c.lx - 1, c.ly, k));
      const chimney = thingDef(CONTENT, f.thing).chimney;
      if (chimney) {
        raiseChimney(p, c.lx, c.ly, k, tileCode(chimney.tile), chimney.above);
        // Nothing stands in the stack on the floors above.
        for (let up = k + 1; up < info.storeys; up++) used.add(key(c.lx, c.ly, up));
      }
      const [wx, wy] = p.world(c.lx, c.ly);
      const r = p.site.rot & 3;
      const vx = r === 0 ? c.fx : r === 1 ? -c.fy : r === 2 ? -c.fx : c.fy;
      const vy = r === 0 ? c.fy : r === 1 ? c.fx : r === 2 ? -c.fy : -c.fx;
      out.push({ thing: f.thing, x: wx + 0.5, y: wy + 0.5, z: p.site.z + k * STOREY, angle: Math.atan2(vy, vx) });
    }
  }
  return out;
}

/** A stack of cells from a metre over a fire on storey `k` straight up through the floors and the roof, `above` m over the roof. */
function raiseChimney(p: Placer, lx: number, ly: number, k: number, mat: number, above: number): void {
  let top = k * STOREY;
  for (const c of p.cells.values()) if (c.lx === lx && c.ly === ly && c.lz > top) top = c.lz;
  for (let lz = k * STOREY + 1; lz <= top + Math.max(1, Math.round(above)); lz++) {
    p.soft.delete(key(lx, ly, lz));
    p.cube(lx, ly, lz, mat);
  }
}
