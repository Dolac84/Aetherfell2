// A coarse grid with depth for long thin things in first person (a bow, its string, an arrow): round strokes and flat fins given in metres from the eye, edged dark, written onto the view
import type { Surface } from '../vfx/glow';
import type { DepthGrid } from './heldCover';
import type { V3 } from './handRig';

/** Nearer than this (m) a thing is past the view's own edge. */
const NEAR = 0.13;
const FAR = 1e9;

/** Colour across a stroke, `c` -1..1. */
export type Across = (c: number) => number;

const lit = (c: number, r: number, g: number, b: number): number => {
  const cr = Math.min(255, (c & 255) * r) | 0;
  const cg = Math.min(255, ((c >>> 8) & 255) * g) | 0;
  const cb = Math.min(255, ((c >>> 16) & 255) * b) | 0;
  return (0xff000000 | (cb << 16) | (cg << 8) | cr) >>> 0;
};

const LIT_X = 0.6;
const LIT_Y = 0.8;
const tone = (n: number): number => (n > 0.3 ? 1.35 : n > -0.35 ? 1.08 : 0.76);

export class ViewCells {
  readonly depth: DepthGrid = { g: 1, w: 0, h: 0, z: new Float32Array(0) };
  private col = new Uint32Array(0);
  /** What painted each cell (0 none); parts below 0x80 are edged. */
  private id = new Uint8Array(0);
  private f = 1;
  private x0 = 0;
  private x1 = -1;
  private y0 = 0;
  private y1 = -1;

  /** A clean grid over a view `W` x `H`, about `rows` cells tall, `focal` screen heights deep. */
  begin(W: number, H: number, rows: number, focal: number): void {
    const d = this.depth;
    const g = Math.max(1, Math.round(H / rows));
    const w = Math.ceil(W / g);
    const h = Math.ceil(H / g);
    if (d.z.length < w * h) {
      d.z = new Float32Array(w * h);
      this.col = new Uint32Array(w * h);
      this.id = new Uint8Array(w * h);
    }
    d.g = g;
    d.w = w;
    d.h = h;
    d.z.fill(FAR, 0, w * h);
    this.id.fill(0, 0, w * h);
    this.f = (focal * H) / g;
    this.cx = W / 2 / g;
    this.cy = H / 2 / g;
    this.x0 = w;
    this.x1 = -1;
    this.y0 = h;
    this.y1 = -1;
  }
  private cx = 0;
  private cy = 0;

  /** Where a point lands on the view (screen px). */
  place(p: V3): { x: number; y: number } {
    const k = this.f / Math.max(NEAR, p.z);
    return { x: (this.cx + p.x * k) * this.depth.g, y: (this.cy - p.y * k) * this.depth.g };
  }

  private put(x: number, y: number, z: number, c: number, id: number): void {
    const d = this.depth;
    if (x < 0 || y < 0 || x >= d.w || y >= d.h) return;
    const i = y * d.w + x;
    if (z >= (d.z[i] as number)) return;
    d.z[i] = z;
    this.col[i] = c;
    this.id[i] = id;
    if (x < this.x0) this.x0 = x;
    if (x > this.x1) this.x1 = x;
    if (y < this.y0) this.y0 = y;
    if (y > this.y1) this.y1 = y;
  }

  /** A round stroke from `a` to `b`, `ra`/`rb` m thick each side. */
  stroke(a: V3, b: V3, ra: number, rb: number, colour: Across, id: number): void {
    if (a.z < NEAR && b.z < NEAR) return;
    let p = a;
    let q = b;
    let rp = ra;
    let rq = rb;
    if (p.z < NEAR || q.z < NEAR) {
      const t = (NEAR - p.z) / (q.z - p.z);
      const m = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: NEAR };
      const rm = rp + (rq - rp) * t;
      if (p.z < NEAR) {
        p = m;
        rp = rm;
      } else {
        q = m;
        rq = rm;
      }
    }
    const kp = this.f / p.z;
    const kq = this.f / q.z;
    const ax = this.cx + p.x * kp;
    const ay = this.cy - p.y * kp;
    const dx = this.cx + q.x * kq - ax;
    const dy = this.cy - q.y * kq - ay;
    const wp = Math.max(0.55, rp * kp);
    const wq = Math.max(0.55, rq * kq);
    const L2 = Math.max(1e-6, dx * dx + dy * dy);
    const L = Math.sqrt(L2);
    const R = Math.max(wp, wq);
    const d = this.depth;
    const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - R));
    const x1 = Math.min(d.w - 1, Math.ceil(Math.max(ax, ax + dx) + R));
    const y0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - R));
    const y1 = Math.min(d.h - 1, Math.ceil(Math.max(ay, ay + dy) + R));
    const steep = Math.abs(dy) > 1e-3;
    const span = steep ? (R * L) / Math.abs(dy) + 1 : 0;
    for (let y = y0; y <= y1; y++) {
      let l = x0;
      let r = x1;
      if (steep) {
        const mx = ax + (dx * (y + 0.5 - ay)) / dy;
        if (Number.isFinite(mx)) {
          l = Math.max(l, Math.floor(Math.min(mx, Math.max(ax, ax + dx) + R) - span));
          r = Math.min(r, Math.ceil(Math.max(mx, Math.min(ax, ax + dx) - R) + span));
        }
      }
      for (let x = l; x <= r; x++) {
        const ex = x + 0.5 - ax;
        const ey = y + 0.5 - ay;
        const t = Math.max(0, Math.min(1, (ex * dx + ey * dy) / L2));
        const w = wp + (wq - wp) * t;
        const ox = ex - dx * t;
        const oy = ey - dy * t;
        if (ox * ox + oy * oy > w * w) continue;
        const c = L > 1e-3 ? Math.max(-1, Math.min(1, (dx * ey - dy * ex) / L / w)) : 0;
        const z = 1 / (1 / p.z + (1 / q.z - 1 / p.z) * t);
        // Rounded in three flat tones, lit from the upper left like the hands.
        const k = id >= 0x80 ? 1 : tone((c * (dy * LIT_X - dx * LIT_Y)) / L);
        this.put(x, y, z - (Math.sqrt(1 - c * c) * w * z) / this.f, lit(colour(c), k, k, k), id);
      }
    }
  }

  /** A flat three-cornered piece in one colour. */
  fin(a: V3, b: V3, c: V3, colour: number, id: number): void {
    if (a.z < NEAR || b.z < NEAR || c.z < NEAR) return;
    const at = (p: V3): [number, number, number] => [this.cx + (p.x * this.f) / p.z, this.cy - (p.y * this.f) / p.z, 1 / p.z];
    const [ax, ay, az] = at(a);
    const [bx, by, bz] = at(b);
    const [cx, cy, cz] = at(c);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-4) return;
    const d = this.depth;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(d.w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(d.h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const v = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area;
        const w = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area;
        if (v < -0.02 || w < -0.02 || v + w > 1.02) continue;
        this.put(x, y, 1 / (az + (bz - az) * v + (cz - az) * w), colour, id);
      }
    }
  }

  /** Lights what was painted, edges it dark (a string, id 0x80 up, gets no edge) and writes it onto the view. */
  finish(vp: Surface, r: number, g: number, b: number): void {
    const d = this.depth;
    const w = d.w;
    const x0 = Math.max(0, this.x0 - 1);
    const x1 = Math.min(w - 1, this.x1 + 1);
    const y0 = Math.max(0, this.y0 - 1);
    const y1 = Math.min(d.h - 1, this.y1 + 1);
    const ids = this.id;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * w + x;
        const id = ids[i] as number;
        const z = d.z[i] as number;
        // The edged part beside this cell lying nearest in front of it, if any.
        let by = -1;
        let bz = id === 0 ? FAR : z - 0.012;
        for (let k = 0; k < 4; k++) {
          const j = k === 0 ? (x > 0 ? i - 1 : -1) : k === 1 ? (x < w - 1 ? i + 1 : -1) : k === 2 ? i - w : i + w;
          if (j < 0 || j >= w * d.h) continue;
          const o = ids[j] as number;
          if (o === 0 || o >= 0x80 || o === id || (d.z[j] as number) >= bz) continue;
          bz = d.z[j] as number;
          by = j;
        }
        let c: number;
        if (by >= 0) c = lit(this.col[by] as number, r * 0.27, g * 0.25, b * 0.27);
        else if (id) c = lit(this.col[i] as number, r, g, b);
        else continue;
        const sx = x * d.g;
        const sy = y * d.g;
        const ex = Math.min(vp.width, sx + d.g);
        const ey = Math.min(vp.height, sy + d.g);
        for (let yy = sy; yy < ey; yy++) vp.pixels.fill(c, yy * vp.width + sx, yy * vp.width + ex);
      }
    }
  }
}
