// Ways over the sea: from one spot of open water to another round every coast and island, kept to deep water, pure from the seed
import type { Vec2 } from '../../types';
import { landsBySeed } from './wayParts';

/** The sea is looked at in squares this wide (m); a hull is safe where the bottom is `DEEP` down, happier where it is `EASY`. */
const CELL = 64;
const DEEP = -2.6;
const EASY = -6;
/** Most squares one search opens (a coast that closes off the way is given up on). */
const MOST = 5000;
/** How far (squares) round a spot its nearest open water is looked for. */
const NEAR = 6;
/** A water this many squares across all told is a sea. */
const WIDE = 400;

interface Chart {
  /** Per square: 0 land or shoal, 1 deep enough, 2 deep. */
  cells: Map<number, number>;
  /** Per square looked at: is it part of a wide sea (no pool or cut-off bay)? */
  wide: Map<number, boolean>;
  lanes: Map<string, Vec2[] | null>;
}
const charts = new Map<number, Chart>();
const keyOf = (i: number, j: number): number => (i + 0x8000) * 0x10000 + (j + 0x8000);
const mid = (i: number): number => (i + 0.5) * CELL;

function chartOf(seed: number): Chart {
  let c = charts.get(seed);
  if (!c) {
    if (charts.size > 6) charts.clear();
    charts.set(seed, (c = { cells: new Map(), wide: new Map(), lanes: new Map() }));
  }
  if (c.cells.size > 200000) c.cells.clear();
  if (c.wide.size > 100000) c.wide.clear();
  if (c.lanes.size > 400) c.lanes.clear();
  return c;
}

const bottom = (seed: number, x: number, y: number): number => landsBySeed.get(seed)?.rawGround(x, y, 3) ?? 0;

function cell(seed: number, c: Chart, i: number, j: number): number {
  const k = keyOf(i, j);
  let v = c.cells.get(k);
  if (v === undefined) {
    // Its middle and four spots round it: no reef between two looks.
    let g = bottom(seed, mid(i), mid(j));
    if (g < DEEP) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) g = Math.max(g, bottom(seed, mid(i) + a * CELL * 0.3, mid(j) + b * CELL * 0.3));
    c.cells.set(k, (v = g < EASY ? 2 : g < DEEP ? 1 : 0));
  }
  return v;
}

/** Is this square of deep water part of a wide sea? */
function wide(seed: number, c: Chart, i: number, j: number): boolean {
  const first = keyOf(i, j);
  const hit = c.wide.get(first);
  if (hit !== undefined) return hit;
  const seen = new Set<number>([first]);
  const open: [number, number][] = [[i, j]];
  let sea = false;
  for (let n = 0; n < open.length && !sea; n++) {
    const [x, y] = open[n] as [number, number];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const k = keyOf(x + a, y + b);
      if (seen.has(k) || !cell(seed, c, x + a, y + b)) continue;
      seen.add(k);
      if (c.wide.get(k) || seen.size >= WIDE) sea = true;
      open.push([x + a, y + b]);
    }
  }
  for (const k of seen) c.wide.set(k, sea);
  return sea;
}

/** Is it deep water all the way straight from a to b? */
export function openWater(seed: number, a: Vec2, b: Vec2, deep = DEEP): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 20));
  for (let k = 1; k <= n; k++) if (bottom(seed, a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n) >= deep) return false;
  return true;
}

/** The nearest square of a wide sea to a spot (its middle), within `reach` m; null: none. */
export function openSeaBy(seed: number, p: Vec2, reach = NEAR * CELL): Vec2 | null {
  const c = chartOf(seed);
  const [pi, pj] = [Math.floor(p.x / CELL), Math.floor(p.y / CELL)];
  const most = Math.ceil(reach / CELL);
  let best: Vec2 | null = null;
  let bd = reach;
  for (let r = 0; r <= most && bd > (r - 1) * CELL; r++) {
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r || !cell(seed, c, pi + i, pj + j) || !wide(seed, c, pi + i, pj + j)) continue;
      const at = { x: mid(pi + i), y: mid(pj + j) };
      const d = Math.hypot(at.x - p.x, at.y - p.y);
      if (d < bd) [best, bd] = [at, d];
    }
  }
  return best;
}

/**
 * The way by sea from a to b, both off the coast: points between them (not a and b), straight wherever the water is open,
 * or null when no sea joins them. Kept once found: the same two shores are asked of again and again.
 */
export function seaLane(seed: number, a: Vec2, b: Vec2): Vec2[] | null {
  const c = chartOf(seed);
  const [s, g] = [openSeaBy(seed, a), openSeaBy(seed, b)];
  if (!s || !g) return null;
  const key = `${s.x},${s.y}>${g.x},${g.y}`;
  let way = c.lanes.get(key);
  if (way === undefined) c.lanes.set(key, (way = search(seed, c, s, g)));
  return way;
}

function search(seed: number, c: Chart, a: Vec2, b: Vec2): Vec2[] | null {
  if (openWater(seed, a, b)) return a.x === b.x && a.y === b.y ? [a] : [a, b];
  const at = (v: number): number => Math.floor(v / CELL);
  const [gi, gj] = [at(b.x), at(b.y)];
  const start = keyOf(at(a.x), at(a.y));
  const goal = keyOf(gi, gj);
  const cost = new Map<number, number>([[start, 0]]);
  const from = new Map<number, number>();
  const done = new Set<number>();
  // A heap of [guess, square].
  const heap: [number, number][] = [[0, start]];
  const push = (n: [number, number]): void => {
    let i = heap.push(n) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((heap[p] as [number, number])[0] <= n[0]) break;
      heap[i] = heap[p] as [number, number];
      i = p;
    }
    heap[i] = n;
  };
  const pop = (): number => {
    const top = heap[0] as [number, number];
    const last = heap.pop() as [number, number];
    if (heap.length) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && (heap[k + 1] as [number, number])[0] < (heap[k] as [number, number])[0]) k++;
        if ((heap[k] as [number, number])[0] >= last[0]) break;
        heap[i] = heap[k] as [number, number];
        i = k;
      }
      heap[i] = last;
    }
    return top[1];
  };
  while (heap.length && done.size < MOST) {
    const k = pop();
    if (k === goal) break;
    if (done.has(k)) continue;
    done.add(k);
    const i = Math.floor(k / 0x10000) - 0x8000;
    const j = (k % 0x10000) - 0x8000;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const v = cell(seed, c, i + di, j + dj);
      if (!v || (di && dj && (!cell(seed, c, i + di, j) || !cell(seed, c, i, j + dj)))) continue;
      const n = keyOf(i + di, j + dj);
      const w = (cost.get(k) ?? 0) + Math.hypot(di, dj) * (v === 2 ? 1 : 1.6);
      if (w >= (cost.get(n) ?? Infinity)) continue;
      cost.set(n, w);
      from.set(n, k);
      push([w + Math.hypot(gi - i - di, gj - j - dj), n]);
    }
  }
  if (!from.has(goal)) return null;
  const pts: Vec2[] = [];
  for (let k: number | undefined = goal; k !== undefined; k = from.get(k)) pts.push({ x: mid(Math.floor(k / 0x10000) - 0x8000), y: mid((k % 0x10000) - 0x8000) });
  pts.reverse();
  // Straight from point to point wherever the water between is open.
  const out: Vec2[] = [pts[0] as Vec2];
  for (let i = 0; i < pts.length - 1; ) {
    let k = Math.min(pts.length - 1, i + 16);
    while (k > i + 1 && !openWater(seed, pts[i] as Vec2, pts[k] as Vec2, DEEP - 0.8)) k--;
    out.push(pts[k] as Vec2);
    i = k;
  }
  return out;
}

const parted = new Map<string, boolean>();
/** Does wide sea lie across the straight way from a to b (nobody walks there)? */
export function overSea(seed: number, a: Vec2, b: Vec2): boolean {
  const near = (v: number): number => Math.round(v / 128);
  const key = `${seed}:${near(a.x)},${near(a.y)},${near(b.x)},${near(b.y)}`;
  let hit = parted.get(key);
  if (hit !== undefined) return hit;
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(d / 40));
  let run = 0;
  hit = false;
  for (let k = 1; k < n && !hit; k++) {
    run = bottom(seed, a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n) < -1.5 ? run + 1 : 0;
    hit = run >= 4;
  }
  if (parted.size > 4000) parted.clear();
  parted.set(key, hit);
  return hit;
}
