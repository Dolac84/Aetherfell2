// Waves breaking on a shore: how far the shore is, how high the waves stand off it and how far they wash up it, one rule for the sim, the picture (render/gpu/gpuSurf.ts) and the sound
import type { SurfRules } from './defs';
import { ease, surfaceAt, type Waters } from './water';

/** The surf at a moment: where in the wave's beat it is (whole numbers: a wave reaches the still waterline), how high the waves stand (m), how high up the shore they run (m) and how far out they break (m). */
export interface Surf {
  beat: number;
  lift: number;
  run: number;
  breaks: number;
}

/** A spot by a shore: metres off the still waterline (over land: below 0), the way ashore, and how open to the sea it lies (0..1). */
export interface SurfSpot {
  d: number;
  nx: number;
  ny: number;
  open: number;
}

/** Beats after which the pattern of big and small waves comes round (`surfSize` repeats every 8). */
const ROUND = 64;

/** `height`: the swell's (types/water.ts `swellHeight`). */
export function surfNow(r: SurfRules, height: number, seconds: number): Surf {
  return { beat: (seconds / r.period) % ROUND, lift: height * r.lift, run: r.run[0] + height * r.run[1], breaks: r.breaks[0] + height * r.breaks[1] };
}

/** Waves come in a little sooner here and later there along a shore. */
export const surfWander = (x: number, y: number): number => 0.3 * Math.sin(x * 0.071 + y * 0.053) + 0.2 * Math.sin(y * 0.097 - x * 0.039);

/** How big the k-th wave is against the biggest: they come in sets of eight. */
export const surfSize = (k: number): number => 0.72 + 0.16 * Math.sin(k * 2.35619449) + 0.12 * Math.sin(k * 0.78539816 + 1);

const RINGS = [1, 2, 3, 4.5, 6.5, 9, 12.5, 17, 22, 28] as const;
const WAYS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];

/** The open, unfrozen sea is here (rivers and lakes have no surf). */
export const isSea = (tiles: Waters, x: number, y: number): boolean => surfaceAt(tiles, x, y) === 0;

/** How open to the sea a spot by the shore lies: by how much of what is round it is sea (ponds, creeks and harbours lie quiet). */
export function surfOpen(tiles: Waters, r: SurfRules, x: number, y: number): number {
  let n = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2 + (j & 1); i <= 2; i += 2) if (isSea(tiles, x + (i * r.around) / 2, y + (j * r.around) / 2)) n++;
  return ease(r.open[0], r.open[1], n / 13);
}

/** Fills `out` for a spot within `reach` m of an open shore, on either side of it; false elsewhere. */
export function surfSpot(tiles: Waters, r: SurfRules, x: number, y: number, out: SurfSpot): boolean {
  const wet = isSea(tiles, x, y);
  if (!wet && tiles.ground(x, y) < tiles.waterLevel(x, y)) return false;
  let was = 0;
  for (const s of RINGS) {
    if (s > r.reach) return false;
    let [nx, ny] = [0, 0];
    let hit: readonly [number, number] | undefined;
    for (const w of WAYS) if (isSea(tiles, x + w[0] * s, y + w[1] * s) !== wet) (hit ??= w), (nx += w[0]), (ny += w[1]);
    if (!hit) {
      was = s;
      continue;
    }
    let to: number = s;
    for (let k = 0; k < 3; k++) {
      const m = (was + to) / 2;
      if (isSea(tiles, x + hit[0] * m, y + hit[1] * m) !== wet) to = m;
      else was = m;
    }
    let n = Math.hypot(nx, ny);
    if (n < 0.1) [nx, ny, n] = [hit[0], hit[1], 1];
    const side = wet ? 1 : -1;
    out.d = (side * (was + to)) / 2;
    out.nx = (side * nx) / n;
    out.ny = (side * ny) / n;
    out.open = surfOpen(tiles, r, x, y);
    return out.open > 0;
  }
  return false;
}

/** How tall the waves stand `d` m out against the tallest: growing as the bottom shelves, spent as they break and run in. */
const shoal = (r: SurfRules, s: Surf, d: number): number => (1 - ease(s.breaks, r.reach, d)) * (0.45 + 0.55 * Math.min(1, d / s.breaks)) * ease(0, 1.5, d);

/** How far the water stands over its still level for the surf (m). */
export function surfLift(r: SurfRules, s: Surf, x: number, y: number, at: SurfSpot): number {
  if (at.d <= 0 || at.d >= r.reach) return 0;
  const q = s.beat - surfWander(x, y) + at.d / r.length;
  const k = Math.floor(q);
  const b = (q - k) * r.length;
  const a = (r.length - b) / r.steep;
  return s.lift * at.open * shoal(r, s, at.d) * Math.max(surfSize(k) * Math.exp(-b / r.tail), surfSize(k + 1) * Math.exp(-a * a));
}

/** Which wave is on the shore here and how far through its run it is (0..1). */
const runOf = (s: Surf, x: number, y: number): readonly [number, number] => {
  const q = s.beat - surfWander(x, y);
  const k = Math.floor(q);
  return [k, q - k];
};

/** How high up the shore (m over the sea) the water stands now; `peak`: the highest this wave gets. */
export function surfTop(r: SurfRules, s: Surf, x: number, y: number, open: number, peak = false): number {
  const [k, u] = runOf(s, x, y);
  const front = peak ? 1 : u < r.rise ? Math.sin((u / r.rise) * Math.PI * 0.5) : 1 - Math.pow((u - r.rise) / (1 - r.rise), 1.6);
  return s.run * open * surfSize(k) * front;
}

/** How fast the surf drives whatever is in it toward the shore (m/s; below 0: back out). */
export function surfShove(r: SurfRules, s: Surf, x: number, y: number, at: SurfSpot): number {
  const v = r.shove * s.lift * at.open;
  if (at.d <= 0) {
    const [k, u] = runOf(s, x, y);
    return v * surfSize(k) * (u < r.rise ? 1 - u / r.rise : (-0.55 * (u - r.rise)) / (1 - r.rise));
  }
  const q = s.beat - surfWander(x, y) + at.d / r.length;
  const k = Math.floor(q);
  return v * (1 - ease(s.breaks, s.breaks * 1.8, at.d)) * (surfSize(k) * Math.exp((-(q - k) * r.length) / (r.tail * 0.7)) - r.undertow);
}
