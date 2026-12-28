// Your hand and arm's cells shaded in a few flat tones, as a picture is: lone specks of another tone taken into their patch
import { ch } from './viewFistGrid';

/** Per cell: its colour before light, and its tone (index into the tones; GLOW lit by its own light). */
export const GLOW = 255;
/** Alpha of a painted cell that shines by itself. */
export const OWN = 254;
let base = new Uint32Array(0);
let tone = new Uint8Array(0);

/** The cell buffers for a box of `n` cells. */
export function toneCells(n: number): { base: Uint32Array; tone: Uint8Array } {
  if (base.length < n) {
    base = new Uint32Array(n * 2);
    tone = new Uint8Array(n * 2);
  }
  return { base, tone };
}

/** The tone nearest `bright`. */
export function nearestTone(tones: readonly number[], bright: number): number {
  let k = 0;
  for (let j = 1; j < tones.length; j++) if (Math.abs((tones[j] as number) - bright) < Math.abs((tones[k] as number) - bright)) k = j;
  return k;
}

/**
 * Colours every painted cell of the `bw` x `bh` box into `col`, unlit by the place (that comes when it is drawn; alpha `OWN` = its own light). A cell whose tone none of its
 * same-part neighbours share, while two or more of them share another, takes theirs.
 */
export function shadeCells(col: Uint32Array, ids: Uint8Array, bw: number, bh: number, tones: readonly number[]): void {
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      const id = ids[i] as number;
      if (!id) continue;
      let t = tone[i] as number;
      if (t !== GLOW) {
        let same = 0;
        let a = -1;
        let na = 0;
        let bt = -1;
        let nb = 0;
        const look = (j: number): void => {
          if (ids[j] !== id) return;
          const o = tone[j] as number;
          if (o === t) same++;
          else if (o === a || a < 0) {
            a = o;
            na++;
          } else if (o === bt || bt < 0) {
            bt = o;
            nb++;
          }
        };
        if (x > 0) look(i - 1);
        if (x < bw - 1) look(i + 1);
        if (y > 0) look(i - bw);
        if (y < bh - 1) look(i + bw);
        if (same === 0 && (na >= 2 || nb >= 2)) t = na >= nb ? a : bt;
      }
      const c = base[i] as number;
      const glow = t === GLOW;
      const k = glow ? 1.3 : (tones[t] ?? 1);
      // Shadows on skin and leather run warm, as light through them does.
      const warm = k < 0.75 ? 1 - (0.75 - k) * 0.25 : 1;
      col[i] = (((glow ? OWN : 255) << 24) | (Math.min(255, ch(c, 16) * k * (glow ? 1 : warm * warm)) << 16) | (Math.min(255, ch(c, 8) * k * (glow ? 1 : warm)) << 8) | Math.min(255, ch(c, 0) * k)) >>> 0;
    }
  }
}
