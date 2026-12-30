// Fills a wonder's solids with cells, one 16 m square at a time: raised underfoot as they are, summed into big blocks for the far view.
import { shapeId } from '../content/shapes';
import { hash3 } from '../content/skyField';
import { shapeByte, type CellWriter, type MassDef, type Volume } from '../types';
import { MASS_TILE, type Cone, type Ledge, type Lump, type MassPlan, type Walk, at } from './massPlan';

const T = MASS_TILE;
const TAU = Math.PI * 2;
/** Clear height kept over every path (m), and how deep it bites into what it winds round. */
const HEADROOM = 3;
const BITE = 1.5;
const CUBE = shapeByte(shapeId('cube'), 0);
const HALF = shapeByte(shapeId('slabLow'), 0);

/** One square's cells: tile code + 1 (0: air), whether alive, and its shape byte; x fastest, then y, then z from the plan's `z0`. */
export interface MassCells {
  mat: Uint16Array;
  shape: Uint8Array;
  live: Uint8Array;
  h: number;
  /** Lowest and highest layer with anything in it. */
  lo: number;
  hi: number;
}

let scratch: MassCells | null = null;

/** Work done on a square before it lets the game go on (cells looked at), so the thickest of a wonder take a few ticks, not one long one. */
const BITE_OF_WORK = 60000;
/** The square being filled a little at a time (`tileReady`), and its own cells. */
let slow: { plan: MassPlan; tx: number; ty: number; spent: boolean; work: Generator<void, MassCells>; done: MassCells | null } | null = null;
let slowCells: MassCells | null = null;

/** Works a little on the square (tx, ty); true once it can be raised at once. */
export function tileReady(plan: MassPlan, tx: number, ty: number, spent = false): boolean {
  if (!slow || slow.plan !== plan || slow.tx !== tx || slow.ty !== ty || slow.spent !== spent) {
    slowCells = room(slowCells, plan);
    slow = { plan, tx, ty, spent, work: filling(slowCells, plan, tx, ty, spent), done: null };
  }
  if (slow.done) return true;
  const r = slow.work.next();
  if (r.done) slow.done = r.value;
  return r.done === true;
}

const room = (s: MassCells | null, plan: MassPlan): MassCells => {
  const h = plan.z1 - plan.z0;
  return s?.h === h ? s : { mat: new Uint16Array(T * T * h), shape: new Uint8Array(T * T * h), live: new Uint8Array(T * T * h), h, lo: 0, hi: h - 1 };
};

/** The square (tx, ty)'s cells, in a scratch the next call reuses. `spent`: without its living parts. */
export function fillTile(plan: MassPlan, tx: number, ty: number, spent = false): MassCells {
  if (slow?.done && slow.plan === plan && slow.tx === tx && slow.ty === ty && slow.spent === spent) return slow.done;
  scratch = room(scratch, plan);
  const work = filling(scratch, plan, tx, ty, spent);
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
  }
}

function* filling(s: MassCells, plan: MassPlan, tx: number, ty: number, spent: boolean): Generator<void, MassCells> {
  const h = s.h;
  s.mat.fill(0);
  s.live.fill(0);
  s.shape.fill(CUBE);
  s.lo = h;
  s.hi = -1;
  const ox = tx * T;
  const oy = ty * T;
  let looked = 0;
  for (const p of plan.prims) {
    if (p.b[0] >= ox + T || p.b[3] < ox || p.b[1] >= oy + T || p.b[4] < oy || (spent && p.live)) continue;
    const x0 = Math.max(0, Math.floor(p.b[0]) - ox);
    const x1 = Math.min(T - 1, Math.floor(p.b[3]) - ox);
    const y0 = Math.max(0, Math.floor(p.b[1]) - oy);
    const y1 = Math.min(T - 1, Math.floor(p.b[4]) - oy);
    const z0 = Math.max(0, Math.floor(p.b[2]) - plan.z0);
    const z1 = Math.min(h - 1, Math.floor(p.b[5]) - plan.z0);
    looked += (x1 - x0 + 1) * (y1 - y0 + 1) * (p.k === 'ledge' ? 200 : z1 - z0 + 1);
    if (looked > BITE_OF_WORK) (looked = 0), yield;
    if (p.mat >= 0) (s.lo = Math.min(s.lo, z0)), (s.hi = Math.max(s.hi, z1));
    if (p.k === 'cone') cone(s, p, plan.z0, ox, oy, x0, x1, y0, y1, z0, z1);
    else if (p.k === 'lump') lump(s, p, plan.z0, ox, oy, x0, x1, y0, y1, z0, z1);
    else for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) p.k === 'ledge' ? ledge(s, p, plan.z0, ox + x + 0.5, oy + y + 0.5, y * T + x) : walk(s, p, plan.z0, ox + x + 0.5, oy + y + 0.5, y * T + x);
  }
  return s;
}

function put(s: MassCells, i: number, p: { mat: number; live: boolean }): void {
  s.mat[i] = p.mat + 1;
  s.live[i] = p.live ? 1 : 0;
}

function cone(s: MassCells, p: Cone, base: number, ox: number, oy: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  const [ax, ay, az, ar] = p.a;
  const [dx, dy, dz, dr] = [p.c[0] - ax, p.c[1] - ay, p.c[2] - az, p.c[3] - ar];
  const dd = Math.max(1e-6, dx * dx + dy * dy + dz * dz);
  const top = Math.max(ar, ar + dr) * (1 + (p.flute?.[1] ?? 0));
  const wedge = p.sides ? TAU / p.sides : 0;
  for (let z = z0; z <= z1; z++) {
    const pz = z + base + 0.5 - az;
    for (let y = y0; y <= y1; y++) {
      const py = oy + y + 0.5 - ay;
      // Only the part of the row that comes near enough to the cone's own axis.
      const along = py * dy + pz * dz;
      const A = 1 - (dx * dx) / dd;
      const B = (dx * along) / dd;
      const C = B * B - A * (py * py + pz * pz - (along * along) / dd - top * top);
      if (C < 0) continue;
      const half = A > 1e-6 ? Math.sqrt(C) / A : Infinity;
      const mid = A > 1e-6 ? B / A : 0;
      const from = Math.max(x0, Math.floor(mid - half + ax - ox - 0.5));
      const to = Math.min(x1, Math.ceil(mid + half + ax - ox - 0.5));
      for (let x = from; x <= to; x++) {
        const px = ox + x + 0.5 - ax;
        const u = (px * dx + py * dy + pz * dz) / dd;
        if (p.square && (u < 0 || u > 1)) continue;
        const t = u < 0 ? 0 : u > 1 ? 1 : u;
        const [ex, ey, ez] = [px - dx * t, py - dy * t, pz - dz * t];
        const d = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (d > top) continue;
        let r = ar + dr * t;
        if (wedge || p.flute) {
          const a = Math.atan2(ey, ex);
          if (wedge) r *= Math.cos(wedge / 2) / Math.cos((((a % wedge) + wedge) % wedge) - wedge / 2);
          if (p.flute) r *= 1 + p.flute[1] * Math.cos(p.flute[0] * a + (z + base) * 0.03);
        }
        if (d <= r) put(s, (z * T + y) * T + x, p);
      }
    }
  }
}

function lump(s: MassCells, p: Lump, base: number, ox: number, oy: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  const [sx, sy, sz] = p.size;
  const inner = p.shell > 0 ? 1 - p.shell / Math.min(sx, sy, sz) : -1;
  const q = (p.salt * 1.7) % 50;
  for (let z = z0; z <= z1; z++) {
    const wz = z + base;
    const ez = (wz + 0.5 - p.at[2]) / sz;
    for (let y = y0; y <= y1; y++) {
      const wy = oy + y;
      const ey = (wy + 0.5 - p.at[1]) / sy;
      const wide = (1 + p.rough) * (1 + p.rough) - ez * ez - ey * ey;
      if (wide < 0) continue;
      const half = Math.sqrt(wide) * sx;
      const from = Math.max(x0, Math.floor(p.at[0] - half - ox - 0.5));
      const to = Math.min(x1, Math.ceil(p.at[0] + half - ox - 0.5));
      for (let x = from; x <= to; x++) {
        const wx = ox + x;
        const ex = (wx + 0.5 - p.at[0]) / sx;
        let d = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (d > 1 + p.rough || d < inner - p.rough) continue;
        if (p.rough) d += p.rough * (0.5 * Math.sin(wx * 0.52 + q) * Math.sin(wy * 0.47 + q * 2) + 0.35 * Math.sin(wz * 0.8 + q * 3 + wx * 0.2) + 0.3 * (hash3(wx, wy, wz, p.salt) - 0.5));
        if (d <= 1 && d >= inner) put(s, (z * T + y) * T + x, p);
      }
    }
  }
}

/** Lays a floor at `top` (whole or half metres) over two cells of path, air over it. */
function floor(s: MassCells, p: { mat: number; live: boolean }, base: number, top: number, cell: number): void {
  const h = Math.round(top * 2) / 2;
  const half = h % 1 !== 0;
  const z = Math.floor(h) - base;
  const write = (k: number, on: boolean, shape: number): void => {
    if (k < 0 || k >= s.h) return;
    const i = k * T * T + cell;
    if (on) put(s, i, p);
    else (s.mat[i] = 0), (s.live[i] = 0);
    s.shape[i] = shape;
  };
  write(z - 2, true, CUBE);
  write(z - 1, true, CUBE);
  write(z, half, half ? HALF : CUBE);
  for (let k = 1; k <= HEADROOM; k++) write(z + k, false, CUBE);
}

/** The winding path through one column: each turn passes at the height its bearing says. */
function ledge(s: MassCells, p: Ledge, base: number, x: number, y: number, cell: number): void {
  const turns = p.turns;
  const last = turns[turns.length - 1] ?? 0;
  const first = turns[0] ?? 0;
  const heightAt = (a: number): number => {
    let [lo, hi] = [0, turns.length - 1];
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if ((turns[m] ?? 0) < a) lo = m + 1;
      else hi = m;
    }
    return p.z[0] + lo / 2;
  };
  // Looked for from every half turn, so no pass is missed where a leaning limb brings it round early or late.
  let was = NaN;
  for (let k = Math.floor(first / TAU) - 0.5; k <= last / TAU + 0.5; k += 0.5) {
    // The limb leans, so its middle at that height is looked up again once the height is known (the turn stays the one
    // nearest the last guess, or a column by the seam would jump a whole turn up or down).
    let a = k * TAU;
    let z = heightAt(a);
    let ok = false;
    let d = 0;
    let r = 0;
    for (let it = 0; it < 5; it++) {
      const [cx, cy, cr] = at(p.round, z);
      const b = Math.atan2(y - cy, x - cx);
      a = b + Math.round((a - b) / TAU) * TAU;
      ok = a >= first && a <= last;
      z = heightAt(a);
      d = Math.hypot(x - cx, y - cy);
      r = cr;
    }
    if (!ok || z === was) continue;
    was = z;
    if ((p.inside ? d > r - p.width && d < r + 0.5 : d > r - BITE && d < r + p.width)) floor(s, p, base, z, cell);
  }
}

function walk(s: MassCells, p: Walk, base: number, x: number, y: number, cell: number): void {
  const [dx, dy] = [p.c[0] - p.a[0], p.c[1] - p.a[1]];
  const u = ((x - p.a[0]) * dx + (y - p.a[1]) * dy) / Math.max(1e-6, dx * dx + dy * dy);
  if (u < -0.05 || u > 1.05) return;
  const t = Math.max(0, Math.min(1, u));
  if (Math.hypot(p.a[0] + dx * t - x, p.a[1] + dy * t - y) > p.width / 2) return;
  floor(s, p, base, p.a[2] + (p.c[2] - p.a[2]) * t, cell);
}

/** What stands this far (m) under the ground is left out: nobody ever sees it, and digging a little still finds it. */
const BURIED = 2;

/**
 * Raises one square into the 3D layer, its corner at world cell (x, y), the wonder's ground at `z`; how many cells.
 * `spent`: without its living parts.
 */
export function raiseTile(plan: MassPlan, tx: number, ty: number, out: CellWriter, x: number, y: number, z: number, ground?: (x: number, y: number) => number, spent = false): number {
  const s = fillTile(plan, tx, ty, spent);
  let n = 0;
  const from = ground ? Math.floor(Math.min(ground(x + 1, y + 1), ground(x + T - 1, y + 1), ground(x + 1, y + T - 1), ground(x + T - 1, y + T - 1)) - BURIED - z - plan.z0) : 0;
  for (let k = Math.max(0, s.lo, from); k <= Math.min(s.h - 1, s.hi); k++) {
    for (let c = 0; c < T * T; c++) {
      const i = k * T * T + c;
      const m = s.mat[i] ?? 0;
      if (m === 0) continue;
      out.set(x + (c & 15), y + (c >> 4), z + plan.z0 + k, s.shape[i] ?? CUBE, m - 1);
      n++;
    }
  }
  return n;
}

/** Takes the living parts out of a square already raised, down to what is left without them; how many cells changed. */
export function witherTile(plan: MassPlan, tx: number, ty: number, out: Pick<Volume, 'set' | 'shapeAt' | 'matAt'>, x: number, y: number, z: number): number {
  const s = fillTile(plan, tx, ty);
  const was = new Map<number, number>();
  for (let i = s.lo * T * T; i < (s.hi + 1) * T * T; i++) if (s.live[i]) was.set(i, s.mat[i] ?? 0);
  if (was.size === 0) return 0;
  const left = fillTile(plan, tx, ty, true);
  let n = 0;
  for (const [i, m] of was) {
    const [cx, cy, cz] = [x + (i & 15), y + ((i >> 4) & 15), z + plan.z0 + (i >> 8)];
    // Only what is still its own: anything built or cut there since stays as it is.
    if (out.shapeAt(cx, cy, cz) === 0 || out.matAt(cx, cy, cz) !== m - 1) continue;
    const now = left.mat[i] ?? 0;
    out.set(cx, cy, cz, now ? (left.shape[i] ?? CUBE) : 0, now ? now - 1 : 0);
    n++;
  }
  return n;
}

/** The other way about: its living parts back into a square, only where nothing stands or what they left bare still does; how many cells changed. */
export function sproutTile(plan: MassPlan, tx: number, ty: number, out: Pick<Volume, 'set' | 'shapeAt' | 'matAt'>, x: number, y: number, z: number): number {
  const s = fillTile(plan, tx, ty);
  const was: [number, number, number][] = [];
  for (let i = s.lo * T * T; i < (s.hi + 1) * T * T; i++) if (s.live[i]) was.push([i, s.mat[i] ?? 0, s.shape[i] ?? CUBE]);
  if (!was.length) return 0;
  const left = fillTile(plan, tx, ty, true);
  let n = 0;
  for (const [i, m, shape] of was) {
    const [cx, cy, cz] = [x + (i & 15), y + ((i >> 4) & 15), z + plan.z0 + (i >> 8)];
    const bare = left.mat[i] ?? 0;
    const stands = out.shapeAt(cx, cy, cz) !== 0;
    // Cut away since, or something else built there: it stays as it is.
    if (bare ? !stands || out.matAt(cx, cy, cz) !== bare - 1 : stands) continue;
    out.set(cx, cy, cz, shape, m - 1);
    n++;
  }
  return n;
}

/** A block of the far view: corner and size (m, from the wonder's middle and ground), its tile, and whether it is alive. */
export interface FarBlock {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  mat: number;
  live: boolean;
}

/** Share of a far block that must be filled for it to show. */
const FILLED = 0.3;

/**
 * The same cells summed into `grain` m blocks and joined into boxes (none crosses a 16 m square, so each hands over to
 * its square's real cells). Blocks hidden by others on every side are left out. Yields after every square.
 */
export function* farBlocks(plan: MassPlan, def: MassDef): Generator<void, FarBlock[]> {
  const G = def.grain;
  const n = T / G;
  const base = Math.floor(plan.z0 / G) * G;
  const H = Math.ceil((plan.z1 - base) / G);
  let [ax, ay, bx, by] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of plan.tiles) (ax = Math.min(ax, x)), (ay = Math.min(ay, y)), (bx = Math.max(bx, x)), (by = Math.max(by, y));
  const W = (bx - ax + 1) * n + 2;
  const D = (by - ay + 1) * n + 2;
  const mat = new Uint16Array(W * D * (H + 2));
  const live = new Uint8Array(mat.length);
  const idx = (x: number, y: number, z: number): number => ((z + 1) * D + y + 1) * W + x + 1;
  const count = new Map<number, number>();
  for (const [tx, ty] of plan.tiles) {
    const s = fillTile(plan, tx, ty);
    for (let c = 0; c < H; c++) for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      count.clear();
      let full = 0;
      for (let k = 0; k < G; k++) {
        const z = base + c * G + k - plan.z0;
        if (z < 0 || z >= s.h) continue;
        for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
          const q = (z * T + b * G + j) * T + a * G + i;
          const m = s.mat[q] ?? 0;
          if (m === 0) continue;
          full++;
          const key = m * 2 + (s.live[q] ?? 0);
          count.set(key, (count.get(key) ?? 0) + 1);
        }
      }
      if (full < FILLED * G * G * G) continue;
      let best = 0;
      let top = 0;
      for (const [k, v] of count) if (v > best) (best = v), (top = k);
      const at = idx((tx - ax) * n + a, (ty - ay) * n + b, c);
      mat[at] = top >> 1;
      live[at] = top & 1;
    }
    yield;
  }
  const steps = [1, -1, W, -W, W * D, -W * D];
  const hidden = (i: number): boolean => steps.every((d) => (mat[i + d] ?? 0) !== 0 && live[i + d] === live[i]);
  const shown = new Uint8Array(mat.length);
  for (let i = W * D; i < mat.length - W * D; i++) if (mat[i] && !hidden(i)) shown[i] = 1;
  const out: FarBlock[] = [];
  for (let z = 0; z < H; z++) for (let y = 0; y < D - 2; y++) for (let x = 0; x < W - 2; x++) {
    const i = idx(x, y, z);
    if (shown[i] !== 1) continue;
    const m = mat[i];
    const l = live[i];
    // Joins over its own kind, and over hidden blocks (nobody sees which).
    const fits = (j: number): boolean => (mat[j] !== 0 && live[j] === l && (shown[j] === 0 || (shown[j] === 1 && mat[j] === m)));
    const edgeX = (Math.floor(x / n) + 1) * n;
    const edgeY = (Math.floor(y / n) + 1) * n;
    let w = 1;
    while (x + w < edgeX && fits(idx(x + w, y, z))) w++;
    let d = 1;
    const row = (yy: number, zz: number): boolean => {
      for (let k = 0; k < w; k++) if (!fits(idx(x + k, yy, zz))) return false;
      return true;
    };
    while (y + d < edgeY && row(y + d, z)) d++;
    let h = 1;
    const slab = (zz: number): boolean => {
      for (let k = 0; k < d; k++) if (!row(y + k, zz)) return false;
      return true;
    };
    while (z + h < H && h * G < 48 && slab(z + h)) h++;
    for (let c = 0; c < h; c++) for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) {
      const j = idx(x + a, y + b, z + c);
      if (shown[j] === 1) shown[j] = 2;
    }
    out.push({ x: ax * T + x * G, y: ay * T + y * G, z: base + z * G, w: w * G, d: d * G, h: h * G, mat: (m ?? 1) - 1, live: l === 1 });
  }
  return out;
}
