// One picture of your hand and forearm: the jointed hand's parts traced cell by cell, nearest first, on a lit forearm in your sleeve or arm gear
import type { ViewmodelDef } from '../../types';
import type { ArmLook, ArmSpan } from './viewArm';
import { AMB, ARM, BLOOD, armAt, bloodyAt, BAR, DIF, litAs, skinOf, worked } from './viewFistLook';
import { grain, spot, type Grown } from './grown';
import type { HandPart, V3 } from './handRig';
import { rimmed, type HandPic } from './viewFistGrid';
import { GLOW, nearestTone, shadeCells, toneCells } from './viewFistTone';

/**
 * One hand to paint, seen from far off so it lies as flat as a drawn thing: `s` cells per m, the point held at cell (0, 0) and `z` m
 * ahead; its jointed parts (m from there), `h` m per hand size, and the way the light comes from in the picture (right, down, toward you).
 */
export interface HandShot {
  z: number;
  s: number;
  parts: readonly HandPart[];
  n: number;
  h: number;
  /** A bar through the fist (a glider's brake), packed colour: the part with id BAR. */
  bar?: number;
  light: readonly [number, number, number];
  arm: readonly ArmSpan[];
  arms: number;
}

// Each part's screen box, then for each of its three axes the ray's coordinate along it: per px across, per px down, at the anchor, per m deeper.
const FLAT = 1.8;
const STRIDE = 17;
let coef = new Float64Array(0);
let act = new Int32Array(0);

let col = new Uint32Array(0);
let ids = new Uint8Array(0);
let zb = new Float32Array(0);


/** A material's light and dark on the hand: gentler than on a body, whose few flat tones it would break up. */
const tamed = (): number => 1 + (spot.tone - 1) * 0.6;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** Paints `h` and its arm in your own colours (`look`), in a few flat shades, edged dark round it and where a part lies in front of another. */
export function paintHand(h: HandShot, look: ArmLook, def: ViewmodelDef['hands']['arm']): HandPic | null {
  const { cuff, fade, tones } = def;
  const s = h.s;
  const [LX, LY, LZ] = h.light;
  const fh = s * h.z;
  if (coef.length < h.n * STRIDE) coef = new Float64Array(h.n * STRIDE * 2);
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let k = 0; k < h.n; k++) {
    const q = h.parts[k] as HandPart;
    const o = k * STRIDE;
    const cx = s * q.c.x;
    const cy = -s * q.c.y;
    const rr = s * Math.max(q.r[0], q.r[1], q.r[2]) * 1.05;
    coef[o] = cx - rr;
    coef[o + 1] = cy - rr;
    coef[o + 2] = cx + rr;
    coef[o + 3] = cy + rr;
    let A = 0;
    for (let j = 0; j < 3; j++) {
      const e = q.a[j] as V3;
      const r = q.r[j] as number;
      const b = o + 5 + j * 4;
      coef[b] = e.x / (r * s);
      coef[b + 1] = -e.y / (r * s);
      coef[b + 2] = -(q.c.x * e.x + q.c.y * e.y + q.c.z * e.z) / r;
      const d = e.z / r;
      coef[b + 3] = d;
      A += d * d;
    }
    coef[o + 4] = A;
    x0 = Math.min(x0, cx - rr);
    x1 = Math.max(x1, cx + rr);
    y0 = Math.min(y0, cy - rr);
    y1 = Math.max(y1, cy + rr);
  }
  const hx0 = x0;
  const hx1 = x1;
  const hy0 = y0;
  const hy1 = y1;
  for (let i = 0; i < h.arms; i++) {
    const a = h.arm[i] as ArmSpan;
    const r = Math.max(a.r0, a.r1);
    x0 = Math.min(x0, a.x0 - r, a.x1 - r);
    x1 = Math.max(x1, a.x0 + r, a.x1 + r);
    y0 = Math.min(y0, a.y0 - r, a.y1 - r);
    y1 = Math.max(y1, a.y0 + r, a.y1 + r);
  }
  const bx = Math.floor(x0) - 1;
  const by = Math.floor(y0) - 1;
  const bw = Math.ceil(x1) + 2 - bx;
  const bh = Math.ceil(y1) + 2 - by;
  if (!(bw > 0 && bh > 0)) return null;
  const n = bw * bh;
  if (col.length < n) {
    col = new Uint32Array(n * 2);
    ids = new Uint8Array(n * 2);
    zb = new Float32Array(n * 2);
  }
  ids.fill(0, 0, n);
  zb.fill(Infinity, 0, n);
  const cells = toneCells(n);
  const put = (i: number, c: number, bright: number, glow: boolean): void => {
    cells.base[i] = c;
    cells.tone[i] = glow ? GLOW : nearestTone(tones, bright);
  };
  // --- The arm: each stretch a lit, tapering round limb.
  for (let k = 0; k < h.arms; k++) {
    const a = h.arm[k] as ArmSpan;
    const dx = a.x1 - a.x0;
    const dy = a.y1 - a.y0;
    const L2 = Math.max(1e-6, dx * dx + dy * dy);
    const L = Math.sqrt(L2);
    const qx = -dy / L;
    const qy = dx / L;
    const r = Math.max(a.r0, a.r1);
    const ax0 = Math.max(bx, Math.floor(Math.min(a.x0, a.x1) - r));
    const ax1 = Math.min(bx + bw - 1, Math.ceil(Math.max(a.x0, a.x1) + r));
    const ay0 = Math.max(by, Math.floor(Math.min(a.y0, a.y1) - r));
    const ay1 = Math.min(by + bh - 1, Math.ceil(Math.max(a.y0, a.y1) + r));
    // Each row only near where the limb's line crosses it (a steep limb would else walk its whole box).
    const steep = Math.abs(dy) > Math.abs(dx) * 0.25;
    const half = steep ? (r * L) / Math.abs(dy) + 1 : 0;
    for (let y = ay0; y <= ay1; y++) {
      let rx0 = ax0;
      let rx1 = ax1;
      if (steep) {
        const tc = Math.max(0, Math.min(1, (y + 0.5 - a.y0) / dy));
        const cx = a.x0 + dx * tc;
        rx0 = Math.max(ax0, Math.floor(cx - half - r));
        rx1 = Math.min(ax1, Math.ceil(cx + half + r));
      }
      for (let x = rx0; x <= rx1; x++) {
        const px = x + 0.5 - a.x0;
        const py = y + 0.5 - a.y0;
        const raw = (px * dx + py * dy) / L2;
        const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
        const rr = a.r0 + (a.r1 - a.r0) * t;
        const c = (px * qx + py * qy) / Math.max(0.5, rr);
        if (c * c >= 1) continue;
        // Round at its ends.
        if (raw !== t) {
          const ex = px - dx * t;
          const ey = py - dy * t;
          if (ex * ex + ey * ey > rr * rr) continue;
        }
        const i = (y - by) * bw + (x - bx);
        const nz = Math.sqrt(1 - c * c);
        const zl = a.z0 + (a.z1 - a.z0) * t;
        const z = zl - (nz * rr * zl) / fh;
        if (z >= (zb[i] as number)) continue;
        const along = a.t0 + (a.t1 - a.t0) * t;
        // Thinned out past the wrist in an ordered dither, so the forearm melts away and never walls off the view.
        if (along > fade.from && (along - fade.from) / (fade.to - fade.from) > BAYER[(y & 3) * 4 + (x & 3)]!) continue;
        zb[i] = z;
        const lam = Math.max(0, qx * c * LX + qy * c * LY + nz * LZ);
        const m = armAt(look, along, c, cuff);
        const red = look.blood && bloodyAt(look.blood, along, c);
        const far = along * def.fore;
        const wide = rr / s;
        grain(skinOf(0, m.tex, [def.elbow, def.fore, def.elbow], s), c * wide, far, nz * wide, c, 0, nz);
        put(i, red ? BLOOD : worked(m.c, m.tex), litAs(m.tex, lam) * (0.82 + 0.18 * nz) * tamed(), m.tex === 'glow');
        ids[i] = ARM;
      }
    }
  }
  // --- The hand: each cell's ray traced through every part whose box it is in; the nearest hit is lit by its own curve.
  // Gloved: what is worn on the arms dresses the whole hand, else the plain glove.
  const glove = look.piece ? look.piece.colour('shell') : look.glove;
  const gloveTex = look.piece ? look.piece.surface : look.gloveTex;
  const skins: Grown[] = [];
  for (let k = 0; k < h.n; k++) skins.push(skinOf(k + 1, gloveTex, (h.parts[k] as HandPart).r, s));
  const cx0 = Math.max(bx, Math.floor(hx0));
  const cx1 = Math.min(bx + bw - 1, Math.ceil(hx1));
  const cy0 = Math.max(by, Math.floor(hy0));
  const cy1 = Math.min(by + bh - 1, Math.ceil(hy1));
  if (act.length < h.n) act = new Int32Array(h.n * 2);
  for (let y = cy0; y <= cy1; y++) {
    const v = y + 0.5;
    const fy = y + 0.5;
    // The parts this row of cells crosses.
    let na = 0;
    let rx0 = Infinity;
    let rx1 = -Infinity;
    for (let k = 0; k < h.n; k++) {
      const o = k * STRIDE;
      if (fy < (coef[o + 1] as number) || fy > (coef[o + 3] as number)) continue;
      act[na++] = o;
      rx0 = Math.min(rx0, coef[o] as number);
      rx1 = Math.max(rx1, coef[o + 2] as number);
    }
    const ex0 = Math.max(cx0, Math.floor(rx0));
    const ex1 = Math.min(cx1, Math.ceil(rx1));
    for (let x = ex0; x <= ex1; x++) {
      const u = x + 0.5;
      const fx = x + 0.5;
      let best = -1;
      let bt = Infinity;
      for (let a = 0; a < na; a++) {
        const o = act[a] as number;
        if (fx < (coef[o] as number) || fx > (coef[o + 2] as number)) continue;
        const w0 = (coef[o + 5] as number) * u + (coef[o + 6] as number) * v + (coef[o + 7] as number);
        const w1 = (coef[o + 9] as number) * u + (coef[o + 10] as number) * v + (coef[o + 11] as number);
        const w2 = (coef[o + 13] as number) * u + (coef[o + 14] as number) * v + (coef[o + 15] as number);
        const d0 = coef[o + 8] as number;
        const d1 = coef[o + 12] as number;
        const d2 = coef[o + 16] as number;
        const A = coef[o + 4] as number;
        const B = 2 * (w0 * d0 + w1 * d1 + w2 * d2);
        const C = w0 * w0 + w1 * w1 + w2 * w2 - 1;
        const disc = B * B - 4 * A * C;
        if (disc < 0) continue;
        const t = (-B - Math.sqrt(disc)) / (2 * A);
        if (t < bt) {
          bt = t;
          best = o / STRIDE;
        }
      }
      if (best < 0) continue;
      const i = (y - by) * bw + (x - bx);
      const z = h.z + bt;
      if (z >= (zb[i] as number)) continue;
      zb[i] = z;
      const q = h.parts[best] as HandPart;
      const o = best * STRIDE;
      // Where on the part (its own units), and the surface's way there.
      const l0 = (coef[o + 5] as number) * u + (coef[o + 6] as number) * v + (coef[o + 7] as number) + bt * (coef[o + 8] as number);
      const l1 = (coef[o + 9] as number) * u + (coef[o + 10] as number) * v + (coef[o + 11] as number) + bt * (coef[o + 12] as number);
      const l2 = (coef[o + 13] as number) * u + (coef[o + 14] as number) * v + (coef[o + 15] as number) + bt * (coef[o + 16] as number);
      const [e0, e1, e2] = q.a;
      const k0 = l0 / q.r[0];
      const k1 = l1 / q.r[1];
      const k2 = l2 / q.r[2];
      // Leaned toward the part's back, so each part shades as a few broad planes, as drawn, not a speckle of small curves.
      let nx = e0.x * k0 + e1.x * k1 + e2.x * k2 + e2.x * FLAT;
      let ny = e0.y * k0 + e1.y * k1 + e2.y * k2 + e2.y * FLAT;
      let nz = e0.z * k0 + e1.z * k1 + e2.z * k2 + e2.z * FLAT;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const lam = Math.max(0, nx * LX - ny * LY - nz * LZ);
      // Turned toward you it is lit full; edge-on it dims, so each round part reads as round.
      const face = Math.max(0, -nz);
      const shade = 0.8 + 0.2 * face;
      if (q.id === BAR) {
        put(i, h.bar ?? 0xff303030, (AMB + DIF * lam) * shade, false);
      } else {
        grain(skins[best] as Grown, l0 * q.r[0], l1 * q.r[1], l2 * q.r[2], k0, k1, k2);
        put(i, look.blood && bloodyAt(look.blood, l0 * 0.12, l1 * 0.4) ? BLOOD : worked(glove, gloveTex), litAs(gloveTex, lam) * shade * tamed(), false);
      }
      ids[i] = q.id;
    }
  }
  shadeCells(col, ids, bw, bh, tones);
  return rimmed(bx, by, bw, bh, col, ids, zb, h.h * 0.35, h.z);
}
