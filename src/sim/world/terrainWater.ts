// Water on the land: the water at or beside a point, bent by places, and the heights ways and ports plan with.
import type { Terrain } from './terrain';
import { waterSpot } from './water';
import { shapesNear } from './siteShape';
import { CONTENT } from '../../content';
import type { WaterSpot } from './water';

const PLATEAU_EDGE = 80;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The water at or beside a point (sim/world/water.ts), or null. */
export function waterSpotAt(land: Terrain, x: number, y: number, spread = 0): WaterSpot | null {
  const s = waterSpot(land, x, y, spread);
  if (!s) return null;
  // Never over the sea: where the land lies under it the sea is the water, and near the shore a river sinks to meet it.
  const raw = land.rawGround(x, y, 6);
  if (raw < 0) return null;
  if (s.flows && raw < 3) s.level = Math.min(s.level, -0.3 + (s.level + 0.3) * smoothstep(0, 3, raw));
  const T = CONTENT.world.water.town;
  let k = 1;
  // Places bend the water by their shape alone (cheap and cached), so far ground sees the same water as near.
  for (const p of shapesNear(land.seed, x, y, (px, py) => land.rawGround(px, py, 3))) {
    const near = 1 - smoothstep(p.radius, p.radius + PLATEAU_EDGE, Math.hypot(x - p.cx, y - p.cy));
    if (near <= 0) continue;
    if (s.flows) {
      // A river runs on through, its surface settling just under the levelled ground between low banks.
      s.level += (land.flatOf(p) - T.sink - s.level) * near;
      s.bank += (T.bank - s.bank) * near;
    } else k = Math.min(k, 1 - Math.min(1, near / 0.125));
  }
  // A lake keeps out of a place and its levelled margin, shrinking away so no bed ends in a cliff beside the plateau.
  if (k <= 0) return null;
  if (k < 1) s.edge = s.bank + 1 + (s.edge - s.bank - 1) * k;
  return s;
}

/** False when no river or lake lies within `r` m (water.ts edges are distances), so ways skip dry stretches. */
export function waterNear(land: Terrain, x: number, y: number, r: number): boolean {
  const s = waterSpot(land, x, y, r);
  return s !== null && s.edge < 0;
}

/** Height of the river or lake water over this point, NaN where dry (ways plan their bridges with it). */
export function streamLevelAt(land: Terrain, x: number, y: number): number {
  const s = waterSpotAt(land, x, y);
  return s !== null && s.edge < 0 ? s.level : Number.NaN;
}

/** Height of the river, lake or sea water over this point, NaN where dry (ports plan their quays and piers with it). */
export function waterLevelAt(land: Terrain, x: number, y: number): number {
  const r = streamLevelAt(land, x, y);
  if (!Number.isNaN(r)) return r;
  return land.ground(x, y) < 0 ? 0 : Number.NaN;
}
