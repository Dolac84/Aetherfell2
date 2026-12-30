// How deep a spot of the underworld is: 0 at a way out (a place's stair down), 1 at `lattice.depth.far` m or more from the nearest
import { CONTENT, latticeRealm } from '../../content';
import { landOf } from './terrain';
import { REGION_SIZE, siteSpot } from './sites';
import { featureRoll } from './siteKinds';

interface Ways {
  seed: number;
  far: number;
  pts: number[];
}
const byRegion = new Map<number, Ways>();

/** Stairs down whose reach could cover region (rx, ry): read from the seed alone (featureRoll), never from what was built. */
function waysNear(seed: number, rx: number, ry: number, far: number): number[] {
  const key = (rx + 32768) * 65536 + (ry + 32768);
  const hit = byRegion.get(key);
  if (hit && hit.seed === seed && hit.far === far) return hit.pts;
  if (byRegion.size > 512) byRegion.clear();
  const land = landOf(seed);
  const probe = (x: number, y: number): number => land.rawGround(x, y, 3);
  const span = Math.ceil(far / REGION_SIZE) + 1;
  const pts: number[] = [];
  for (let j = ry - span; j <= ry + span; j++) {
    for (let i = rx - span; i <= rx + span; i++) {
      const s = siteSpot(seed, i, j, probe);
      const pop = s ? CONTENT.sites[s.kind]?.population : undefined;
      if (!s || !pop) continue;
      let way = false;
      pop.forEach((e, k) => {
        for (let n = 0; n < e.count && !way && CONTENT.things[e.thing]?.portal; n++) way = featureRoll(seed, i, j, k, n, e.chance);
      });
      if (way) pts.push(s.cx, s.cy);
    }
  }
  byRegion.set(key, { seed, far, pts });
  return pts;
}

/** 0..1 at (x, y) for a realm whose lattice has `depth`; 0 when it has none. */
export function underDepth(seed: number, x: number, y: number, realm = latticeRealm(CONTENT)): number {
  if (realm === undefined) return 0;
  const far = CONTENT.realms[realm]?.lattice?.depth?.far;
  if (!far) return 0;
  const pts = waysNear(seed, Math.floor(x / REGION_SIZE), Math.floor(y / REGION_SIZE), far);
  let best = far;
  for (let k = 0; k < pts.length; k += 2) best = Math.min(best, Math.hypot((pts[k] ?? 0) - x, (pts[k + 1] ?? 0) - y));
  return best / far;
}

/** The nearest way down within `far` m of (x, y), known from the seed alone, or null. */
export function wayDownNear(seed: number, x: number, y: number, far: number): { x: number; y: number } | null {
  const pts = waysNear(seed, Math.floor(x / REGION_SIZE), Math.floor(y / REGION_SIZE), far);
  let best: { x: number; y: number } | null = null;
  let bd = far;
  for (let k = 0; k < pts.length; k += 2) {
    const d = Math.hypot((pts[k] ?? 0) - x, (pts[k + 1] ?? 0) - y);
    if (d < bd) [best, bd] = [{ x: pts[k] ?? 0, y: pts[k + 1] ?? 0 }, d];
  }
  return best;
}
