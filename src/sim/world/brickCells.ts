// A brick's whole cells kept by 4×4×4 block: only blocks holding something take room (a brick is ~6% filled, so 8 KB fell to ~2 KB)
import type { CoarseCells } from '../../types';
import { BRICK_CELLS } from '../../types';

/** Which of the brick's 64 blocks a cell (`cellIndex`: z<<8 | y<<4 | x) is in, and its place inside that block. */
const blockOf = (i: number): number => ((i >> 10) << 4) | (((i >> 6) & 3) << 2) | ((i >> 2) & 3);
const innerOf = (i: number): number => (((i >> 8) & 3) << 4) | (((i >> 4) & 3) << 2) | (i & 3);
/** Back again: the cell index of place `o` in block `k`. */
const cellOf = (k: number, o: number): number => ((((k >> 4) << 2) | (o >> 4)) << 8) | (((((k >> 2) & 3) << 2) | ((o >> 2) & 3)) << 4) | (((k & 3) << 2) | (o & 3));
const NONE = 255;
/** Bytes a block's slot takes: 64 shapes, then 64 materials. */
const SLOT = 128;

/**
 * Whole cells by block: a block with a filled cell has a slot; one emptied out is given back. Reads and writes match
 * the old dense arrays exactly (empty reads 0, a cleared cell's material is 0).
 */
export class BrickCells implements CoarseCells {
  private readonly at = new Uint8Array(64).fill(NONE);
  private data: Uint8Array;
  private readonly free: number[] = [];
  private used = 0;

  constructor(slots = 1) {
    this.data = new Uint8Array(SLOT * slots);
  }

  copy(): BrickCells {
    const c = new BrickCells(0);
    c.at.set(this.at);
    c.data = this.data.slice();
    c.free.push(...this.free);
    c.used = this.used;
    return c;
  }

  shapeAt(i: number): number {
    const s = this.at[blockOf(i)]!;
    return s === NONE ? 0 : this.data[s * SLOT + innerOf(i)]!;
  }

  matAt(i: number): number {
    const s = this.at[blockOf(i)]!;
    return s === NONE ? 0 : this.data[s * SLOT + 64 + innerOf(i)]!;
  }

  put(i: number, shape: number, mat: number): void {
    const k = blockOf(i);
    let s = this.at[k]!;
    if (s === NONE) {
      if (shape === 0) return;
      s = this.free.pop() ?? this.used++;
      if ((s + 1) * SLOT > this.data.length) {
        const grown = new Uint8Array(Math.min(64, Math.max(s + 1, (this.data.length / SLOT) * 2)) * SLOT);
        grown.set(this.data);
        this.data = grown;
      }
      this.data.fill(0, s * SLOT, s * SLOT + SLOT);
      this.at[k] = s;
    }
    const o = s * SLOT + innerOf(i);
    this.data[o] = shape;
    this.data[o + 64] = shape === 0 ? 0 : mat;
    if (shape !== 0) return;
    for (let q = s * SLOT; q < s * SLOT + 64; q++) if (this.data[q] !== 0) return;
    this.at[k] = NONE;
    this.free.push(s);
  }

  each(f: (i: number, shape: number, mat: number) => void): void {
    for (let k = 0; k < 64; k++) {
      const s = this.at[k]!;
      if (s === NONE) continue;
      for (let o = 0; o < 64; o++) {
        const v = this.data[s * SLOT + o]!;
        if (v !== 0) f(cellOf(k, o), v, this.data[s * SLOT + 64 + o]!);
      }
    }
  }

  dense(shape: Uint8Array, mat: Uint8Array): void {
    shape.fill(0);
    mat.fill(0);
    this.each((i, s, m) => {
      shape[i] = s;
      mat[i] = m;
    });
  }

  /** From the old dense arrays (a received or loaded brick), with room for exactly its blocks. */
  static fromDense(shape: Uint8Array, mat: Uint8Array): BrickCells {
    const blocks = new Set<number>();
    for (let i = 0; i < BRICK_CELLS; i++) if (shape[i] !== 0) blocks.add(blockOf(i));
    const c = new BrickCells(Math.max(1, blocks.size));
    for (let i = 0; i < BRICK_CELLS; i++) if (shape[i] !== 0) c.put(i, shape[i]!, mat[i]!);
    return c;
  }
}
