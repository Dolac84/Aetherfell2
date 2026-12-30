// The river network: a jittered lattice of nodes, each sending its water down one way; courses from springs add their share and surface.
import type { WaterGenDef } from '../../types';
import { CONTENT } from '../../content';
import { fbm, hash2 } from './noise';

/**
 * Rivers are one network over a jittered lattice of nodes (`rivers.step` m apart). Where water goes from a node is the
 * node's own choice (the steepest of its 16 neighbours down the broad land, with a seeded wander; from a hollow it spills
 * over the lowest saddle within `escape`, filling a pool if the saddle stands over `climb`), so two rivers that reach one
 * node share every node below it: they join, and the river below carries both (widths add as cross sections, area = sum
 * of half²). The broad land falls at every step, so the network never loops.
 * Each source cell (`rivers.cell` m) may hold a spring; its course adds its share (size x length) and its surface (never
 * rising, kept under the land round it) to each node it runs through, up to `reach` m, until the sea, a lake or a hollow
 * with no way out (a pool). Now and then a course forks to a node's second-best way (often near the coast: deltas).
 * Drawn surfaces ease into every drop below (at most `slope` m per m over `ease` m), so a river is a smooth slope, not
 * stairs, and still lies under its land; bigger drops stay as falls. Drawn courses are curves through the nodes.
 * Everything reads only the land and seeded hashes, and sums are exact, so the result never depends on tracing order.
 */

/** The little the water needs to know of the land. */
export interface LandShape {
  readonly seed: number;
  rawGround(x: number, y: number, octaves?: number): number;
}

/** One straight piece of a course: surface level and half width at each end. A `pool` is round (centre a, radius ha). */
export interface RiverPiece {
  ax: number; ay: number; bx: number; by: number;
  la: number; lb: number; ha: number; hb: number;
  /** Bank widths: wider where the river cuts deep, so a gorge has slopes, not walls. */
  ka: number; kb: number;
  pool: boolean;
  /** Seeded phases for a pool's wobbly rim. */
  p: number;
}

/** Is this point in a seeded lake (water.ts passes its test in, so the two files don't import each other)? */
export type InLake = (x: number, y: number) => boolean;

export interface Node {
  i: number; j: number; x: number; y: number;
  /** Broad land height (`rivers.octaves`). */
  g: number;
  /** Where its water goes (null: a hollow with no way out), its second way (a fork), and the pool it fills (radius, 0 none). */
  down?: Node | null; fork?: Node | null; pool?: number;
  /** From the courses through it: summed half² (exact sixty-fourths), lowest surface, and summed half² per node it came from. */
  area: number; level: number; from?: Map<Node, number>;
  forked: boolean; lake?: boolean;
  caps?: number[]; drawn?: number; pieces?: RiverPiece[];
}

export const R = (): WaterGenDef['rivers'] => CONTENT.world.water.rivers;
export const BUCKET = 128;
/** Edges longer than this (spills over a saddle) are listed apart, since their pieces reach far from their node. */
export const LONG = 90;
/** How far round a bucket nodes are looked for: the longest lattice edge plus the widest pool and bank. */
export const MARGIN = 220;
/** Neighbours a node's water may go to: the 8 round it and 8 a knight's move off, for more headings than a grid gives. */
const RING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]] as const;

export interface SeedRivers {
  nodes: Map<number, Node>;
  long: Set<Node>;
  buckets: Map<number, RiverPiece[]>;
  traced: Set<number>;
  ready: Set<number>;
}
const bySeed = new Map<number, SeedRivers>();

/** Past this many traced nodes (~40 km of travel) a seed's rivers start afresh: they re-trace the same from the seed. */
const MAX_NODES = 150000;

export function riversOf(seed: number): SeedRivers {
  let s = bySeed.get(seed);
  if (!s || s.nodes.size > MAX_NODES) {
    if (bySeed.size > 4) bySeed.clear();
    s = { nodes: new Map(), long: new Set(), buckets: new Map(), traced: new Set(), ready: new Set() };
    bySeed.set(seed, s);
  }
  return s;
}

export const key = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);
export const dist = (a: Node, b: Node): number => Math.hypot(b.x - a.x, b.y - a.y);
const exact = (v: number): number => Math.round(v * 64) / 64;

/** The broad lie of the land a river finds its way by (small ridges it cuts through). */
function ground(land: LandShape, x: number, y: number): number {
  return land.rawGround(x, y, R().octaves);
}

/** The land itself, which the surface always stays under. */
export function fine(land: LandShape, x: number, y: number): number {
  return land.rawGround(x, y);
}

function nodeAt(sr: SeedRivers, land: LandShape, i: number, j: number): Node {
  const k = key(i, j);
  let n = sr.nodes.get(k);
  if (n) return n;
  const G = R().step;
  const s = land.seed + R().salt + 333;
  const x = (i + 0.5 + (hash2(s, i, j) - 0.5) * 0.7) * G;
  const y = (j + 0.5 + (hash2(s + 1, i, j) - 0.5) * 0.7) * G;
  n = { i, j, x, y, g: ground(land, x, y), area: 0, level: Infinity, forked: false };
  sr.nodes.set(k, n);
  return n;
}

/** Where a node's water goes: the steepest way down among its neighbours, else over the lowest saddle in reach. */
function downOf(sr: SeedRivers, land: LandShape, n: Node): Node | null {
  if (n.down !== undefined) return n.down;
  const D = R();
  const s = land.seed + D.salt + 5;
  let best = 0, second = 0;
  let b: Node | null = null, c2: Node | null = null;
  RING.forEach(([di, dj], k) => {
    const c = nodeAt(sr, land, n.i + di, n.j + dj);
    if (c.g >= n.g) return;
    const slope = ((n.g - c.g) / dist(n, c)) * (1 + (hash2(s, n.i * 31 + k, n.j) - 0.5) * D.jitter);
    if (slope > best) (second = best), (c2 = b), (best = slope), (b = c);
    else if (slope > second) (second = slope), (c2 = c);
  });
  const B = D.branch;
  n.fork = c2 && hash2(s + 1, n.i, n.j) < (n.g < B.delta ? B.deltaChance : B.chance) ? c2 : null;
  n.pool = 0;
  n.down = b ?? spill(sr, land, n);
  return n.down;
}

/** From a hollow: the node past the lowest saddle within `escape` (lower than the hollow, so water never loops), or null. */
function spill(sr: SeedRivers, land: LandShape, n: Node): Node | null {
  const D = R();
  let saddle = Infinity;
  let dest: Node | null = null;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    let top = -Infinity;
    for (let t = D.step; t <= D.escape[1] && top < saddle; t += D.step) {
      const px = n.x + Math.cos(a) * t, py = n.y + Math.sin(a) * t;
      const g = ground(land, px, py);
      if (t >= D.escape[0] && g < top - 2 && g < n.g - 0.5) {
        const c = nodeAt(sr, land, Math.floor(px / D.step), Math.floor(py / D.step));
        if (c.g < n.g) (saddle = top), (dest = c);
        break;
      }
      top = Math.max(top, g);
    }
  }
  if (!dest || saddle - n.g > D.fill) return null;
  if (saddle > n.g + D.climb) {
    // The pool reaches as far as the hollow holds it: the nearest rim above its surface.
    const fill = saddle - D.below;
    let r = D.pool[1];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      for (let t = D.step; t < r; t += D.step / 2) if (ground(land, n.x + Math.cos(a) * t, n.y + Math.sin(a) * t) > fill + 0.5) r = t;
    }
    n.pool = Math.max(D.pool[0], r);
  }
  return dest;
}

/** The lowest land at and round a node out to about `half` (bands of 4 m): a surface under it never stands over its banks. */
function capOf(land: LandShape, n: Node, half: number): number {
  const b = Math.min(5, Math.ceil((half + 1) / 4));
  const caps = (n.caps ??= []);
  const had = caps[b];
  if (had !== undefined) return had;
  let c = fine(land, n.x, n.y);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + n.i;
    c = Math.min(c, fine(land, n.x + Math.cos(a) * b * 4, n.y + Math.sin(a) * b * 4));
  }
  caps[b] = c;
  return c;
}

/** Runs one course down the network from node `n`, adding its share and surface to each node; forks run as courses of their own. */
function course(sr: SeedRivers, land: LandShape, inLake: InLake, n: Node, from: Node | null, size: number, level: number, run: number, left: number, forks: number): void {
  const D = R();
  let sea = -1;
  for (;;) {
    const half = Math.max(D.width[0] / 2, Math.min(D.width[1] / 2, size * (D.spring + D.grow * Math.sqrt(run / 1000))));
    level = Math.max(D.mouth, Math.min(level, capOf(land, n, half) - D.below));
    n.level = Math.min(n.level, level);
    const a = exact(half * half);
    n.area += a;
    if (from) (n.from ??= new Map()).set(from, (n.from.get(from) ?? 0) + a);
    if (sea >= 0) {
      if (++sea > 3) return;
    } else if (n.g < 0) sea = 0;
    else if ((n.lake ??= inLake(n.x, n.y))) return;
    if (left <= 0) return;
    const m = downOf(sr, land, n);
    if (!m) return;
    if (forks > 0 && run > D.branch.after && n.fork) {
      n.forked = true;
      forks--;
      if (dist(n, n.fork) > LONG) sr.long.add(n);
      course(sr, land, inLake, n.fork, n, size * D.branch.share, level, run, left, 0);
      size *= 1 - D.branch.share * 0.4;
    }
    const d = dist(n, m);
    if (d > LONG) sr.long.add(n);
    run += d;
    left -= d;
    from = n;
    n = m;
  }
}

/** The spring of one source cell, if it has one: the highest of a few seeded spots, high enough and damp enough. */
function traceCell(land: LandShape, sr: SeedRivers, inLake: InLake, i: number, j: number): void {
  const D = R();
  const s = land.seed + D.salt;
  let hx = 0, hy = 0, hg = -Infinity;
  for (let k = 0; k < D.tries; k++) {
    const x = (i + hash2(s + k * 2, i, j)) * D.cell, y = (j + hash2(s + k * 2 + 1, i, j)) * D.cell;
    const g = ground(land, x, y);
    if (g > hg) (hg = g), (hx = x), (hy = y);
  }
  if (hg < D.source) return;
  const m = CONTENT.world.moisture;
  const damp = fbm(land.seed + m.salt, hx / m.scale, hy / m.scale, m.octaves);
  const wet = Math.max(0, Math.min(1, (damp - D.wet.from) / (D.wet.to - D.wet.from)));
  if (hash2(s + 50, i, j) >= D.chance * (0.35 + 0.65 * wet)) return;
  const size = D.size[0] + (D.size[1] - D.size[0]) * hash2(s + 51, i, j) ** 1.5;
  const n = nodeAt(sr, land, Math.floor(hx / D.step), Math.floor(hy / D.step));
  course(sr, land, inLake, n, null, size, Math.min(hg, fine(land, hx, hy)) - D.below, 0, D.reach, D.branch.most);
}

/** Traces every course that may reach the source cell (ci, cj); `budget` caps the new courses (false: more to do). */
export function readyCell(land: LandShape, sr: SeedRivers, inLake: InLake, ci: number, cj: number, budget = { left: Infinity }): boolean {
  const k0 = key(ci, cj);
  if (sr.ready.has(k0)) return true;
  const K = Math.ceil(R().reach / R().cell);
  for (let j = cj - K; j <= cj + K; j++) {
    for (let i = ci - K; i <= ci + K; i++) {
      const k = key(i, j);
      if (sr.traced.has(k)) continue;
      if (budget.left-- <= 0) return false;
      sr.traced.add(k);
      traceCell(land, sr, inLake, i, j);
    }
  }
  sr.ready.add(k0);
  return true;
}

/** Every course through a node is known once its source cell is ready. */
export function readyAt(land: LandShape, sr: SeedRivers, inLake: InLake, n: Node): void {
  readyCell(land, sr, inLake, Math.floor(n.x / R().cell), Math.floor(n.y / R().cell));
}

