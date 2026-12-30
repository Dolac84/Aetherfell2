// A square grid of map cells round the eye, stored wrapped and filled nearest first within a time budget (moisture, water).
/**
 * Each slot holds cell (ix, iy) at slot (ix mod n, iy mod n), so a texture with repeat wrapping reads it straight from
 * world spots, and moving the eye only fills the cells that came into reach. Values are 0..1, kept as bytes.
 */
/** Cells sent to a worker core at once. */
const BATCH = 512;
const LOST_MS = 5000;

export class WrapGrid {
  readonly data: Uint8Array;
  private readonly kx: Int32Array;
  private readonly ky: Int32Array;
  /** Offsets from the centre, nearest first. */
  private readonly order: Int16Array;
  /** Bumps when any slot changed (the drawer re-uploads). */
  version = 0;
  /** Centre cell of the current pass, and how far down `order` it is known to be filled: a pass resumes there, never rescans. */
  private atX = NaN;
  private atY = NaN;
  private next = 0;
  /** Set: cells are worked out elsewhere (a worker core), a batch at a time, instead of by `fn` here. */
  filler: ((cells: Int32Array, done: (v: Uint8Array) => void) => void) | null = null;
  /** The batch out now and when it went (a batch whose answer never came is given up after a while). */
  private asked: Int32Array | null = null;
  private askedAt = 0;

  constructor(readonly n: number, readonly cell: number, private readonly fn: (ix: number, iy: number) => number) {
    this.data = new Uint8Array(n * n);
    this.kx = new Int32Array(n * n).fill(-0x7fffffff);
    this.ky = new Int32Array(n * n);
    const offs: [number, number][] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) offs.push([i - n / 2, j - n / 2]);
    offs.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]));
    this.order = Int16Array.from(offs.flat());
  }

  /** Fills missing cells round (x, y), nearest first, until `ms` milliseconds are spent. */
  update(x: number, y: number, ms: number): void {
    const n = this.n;
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    if (cx !== this.atX || cy !== this.atY) (this.atX = cx), (this.atY = cy), (this.next = 0);
    if (this.filler) {
      this.ask(cx, cy);
      return;
    }
    const end = performance.now() + ms;
    let changed = false;
    let filled = 0;
    let o = this.next;
    for (; o < this.order.length; o += 2) {
      const ix = cx + (this.order[o] ?? 0);
      const iy = cy + (this.order[o + 1] ?? 0);
      const s = (((iy % n) + n) % n) * n + (((ix % n) + n) % n);
      if (this.kx[s] === ix && this.ky[s] === iy) continue;
      this.kx[s] = ix;
      this.ky[s] = iy;
      this.data[s] = Math.round(Math.max(0, Math.min(1, this.fn(ix, iy))) * 255);
      changed = true;
      // A cell can cost a lot (rivers, lakes, the world's seed), so the clock is read every few cells actually filled.
      if ((++filled & 3) === 0 && performance.now() > end) {
        o += 2;
        break;
      }
    }
    this.next = o;
    if (changed) this.version++;
  }

  /** Claims the next batch of missing cells and sends it off; each answer lands only where its slot still wants that cell. */
  private ask(cx: number, cy: number): void {
    if (!this.filler) return;
    const n = this.n;
    if (this.asked) {
      if (performance.now() - this.askedAt < LOST_MS) return;
      const lost = this.asked;
      for (let i = 0; i < lost.length; i += 2) {
        const s = ((((lost[i + 1] ?? 0) % n) + n) % n) * n + ((((lost[i] ?? 0) % n) + n) % n);
        if (this.kx[s] === lost[i] && this.ky[s] === lost[i + 1]) this.kx[s] = -0x7fffffff;
      }
      this.asked = null;
      this.next = 0;
    }
    const cells: number[] = [];
    let o = this.next;
    for (; o < this.order.length && cells.length < BATCH * 2; o += 2) {
      const ix = cx + (this.order[o] ?? 0);
      const iy = cy + (this.order[o + 1] ?? 0);
      const s = (((iy % n) + n) % n) * n + (((ix % n) + n) % n);
      if (this.kx[s] === ix && this.ky[s] === iy) continue;
      this.kx[s] = ix;
      this.ky[s] = iy;
      cells.push(ix, iy);
    }
    this.next = o;
    if (!cells.length) return;
    const ask = Int32Array.from(cells);
    this.asked = ask;
    this.askedAt = performance.now();
    this.filler(ask, (v) => {
      if (this.asked === ask) this.asked = null;
      for (let i = 0; i < v.length; i++) {
        const ix = ask[2 * i] ?? 0;
        const iy = ask[2 * i + 1] ?? 0;
        const s = (((iy % n) + n) % n) * n + (((ix % n) + n) % n);
        if (this.kx[s] === ix && this.ky[s] === iy) this.data[s] = v[i] ?? 0;
      }
      this.version++;
    });
  }
}
