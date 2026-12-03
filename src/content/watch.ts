// Doors the watch keeps (tile `watch`: city gates): who keeps them, finding one near a spot, and whether it is barred now.
import type { MatterAccess } from '../types';
import { GROUND_Z } from '../types';
import { TILES } from './tiles';

/** Roles that keep some door (so only their brains look for doors to tend). */
export const KEEPERS: ReadonlySet<string> = new Set(Object.values(TILES).flatMap((t) => (t.watch ? [t.watch] : [])));

/**
 * The nearest door cell kept by `role` within `r` m of (x, y), at heights z0-1..z0+2 and on the ground, that stands open
 * (`open` true) or shut (false); null if none.
 */
export function keptDoorNear(m: MatterAccess, x: number, y: number, z0: number, r: number, role: string, open: boolean): readonly [number, number, number] | null {
  let best: [number, number, number] | null = null;
  let bd = Infinity;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = dx * dx + dy * dy;
      if (d >= bd || d > r * r) continue;
      for (const z of [GROUND_Z, z0 - 1, z0, z0 + 1, z0 + 2]) {
        if (m.doorOpen(cx + dx, cy + dy, z) !== open || m.info(cx + dx, cy + dy, z)?.watch !== role) continue;
        best = [cx + dx, cy + dy, z];
        bd = d;
        break;
      }
    }
  }
  return best;
}
