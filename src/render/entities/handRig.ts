// Your first-person hand as jointed 3D parts (palm, knuckles, three bones a finger, the thumb), closed by a shape and turned by a frame
import type { HandShape } from '../../types';

export type V3 = { x: number; y: number; z: number };

/** The hand's own axes: `x` along the knuckles toward the index finger, `y` from the knuckles toward the wrist, `z` out of the back of the hand. */
export interface HandFrame {
  x: V3;
  y: V3;
  z: V3;
}

/** One rounded part: an ellipsoid at `c` (m) with axes `a` (`a[0]` along a finger bone, `a[2]` its back) and radii `r` (m). */
export interface HandPart {
  c: V3;
  a: [V3, V3, V3];
  r: [number, number, number];
  /** 2 palm, 3..6 fingers (index first), 8 thumb. */
  id: number;
}

// The bones in hand sizes (middle to knuckles): each finger's place on the knuckle line, its three bone lengths, thickness and natural fan.
const FINGERS = [
  { x: 0.62, len: [0.95, 0.58, 0.5], r: 0.22, fan: 0.22 },
  { x: 0.2, len: [1.02, 0.66, 0.55], r: 0.23, fan: 0.06 },
  { x: -0.2, len: [0.95, 0.62, 0.52], r: 0.22, fan: -0.1 },
  { x: -0.58, len: [0.78, 0.48, 0.44], r: 0.2, fan: -0.3 },
] as const;
// Joint bends (rad) of a fully curled finger, knuckle to tip.
const BENDS = [1.48, 1.83, 1.05] as const;
const THUMB = {
  base: { x: 0.72, y: 1.55, z: -0.22 },
  len: [0.95, 0.62, 0.52],
  r: [0.3, 0.25, 0.23],
  open: [{ x: 0.62, y: -0.7, z: -0.35 }, { x: 0.55, y: -0.8, z: -0.2 }, { x: 0.45, y: -0.88, z: -0.15 }],
  wrapped: [{ x: 0.15, y: -0.8, z: -0.58 }, { x: -0.55, y: -0.5, z: -0.67 }, { x: -0.9, y: -0.05, z: -0.42 }],
  backOpen: { x: 0.5, y: 0, z: 0.85 },
  backWrapped: { x: 0.1, y: -0.2, z: -1 },
} as const;
// Palm, its two pads, the wrist: centre and radii in hand sizes.
const BODY = [
  { c: { x: 0, y: 0.95, z: -0.04 }, r: [0.98, 1.02, 0.33] },
  { c: { x: 0.5, y: 1.3, z: -0.25 }, r: [0.4, 0.55, 0.33] },
  { c: { x: -0.45, y: 1.4, z: -0.18 }, r: [0.45, 0.55, 0.32] },
  { c: { x: 0, y: 2.05, z: -0.02 }, r: [0.72, 0.5, 0.45] },
] as const;
/** Where the forearm meets the hand, in hand sizes. */
export const WRIST = { y: 2.2, z: -0.02 };

const norm = (v: V3): V3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
export const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** Blends shape `a` toward `b` by `k` (0..1) into `out`. */
export function mixShape(out: { curl: number[]; spread: number; thumb: number }, a: HandShape, b: HandShape, k: number): void {
  // `a` may be `out` itself (easing toward `b`).
  for (let i = 0; i < 4; i++) out.curl[i] = (a.curl[i] ?? 0) + ((b.curl[i] ?? 0) - (a.curl[i] ?? 0)) * k;
  out.spread = a.spread + (b.spread - a.spread) * k;
  out.thumb = a.thumb + (b.thumb - a.thumb) * k;
}

/**
 * The hand's parts in view space (m, relative to wherever `o` is measured from): knuckle line centred on `o`, turned by `f`,
 * `h` m per hand size, closed as `shape`. Writes into `out` (reusing its objects); returns how many.
 */
export function poseHand(out: HandPart[], f: HandFrame, o: V3, shape: HandShape, h: number): number {
  let n = 0;
  // A point and a way given in hand units, into view space.
  const at = (x: number, y: number, z: number): V3 => ({ x: o.x + (f.x.x * x + f.y.x * y + f.z.x * z) * h, y: o.y + (f.x.y * x + f.y.y * y + f.z.y * z) * h, z: o.z + (f.x.z * x + f.y.z * y + f.z.z * z) * h });
  const way = (x: number, y: number, z: number): V3 => norm({ x: f.x.x * x + f.y.x * y + f.z.x * z, y: f.x.y * x + f.y.y * y + f.z.y * z, z: f.x.z * x + f.y.z * y + f.z.z * z });
  const put = (c: V3, a0: V3, a1: V3, a2: V3, r0: number, r1: number, r2: number, id: number): void => {
    const p = out[n] ?? (out[n] = { c, a: [a0, a1, a2], r: [0, 0, 0], id });
    p.c = c;
    p.a[0] = a0;
    p.a[1] = a1;
    p.a[2] = a2;
    p.r[0] = r0 * h;
    p.r[1] = r1 * h;
    p.r[2] = r2 * h;
    p.id = id;
    n++;
  };
  for (const b of BODY) put(at(b.c.x, b.c.y, b.c.z), f.x, f.y, f.z, b.r[0], b.r[1], b.r[2], 2);
  for (let k = 0; k < 4; k++) {
    const g = FINGERS[k] as (typeof FINGERS)[number];
    put(at(g.x, 0.02, 0.06), f.x, f.y, f.z, 0.23, 0.24, 0.22, 2);
    const c = shape.curl[k] ?? 0;
    const psi = g.fan * (0.3 + shape.spread);
    const sp = Math.sin(psi);
    const cp = Math.cos(psi);
    let px = g.x;
    let py = 0;
    let pz = 0;
    let phi = 0;
    for (let j = 0; j < 3; j++) {
      phi += c * (BENDS[j] as number);
      const L = g.len[j] as number;
      const r = g.r * (1 - j * 0.13);
      const sf = Math.sin(phi);
      const cf = Math.cos(phi);
      // Along the bone, and out of its back (curling turns both toward the palm).
      const dx = sp * cf;
      const dy = -cp * cf;
      const dz = -sf;
      put(at(px + (dx * L) / 2, py + (dy * L) / 2, pz + (dz * L) / 2), way(dx, dy, dz), way(cp, sp, 0), way(sp * sf, -cp * sf, cf), L / 2 + r * 0.8, r * 0.9, r * 0.84, 3 + k);
      px += dx * L;
      py += dy * L;
      pz += dz * L;
    }
  }
  // The thumb: from its root in the heel of the hand, out to the side when open, over the fingers when wrapped.
  const t = shape.thumb;
  const nr = THUMB.backOpen;
  const nw = THUMB.backWrapped;
  const ref = { x: nr.x + (nw.x - nr.x) * t, y: nr.y + (nw.y - nr.y) * t, z: nr.z + (nw.z - nr.z) * t };
  let q: V3 = { ...THUMB.base };
  for (let j = 0; j < 3; j++) {
    const a = THUMB.open[j] as V3;
    const w = THUMB.wrapped[j] as V3;
    const d = norm({ x: a.x + (w.x - a.x) * t, y: a.y + (w.y - a.y) * t, z: a.z + (w.z - a.z) * t });
    const L = THUMB.len[j] as number;
    const r = THUMB.r[j] as number;
    const k = dot(ref, d);
    const bk = norm({ x: ref.x - d.x * k, y: ref.y - d.y * k, z: ref.z - d.z * k });
    const side = cross(bk, d);
    put(at(q.x + (d.x * L) / 2, q.y + (d.y * L) / 2, q.z + (d.z * L) / 2), way(d.x, d.y, d.z), way(side.x, side.y, side.z), way(bk.x, bk.y, bk.z), L / 2 + r * 0.55, r, r, 8);
    q = { x: q.x + d.x * L, y: q.y + d.y * L, z: q.z + d.z * L };
  }
  return n;
}

/**
 * The frame of a hand closed round a thing whose way is `axis` (unit, past the index finger), the forearm running off
 * toward `fore` (unit, wrist to elbow). The thing crosses the palm square to the forearm, or diagonally (up to `slant` rad,
 * toward the heel of the hand) when it points on along the arm's line. `side` 1 right, -1 left.
 */
export function gripFrame(axis: V3, fore: V3, slant: number, side: number): HandFrame {
  const k = dot(fore, axis);
  let p = { x: fore.x - axis.x * k, y: fore.y - axis.y * k, z: fore.z - axis.z * k };
  if (Math.hypot(p.x, p.y, p.z) < 0.15) {
    // The forearm runs along the thing: the wrist hangs below it.
    const d = -axis.y;
    p = { x: -axis.x * d, y: -1 - axis.y * d, z: -axis.z * d };
  }
  p = norm(p);
  const sg = Math.max(-0.3, Math.min(slant, Math.acos(Math.max(-1, Math.min(1, k))) - Math.PI / 2));
  const c = Math.cos(sg);
  const s = Math.sin(sg);
  const y = norm({ x: p.x * c - axis.x * s, y: p.y * c - axis.y * s, z: p.z * c - axis.z * s });
  const x = norm({ x: axis.x * c + p.x * s, y: axis.y * c + p.y * s, z: axis.z * c + p.z * s });
  const z = cross(y, x);
  return { x, y, z: { x: z.x * side, y: z.y * side, z: z.z * side } };
}

/** The frame of a free hand: knuckles pointing `fingers`, back facing `back` (the right hand's; `side` -1 mirrors it). */
export function gestureFrame(fingers: V3, back: V3, side: number): HandFrame {
  const y = norm({ x: -fingers.x * side, y: -fingers.y, z: -fingers.z });
  const b0 = { x: back.x * side, y: back.y, z: back.z };
  const k = dot(b0, y);
  const z = norm({ x: b0.x - y.x * k, y: b0.y - y.y * k, z: b0.z - y.z * k });
  const x = cross(z, y);
  return { x: { x: x.x * side, y: x.y * side, z: x.z * side }, y, z };
}
