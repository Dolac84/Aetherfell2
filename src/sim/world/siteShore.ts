// Places of the coast (a site def with `shore`): where a region's shoreline runs, and which kind stands on it
import type { LocationKind } from '../../types';
import { CONTENT } from '../../content';
import { hash2 } from './noise';
import { REGION_SIZE, rollOf } from './siteKinds';

/** Metres between the soundings that look for a shore, and how far in from the region's edge they start. */
const STEP = 32;
const IN = 40;
/** Deeper than this (m under the sea) counts as open water rather than a wet beach. */
const DEEP = -2.5;

/** The place on a region's shore, or null: none rolled, or no sea in it. Its middle stands `shore` metres in from the water. */
export function shorePlace(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): { kind: LocationKind; cx: number; cy: number } | null {
  for (const [kind, def] of Object.entries(CONTENT.sites)) {
    if (!def.shore || rollOf(seed, kind, rx, ry) >= def.chance) continue;
    const [x0, y0] = [rx * REGION_SIZE + IN, ry * REGION_SIZE + IN];
    const n = Math.floor((REGION_SIZE - 2 * IN) / STEP) + 1;
    const g = Array.from({ length: n * n }, (_, i) => rawGround(x0 + (i % n) * STEP, y0 + Math.floor(i / n) * STEP));
    let best: { cx: number; cy: number } | null = null;
    let score = Infinity;
    for (let i = 0; i < n * n; i++) {
      const here = g[i] as number;
      if (!(here > def.ground[0] && here < def.ground[1])) continue;
      // The sea lies straight off one side of it, as near as a place of this kind stands to it.
      const [px, py] = [x0 + (i % n) * STEP, y0 + Math.floor(i / n) * STEP];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [a, b] = def.shore;
        if (rawGround(px + dx * b, py + dy * b) > DEEP || rawGround(px + dx * a, py + dy * a) <= 0.5) continue;
        const s = here + hash2(seed + 77, px, py) * 4;
        if (s < score) [best, score] = [{ cx: Math.floor(px), cy: Math.floor(py) }, s];
      }
    }
    if (best) return { kind, ...best };
  }
  return null;
}
