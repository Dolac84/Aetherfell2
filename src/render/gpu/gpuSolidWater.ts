// Open water round each corner of the solid field (water caustics): the nearest water's surface height and how near it is.
import type { ReadonlyTiles } from '../../types';
import { CHUNK_SIZE } from '../../types';
import { TILES } from '../../content/tiles';

/** How far (m) from water a wall or bank still catches its light. */
export const WATER_REACH = 3;
const DIAG = Math.SQRT2;
/** The higher of two water surfaces, either of which may be NaN (none). */
const top = (a: number, b: number): number => (a >= b || Number.isNaN(b) ? a : b);
let tilesBuf = new Float32Array(0);
const scratchTiles = (len: number): Float32Array => (tilesBuf.length >= len ? tilesBuf : (tilesBuf = new Float32Array(len)));

/**
 * Fills channels 1 (that water's surface - `oz`) and 2 (nearness: 1 in or at water, 0 past `WATER_REACH` m) of
 * `out`, 4 floats for each of the (n+1)² corners from (ox, oy); channel 0 must already hold the ground - `oz`.
 * A corner is at water when any tile touching it is open, unfrozen water. `dist`/`lvl` are scratch of (n+1)² each.
 */
export function fillWater(out: Float32Array, tiles: ReadonlyTiles, ox: number, oy: number, oz: number, n: number, dist: Float32Array, lvl: Float32Array): void {
  const W = n + 1;
  // Each tile round the field (one more on every side) is its water surface or NaN; corner (i, j) touches tiles i-1..i, j-1..j.
  const T = n + 2;
  const tile = scratchTiles(T * T);
  tile.fill(Number.NaN);
  let any = false;
  const x0 = ox - 1;
  const y0 = oy - 1;
  for (let cy = Math.floor(y0 / CHUNK_SIZE); cy * CHUNK_SIZE < y0 + T; cy++) {
    for (let cx = Math.floor(x0 / CHUNK_SIZE); cx * CHUNK_SIZE < x0 + T; cx++) {
      const ch = tiles.peekChunk(cx, cy);
      if (!ch) continue;
      for (let k = 0; k < CHUNK_SIZE * CHUNK_SIZE; k++) {
        const info = TILES[ch.kind[k] ?? 0];
        if (!info?.liquid || !info.level) continue;
        const i = cx * CHUNK_SIZE + (k % CHUNK_SIZE) - x0;
        const j = cy * CHUNK_SIZE + Math.floor(k / CHUNK_SIZE) - y0;
        if (i >= 0 && j >= 0 && i < T && j < T) (any = true), (tile[j * T + i] = ch.level[k] ?? 0);
      }
    }
  }
  if (!any) {
    for (let k = 0; k < W * W * 4; k += 4) (out[k + 1] = out[k] ?? 0), (out[k + 2] = 0);
    return;
  }
  for (let j = 0; j < W; j++) {
    for (let i = 0; i < W; i++) {
      const best = top(top(tile[j * T + i] ?? NaN, tile[j * T + i + 1] ?? NaN), top(tile[(j + 1) * T + i] ?? NaN, tile[(j + 1) * T + i + 1] ?? NaN));
      dist[j * W + i] = Number.isNaN(best) ? 1e9 : 0;
      lvl[j * W + i] = best;
    }
  }
  // Two sweeps carry each corner's distance to the nearest water, and that water's height, across the field.
  const relax = (k: number, from: number, step: number): void => {
    const d = (dist[from] ?? 1e9) + step;
    if (d < (dist[k] ?? 1e9)) { dist[k] = d; lvl[k] = lvl[from] ?? 0; }
  };
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    if (i > 0) relax(k, k - 1, 1);
    if (j > 0) { relax(k, k - W, 1); if (i > 0) relax(k, k - W - 1, DIAG); if (i < W - 1) relax(k, k - W + 1, DIAG); }
  }
  for (let j = W - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) {
    const k = j * W + i;
    if (i < W - 1) relax(k, k + 1, 1);
    if (j < W - 1) { relax(k, k + W, 1); if (i < W - 1) relax(k, k + W + 1, DIAG); if (i > 0) relax(k, k + W - 1, DIAG); }
  }
  const R = WATER_REACH;
  for (let k = 0; k < W * W; k++) {
    const d = dist[k] ?? 1e9;
    const near = d >= R ? 0 : 1 - d / R;
    out[k * 4 + 1] = near > 0 ? (lvl[k] ?? 0) - oz : (out[k * 4] ?? 0);
    out[k * 4 + 2] = near;
  }
}
