// City geometry, pure and seeded: the wall's winding line round a city, bowed street polylines, and a grid they are drawn into.
import type { Pt } from './sites';

/** A closed winding line round a middle: its radius sampled at `rad.length` even angles (linear between). */
export interface Outline {
  cx: number;
  cy: number;
  rad: Float64Array;
  max: number;
  mean: number;
}

/** A winding line `base` m out on average, swinging in and out by `wobble` (a share) over a few slow waves. */
export function outline(cx: number, cy: number, base: number, wobble: number, roll: (k: number) => number): Outline {
  const n = 120;
  const rad = new Float64Array(n);
  const waves = [
    { k: 2, a: 0.45 },
    { k: 3, a: 0.3 },
    { k: 5, a: 0.17 },
    { k: 8, a: 0.08 },
  ].map((w, i) => ({ ...w, ph: roll(i + 1) * Math.PI * 2, a: w.a * (0.6 + roll(i + 11) * 0.8) }));
  const sum = waves.reduce((t, w) => t + w.a, 0) || 1;
  let max = 0;
  let mean = 0;
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(w.k * th + w.ph);
    const r = base * (1 + (wobble * v) / sum);
    rad[i] = r;
    max = Math.max(max, r);
    mean += r / n;
  }
  return { cx, cy, rad, max, mean };
}

/** The outline's radius in direction `th` (radians, y grows south). */
export function radiusAt(o: Outline, th: number): number {
  const n = o.rad.length;
  const f = (((th / (Math.PI * 2)) % 1) + 1) % 1 * n;
  const i = Math.floor(f);
  const a = o.rad[i % n] ?? 0;
  const b = o.rad[(i + 1) % n] ?? 0;
  return a + (b - a) * (f - i);
}

/** How far a spot lies inside the outline (negative: outside), measured along the ray from the middle. */
export function depthIn(o: Outline, x: number, y: number): number {
  const dx = x - o.cx;
  const dy = y - o.cy;
  return radiusAt(o, Math.atan2(dy, dx)) - Math.hypot(dx, dy);
}

/** The point `r` m out from the middle in direction `th`. */
export function at(o: Outline, th: number, r: number): Pt {
  return { x: o.cx + Math.cos(th) * r, y: o.cy + Math.sin(th) * r };
}

/**
 * A line from `a` to `b` that bows up to `bend` m either side (phase `ph`), every `step` m a point. It runs straight for
 * `calmA` m out of `a` and `calmB` m into `b`, easing between, so it meets plazas and gates square.
 */
export function bowed(a: Pt, b: Pt, bend: number, ph: number, calmA = 0, calmB = 0, step = 5): Pt[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const n = Math.max(1, Math.ceil(len / step));
  const nx = len > 0 ? -dy / len : 0;
  const ny = len > 0 ? dx / len : 0;
  const ease = Math.max(6, len * 0.2);
  const c1 = 1 + (ph % 1);
  const c2 = 2.3 + ((ph * 7) % 1.4);
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = t * len;
    const k = Math.max(0, Math.min(1, (s - calmA) / ease, (len - calmB - s) / ease));
    const off = bend * k * (0.7 * Math.sin(Math.PI * t * c1 + ph) + 0.3 * Math.sin(Math.PI * t * c2 + ph * 2.1));
    out.push({ x: a.x + dx * t + nx * off, y: a.y + dy * t + ny * off });
  }
  return out;
}

/** A grid of cells over a box, one byte each (what a city lays where). */
export class CellGrid {
  private cells: Uint8Array;
  constructor(readonly x0: number, readonly y0: number, readonly w: number, readonly h: number) {
    this.cells = new Uint8Array(w * h);
  }
  get data(): Uint8Array {
    return this.cells;
  }
  /** Lets go of the cells (a grid only planning needs): it reads 0 everywhere after. */
  release(): void {
    this.cells = new Uint8Array(0);
  }
  get(x: number, y: number): number {
    const i = x - this.x0;
    const j = y - this.y0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : (this.cells[j * this.w + i] ?? 0);
  }
  set(x: number, y: number, v: number): void {
    const i = x - this.x0;
    const j = y - this.y0;
    if (i >= 0 && j >= 0 && i < this.w && j < this.h) this.cells[j * this.w + i] = v;
  }
  /** Marks every cell whose middle lies within `w / 2` of the polyline with `v` (never lowering a higher mark). */
  line(pts: readonly Pt[], w: number, v: number): void {
    const r = w / 2;
    for (let s = 0; s + 1 < pts.length; s++) {
      const a = pts[s] as Pt;
      const b = pts[s + 1] as Pt;
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const l2 = vx * vx + vy * vy || 1;
      for (let y = Math.floor(Math.min(a.y, b.y) - r); y <= Math.ceil(Math.max(a.y, b.y) + r); y++) {
        for (let x = Math.floor(Math.min(a.x, b.x) - r); x <= Math.ceil(Math.max(a.x, b.x) + r); x++) {
          const t = Math.max(0, Math.min(1, ((x + 0.5 - a.x) * vx + (y + 0.5 - a.y) * vy) / l2));
          const ex = x + 0.5 - a.x - vx * t;
          const ey = y + 0.5 - a.y - vy * t;
          if (ex * ex + ey * ey <= r * r && this.get(x, y) < v) this.set(x, y, v);
        }
      }
    }
  }
  /** Is any cell of the box (inclusive) marked at least `v`? */
  any(x0: number, y0: number, x1: number, y1: number, v: number): boolean {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.get(x, y) >= v) return true;
    return false;
  }
  fill(x0: number, y0: number, x1: number, y1: number, v: number): void {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.get(x, y) < v) this.set(x, y, v);
  }
}

/** Length of a polyline, and the point and unit direction `t` m along it. */
export function lengthOf(pts: readonly Pt[]): number {
  let l = 0;
  for (let i = 0; i + 1 < pts.length; i++) l += Math.hypot((pts[i + 1] as Pt).x - (pts[i] as Pt).x, (pts[i + 1] as Pt).y - (pts[i] as Pt).y);
  return l;
}

/** Where each segment of a line starts along it (built once per line: lots and signs walk long streets point by point). */
const starts = new WeakMap<readonly Pt[], Float64Array>();

export function pointAt(pts: readonly Pt[], t: number): { p: Pt; dir: Pt } {
  if (pts.length < 2) return { p: pts[0] ?? { x: 0, y: 0 }, dir: { x: 1, y: 0 } };
  let at = starts.get(pts);
  if (!at) {
    at = new Float64Array(pts.length);
    for (let i = 0; i + 1 < pts.length; i++) at[i + 1] = (at[i] ?? 0) + Math.hypot((pts[i + 1] as Pt).x - (pts[i] as Pt).x, (pts[i + 1] as Pt).y - (pts[i] as Pt).y);
    starts.set(pts, at);
  }
  // The first segment ending at or past t (the last one past the end).
  let lo = 0;
  let hi = pts.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((at[mid + 1] ?? 0) >= t) hi = mid;
    else lo = mid + 1;
  }
  const a = pts[lo] as Pt;
  const b = pts[lo + 1] as Pt;
  const l = (at[lo + 1] ?? 0) - (at[lo] ?? 0);
  const k = l > 0 ? Math.min(1, Math.max(0, t - (at[lo] ?? 0)) / l) : 0;
  return { p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, dir: l > 0 ? { x: (b.x - a.x) / l, y: (b.y - a.y) / l } : { x: 1, y: 0 } };
}
