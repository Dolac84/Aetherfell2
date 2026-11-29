// Cloud patterns: small tileable noise sheets made once per seed, read smoothly (every layer and the weather fronts).
import type { CloudLayerDef } from '../types';

export const N = 256;
/** What a pattern is made from: a layer, or the weather fronts (`SkyDef.front`). */
type PatternDef = Pick<CloudLayerDef, 'seed' | 'detail'>;
const patterns = new Map<PatternDef, Float32Array>();

export function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable value noise on an N×N grid with `octaves` layers: 0..1. */
function makePattern(layer: PatternDef): Float32Array {
  const out = new Float32Array(N * N);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < layer.detail; o++) {
    const cells = 4 << o;
    const step = N / cells;
    for (let y = 0; y < N; y++) {
      const gy = y / step;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < N; x++) {
        const gx = x / step;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const s = layer.seed * 31 + o;
        const a = hash(x0 % cells, y0 % cells, s);
        const b = hash((x0 + 1) % cells, y0 % cells, s);
        const c = hash(x0 % cells, (y0 + 1) % cells, s);
        const d = hash((x0 + 1) % cells, (y0 + 1) % cells, s);
        const v = a + (b - a) * sx + (c - a + (d - c - b + a) * sx) * sy;
        out[y * N + x] = (out[y * N + x] ?? 0) + v * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) / total;
  // Spread the values out so cover means roughly "share of sky".
  const sorted = Float32Array.from(out).sort();
  const lo = sorted[Math.floor(N * N * 0.02)] ?? 0;
  const hi = sorted[Math.floor(N * N * 0.98)] ?? 1;
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(1, ((out[i] ?? 0) - lo) / (hi - lo || 1)));
  return out;
}

export function cloudPattern(layer: PatternDef): Float32Array {
  let p = patterns.get(layer);
  if (!p) {
    p = makePattern(layer);
    patterns.set(layer, p);
  }
  return p;
}

export function mixed(p: Float32Array, u: number, v: number): number {
  return sample(p, u, v) * 0.62 + sample(p, u * 0.577 + 17.3, v * 0.577 + 5.1) * 0.38;
}

export function sample(p: Float32Array, u: number, v: number): number {
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const ix = x0 & (N - 1);
  const iy = y0 & (N - 1);
  const ix1 = (ix + 1) & (N - 1);
  const iy1 = (iy + 1) & (N - 1);
  const a = p[iy * N + ix] ?? 0;
  const b = p[iy * N + ix1] ?? 0;
  const c = p[iy1 * N + ix] ?? 0;
  const d = p[iy1 * N + ix1] ?? 0;
  return a + (b - a) * fx + (c - a + (d - c - b + a) * fx) * fy;
}

