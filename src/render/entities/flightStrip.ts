// An item that flies point-first (an arrow) drawn along its own line: its picture read from foot to tip as a row of small squares
import type { ItemId } from '../../types';
import { CONTENT, itemDef } from '../../content';
import { ITEM_ART, itemRecipe, itemWorldSize, paintItem } from './itemArt';
import type { Sprite } from './sprites';

/** One item's line: its length (m) and, foot to tip, the squares along it (`at` 0..1 of the way). */
export interface Strip {
  length: number;
  dots: { at: number; sprite: Sprite }[];
}

const strips = new Map<ItemId, Strip | null>();

/**
 * The picture's long axis is its recipe's lean, as for a held card (render/entities/itemCard.ts). Each pixel step along
 * it becomes one square, coloured as the pixels across it on average and as wide as they reach, so the head, shaft and
 * fletching keep their own colours and widths whichever way the line turns in the world.
 */
export function flightStrip(id: ItemId): Strip | null {
  const hit = strips.get(id);
  if (hit !== undefined) return hit;
  const def = itemDef(CONTENT, id);
  let out: Strip | null = null;
  if (def) {
    const n = ITEM_ART;
    const px = paintItem(def, n, true);
    const t = ((itemRecipe(def).art.tilt ?? 0) * Math.PI) / 180;
    const ux = Math.sin(t);
    const uy = -Math.cos(t);
    const bins = new Map<number, { r: number; g: number; b: number; k: number }>();
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const c = px[y * n + x] ?? 0;
        if (!c) continue;
        const i = Math.round((x + 0.5) * ux + (y + 0.5) * uy);
        const bin = bins.get(i) ?? { r: 0, g: 0, b: 0, k: 0 };
        bin.r += c & 255;
        bin.g += (c >>> 8) & 255;
        bin.b += (c >>> 16) & 255;
        bin.k++;
        bins.set(i, bin);
      }
    }
    const keys = [...bins.keys()].sort((a, b) => a - b);
    const lo = keys[0];
    const hi = keys[keys.length - 1];
    if (lo !== undefined && hi !== undefined && hi > lo) {
      const m = itemWorldSize(def) / n;
      out = {
        length: (hi - lo + 1) * m,
        dots: keys.map((i) => {
          const b = bins.get(i) ?? { r: 0, g: 0, b: 0, k: 1 };
          const w = Math.max(1, b.k * 0.75) * m;
          const colour = (0xff000000 | (Math.round(b.b / b.k) << 16) | (Math.round(b.g / b.k) << 8) | Math.round(b.r / b.k)) >>> 0;
          return { at: (i - lo + 0.5) / (hi - lo + 1), sprite: { w: 1, h: 1, px: new Uint32Array([colour]), worldW: w, worldH: w } };
        }),
      };
    }
  }
  if (strips.size > 200) strips.clear();
  strips.set(id, out);
  return out;
}
