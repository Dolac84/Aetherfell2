// The sweep a fast swing leaves behind the held item in first person: a curved crescent with a bright cutting edge (or, after a blow, a smear of what it struck), kept by time so it looks alike at any frame rate.
import { glowTriangle, smearTriangle } from '../vfx/glow';
import type { Surface } from '../vfx/glow';
import type { ViewmodelDef } from '../../types';

interface TrailPoint {
  tx: number;
  ty: number;
  rx: number;
  ry: number;
  t: number;
  /** How much of this moment is a smear of what the blade struck (0..1) instead of light. */
  m: number;
}

type TrailDef = ViewmodelDef['trail'];

/** Catmull-Rom through four values at `u` (0..1 between b and c): the path bends smoothly through every point kept. */
const cr = (a: number, b: number, c: number, d: number, u: number): number => {
  const u2 = u * u;
  return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (3 * b - a - 3 * c + d) * u2 * u);
};

/** Where the tip and the root of the ribbon (a point along the blade) were on screen over the last `time` s; painted as a fading crescent. */
export class ViewTrail {
  readonly points: TrailPoint[] = [];
  private readonly a = { tx: 0, ty: 0, rx: 0, ry: 0 };
  private readonly b = { tx: 0, ty: 0, rx: 0, ry: 0 };

  clear(): void {
    this.points.length = 0;
  }

  /** Adds this frame's tip and ribbon root (px) at `time` s, `m` of it smear, and drops what is older than `span` s. */
  push(tx: number, ty: number, rx: number, ry: number, time: number, span: number, m = 0): void {
    this.points.push({ tx, ty, rx, ry, t: time, m });
    while (this.points.length > 2 && time - (this.points[0] as TrailPoint).t > span) this.points.shift();
  }

  /**
   * Paints the sweep, `strength` 0..1, in colour r, g, b (0..255): newest at full width from root to tip, narrowing
   * toward the tip as it ages so the tail is a thin sliver; a brighter band along the tip's own path is the edge that cut.
   * Where points carry smear, that much of it is laid over in `smear`'s colour instead (it covers, it does not shine).
   */
  paint(vp: Surface, strength: number, r: number, g: number, b: number, def: TrailDef, smear?: { r: number; g: number; b: number }): void {
    const pts = this.points;
    const n = pts.length;
    if ((strength <= 0.02 && !smear) || n < 2) return;
    const t0 = (pts[0] as TrailPoint).t;
    const span = Math.max(1e-3, (pts[n - 1] as TrailPoint).t - t0);
    const step = Math.max(2, vp.height * def.bend);
    const A = this.a;
    const B = this.b;
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)] as TrailPoint;
      const p1 = pts[i] as TrailPoint;
      const p2 = pts[i + 1] as TrailPoint;
      const p3 = pts[Math.min(n - 1, i + 2)] as TrailPoint;
      if (p2.t - p1.t > 0.12) continue;
      // Enough pieces that the curve looks round however far the tip moved this frame.
      const parts = Math.min(def.pieces, Math.max(1, Math.ceil(Math.hypot(p2.tx - p1.tx, p2.ty - p1.ty) / step)));
      for (let k = 0; k < parts; k++) {
        const u0 = k / parts;
        const u1 = (k + 1) / parts;
        at(A, p0, p1, p2, p3, u0);
        at(B, p0, p1, p2, p3, u1);
        // Age 0 (oldest) .. 1 (newest), by time, not by count, so a high frame rate does not make it fainter or shorter.
        const a0 = (p1.t + (p2.t - p1.t) * u0 - t0) / span;
        const a1 = (p1.t + (p2.t - p1.t) * u1 - t0) / span;
        const m0 = smear ? p1.m + (p2.m - p1.m) * u0 : 0;
        const m1 = smear ? p1.m + (p2.m - p1.m) * u1 : 0;
        // Where the smear mostly covers it, the sweep under it is not painted at all.
        if (Math.min(m0, m1) < 0.5) band(vp, A, B, a0, a1, strength * (1 - Math.min(m0, m1)), r, g, b, def, false);
        if (smear && (m0 > 0 || m1 > 0)) band(vp, A, B, a0, a1, def.smear * Math.max(m0, m1), smear.r, smear.g, smear.b, def, true);
      }
    }
  }
}

function at(o: { tx: number; ty: number; rx: number; ry: number }, p0: TrailPoint, p1: TrailPoint, p2: TrailPoint, p3: TrailPoint, u: number): void {
  o.tx = cr(p0.tx, p1.tx, p2.tx, p3.tx, u);
  o.ty = cr(p0.ty, p1.ty, p2.ty, p3.ty, u);
  o.rx = cr(p0.rx, p1.rx, p2.rx, p3.rx, u);
  o.ry = cr(p0.ry, p1.ry, p2.ry, p3.ry, u);
}

/** One piece of the sweep between two moments: an edge band at the tip and the soft body inside it. */
function band(vp: Surface, A: { tx: number; ty: number; rx: number; ry: number }, B: typeof A, a0: number, a1: number, s: number, r: number, g: number, b: number, def: TrailDef, cover: boolean): void {
  const tri = cover ? smearTriangle : glowTriangle;
  const k0 = s * Math.pow(0.08 + 0.92 * a0, def.fade);
  const k1 = s * Math.pow(0.08 + 0.92 * a1, def.fade);
  // How far in from the tip the body reaches: all the way to the root when new, a sliver when old.
  const w0 = def.tail + (1 - def.tail) * a0 * a0;
  const w1 = def.tail + (1 - def.tail) * a1 * a1;
  const e0 = Math.min(w0, def.edge.width);
  const e1 = Math.min(w1, def.edge.width);
  const ix0 = A.tx + (A.rx - A.tx) * w0;
  const iy0 = A.ty + (A.ry - A.ty) * w0;
  const ix1 = B.tx + (B.rx - B.tx) * w1;
  const iy1 = B.ty + (B.ry - B.ty) * w1;
  const ex0 = A.tx + (A.rx - A.tx) * e0;
  const ey0 = A.ty + (A.ry - A.ty) * e0;
  const ex1 = B.tx + (B.rx - B.tx) * e1;
  const ey1 = B.ty + (B.ry - B.ty) * e1;
  const kb0 = k0 * def.body;
  const kb1 = k1 * def.body;
  const ke0 = k0 * def.edge.strength;
  const ke1 = k1 * def.edge.strength;
  tri(vp, A.tx, A.ty, ke0, B.tx, B.ty, ke1, ex1, ey1, kb1, r, g, b);
  tri(vp, A.tx, A.ty, ke0, ex1, ey1, kb1, ex0, ey0, kb0, r, g, b);
  tri(vp, ex0, ey0, kb0, ex1, ey1, kb1, ix1, iy1, 0, r, g, b);
  tri(vp, ex0, ey0, kb0, ix1, iy1, 0, ix0, iy0, 0, r, g, b);
}
