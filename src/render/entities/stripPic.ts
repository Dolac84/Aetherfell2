// A long item's own picture (a bow's stave, an arrow) read upright into rows from foot to tip, so it can be laid along a bent or foreshortened line in first person
import type { ItemId } from '../../types';
import { CONTENT, itemDef } from '../../content';
import { itemWorldSize, paintItem } from './itemArt';

/** One slice across the item: `v` m up from the picture's middle, its middle `x` m ahead (the way the item faces), `half` m wide each side, and its colours across, back to front. */
export interface StripRow {
  v: number;
  x: number;
  half: number;
  px: number[];
}

export interface StripPic {
  /** m per row. */
  step: number;
  rows: StripRow[];
  /** The string: how far behind the middle it runs (m), its ends (m from the middle) and colour; null = none. */
  string: { x: number; from: number; to: number; colour: number } | null;
}

/** Pixels up a picture read into rows. */
const TALL = 120;
const pics = new Map<ItemId, StripPic | null>();

export function stripPic(id: ItemId): StripPic | null {
  const hit = pics.get(id);
  if (hit !== undefined) return hit;
  const def = itemDef(CONTENT, id);
  let out: StripPic | null = null;
  if (def) {
    const n = TALL;
    const m = itemWorldSize(def) / n;
    const pic = paintItem(def, n, true, ['unstrung']);
    const all = paintItem(def, n, true, []);
    const at = (p: Uint32Array, x: number, y: number): number => p[y * n + x] ?? 0;
    const rows: StripRow[] = [];
    let sx = 0;
    let sn = 0;
    let lo = Infinity;
    let hi = -Infinity;
    let colour = 0;
    for (let y = n - 1; y >= 0; y--) {
      const v = (n / 2 - y - 0.5) * m;
      let a = -1;
      let b = -1;
      for (let x = 0; x < n; x++) {
        if (at(pic, x, y)) {
          if (a < 0) a = x;
          b = x;
        } else if (at(all, x, y)) {
          sx += x + 0.5;
          sn++;
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
          colour = at(all, x, y);
        }
      }
      if (a < 0) continue;
      const px: number[] = [];
      let last = at(pic, a, y);
      for (let x = a; x <= b; x++) px.push((last = at(pic, x, y) || last));
      rows.push({ v, x: ((a + b + 1) / 2 - n / 2) * m, half: ((b - a + 1) / 2) * m, px });
    }
    // Whole pixels step sideways up a slanting limb: its line is eased over the rows beside each.
    const xs = rows.map((_, i) => {
      const near = rows.slice(Math.max(0, i - 4), i + 5);
      return near.reduce((s, r) => s + r.x, 0) / near.length;
    });
    // Its thickness likewise (the middling one of those near), so the joins of its lengths don't show as knots.
    const hs = def.flies ? null : rows.map((_, i) => {
      const near = rows.slice(Math.max(0, i - 7), i + 8).map((r) => r.half).sort((a, b) => a - b);
      return near[near.length >> 2] ?? 0;
    });
    rows.forEach((r, i) => {
      r.x = xs[i] ?? r.x;
      if (hs) r.half = ((hs[i - 1] ?? hs[i] ?? 0) + (hs[i] ?? 0) + (hs[i + 1] ?? hs[i] ?? 0)) / 3;
    });
    const mid = rows[rows.length >> 1];
    if (rows.length > 4 && mid) {
      // Measured from the middle of the thing itself.
      const v0 = ((rows[0]?.v ?? 0) + (rows[rows.length - 1]?.v ?? 0)) / 2;
      const x0 = mid.x;
      for (const r of rows) {
        r.v -= v0;
        r.x -= x0;
      }
      out = { step: m, rows, string: sn ? { x: (sx / sn - n / 2) * m - x0, from: lo - v0, to: hi - v0, colour } : null };
    }
  }
  if (pics.size > 60) pics.clear();
  pics.set(id, out);
  return out;
}
