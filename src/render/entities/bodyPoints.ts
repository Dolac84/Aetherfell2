// A still thing as one solid set of pixels in its own space (ArtDef.still): built once from its solids, seen from anywhere; its far pictures are painted from the same set
import { inked, inkCode, INK, plainRow } from '../spriteInk';
import { rhash } from '../color';
import type { Solid } from './artGrow';
import { apply } from './bodyMath';
import { SCENE_BAKED } from './bodyPaint';
import { toUnit } from './bodyHit';
import { type Grown, grain, growOn, spot } from './grown';
import { outline } from './paintFinish';
import { facingBytes, shapeOf } from './paintShape';
import { solidBox } from './posing';
import type { Sprite } from './sprites';

/**
 * `thin`: the least half width (cells) of a long part, so twigs never break up. Leaves: a clump's outside is eaten into by up to
 * `carve` (m) in hollows about `hollow` m across, and `gaps` of its outermost leaves are missing, so its edge is ragged from every
 * side and shows darker leaves behind; both less on a small clump (`carve` is at most `share` of its half width) and hardly at all on a blade or a frond, under `slim` cells. `boughs`: how much of that a cone of needles
 * loses, so its rim stays; `eave`: from and to how many cells above a rim darkens the boughs under it, and how much.
 * `turned`: how far a leaf's facing follows its clump, its whole crown, its own way, and the sky.
 * `near`, `wide`: the two spans (cells each way) round a pixel whose fullness says how shut in it is, `over`: how
 * far above it (cells) the wide one is looked at again, for what hangs over it; `dark`: how much each darkens it.
 * `inner`: a leaf seen from less than this share of all ways is one of the last to be drawn.
 * `least`: a thinned crown is only this deep (cells), or every leaf inside it would be drawn.
 */
const POINTS = { thin: 0.62, pole: 0.72, faces: 0.3, carve: 0.5, hollow: 0.42, gaps: 0.3, share: 0.34, slim: [1.6, 4], boughs: 0.45, eave: [2, 7, 0.65], turned: [0.6, 0.35, 0.3, 0.45], near: 2, wide: 5, over: [8, 15], dark: [0.55, 0.4, 0.4], least: 3, inner: 0.35, most: 250 } as const;

/** Bytes a pixel takes: its cell (x forward, y up, z side) and openness; its colour (spriteInk.ts code, or plain with alpha 255); its facing (-127..127), and 1 for a leaf, plus 2 for one seen from behind too (nothing backs it: a twig, a lone leaf, a thinned crown); and the ways it can be seen from at all (`WAYS`), a bit each: the lower two heights, then the upper. */
export const POINT_BYTES = 20;

/**
 * The ways a pixel is looked at from outside: `round` it (from its thing's forward) times 4 in height (the line up to the eye; `up`:
 * between them, radians). `from`: the heights each is tried at, in the middle and at both edges of every way round. `step`: tries a
 * cell; what covers reaches `over` of them each way (about its square's flat middle), what is covered shows if any of it `under` tries
 * from its middle does. `slack`: a pixel this little (cells) behind what covers it still counts as seen. Looser leaves hairlines of
 * sky between the leaves, tighter draws what nobody sees.
 */
export const WAYS = { round: 16, up: [-0.6, -0.3, 0], from: [[-1.1, -0.8, -0.6], [-0.6, -0.45, -0.3], [-0.3, -0.15, 0], [0, 0.35, 0.8, 1.2]], step: 4, over: 2, under: 2, slack: 1.2 } as const;

export interface BodyPoints {
  /** Its pixels, `wood` of them (all that is no leaf) first. The leaves after are in such an order that any first share of them lies evenly over the crown: far off fewer, bigger ones do. */
  n: number;
  wood: number;
  data: Uint8Array;
  /** Edge of a cell (m) and the middle of cell 0, 0, 0 in the thing's [forward, up, side] metres. */
  cell: number;
  at: [number, number, number];
  /** Its box, for what is in view: how far it reaches round its foot, and its top (m). */
  reach: number;
  top: number;
}

/** What painting needs beside: each pixel's colour as its first individual wears it. */
interface Painted extends BodyPoints {
  px: Uint32Array;
}

const h2 = (x: number, y: number, z: number, s: number): number => rhash(x + z * 157, y, s);
/** Smooth noise 0..1 through space. */
function soft(x: number, y: number, z: number, s: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const e = (t: number): number => t * t * (3 - 2 * t);
  const u = e(x - ix);
  const v = e(y - iy);
  const w = e(z - iz);
  let sum = 0;
  for (let k = 0; k < 8; k++) sum += h2(ix + (k & 1), iy + ((k >> 1) & 1), iz + (k >> 2), s) * (k & 1 ? u : 1 - u) * (k & 2 ? v : 1 - v) * (k & 4 ? w : 1 - w);
  return sum;
}

/** The solid as marked in cells: long parts are never finer than their pixels. */
function sized(s: Solid, cell: number, bare: boolean): Solid {
  const [a, b, c] = s.size;
  const pole = s.shape === 'cone' || s.shape === 'drum';
  if ((pole ? b : Math.max(a, b, c)) < cell) return s;
  // A pole between four cells must reach their middles, or it is gone.
  const least = (bare && s.shape !== 'box' ? POINTS.pole : POINTS.thin) * cell;
  return { ...s, size: [Math.max(a, least), pole ? b : Math.max(b, least), Math.max(c, least)] };
}

const bits = (v: number): number => {
  let n = 0;
  for (let k = v >>> 0; k; k = (k & (k - 1)) >>> 0) n++;
  return n;
};

/** Which ways (`WAYS`) each cell of `at` (x, y, z after each other) can be seen from: the rest never need drawing from there. */
function seenFrom(at: Int16Array, nx: number, ny: number, nz: number): Uint32Array {
  const n = at.length / 3;
  const ways = new Uint32Array(n * 2);
  const { step: q, over, under } = WAYS;
  const w = Math.ceil(Math.hypot(nx, ny, nz) * q) + 4 * (over + under);
  const near = new Float32Array(w * w);
  const spot = new Int32Array(n);
  const deep = new Float32Array(n);
  for (let a = 0; a < WAYS.round * 2; a++) {
    const [ca, sa] = [Math.cos((a * Math.PI) / WAYS.round), Math.sin((a * Math.PI) / WAYS.round)];
    // A way takes in its own middle and both its edges, so the odd ones count for two.
    const round = a & 1 ? (1 << (a >> 1)) | (1 << (((a >> 1) + 1) % WAYS.round)) : 1 << (a >> 1);
    WAYS.from.forEach((heights, h) => {
      for (const el of heights) {
        const [ce, se] = [Math.cos(el), Math.sin(el)];
        near.fill(-Infinity);
        for (let i = 0; i < n; i++) {
          const x = (at[i * 3] as number) - nx / 2;
          const y = (at[i * 3 + 1] as number) - ny / 2;
          const z = (at[i * 3 + 2] as number) - nz / 2;
          const f = x * ca + z * sa;
          const o = Math.round((z * ca - x * sa) * q + w / 2) + w * Math.round((y * ce - f * se) * q + w / 2);
          const d = f * ce + y * se;
          spot[i] = o;
          deep[i] = d;
          for (let j = o - over * w; j <= o + over * w; j += w) for (let k = j - over; k <= j + over; k++) if (d > (near[k] as number)) near[k] = d;
        }
        for (let i = 0; i < n; i++) {
          const o = spot[i] as number;
          const d = (deep[i] as number) + WAYS.slack;
          let seen = false;
          for (let j = o - under * w; j <= o + under * w && !seen; j += under * w) seen = d > (near[j - under] as number) || d > (near[j] as number) || d > (near[j + under] as number);
          if (seen) ways[i * 2 + (h >> 1)] = (ways[i * 2 + (h >> 1)] as number) | (round << ((h & 1) * WAYS.round));
        }
      }
    });
  }
  return ways;
}

const nrm = [0, 0, 0];
/** How deep inside solid `s` (about, m; below 0 outside) unit point `u` lies; the way out there in `nrm` (part axes, not of length 1). */
function depthIn(s: Solid, u: readonly [number, number, number], cell: number): number {
  const [sx, sy, sz] = s.size;
  const [x, y, z] = u;
  if (s.shape === 'ball') {
    (nrm[0] = x / sx), (nrm[1] = y / sy), (nrm[2] = z / sz);
    return (1 - Math.hypot(x, y, z)) * Math.min(sx, sy, sz);
  }
  if (s.shape === 'box') {
    const d = [(1 - Math.abs(x)) * sx, (1 - Math.abs(y)) * sy, (1 - Math.abs(z)) * sz];
    const k = d[0]! <= d[1]! && d[0]! <= d[2]! ? 0 : d[1]! <= d[2]! ? 1 : 2;
    nrm[0] = nrm[1] = nrm[2] = 0;
    nrm[k] = Math.sign(u[k] as number) || 1;
    return d[k] as number;
  }
  const r = Math.hypot(x, z);
  const across = Math.min(sx, sz);
  if (s.shape === 'cone') {
    const wide = Math.max(1 - y, (POINTS.thin * cell) / across);
    (nrm[0] = x / sx), (nrm[1] = (1 - y) / sy), (nrm[2] = z / sz);
    return Math.min((wide - r) * across, y * sy + cell * 0.5, (1 - y) * sy + cell * 0.5);
  }
  const k = s.curve?.k;
  const side = ((k ? Math.sqrt(Math.max(0, k[0] + y * (k[1] + y * k[2]))) : 1) - r) * across;
  const cap = (1 - Math.abs(y)) * sy;
  if (cap < side) (nrm[0] = nrm[2] = 0), (nrm[1] = Math.sign(y) || 1);
  else (nrm[0] = x / sx), (nrm[1] = k ? -(k[1] / 2 + k[2] * y) / sy : 0), (nrm[2] = z / sz);
  return Math.min(side, cap);
}

/** How full (0..1) the box of `r` cells each way round every cell is, by running sums along each axis in turn. */
function fullness(full: Uint8Array, nx: number, ny: number, nz: number, r: number): Float32Array {
  let from = new Float32Array(full.length);
  for (let i = 0; i < full.length; i++) from[i] = full[i] ? 1 : 0;
  let to = new Float32Array(full.length);
  const per = 1 / (2 * r + 1);
  const run = (n: number, step: number, a: number, sa: number, b: number, sb: number): void => {
    for (let p = 0; p < a; p++) {
      for (let q = 0; q < b; q++) {
        const o = p * sa + q * sb;
        let sum = 0;
        for (let i = 0; i < Math.min(r, n); i++) sum += from[o + i * step] as number;
        for (let i = 0; i < n; i++) {
          if (i + r < n) sum += from[o + (i + r) * step] as number;
          if (i - r - 1 >= 0) sum -= from[o + (i - r - 1) * step] as number;
          to[o + i * step] = sum * per;
        }
      }
    }
    [from, to] = [to, from];
  };
  run(nx, 1, ny, nx, nz, nx * ny);
  run(ny, nx, nx, 1, nz, nx * ny);
  run(nz, nx * ny, nx, 1, ny, nx);
  return from;
}

/** The pixels of a thing built of `solids` at `ppm` a metre, `top` m tall. */
function build(all: readonly Solid[], ppm: number, top: number): Painted {
  const solids = all.filter((s) => !s.card);
  const box = solidBox(solids);
  const cell = Math.max(1 / ppm, ...[0, 1, 2].map((k) => ((box.max[k] as number) - (box.min[k] as number)) / POINTS.most));
  const leafy = solids.map((s) => s.surface === 'leaves');
  // Made things have a cell on their middle line: a post there is one pixel thick, not two.
  const bare = !leafy.includes(true);
  const lo = box.min.map((v) => Math.floor(v / cell) - 1);
  const [nx, ny, nz] = box.max.map((v, k) => Math.ceil(v / cell) + 2 - (lo[k] as number)) as [number, number, number];
  const at = lo.map((v, k) => (v + (bare && k !== 1 ? 0 : 0.5)) * cell) as [number, number, number];
  const count = nx * ny * nz;
  // Which solid each cell is deepest in, and how deep; wood shows through leaves, never the other way.
  const owner = new Uint16Array(count);
  const deep = new Float32Array(count);
  const parts = solids.map((s) => sized(s, cell, bare));
  const halves = parts.map((s) => Math.min(...s.size));
  // Cells two solids share: what shows there is the one that lies outermost, found once it is known which sides are open.
  const shared = new Uint8Array(count);
  const order = [...parts.keys()].sort((a, b) => Number(leafy[b]) - Number(leafy[a]));
  for (const i of order) {
    const s = parts[i] as Solid;
    const b = solidBox([s]);
    const from = b.min.map((v, k) => Math.max(0, Math.floor(v / cell) - (lo[k] as number) - 1));
    const to = b.max.map((v, k) => Math.min(([nx, ny, nz][k] as number) - 1, Math.ceil(v / cell) - (lo[k] as number) + 1));
    for (let z = from[2] as number; z <= (to[2] as number); z++) {
      for (let y = from[1] as number; y <= (to[1] as number); y++) {
        for (let x = from[0] as number; x <= (to[0] as number); x++) {
          const d = depthIn(s, toUnit(s, at[0] + x * cell - s.c[0], at[1] + y * cell - s.c[1], at[2] + z * cell - s.c[2]), cell);
          if (d <= 0) continue;
          const o = x + nx * (y + ny * z);
          const had = owner[o] as number;
          if (had) shared[o] = 1;
          if (had && !(leafy[had - 1] && !leafy[i]) && (deep[o] as number) >= d) continue;
          owner[o] = i + 1;
          deep[o] = d;
        }
      }
    }
  }
  // Leaves: hollows eaten into the clumps, single leaves missing from the outside.
  const full = new Uint8Array(count);
  let wood = 0;
  for (let z = 0, o = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, o++) {
    const own = owner[o] as number;
    if (!own) continue;
    if (!leafy[own - 1]) {
      full[o] = 2;
      wood++;
      continue;
    }
    const d = deep[o] as number;
    const k = cell / POINTS.hollow;
    const n = soft(x * k, y * k, z * k, 211) * 0.65 + soft(x * k * 2.3, y * k * 2.3, z * k * 2.3, 212) * 0.35;
    const half = halves[own - 1] as number;
    const stout = Math.min(1, Math.max(0, (half / cell - POINTS.slim[0]) / (POINTS.slim[1] - POINTS.slim[0])));
    const eaten = Math.min(POINTS.carve, half * POINTS.share) * Math.max(0, (n - 0.38) * 2.4) * stout * (parts[own - 1]?.shape === 'cone' ? POINTS.boughs : 1);
    const gaps = POINTS.gaps * stout;
    if (d > eaten && !(d - eaten < cell * 1.2 && h2(x, y, z, 213) < gaps)) full[o] = 1;
  }
  const step = [1, nx, nx * ny];
  // Where one length of wood tapers out and the next begins, a nick one cell deep would show what is behind: filled in as the wood beside it.
  const nicks: number[] = [];
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = x + nx * (y + ny * z);
    if (full[o] === 2) continue;
    let beside = 0;
    let between = 0;
    for (const s of step) {
      const both = Number(full[o + s] === 2) + Number(full[o - s] === 2);
      beside += both;
      if (both === 2) between = s;
    }
    if (between && beside > 2) nicks.push(o, owner[o + between] as number);
  }
  for (let i = 0; i < nicks.length; i += 2) (full[nicks[i] as number] = 2), (owner[nicks[i] as number] = nicks[i + 1] as number);
  // A leaf that hangs on nothing falls: only what is joined to the wood or the ground stays.
  if (wood) {
    const held = new Uint8Array(count);
    const todo = new Int32Array(count);
    let n = 0;
    const low = 1 - at[1] / cell;
    for (let o = 0; o < count; o++) if (full[o] === 2 || (full[o] && Math.floor(o / nx) % ny <= low)) (held[o] = 1), (todo[n++] = o);
    while (n > 0) {
      const o = todo[--n] as number;
      for (let k = 0; k < 27; k++) {
        const q = o + (k % 3) - 1 + nx * (Math.floor(k / 3) % 3 - 1 + ny * (Math.floor(k / 9) - 1));
        if (q >= 0 && q < count && full[q] && !held[q]) (held[q] = 1), (todo[n++] = q);
      }
    }
    for (let o = 0; o < count; o++) if (!held[o]) full[o] = 0;
  }
  // Gone with the season: the leaves left hang where they hung.
  for (let o = 0; o < count; o++) {
    const keep = full[o] === 1 ? (solids[(owner[o] as number) - 1]?.keep ?? 1) : 1;
    if (keep < 1 && ((deep[o] as number) > cell * POINTS.least || rhash(o, 5, 214) > keep)) full[o] = 0;
  }
  const near = fullness(full, nx, ny, nz, POINTS.near);
  const wide = fullness(full, nx, ny, nz, POINTS.wide);
  const mid = [0, 0, 0];
  let leaves = 0;
  const aslant = [1 + nx, 1 - nx, 1 + nx * ny, 1 - nx * ny, nx + nx * ny, nx - nx * ny];
  const outside: number[] = [];
  for (let z = 1, o; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    o = x + nx * (y + ny * z);
    if (!full[o]) continue;
    let open = false;
    for (const s of step) open ||= !full[o + s] || !full[o - s];
    // The steps of a round trunk meet only at their corners: the wood behind those shows between them.
    if (!open && full[o] === 2) for (const s of aslant) open ||= !full[o + s] || !full[o - s];
    if (!open) continue;
    outside.push(o);
    if (full[o] === 1) (leaves++), (mid[0]! += x), (mid[1]! += y), (mid[2]! += z);
  }
  if (bare) for (const o of outside) {
    if (!shared[o]) continue;
    const c = [at[0] + (o % nx) * cell, at[1] + (Math.floor(o / nx) % ny) * cell, at[2] + Math.floor(o / (nx * ny)) * cell] as const;
    const into = (s: Solid, k: number, by: number): number =>
      depthIn(s, toUnit(s, c[0] + (k === 0 ? by : 0) - s.c[0], c[1] + (k === 1 ? by : 0) - s.c[1], c[2] + (k === 2 ? by : 0) - s.c[2]), cell);
    let best = -Infinity;
    parts.forEach((s, i) => {
      if (into(s, 0, 0) <= 0) return;
      for (let k = 0; k < 3; k++) for (const way of [-1, 1]) {
        if (full[o + (step[k] as number) * way]) continue;
        const d = into(solids[i] as Solid, k, way * cell);
        if (d > best) (best = d), (owner[o] = i + 1);
      }
    });
  }
  const n = outside.length;
  const data = new Uint8Array(n * POINT_BYTES);
  const ints = new Uint32Array(data.buffer);
  const px = new Uint32Array(n);
  const grown = parts.map((s) => growOn(s, ppm, top));
  const rows = parts.map((s) => plainRow(s.color, s.surface, s.rest?.salt));
  // Things darken toward where they meet the ground (as in bodyPaint.ts).
  const aoH = Math.min(0.3, Math.max(0.06, top * 0.18));
  const cells = new Int16Array(n * 3);
  outside.forEach((o, i) => cells.set([o % nx, Math.floor(o / nx) % ny, Math.floor(o / (nx * ny))], i * 3));
  const seen = seenFrom(cells, nx, ny, nz);
  // Leaves in order: every other cell each way (an eighth of all), then every other cell of a chequered space (half), then the rest, then those deep in the crown that few ways see.
  const rank = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = outside[i] as number;
    const [x, y, z] = [cells[i * 3] as number, cells[i * 3 + 1] as number, cells[i * 3 + 2] as number];
    const deep = bits(seen[i * 2] as number) + bits(seen[i * 2 + 1] as number) < POINTS.inner * 64;
    rank[i] = full[o] === 2 ? -1 : (deep ? 3 : (x + y + z) & 1 ? 2 : (x | y | z) & 1 ? 1 : 0) + rhash(o, 9, 216);
  }
  const line = [...rank.keys()].sort((a, b) => (rank[a] as number) - (rank[b] as number) || a - b);
  let reach = 0;
  line.forEach((was, i) => {
    const o = outside[was] as number;
    const [x, y, z] = [cells[was * 3] as number, cells[was * 3 + 1] as number, cells[was * 3 + 2] as number];
    const p = (owner[o] as number) - 1;
    const s = parts[p] as Solid;
    const q = [at[0] + x * cell, at[1] + y * cell, at[2] + z * cell] as const;
    const u = toUnit(s, q[0] - s.c[0], q[1] - s.c[1], q[2] - s.c[2]);
    depthIn(s, u, cell);
    const l = Math.hypot(nrm[0]!, nrm[1]!, nrm[2]!) || 1;
    const f = apply(s.a, nrm[0]! / l, nrm[1]! / l, nrm[2]! / l);
    grain(grown[p] as Grown, u[0] * s.size[0], u[1] * s.size[1], u[2] * s.size[2], nrm[0]! / l, nrm[1]! / l, nrm[2]! / l, 1);
    const leaf = full[o] === 1;
    if (leaf) {
      const c = [x - mid[0]! / leaves, y - mid[1]! / leaves, z - mid[2]! / leaves];
      const cl = Math.hypot(c[0]!, c[1]!, c[2]!) || 1;
      for (let k = 0; k < 3; k++) f[k] = f[k]! * POINTS.turned[0] + (c[k]! / cl) * POINTS.turned[1] + (rhash(o, k, 215) - 0.5) * 2 * POINTS.turned[2];
      f[1] += POINTS.turned[3];
    }
    // A thin layer laid on another (a blanket) shows its outer face even where its middle is nearer the hidden one.
    if (bare) {
      const out = (k: number, way: number): boolean => !full[o + (step[k] as number) * way];
      if (![0, 1, 2].some((k) => Math.abs(f[k] as number) > POINTS.faces && out(k, Math.sign(f[k] as number)))) {
        const k = [1, 0, 2].find((k) => out(k, 1) || out(k, -1));
        if (k !== undefined) (f[0] = f[1] = f[2] = 0), (f[k] = out(k, 1) ? 1 : -1);
      }
      // Of a sheet one pixel thick (a hide on the ground) it is the top that is seen.
      if (f[1] < 0 && out(1, 1) && out(1, -1)) (f[0] = -f[0]), (f[1] = -f[1]), (f[2] = -f[2]);
    }
    const fl = Math.hypot(f[0], f[1], f[2]) || 1;
    // Half full is a flat side; fuller is a hollow.
    const shut = Math.min(1, Math.max(0, ((near[o] as number) - 0.5) * 2)) * POINTS.dark[0] + Math.min(1, Math.max(0, ((wide[o] as number) - 0.42) * 2)) * POINTS.dark[1];
    const roof = POINTS.over.reduce((sum, up) => sum + (y + up < ny ? (wide[o + up * nx] as number) : 0), 0) / POINTS.over.length;
    const open = Math.max(0.1, (1 - shut) * (1 - POINTS.dark[2] * Math.min(1, roof * 1.5)));
    // Right under the rim of the boughs above: the dark between a pine's layers.
    let eave = 0;
    if (leaf && s.shape === 'cone') for (let up = POINTS.eave[0]; up < POINTS.eave[1]; up++) if (y + up < ny && full[o + up * nx]) eave += POINTS.eave[2] / (POINTS.eave[1] - POINTS.eave[0]);
    const g = grown[p] as Grown;
    const ground = Math.min(1, 0.7 + (0.3 * Math.max(0, q[1])) / aoH);
    const k = (g.look.glows ? 1.15 : (SCENE_BAKED.fill + SCENE_BAKED.face * 0.75) * ground * spot.tone * (1 - 0.25 * g.look.shine)) * s.tone * (1 - eave);
    const row = rows[p] as Uint32Array;
    px[i] = inked(row[1] ?? 0, row[1 + INK.regions] ?? 0, row[1 + INK.regions * 2] ?? 0, k, spot.patch, spot.grime);
    const b = i * POINT_BYTES;
    (data[b] = x), (data[b + 1] = y), (data[b + 2] = z), (data[b + 3] = Math.round(open * 255));
    ints.set(seen.subarray(was * 2, was * 2 + 2), i * 5 + 3);
    ints[i * 5 + 1] = s.region > 0 ? inkCode(s.region, k, spot.patch, spot.grime) : (px[i] as number) | 0xff000000;
    for (let c = 0; c < 3; c++) data[b + 8 + c] = Math.round((f[c]! / fl) * 127) & 255;
    data[b + 11] = (leaf ? 1 : 0) + (step.some((d) => !full[o + d] && !full[o - d]) || (leaf && (s.keep ?? 1) < 1) ? 2 : 0);
    reach = Math.max(reach, Math.hypot(q[0], q[2]));
  });
  return { n, wood: n - leaves, data, cell, at, reach: reach + cell, top: box.max[1] + cell, px };
}

/** Kept for as long as its solids are: a thing's pictures are all painted from the one set. */
const made = new WeakMap<object, Painted>();
/** The pixels of `asm` (the same object each time). */
export function pointsOf(asm: { solids: readonly Solid[]; ppm: number }, top: number): BodyPoints {
  let p = made.get(asm);
  if (!p) made.set(asm, (p = build(asm.solids, asm.ppm, top)));
  return p;
}

/** The picture of `asm` from one side (as `paintSolids` paints it, canvas and all), made of its pixels: far off it is the same thing. */
export function paintPoints(asm: { solids: readonly Solid[]; ppm: number }, psi: number, hand: number, radius: number, top: number, lean: number): Sprite {
  const p = pointsOf(asm, top) as Painted;
  const { ppm } = asm;
  const ca = Math.cos(lean);
  const sa = Math.sin(lean);
  const w = 2 * (Math.ceil(radius * ppm) + 1);
  const base = Math.ceil(radius * sa * ppm);
  const h = Math.max(2, Math.ceil((top * ca + radius * sa) * ppm) + 1 + base);
  const [rx, rz] = [Math.cos(psi), Math.sin(psi)];
  const [fx, fz] = [-Math.sin(psi) * hand, Math.cos(psi) * hand];
  const back = 20;
  const px = new Uint32Array(w * h);
  const code = new Uint32Array(w * h);
  const depth = new Float32Array(w * h).fill(Infinity);
  const facing = new Uint8Array(w * h * 2);
  const ints = new Uint32Array(p.data.buffer);
  const signed = new Int8Array(p.data.buffer);
  const half = 0.5 * p.cell * ppm + 0.12;
  for (let i = 0; i < p.n; i++) {
    const b = i * POINT_BYTES;
    const x = p.at[0] + (p.data[b] as number) * p.cell;
    const y = p.at[1] + (p.data[b + 1] as number) * p.cell;
    const z = p.at[2] + (p.data[b + 2] as number) * p.cell;
    const away = x * fx + z * fz;
    const n0 = (signed[b + 8] as number) / 127;
    const n1 = (signed[b + 9] as number) / 127;
    const n2 = (signed[b + 10] as number) / 127;
    const nf = n0 * fx + n2 * fz;
    if (nf * ca - n1 * sa > 0.45) continue;
    const si = (x * rx + z * rz) * ppm + w / 2;
    const sj = h - base - (away * sa + y * ca) * ppm;
    const d = away * ca - y * sa + back;
    const f = facingBytes(n0 * rx + n2 * rz, nf * sa + n1 * ca);
    const c = ints[i * 5 + 1] as number;
    for (let j = Math.max(0, Math.ceil(sj - half - 0.5)); j <= Math.min(h - 1, Math.floor(sj + half - 0.5)); j++) {
      for (let k = Math.max(0, Math.ceil(si - half - 0.5)); k <= Math.min(w - 1, Math.floor(si + half - 0.5)); k++) {
        // Of two beside each other the one whose middle is nearer the pixel's has it.
        const o = j * w + k;
        const dd = d + Math.max(Math.abs(k + 0.5 - si), Math.abs(j + 0.5 - sj)) * p.cell;
        if (dd >= (depth[o] as number)) continue;
        depth[o] = dd;
        px[o] = p.px[i] as number;
        code[o] = c >>> 24 === 255 ? 0 : c;
        facing[o * 2] = f[0];
        facing[o * 2 + 1] = f[1];
      }
    }
  }
  outline(px, depth, w, h, code);
  return { w, h, px, worldW: w / ppm, worldH: h / ppm, code, shape: shapeOf(px, depth, facing, w, h, ppm, back), ...(base ? { foot: base / ppm } : {}), ...(lean ? { lean } : {}) };
}
