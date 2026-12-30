// The walk through a place's barrow, from the seed: in at the mouth, down to its way, and on out of the twin below
import type { Vec2 } from '../../types';
import { CONTENT } from '../../content';
import type { Terrain } from './terrain';
import { REGION_SIZE, rawSiteInRegion } from './sites';

/**
 * Points through the barrow of the place whose middle is `at` (its plan's passage nearest there), with `door` the index
 * of its way (mid-hallway, where the realms swap), or null for a place with a bare stair (no room for a mound).
 */
export function passageWalk(seed: number, at: Vec2, land: Terrain): { pts: Vec2[]; door: number } | null {
  const site = rawSiteInRegion(seed, Math.floor(at.x / REGION_SIZE), Math.floor(at.y / REGION_SIZE), (x, y) => land.rawGround(x, y, 3));
  let best: { s: NonNullable<typeof site>['plan'][number]; d: number } | undefined;
  for (const s of site?.plan ?? []) {
    if (!CONTENT.structures[s.id]?.passage) continue;
    const d = Math.hypot(s.x - at.x, s.y - at.y);
    if (!best || d < best.d) best = { s, d };
  }
  const s = best?.s;
  const P = s ? CONTENT.structures[s.id]?.passage : undefined;
  if (!s || !P) return null;
  const W = s.w;
  const D = s.d;
  const w = P.width;
  const a = P.down[0] + 1;
  const x3 = W - 1 - w;
  // A point of the passage's own frame (as builder/passage.ts lays it) turned onto the world.
  const pt = (u: number, v: number): Vec2 => {
    const r = s.rot & 3;
    const [x, y] = r === 0 ? [u, v] : r === 1 ? [D - v, u] : r === 2 ? [W - u, D - v] : [v, W - u];
    return { x: s.x + x, y: s.y + y };
  };
  const lane = 1 + w / 2;
  const hall = a + w / 2;
  const far = x3 + w / 2;
  const pts = [pt(lane, -1.5), pt(lane, 0.5), pt(lane, hall), pt(Math.floor((W - 1) / 2) + 0.5, hall), pt(far, hall), pt(far, D - 1.5), pt(far, D + 1.5)];
  return { pts, door: 3 };
}
