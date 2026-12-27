// Your first-person hand's coarse grid: a shot scaled down to it, and its painted cells written onto the view with dark edges
import type { Surface } from '../vfx/glow';
import type { ArmSpan } from './viewArm';
import type { HandShot } from './viewFist';
import type { HeldCover } from './heldCover';

export const ch = (c: number, s: number): number => (c >>> s) & 255;

/** `h` on a grid `g` times coarser. */
export function scaled(h: HandShot, g: number): HandShot {
  for (let i = 0; i < h.arms; i++) {
    const a = h.arm[i] as ArmSpan;
    const o = cells[i] ?? (cells[i] = { ...a });
    o.x0 = a.x0 / g;
    o.y0 = a.y0 / g;
    o.r0 = a.r0 / g;
    o.x1 = a.x1 / g;
    o.y1 = a.y1 / g;
    o.r1 = a.r1 / g;
    o.t0 = a.t0;
    o.t1 = a.t1;
    o.z0 = a.z0;
    o.z1 = a.z1;
  }
  return { ...h, x: h.x / g, y: h.y / g, s: h.s / g, fh: h.fh / g, arm: cells };
}
const cells: ArmSpan[] = [];

let rowZ = new Float32Array(64);
let row = new Uint32Array(0);

/**
 * Writes the box of cells (`bx`, `by`, `bw` x `bh`, each `g` px square) onto the view: a dark rim outside what was painted,
 * a darker line along the edge of each part that lies more than `gap` m in front of the one beside it. Over a held item's
 * `cover`, a pixel of the hand farther than the item there is left to the item.
 */
export function toView(vp: Surface, g: number, bx: number, by: number, bw: number, bh: number, col: Uint32Array, ids: Uint8Array, zb: Float32Array, gap: number, cover?: HeldCover): void {
  if (row.length < bw) {
    row = new Uint32Array(bw * 2);
    rowZ = new Float32Array(bw * 2);
  }
  const cv = cover?.on ? cover : null;
  const H = Math.ceil(vp.height / g);
  const px = vp.pixels;
  const VW = vp.width;
  const VH = vp.height;
  const over = (i: number, j: number, id: number): boolean => {
    const o = ids[j] as number;
    return o !== 0 && o !== id && (zb[j] as number) > (zb[i] as number) + gap;
  };
  // Each row of cells: its colours worked out once, painted into the first screen row, then copied down the rest.
  for (let y = 0; y < bh; y++) {
    const yy = by + y;
    if (yy < 0 || yy >= H) continue;
    let any = false;
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      const id = ids[i] as number;
      let c = 0;
      if (id === 0) {
        const l = x > 0 ? (ids[i - 1] as number) : 0;
        const r = x < bw - 1 ? (ids[i + 1] as number) : 0;
        const u = y > 0 ? (ids[i - bw] as number) : 0;
        const d = y < bh - 1 ? (ids[i + bw] as number) : 0;
        if (l || r || u || d) {
          const j = l ? i - 1 : r ? i + 1 : u ? i - bw : i + bw;
          const k = col[j] as number;
          rowZ[x] = zb[j] as number;
          c = (0xff000000 | (((ch(k, 16) * 0.28) | 0) << 16) | (((ch(k, 8) * 0.25) | 0) << 8) | ((ch(k, 0) * 0.25) | 0)) >>> 0;
        }
      } else {
        c = col[i] as number;
        rowZ[x] = zb[i] as number;
        if ((x > 0 && over(i, i - 1, id)) || (x < bw - 1 && over(i, i + 1, id)) || (y > 0 && over(i, i - bw, id)) || (y < bh - 1 && over(i, i + bw, id))) c = (0xff000000 | (((ch(c, 16) * 0.66) | 0) << 16) | (((ch(c, 8) * 0.64) | 0) << 8) | ((ch(c, 0) * 0.66) | 0)) >>> 0;
      }
      row[x] = c;
      if (c) any = true;
    }
    if (!any) continue;
    const sy = yy * g;
    const ey = Math.min(VH, sy + g);
    const top = sy * VW;
    const dg = cv?.grid;
    if (dg) {
      for (let x = 0; x < bw; x++) {
        const c = row[x] as number;
        if (!c) continue;
        const cz = rowZ[x] as number;
        const x0 = (bx + x) * g;
        const x1 = Math.min(VW, x0 + g);
        for (let yr = sy; yr < ey; yr++) {
          const gy = Math.floor(yr / dg.g) * dg.w;
          for (let xx = x0; xx < x1; xx++) if ((dg.z[gy + Math.floor(xx / dg.g)] as number) >= cz) px[yr * VW + xx] = c;
        }
      }
      continue;
    }
    if (cv && ey > cv.y0 && sy < cv.y0 + cv.h) {
      // Over the item: pixel by pixel, each against the item's depth there.
      for (let x = 0; x < bw; x++) {
        const c = row[x] as number;
        if (!c) continue;
        const cz = rowZ[x] as number;
        const x0 = (bx + x) * g;
        const x1 = Math.min(VW, x0 + g);
        // Judged once per cell, so the line where the item passes behind the hand runs along the cells, not in specks.
        const front = cv.z0 + cv.zy * ((sy + ey) / 2) + cv.zx * ((x0 + x1) / 2) < cz;
        for (let yr = sy; yr < ey; yr++) {
          const my = yr - cv.y0;
          const inY = my >= 0 && my < cv.h;
          let o = yr * VW + x0;
          for (let xx = x0; xx < x1; xx++, o++) {
            const mx = xx - cv.x0;
            if (front && inY && mx >= 0 && mx < cv.w && cv.mask[my * cv.w + mx]) continue;
            px[o] = c;
          }
        }
      }
      continue;
    }
    for (let x = 0; x < bw; x++) {
      const c = row[x] as number;
      if (!c) continue;
      const x0 = (bx + x) * g;
      const x1 = Math.min(VW, x0 + g);
      for (let o = top + x0; o < top + x1; o++) px[o] = c;
    }
    // The same row again below, run by run of painted cells (so whatever lies between shows through).
    for (let x = 0; x < bw; ) {
      if (!row[x]) {
        x++;
        continue;
      }
      let e = x;
      while (e < bw && row[e]) e++;
      const a = top + (bx + x) * g;
      const b = top + Math.min(VW, (bx + e) * g);
      for (let yr = sy + 1; yr < ey; yr++) px.copyWithin(a + (yr - sy) * VW, a, b);
      x = e;
    }
  }
}
