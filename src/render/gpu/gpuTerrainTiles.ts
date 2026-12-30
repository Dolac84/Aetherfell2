// The terrain grid in squares of 16 cells: the order its triangles are sent in, which squares are in view, and the far trees standing on each as a packed list.
/** Cells a square is wide, and metres its box is grown by for what the vertex shader adds (waves, the sink of a coarse level is per cell). */
export const TILE = 16;
const PAD = 8;

/** The grid's triangles, square by square. The last vertex of every triangle is still its cell's far corner (flat values come from it), and rows this short keep a corner's work for both its neighbours. */
export function tiledIndices(n: number): Uint32Array {
  const v = n + 1;
  const idx = new Uint32Array(n * n * 6);
  let k = 0;
  for (let ty = 0; ty < n; ty += TILE) for (let tx = 0; tx < n; tx += TILE) for (let j = ty; j < ty + TILE; j++) for (let i = tx; i < tx + TILE; i++) {
          const a = j * v + i;
          idx[k++] = a;
          idx[k++] = a + 1;
          idx[k++] = a + v;
          idx[k++] = a + 1;
          idx[k++] = a + v + 1;
          idx[k++] = a + v;
        }
  return idx;
}

/** Lowest and highest drawn point of every square (`h`: ground, canopy, buildings, turn per corner). */
export function tileBounds(h: Float32Array, n: number, lo: Float32Array, hi: Float32Array): void {
  const v = n + 1;
  const T = n / TILE;
  for (let ty = 0; ty < T; ty++) for (let tx = 0; tx < T; tx++) {
      let a = Infinity;
      let b = -Infinity;
      for (let j = ty * TILE; j <= (ty + 1) * TILE; j++) {
        for (let i = tx * TILE, o = (j * v + i) * 4; i <= (tx + 1) * TILE; i++, o += 4) {
          const g = h[o] as number;
          if (g < a) a = g;
          const top = g + (h[o + 1] as number) + (h[o + 2] as number);
          if (top > b) b = top;
        }
      }
      lo[ty * T + tx] = a;
      hi[ty * T + tx] = b;
    }
}

const hash = (x: number, y: number, s: number): number => {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(s, 0xcb1ab31f);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return (h ^ (h >>> 15)) & 0xffff;
};

/**
 * The cells that hold a far tree (gpuCanopy's own seeded pick, made here once when the level is filled instead of by the
 * vertex shader for every cell of the level every frame), two bytes each, square by square; `starts` where each square's begin.
 * `keep`: the share of cells that hold one where the canopy stands `full` m high.
 */
export function treeCells(h: Float32Array, n: number, ox: number, oy: number, cs: number, keep: number, full: number, out: Uint16Array, starts: Uint16Array): number {
  const T = n / TILE;
  const wx = Math.round(ox / cs);
  const wy = Math.round(oy / cs);
  let k = 0;
  for (let t = 0; t < T * T; t++) {
    starts[t] = k;
    const tx = (t % T) * TILE;
    const ty = Math.floor(t / T) * TILE;
    for (let j = ty; j < ty + TILE; j++) {
      for (let i = tx; i < tx + TILE; i++) {
        const c = h[(j * (n + 1) + i) * 4 + 1] as number;
        if (c > 0 && hash(wx + i, wy + j, 1) < Math.min(1, c / full) * keep * 65535) out[k++] = j * n + i;
      }
    }
  }
  starts[T * T] = k;
  return k;
}

/** Reads the view's four sides out of a view-projection matrix (x, y, z, w each, inside when positive). */
export function viewSides(vp: Float32Array, out: Float32Array): void {
  for (let i = 0; i < 4; i++) {
    const w = vp[i * 4 + 3] as number;
    const x = vp[i * 4] as number;
    const y = vp[i * 4 + 1] as number;
    out[i] = w + x;
    out[4 + i] = w - x;
    out[8 + i] = w + y;
    out[12 + i] = w - y;
  }
}

/** Whether a box is in view (`p`: viewSides). */
export function boxSeen(p: Float32Array, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  for (let k = 0; k < 16; k += 4) {
    const a = p[k] as number;
    const b = p[k + 1] as number;
    const c = p[k + 2] as number;
    if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + (p[k + 3] as number) < 0) return false;
  }
  return true;
}

export interface TiledLevel {
  readonly ox: number;
  readonly oy: number;
  readonly cs: number;
  readonly lo: Float32Array;
  readonly hi: Float32Array;
}

/**
 * Runs of squares in view as [first, count] pairs, leaving out those wholly inside `hole` (x0, y0, x1, y1: the finer level draws there)
 * and those not between `near` and `far` m from the eye.
 */
export function tilesSeen(l: TiledLevel, n: number, sides: Float32Array, hole: ArrayLike<number>, runs: number[], eye?: { x: number; y: number }, near = 0, far = Infinity): number[] {
  runs.length = 0;
  const T = n / TILE;
  const w = TILE * l.cs;
  const pad = PAD + l.cs * 0.1;
  const [hx0 = 0, hy0 = 0, hx1 = 0, hy1 = 0] = Array.from(hole);
  for (let t = 0; t < T * T; t++) {
    const x0 = l.ox + (t % T) * w;
    const y0 = l.oy + Math.floor(t / T) * w;
    if (x0 >= hx0 && y0 >= hy0 && x0 + w <= hx1 && y0 + w <= hy1) continue;
    if (eye) {
      const dx = Math.max(x0 - eye.x, eye.x - x0 - w, 0);
      const dy = Math.max(y0 - eye.y, eye.y - y0 - w, 0);
      if (Math.hypot(dx, dy) > far) continue;
      if (Math.hypot(Math.max(Math.abs(x0 - eye.x), Math.abs(x0 + w - eye.x)), Math.max(Math.abs(y0 - eye.y), Math.abs(y0 + w - eye.y))) < near) continue;
    }
    if (!boxSeen(sides, x0 - pad, y0 - pad, (l.lo[t] as number) - pad, x0 + w + pad, y0 + w + pad, (l.hi[t] as number) + pad)) continue;
    const k = runs.length - 2;
    if (k >= 0 && (runs[k] as number) + (runs[k + 1] as number) === t) (runs[k + 1] as number)++;
    else runs.push(t, 1);
  }
  return runs;
}
