// A brick's fine cells kept sparse: only split cells hold their eight halves (a dense brick of them was 64 KB for ~50 cells)
import type { FineCells } from '../../types';
import { FINE_CELLS } from '../../types';

/** The whole cell (index in its brick) a fine cell (`fineIndex`) belongs to, and which of its eight halves it is. */
const coarseOf = (i: number): number => (((i >> 11) & 15) << 8) | (((i >> 6) & 15) << 4) | ((i >> 1) & 15);
const halfOf = (i: number): number => (i & 1) | ((i >> 4) & 2) | ((i >> 8) & 4);
/** Back again: the fine index of half `o` of whole cell `c`. */
const fineOf = (c: number, o: number): number => ((((c >> 8) * 2 + (o >> 2)) << 10) | ((((c >> 4) & 15) * 2 + ((o >> 1) & 1)) << 5) | ((c & 15) * 2 + (o & 1)));

/**
 * Fine cells by whole cell: each split cell has a slot of 16 bytes (eight shapes, then eight materials). A slot whose
 * halves are all empty is given back. Reads and writes match the old dense arrays exactly (empty reads 0).
 */
export class SparseFine implements FineCells {
  private readonly slots = new Map<number, number>();
  private data = new Uint8Array(16 * 8);
  private readonly free: number[] = [];
  private used = 0;

  copy(): SparseFine {
    const f = new SparseFine();
    for (const [c, s] of this.slots) f.slots.set(c, s);
    f.data = this.data.slice();
    f.free.push(...this.free);
    f.used = this.used;
    return f;
  }

  shapeAt(i: number): number {
    const s = this.slots.get(coarseOf(i));
    return s === undefined ? 0 : (this.data[s * 16 + halfOf(i)] ?? 0);
  }

  matAt(i: number): number {
    const s = this.slots.get(coarseOf(i));
    return s === undefined ? 0 : (this.data[s * 16 + 8 + halfOf(i)] ?? 0);
  }

  put(i: number, shape: number, mat: number): void {
    const c = coarseOf(i);
    let s = this.slots.get(c);
    if (s === undefined) {
      if (shape === 0 && mat === 0) return;
      s = this.free.pop() ?? this.used++;
      if ((s + 1) * 16 > this.data.length) {
        const grown = new Uint8Array(this.data.length * 2);
        grown.set(this.data);
        this.data = grown;
      }
      this.data.fill(0, s * 16, s * 16 + 16);
      this.slots.set(c, s);
    }
    const o = s * 16 + halfOf(i);
    this.data[o] = shape;
    this.data[o + 8] = mat;
    if (shape !== 0 || mat !== 0) return;
    for (let k = s * 16; k < s * 16 + 16; k++) if (this.data[k] !== 0) return;
    this.slots.delete(c);
    this.free.push(s);
  }

  each(f: (i: number, shape: number, mat: number) => void): void {
    for (const [c, s] of this.slots) for (let o = 0; o < 8; o++) f(fineOf(c, o), this.data[s * 16 + o] ?? 0, this.data[s * 16 + 8 + o] ?? 0);
  }

  /** Written out as the old dense arrays (saves and the network keep their format). */
  dense(shape: Uint8Array, mat: Uint8Array): void {
    shape.fill(0);
    mat.fill(0);
    this.each((i, s, m) => {
      shape[i] = s;
      mat[i] = m;
    });
  }

  static fromDense(shape: Uint8Array, mat: Uint8Array): SparseFine {
    const f = new SparseFine();
    for (let i = 0; i < FINE_CELLS; i++) if (shape[i] !== 0 || mat[i] !== 0) f.put(i, shape[i] ?? 0, mat[i] ?? 0);
    return f;
  }
}
