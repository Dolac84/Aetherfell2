// Which country a spot lies in and how far inside it: pure of the seed, read by the climate, the land's shape, its biomes and its folk.
import type { CountryId } from '../../types';
import { CONTENT } from '../../content';
import { fbm, hash2 } from './noise';

/**
 * The world is cut round the middles of a jittered grid of cells, by whichever is nearest once the spot itself has been
 * pushed about by slow noise (so borders wander). The cell round the start is always plain land, and the four
 * straight out from it take the countries in turn, so whichever way a party walks it comes to one. How far inside (0 at the
 * border .. 1) is worked out at the corners of 64 m squares and drawn between them.
 */
const NODE = 64;
const SIZE = 1 << 16;
/** No country: plain land. */
const NONE = -1;

let seedOf = Number.NaN;
let table: typeof CONTENT.countries | undefined;
let ids: CountryId[] = [];
let ring: number[] = [];
const keys = new Float64Array(SIZE);
const which = new Int8Array(SIZE);
const share = new Float32Array(SIZE);
const cells = new Map<number, number>();

function reset(seed: number): void {
  if (table !== CONTENT.countries) (table = CONTENT.countries), (ids = Object.keys(table));
  seedOf = seed;
  square.i = square.j = Number.NaN;
  keys.fill(Number.NaN);
  cells.clear();
  // The four by the start, dealt out by the seed.
  ring = ids.map((_, i) => i).sort((a, b) => hash2(seed + CONTENT.world.countries.salt + 1, a, 0) - hash2(seed + CONTENT.world.countries.salt + 1, b, 0));
}

/** The country of cell (i, j). */
function cellOf(i: number, j: number): number {
  const C = CONTENT.world.countries;
  const r = Math.max(Math.abs(i), Math.abs(j));
  if (r === 0 || !ids.length) return NONE;
  if (r === 1) return i !== 0 && j !== 0 ? NONE : (ring[(i === 1 ? 0 : j === 1 ? 1 : i === -1 ? 2 : 3) % ring.length] ?? NONE);
  const key = (i + 4096) * 8192 + (j + 4096);
  const had = cells.get(key);
  if (had !== undefined) return had;
  const out = hash2(seedOf + C.salt + 2, i, j) < C.plain ? NONE : Math.floor(hash2(seedOf + C.salt + 3, i, j) * ids.length);
  cells.set(key, out);
  return out;
}

/** Works out one corner of the squares into its slot. */
function node(i: number, j: number): number {
  const slot = (i & 255) | ((j & 255) << 8);
  const key = (i + 2 ** 24) * 2 ** 25 + (j + 2 ** 24);
  if (keys[slot] === key) return slot;
  const C = CONTENT.world.countries;
  const x = i * NODE;
  const y = j * NODE;
  const wx = (x + (fbm(seedOf + C.warp.salt, x / C.warp.scale, y / C.warp.scale, 3) - 0.5) * 2 * C.warp.by) / C.cell;
  const wy = (y + (fbm(seedOf + C.warp.salt + 1, x / C.warp.scale, y / C.warp.scale, 3) - 0.5) * 2 * C.warp.by) / C.cell;
  const ci = Math.round(wx);
  const cj = Math.round(wy);
  let near = Infinity;
  let mine = NONE;
  const d: number[] = [];
  const c: number[] = [];
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const gi = ci + a;
      const gj = cj + b;
      const home = gi === 0 && gj === 0;
      const px = gi + (home ? 0 : (hash2(seedOf + C.salt + 4, gi, gj) - 0.5) * 2 * C.stray);
      const py = gj + (home ? 0 : (hash2(seedOf + C.salt + 5, gi, gj) - 0.5) * 2 * C.stray);
      const at = Math.hypot(wx - px, wy - py);
      const k = cellOf(gi, gj);
      d.push(at);
      c.push(k);
      if (at < near) [near, mine] = [at, k];
    }
  let other = Infinity;
  for (let n = 0; n < d.length; n++) if (c[n] !== mine && (d[n] as number) < other) other = d[n] as number;
  const t = Math.min(1, Math.max(0, (((other - near) / 2) * C.cell) / C.fade));
  keys[slot] = key;
  which[slot] = mine;
  share[slot] = mine === NONE ? 0 : t * t * (3 - 2 * t);
  return slot;
}

/** The corners of the last square asked in (ground is asked for in runs), and whether all of it is plain. */
const square = { i: Number.NaN, j: Number.NaN, plain: true, which: [NONE, NONE, NONE, NONE], share: [0, 0, 0, 0] };
function corners(i: number, j: number): typeof square {
  square.i = i;
  square.j = j;
  square.plain = true;
  for (let k = 0; k < 4; k++) {
    const s = node(i + (k & 1), j + (k >> 1));
    square.which[k] = which[s] as number;
    if ((square.share[k] = share[s] as number) > 0) square.plain = false;
  }
  return square;
}

/** The last spot asked: everything about one spot (its climate, shape and biome) asks in turn. */
const last = { x: Number.NaN, y: Number.NaN, seed: Number.NaN, id: NONE, share: 0 };
function look(seed: number, x: number, y: number): typeof last {
  if (last.x === x && last.y === y && last.seed === seed && table === CONTENT.countries) return last;
  if (seed !== seedOf || table !== CONTENT.countries) reset(seed);
  const fx = x / NODE;
  const fy = y / NODE;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const q = square.i === i && square.j === j ? square : corners(i, j);
  // Between two countries lies a border where neither has a share, so whichever the corners name most of is all there is.
  let id = NONE;
  let sum = 0;
  if (!q.plain) {
    const u = fx - i;
    const v = fy - j;
    let best = 0;
    for (let k = 0; k < 4; k++) {
      const w = (k & 1 ? u : 1 - u) * (k >> 1 ? v : 1 - v) * (q.share[k] as number);
      if (w <= 0) continue;
      const n = q.which[k] as number;
      if (n === id) sum += w;
      else if (w > best) (id = n), (sum = w);
      best = Math.max(best, w);
    }
  }
  last.x = x;
  last.y = y;
  last.seed = seed;
  last.id = id;
  last.share = sum;
  return last;
}

/** The country a spot lies in and how far inside it (0..1), or null on plain land. */
export function countryAt(seed: number, x: number, y: number): { id: CountryId; share: number } | null {
  const l = look(seed, x, y);
  return l.id === NONE || l.share <= 0 ? null : { id: ids[l.id] as CountryId, share: l.share };
}

/** How far inside country `id` a spot is (0: outside it). */
export function countryShare(seed: number, x: number, y: number, id: CountryId): number {
  const l = look(seed, x, y);
  return l.id !== NONE && ids[l.id] === id ? l.share : 0;
}

/** Whether a spot has a country's own land, folk and ways (past its border), and which. */
export function countryOf(seed: number, x: number, y: number): CountryId | undefined {
  const l = look(seed, x, y);
  return l.id !== NONE && l.share >= CONTENT.world.countries.edge ? ids[l.id] : undefined;
}

/** How far inside a country, any country, a spot is (0..1). */
export function countryIn(seed: number, x: number, y: number): number {
  const l = look(seed, x, y);
  return l.id === NONE ? 0 : l.share;
}

/** What the country of a spot adds to its warmth or its wetness. */
export function countryShift(seed: number, x: number, y: number, of: 'warm' | 'wet'): number {
  const l = look(seed, x, y);
  return l.id === NONE ? 0 : l.share * (CONTENT.countries[ids[l.id] as CountryId]?.[of] ?? 0);
}

/** The middles of the countries whose cells lie within `reach` cells of the one this spot is nearest to: for talk of what lies which way. */
export function countriesRound(seed: number, x: number, y: number, reach = 2): { id: CountryId; x: number; y: number }[] {
  if (seed !== seedOf || table !== CONTENT.countries) reset(seed);
  const C = CONTENT.world.countries;
  const ci = Math.round(x / C.cell);
  const cj = Math.round(y / C.cell);
  const out: { id: CountryId; x: number; y: number }[] = [];
  for (let j = cj - reach; j <= cj + reach; j++)
    for (let i = ci - reach; i <= ci + reach; i++) {
      const k = cellOf(i, j);
      if (k === NONE) continue;
      out.push({ id: ids[k] as CountryId, x: (i + (hash2(seed + C.salt + 4, i, j) - 0.5) * 2 * C.stray) * C.cell, y: (j + (hash2(seed + C.salt + 5, i, j) - 0.5) * 2 * C.stray) * C.cell });
    }
  return out;
}
