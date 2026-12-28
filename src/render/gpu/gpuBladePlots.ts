// Where standing grass is, for the card: each chunk's grass tiles packed once, plot by plot, and only again when they change; which plots are in view and how thick each is drawn
import type { Chunk, ReadonlyTiles } from '../../types';
import { CHUNK_SIZE as S } from '../../types';
import { BLADE_IDS, BLADE_KINDS, BLADES as B, bladeShare } from '../../content/tallGrass';
import { TILES } from '../../content/tiles';
import { boxSeen } from './gpuTerrainTiles';

/** Floats a tile: its place, when it began to grow, what it is (`DEEP`); its corner heights. */
export const STRIDE = 8;
/** How deep in a patch a corner is: in so many steps, being shared by four tiles. The four corners' and the kind make one number. */
export const DEEP = 5;
/** Tiles a plot is wide: the piece of land culled and thinned as one. */
const PLOT = 4;
const P = S / PLOT;
const PLOTS = P * P;
/** A plot's column (its row: `every(p >> 1)`) by its number: numbered so that every four, sixteen, … in a row make one bigger square. */
const every = (p: number): number => (p & 1) | ((p >> 1) & 2) | ((p >> 2) & 4);
const col = (p: number): number => every(p);
const line = (p: number): number => every(p >> 1);
const W = S + 2; // 34 x 34 bytes: whole words
const KIND = new Int8Array(256).fill(-1);
for (const t of Object.values(TILES)) if (t.blades !== undefined) KIND[t.code] = BLADE_IDS.indexOf(t.blades);
const TALL = BLADE_IDS.map((id) => BLADE_KINDS[id]?.tall[1] ?? 1);
/** A square nearer than this many of its own sides is drawn in four: more draws, but each closer to the blades it needs. */
const SPLIT = 0.7;
/** Grass that stood there before anyone looked is full grown. */
const LONG_AGO = -1e6;
/** How far a blade leans out of its plot, and stands over the ground (m). */
const LEANS = 0.8;
/** Chunks looked over in one frame beyond those round the eye (new land comes in far off). */
const A_FRAME = 3;

interface Field {
  chunk: Chunk;
  /** Versions of it and its neighbours when it was last looked over. */
  sig: number;
  /** Its tiles and ground boiled down to a number: other changes (wet, blood, snow) send nothing. */
  sum: number;
  kind: Int8Array;
  /** When each tile's grass began to come up (s). */
  born: Float32Array;
  count: number;
  /** Where each plot's tiles begin, and their lowest and highest ground. */
  starts: Uint16Array;
  lo: Float32Array;
  hi: Float32Array;
  buf: WebGLBuffer | null;
}

/** One draw: `count` tiles from tile `first` of a chunk's buffer, `blades` of each, `d` m off at the nearest. */
export interface Plot { buf: WebGLBuffer; first: number; count: number; blades: number; d: number }

const words = (a: Int32Array, h: number): number => { for (let i = 0; i < a.length; i++) h = (Math.imul(h, 31) + (a[i] as number)) | 0; return h; };

export class BladePlots {
  readonly seen: Plot[] = [];
  private readonly fields = new Map<string, Field>();
  private readonly near = new Int8Array(W * W);
  private readonly data = new Float32Array(S * S * STRIDE);

  constructor(private readonly gl: WebGL2RenderingContext) {}

  /** Looks over the chunks in reach that changed; `time` (s) lets cut grass come up by eye instead of jumping. */
  update(eye: { x: number; y: number }, tiles: ReadonlyTiles, time: number): void {
    const x0 = Math.floor((eye.x - B.range) / S);
    const y0 = Math.floor((eye.y - B.range) / S);
    const n = Math.floor((eye.x + B.range) / S) - x0 + 1;
    const m = Math.floor((eye.y + B.range) / S) - y0 + 1;
    const w = n + 2;
    const all: (Chunk | undefined)[] = [];
    for (let j = -1; j <= m; j++) for (let i = -1; i <= n; i++) all.push(tiles.peekChunk(x0 + i, y0 + j));
    for (const [k, f] of this.fields) {
      if (f.chunk.cx >= x0 && f.chunk.cx < x0 + n && f.chunk.cy >= y0 && f.chunk.cy < y0 + m && all[(f.chunk.cy - y0 + 1) * w + f.chunk.cx - x0 + 1]) continue;
      if (f.buf) this.gl.deleteBuffer(f.buf);
      this.fields.delete(k);
    }
    let left = A_FRAME;
    const ex = Math.floor(eye.x / S);
    const ey = Math.floor(eye.y / S);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        const at = (j + 1) * w + i + 1;
        const ch = all[at];
        if (!ch) continue;
        let sig = 0;
        for (const o of [at, at - 1, at + 1, at - w, at + w, at - w - 1, at - w + 1, at + w - 1, at + w + 1]) sig = (Math.imul(sig, 31) + (all[o]?.version ?? -1)) | 0;
        const had = this.fields.get(`${ch.cx},${ch.cy}`);
        if (had && had.chunk === ch && had.sig === sig) continue;
        if (Math.max(Math.abs(ch.cx - ex), Math.abs(ch.cy - ey)) > 1 && left-- <= 0) continue;
        this.look(ch, had, sig, time, (di, dj) => all[at + dj * w + di]);
      }
    }
  }

  private look(ch: Chunk, had: Field | undefined, sig: number, time: number, by: (i: number, j: number) => Chunk | undefined): void {
    const near = this.near;
    let any = false;
    for (let j = 0; j < W; j++) {
      const dj = j === 0 ? -1 : j === W - 1 ? 1 : 0;
      for (let i = 0; i < W; i++) {
        const di = i === 0 ? -1 : i === W - 1 ? 1 : 0;
        const c = di || dj ? by(di, dj) : ch;
        const k = c ? (KIND[c.kind[((j - 1 + S) % S) * S + ((i - 1 + S) % S)] ?? 0] ?? -1) : -1;
        near[j * W + i] = k;
        if (k >= 0 && !di && !dj) any = true;
      }
    }
    const f: Field = had ?? { chunk: ch, sig, sum: NaN, kind: new Int8Array(S * S).fill(-1), born: new Float32Array(S * S), count: 0, starts: new Uint16Array(PLOTS + 1), lo: new Float32Array(PLOTS), hi: new Float32Array(PLOTS), buf: null };
    const fresh = f.chunk !== ch || !had;
    f.chunk = ch;
    f.sig = sig;
    if (!had) this.fields.set(`${ch.cx},${ch.cy}`, f);
    const sum = any ? words(new Int32Array(ch.height.buffer, ch.height.byteOffset, ch.height.length), words(new Int32Array(near.buffer), 7)) : 0;
    if (sum === f.sum && !fresh) return;
    f.sum = sum;
    f.count = 0;
    if (!any) return void f.kind.fill(-1);
    const has = (i: number, j: number): number => ((near[j * W + i] ?? -1) >= 0 ? 1 : 0);
    const deep = (i: number, j: number): number => has(i - 1, j - 1) + has(i, j - 1) + has(i - 1, j) + has(i, j);
    const row = new Array<number>(STRIDE).fill(0);
    for (let p = 0; p < PLOTS; p++) {
      f.starts[p] = f.count;
      let lo = Infinity;
      let hi = -Infinity;
      for (let q = 0; q < PLOT * PLOT; q++) {
        const i = col(p) * PLOT + (q % PLOT);
        const j = line(p) * PLOT + Math.floor(q / PLOT);
        const t = j * S + i;
        const kind = near[(j + 1) * W + i + 1] ?? -1;
        const old = f.kind[t] ?? -1;
        if (fresh) f.born[t] = LONG_AGO;
        else if (old !== kind && kind >= 0) {
          // Grown into something taller it comes up from what it was; cut, it is short at once.
          const h = old < 0 ? 0 : (Math.min(1, (time - (f.born[t] ?? 0)) / B.rise) * (TALL[old] ?? 0)) / (TALL[kind] ?? 1);
          f.born[t] = time - Math.min(1, h) * B.rise;
        }
        f.kind[t] = kind;
        if (kind < 0) continue;
        row[0] = ch.cx * S + i;
        row[1] = ch.cy * S + j;
        row[2] = f.born[t] ?? 0;
        let what = kind;
        for (let c = 0; c < 4; c++) {
          const a = i + (c & 1);
          const b = j + (c >> 1);
          const z = ch.height[b * (S + 1) + a] ?? 0;
          if (z < lo) lo = z;
          if (z > hi) hi = z;
          row[4 + c] = z;
          what = what * DEEP + deep(a + 1, b + 1);
        }
        row[3] = what;
        this.data.set(row, f.count++ * STRIDE);
      }
      f.lo[p] = lo;
      f.hi[p] = hi;
    }
    f.starts[PLOTS] = f.count;
    const gl = this.gl;
    f.buf ??= gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, f.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, f.count * STRIDE), gl.STATIC_DRAW);
  }

  /** The grass in view (`sides`: viewSides) in as few draws as its thinning allows: whole chunks far off, single plots round the feet. */
  view(eye: { x: number; y: number; z: number }, sides: Float32Array): readonly Plot[] {
    this.seen.length = 0;
    for (const f of this.fields.values()) if (f.count > 0) this.square(f, 0, PLOTS, eye, sides);
    // Nearest first, so the card skips what they hide.
    return this.seen.sort((a, b) => a.d - b.d);
  }

  private square(f: Field, from: number, plots: number, eye: { x: number; y: number; z: number }, sides: Float32Array): void {
    const first = f.starts[from] ?? 0;
    const count = (f.starts[from + plots] ?? 0) - first;
    if (count === 0 || !f.buf) return;
    let lo = Infinity;
    let hi = -Infinity;
    for (let p = from; p < from + plots; p++) {
      lo = Math.min(lo, f.lo[p] ?? 0);
      hi = Math.max(hi, f.hi[p] ?? 0);
    }
    const side = Math.sqrt(plots) * PLOT;
    const x = f.chunk.cx * S + col(from) * PLOT;
    const y = f.chunk.cy * S + line(from) * PLOT;
    if (!boxSeen(sides, x - LEANS, y - LEANS, lo, x + side + LEANS, y + side + LEANS, hi + LEANS)) return;
    const d = Math.hypot(Math.max(0, x - eye.x, eye.x - x - side), Math.max(0, y - eye.y, eye.y - y - side), Math.max(0, lo - eye.z, eye.z - hi));
    if (d >= B.range) return;
    if (plots > 1 && d < side * SPLIT) {
      for (let k = 0; k < 4; k++) this.square(f, from + (k * plots) / 4, plots / 4, eye, sides);
      return;
    }
    this.seen.push({ buf: f.buf, first, count, blades: Math.min(B.count, Math.ceil(B.count * bladeShare(d))), d });
  }
}
