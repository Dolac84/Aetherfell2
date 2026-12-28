// A finished picture of your hand: its painted cells edged dark, and laid on the view turned and sized as a held item's picture is
import type { Surface } from '../vfx/glow';
import type { HeldCover } from './heldCover';
import { warpHit } from './spriteWarp';
import { OWN } from './viewFistTone';

export const ch = (c: number, s: number): number => (c >>> s) & 255;

/** `w` x `h` cells from (`x`, `y`), the point held at cell (0, 0): colours (0 = nothing there) and how much farther than that point each lies (m). */
export interface HandPic {
  x: number;
  y: number;
  w: number;
  h: number;
  px: Uint32Array;
  z: Float32Array;
}

const dark = (c: number, r: number, g: number, b: number): number => ((c & 0xff000000) | (((ch(c, 16) * b) | 0) << 16) | (((ch(c, 8) * g) | 0) << 8) | ((ch(c, 0) * r) | 0)) >>> 0;

/** The painted cells with a dark rim outside them, and a darker line along the edge of each part that lies more than `gap` m in front of the one beside it. */
export function rimmed(bx: number, by: number, bw: number, bh: number, col: Uint32Array, ids: Uint8Array, zb: Float32Array, gap: number, at: number): HandPic {
  const px = new Uint32Array(bw * bh);
  const z = new Float32Array(bw * bh);
  const beside = [-1, 1, -bw, bw] as const;
  // The box has an empty cell all round.
  for (let y = 1; y < bh - 1; y++) {
    for (let i = y * bw + 1; i < y * bw + bw - 1; i++) {
      const id = ids[i] as number;
      if (!id) continue;
      let over = false;
      for (const k of beside) {
        const j = i + k;
        const o = ids[j] as number;
        if (o === 0) {
          if (px[j]) continue;
          px[j] = dark(col[i] as number, 0.25, 0.25, 0.28);
          z[j] = (zb[i] as number) - at;
        } else if (o !== id && (zb[j] as number) > (zb[i] as number) + gap) over = true;
      }
      px[i] = over ? dark(col[i] as number, 0.66, 0.64, 0.66) : (col[i] as number);
      z[i] = (zb[i] as number) - at;
    }
  }
  return { x: bx, y: by, w: bw, h: bh, px, z };
}

/** How a hand's picture is laid on screen: the point held at (`x`, `y`) px, `cell` px a cell, turned `turn` rad clockwise, lit `r` `g` `b`; that point `z` m ahead, the thing held running off deeper by `zx`, `zy` m a cell. */
export interface HandLay {
  x: number;
  y: number;
  cell: number;
  turn: number;
  r: number;
  g: number;
  b: number;
  z: number;
  zx: number;
  zy: number;
}

/** Lays `p` on the view. Of a held item (`cover`) whatever lies nearer than the hand there keeps its pixels. */
export function layHand(vp: Surface, p: HandPic, l: HandLay, cover?: HeldCover): void {
  const c = Math.cos(l.turn) / l.cell;
  const s = Math.sin(l.turn) / l.cell;
  // The picture's corners on screen.
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const u of [p.x, p.x + p.w]) {
    for (const v of [p.y, p.y + p.h]) {
      const y = l.y + (u * s + v * c) * l.cell * l.cell;
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const W = vp.width;
  const grid = cover?.on ? cover.grid : null;
  const item = cover?.on && !grid ? cover.item : null;
  const lit = (q: number): number => (q >>> 24 === OWN ? (q | 0xff000000) >>> 0 : (0xff000000 | (Math.min(255, ch(q, 16) * l.b) << 16) | (Math.min(255, ch(q, 8) * l.g) << 8) | Math.min(255, ch(q, 0) * l.r)) >>> 0);
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(vp.height - 1, Math.ceil(y1)); y++) {
    const dy = y + 0.5 - l.y;
    // Along this row the picture's place is (u0 + x c, v0 - x s): the stretch of it inside the picture.
    const u0 = dy * s - (l.x - 0.5) * c - p.x;
    const v0 = dy * c + (l.x - 0.5) * s - p.y;
    let a = 0;
    let b = W;
    for (const [o, k, n] of [[u0, c, p.w], [v0, -s, p.h]] as const) {
      if (Math.abs(k) < 1e-9) {
        if (o < 0 || o >= n) b = -1;
        continue;
      }
      const m0 = -o / k;
      const m1 = (n - o) / k;
      a = Math.max(a, Math.min(m0, m1));
      b = Math.min(b, Math.max(m0, m1));
    }
    let x = Math.ceil(a);
    const row = y * W;
    while (x < b) {
      const u = u0 + x * c;
      const v = v0 - x * s;
      const cu = Math.floor(u);
      const cv = Math.floor(v);
      // On to where the row leaves this cell.
      const nu = c > 1e-9 ? (cu + 1 - u) / c : c < -1e-9 ? (cu - u) / c : W;
      const nv = s > 1e-9 ? (v - cv) / s : s < -1e-9 ? (v - cv - 1) / s : W;
      const e = Math.min(W, Math.max(x + 1, Math.ceil(x + Math.min(nu, nv))), Math.ceil(b));
      const i = cv * p.w + cu;
      const q = cu >= 0 && cv >= 0 && cu < p.w && cv < p.h ? (p.px[i] as number) : 0;
      if (q) {
        const k = lit(q);
        const z = p.z[i] as number;
        if (grid) {
          const gy = Math.floor(y / grid.g) * grid.w;
          for (let xx = x; xx < e; xx++) if ((grid.z[gy + Math.floor(xx / grid.g)] as number) >= l.z + z) vp.pixels[row + xx] = k;
        } else if (item && z > (cu + 0.5 + p.x) * l.zx + (cv + 0.5 + p.y) * l.zy) {
          for (let xx = x; xx < e; xx++) if (!warpHit(item.s, item.w, xx, y)) vp.pixels[row + xx] = k;
        } else vp.pixels.fill(k, row + x, row + e);
      }
      x = e;
    }
  }
}
