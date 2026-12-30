// Top of every column of the 3D layer, kept in 16x16 tiles found by a small-integer key (big-number Map keys are slow).

const SIDE = 16;
/** Tiles 524 km apart share a key; they are chained, so each still has its own. */
const keyOf = (tx: number, ty: number): number => (tx & 0x7fff) * 0x8000 + (ty & 0x7fff);

interface Tile {
  readonly tx: number;
  readonly ty: number;
  /** Cell height of each column's top; NaN where the column has nothing. */
  readonly top: Float32Array;
  next: Tile | undefined;
}

export class ColumnTops {
  private readonly tiles = new Map<number, Tile>();
  // Neighbouring look-ups mostly land in one tile.
  private last: Tile | undefined;

  private tile(tx: number, ty: number, make: boolean): Tile | undefined {
    const l = this.last;
    if (l && l.tx === tx && l.ty === ty) return l;
    const k = keyOf(tx, ty);
    const first = this.tiles.get(k);
    let t = first;
    while (t && (t.tx !== tx || t.ty !== ty)) t = t.next;
    if (!t && make) {
      t = { tx, ty, top: new Float32Array(SIDE * SIDE).fill(NaN), next: first };
      this.tiles.set(k, t);
    }
    if (t) this.last = t;
    return t;
  }

  /** The top of whole-metre column (x, y), or undefined if it has nothing. */
  get(x: number, y: number): number | undefined {
    const t = this.tile(x >> 4, y >> 4, false);
    if (!t) return undefined;
    const v = t.top[((y & 15) << 4) | (x & 15)] ?? NaN;
    return v === v ? v : undefined;
  }

  set(x: number, y: number, v: number): void {
    const t = this.tile(x >> 4, y >> 4, true);
    if (t) t.top[((y & 15) << 4) | (x & 15)] = v;
  }

  delete(x: number, y: number): void {
    const t = this.tile(x >> 4, y >> 4, false);
    if (t) t.top[((y & 15) << 4) | (x & 15)] = NaN;
  }

  clear(): void {
    this.tiles.clear();
    this.last = undefined;
  }
}
