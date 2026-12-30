// Fog's source: damp places (open water close by, wet land, soaked ground) breathe fog into the live air cell above them.
/**
 * Like fire feeding smoke (airSmoke.ts smokeFeed), every column of the fog level (`SkyDef.fog`) puts fog into the cell
 * just above the ground or water, `fog.rate` per second at full damp, most at night and dusk. The wind then rolls it
 * away in the drifting frame and it thins slowly, so a river leaves a bank of fog drifting downwind instead of mist
 * pinned to the water. Render-side, read from the shared world data (water, moisture, weather), so friends agree.
 */
import { CONTENT, airMoisture, sunHeight, soakAt, waterCell } from '../content';
import { CHUNK_SIZE, type ReadonlyTiles } from '../types';
import { WrapGrid } from './airGrids';
import type { AirFeed } from './airSmoke';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Closeness of open water (0..1) round a moving spot, filled a little at a time from the shared water cells (`SkyDef.damp`). */
export function waterNear(reach: number): { update(x: number, y: number): void; at(x: number, y: number): number } {
  const D = CONTENT.sky.damp;
  const n = Math.ceil(reach / D.cell) + 4;
  const water = new WrapGrid(n, D.cell, waterCell);
  const at = (x: number, y: number): number => {
    const gx = x / D.cell - 0.5;
    const gy = y / D.cell - 0.5;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const v = (i: number, j: number): number => (water.data[(((j % n) + n) % n) * n + (((i % n) + n) % n)] ?? 0) / 255;
    const a = v(ix, iy);
    const b = v(ix + 1, iy);
    const c = v(ix, iy + 1);
    const d = v(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a + (d - c - b + a) * fx) * fy;
  };
  return { update: (x, y) => water.update(x, y, 0.3), at };
}

export function fogFeed(tiles: ReadonlyTiles): AirFeed {
  const F = CONTENT.sky.fog;
  // Its own small view of the shared water cells round the eye (filled nearest first, a little each step).
  const water = waterNear(F.count * F.cell);
  const wet = water.at;
  return (live, w, step) => {
    const dx = w.drift?.x ?? 0;
    const dy = w.drift?.y ?? 0;
    const cell = live.cell;
    const cx = (live.ox + live.n / 2) * cell + dx;
    const cy = (live.oy + live.n / 2) * cell + dy;
    water.update(cx, cy);
    const sun = sunHeight(CONTENT.rules.day, w);
    const night = 0.3 + 0.7 * clamp01(0.6 - sun * 2.5);
    const soaked = soakAt(w, cx, cy) * 0.4;
    const per = F.rate * step * night;
    let any = false;
    for (let j = 0; j < live.n; j++) {
      for (let i = 0; i < live.n; i++) {
        const x = (live.ox + i + 0.5) * cell + dx;
        const y = (live.oy + j + 0.5) * cell + dy;
        const damp = Math.max(wet(x, y), clamp01((airMoisture(x, y) - 0.55) * 2.5) * 0.5, soaked);
        // Only over ground the world has loaded: reading anywhere else would build that chunk here, mid-frame
        // (render never makes world), and the world forgets far chunks every few seconds, so it was built again and again.
        if (damp < 0.05 || !tiles.peekChunk(Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE))) continue;
        any = live.add(w, x, y, tiles.surface(x, y) + 2, damp * per) || any;
      }
    }
    return any;
  };
}
