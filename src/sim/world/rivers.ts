// River courses from the seed as pieces: curves through the network's nodes (riverNet.ts), surfaces eased smooth, widths joined, pools.
import { hash2, fbm } from './noise';
import { BUCKET, LONG, MARGIN, R, dist, fine, key, readyAt, readyCell, riversOf, type InLake, type LandShape, type Node, type RiverPiece, type SeedRivers } from './riverNet';

export type { InLake, LandShape, RiverPiece } from './riverNet';

/** The surface drawn at a node: the mean of the surface over the `ease` m below it, so every drop becomes an even slope leading down to it (no stairs), never over the node's own surface and never rising downstream. */
function drawnAt(land: LandShape, sr: SeedRivers, inLake: InLake, n: Node): number {
  if (n.drawn !== undefined) return n.drawn;
  const W = R().ease;
  let sum = 0;
  let d = 0;
  let k = n;
  while (d < W) {
    const m = k.down;
    if (m) readyAt(land, sr, inLake, m);
    if (!m || m.area <= 0) break;
    const len = Math.min(dist(k, m), W - d);
    const lm = k.level + (m.level - k.level) * (len / dist(k, m));
    sum += ((k.level + lm) / 2) * len;
    d += len;
    k = m;
  }
  n.drawn = (sum + k.level * (W - d)) / W;
  return n.drawn;
}

function halfOf(land: LandShape, n: Node): number {
  const D = R();
  const wob = 0.75 + 0.5 * fbm(land.seed + D.salt + 3, n.x / D.wobble, n.y / D.wobble, 2);
  return Math.max(D.width[0] / 2, Math.min(D.width[1] / 2, Math.sqrt(n.area) * wob));
}

function bankOf(land: LandShape, n: Node, level: number): number {
  const D = R();
  return Math.min(D.bank * 4, D.bank + Math.max(0, fine(land, n.x, n.y) - level - D.below - D.lip) * D.gorge);
}

/** The node most of a node's water came from (ties by place, so the same on every machine). */
function mainFrom(n: Node): Node | null {
  let best: Node | null = null, most = -1;
  for (const [p, a] of n.from ?? []) if (a > most || (a === most && best && key(p.i, p.j) < key(best.i, best.j))) (best = p), (most = a);
  return best;
}

/** A node's pieces: a curve to each node its water goes to (through the main inflow and on), its pool, or an end pool. */
function piecesOf(land: LandShape, sr: SeedRivers, inLake: InLake, n: Node): RiverPiece[] {
  if (n.pieces) return n.pieces;
  readyAt(land, sr, inLake, n);
  const D = R();
  const out: RiverPiece[] = [];
  const ln = drawnAt(land, sr, inLake, n), hn = halfOf(land, n), kn = bankOf(land, n, ln);
  const next: Node[] = [];
  for (const m of [n.down, n.forked ? n.fork : null]) {
    if (!m) continue;
    readyAt(land, sr, inLake, m);
    if (m.area > 0) next.push(m);
  }
  const p0 = mainFrom(n);
  for (const m of next) {
    const lm = Math.min(ln, drawnAt(land, sr, inLake, m)), hm = halfOf(land, m), km = bankOf(land, m, lm);
    const len = dist(n, m);
    const mm = m.down && m.down.area > 0 ? m.down : null;
    // Catmull-Rom through the node before, this one, the next and the one after (ends mirrored); long spills run straight.
    const ax = p0 ? p0.x : 2 * n.x - m.x, ay = p0 ? p0.y : 2 * n.y - m.y;
    const dx = mm ? mm.x : 2 * m.x - n.x, dy = mm ? mm.y : 2 * m.y - n.y;
    const at = (t: number): [number, number] => {
      if (len > LONG) return [n.x + (m.x - n.x) * t, n.y + (m.y - n.y) * t];
      const t2 = t * t, t3 = t2 * t;
      const f = (p0: number, p1: number, p2: number, p3: number): number => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
      return [f(ax, n.x, m.x, dx), f(ay, n.y, m.y, dy)];
    };
    const steps = len > LONG ? 1 : Math.max(1, Math.ceil(len / 8));
    let [px, py] = at(0);
    for (let s = 1; s <= steps; s++) {
      const t0 = (s - 1) / steps, t1 = s / steps;
      const [qx, qy] = at(t1);
      out.push({ ax: px, ay: py, bx: qx, by: qy, la: ln + (lm - ln) * t0, lb: ln + (lm - ln) * t1, ha: hn + (hm - hn) * t0, hb: hn + (hm - hn) * t1, ka: kn + (km - kn) * t0, kb: kn + (km - kn) * t1, pool: false, p: 0 });
      (px = qx), (py = qy);
    }
  }
  const phase = hash2(land.seed + D.salt + 9, n.i, n.j) * 6.28;
  // A hollow it fills on the way, or (no way on, not the sea or a lake) the pool it ends in.
  let r = n.pool ?? 0;
  if (next.length === 0 && n.g >= 0 && !n.lake) r = Math.max(D.pool[0], Math.min(D.pool[1], hn * 5));
  if (r > 0) out.push({ ax: n.x, ay: n.y, bx: n.x, by: n.y, la: ln, lb: ln, ha: r, hb: r, ka: D.bank, kb: D.bank, pool: true, p: phase });
  n.pieces = out;
  return out;
}

/** The pieces touching one bucket, made once every course that may reach it is traced. */
function bucketOf(land: LandShape, sr: SeedRivers, inLake: InLake, bi: number, bj: number): RiverPiece[] {
  const k = key(bi, bj);
  const had = sr.buckets.get(k);
  if (had) return had;
  const D = R();
  const x0 = bi * BUCKET, y0 = bj * BUCKET, x1 = x0 + BUCKET, y1 = y0 + BUCKET;
  for (let cj = Math.floor((y0 - MARGIN) / D.cell); cj <= Math.floor((y1 + MARGIN) / D.cell); cj++) {
    for (let ci = Math.floor((x0 - MARGIN) / D.cell); ci <= Math.floor((x1 + MARGIN) / D.cell); ci++) readyCell(land, sr, inLake, ci, cj);
  }
  const list: RiverPiece[] = [];
  const take = (n: Node): void => {
    for (const p of piecesOf(land, sr, inLake, n)) {
      const m = Math.max(p.ha, p.hb) * (p.pool ? 1.6 : 1) + Math.max(p.ka, p.kb) + 4;
      if (Math.max(p.ax, p.bx) + m >= x0 && Math.min(p.ax, p.bx) - m <= x1 && Math.max(p.ay, p.by) + m >= y0 && Math.min(p.ay, p.by) - m <= y1) list.push(p);
    }
  };
  const G = D.step;
  const i0 = Math.floor((x0 - MARGIN) / G), i1 = Math.floor((x1 + MARGIN) / G);
  const j0 = Math.floor((y0 - MARGIN) / G), j1 = Math.floor((y1 + MARGIN) / G);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const n = sr.nodes.get(key(i, j));
      if (n && n.area > 0) take(n);
    }
  }
  // Long spills from further off, only those whose line passes near (each node's own pieces read only its own ground).
  const near = (n: Node, m: Node | null | undefined): boolean => !!m && Math.max(n.x, m.x) + MARGIN >= x0 && Math.min(n.x, m.x) - MARGIN <= x1 && Math.max(n.y, m.y) + MARGIN >= y0 && Math.min(n.y, m.y) - MARGIN <= y1;
  for (const n of sr.long) if ((n.i < i0 || n.i > i1 || n.j < j0 || n.j > j1) && (near(n, n.down) || near(n, n.fork))) take(n);
  sr.buckets.set(k, list);
  return list;
}

/** The river pieces that may touch the box round (x, y) widened by `spread`. */
export function riverPieces(land: LandShape, inLake: InLake, x: number, y: number, spread: number, out: RiverPiece[]): RiverPiece[] {
  out.length = 0;
  const sr = riversOf(land.seed);
  const i0 = Math.floor((x - spread) / BUCKET), i1 = Math.floor((x + spread) / BUCKET);
  const j0 = Math.floor((y - spread) / BUCKET), j1 = Math.floor((y + spread) / BUCKET);
  const one = i0 === i1 && j0 === j1;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      for (const p of bucketOf(land, sr, inLake, i, j)) if (one || !out.includes(p)) out.push(p);
    }
  }
  return out;
}

/** Traces the courses under a box a few at a time (far ground asks before it samples); true once all are there. */
export function warmRivers(land: LandShape, inLake: InLake, x0: number, y0: number, x1: number, y1: number, budget: number): boolean {
  const sr = riversOf(land.seed);
  const C = R().cell;
  const left = { left: budget };
  for (let cj = Math.floor((y0 - MARGIN) / C); cj <= Math.floor((y1 + MARGIN) / C); cj++) {
    for (let ci = Math.floor((x0 - MARGIN) / C); ci <= Math.floor((x1 + MARGIN) / C); ci++) {
      if (!readyCell(land, sr, inLake, ci, cj, left)) return false;
    }
  }
  return true;
}
