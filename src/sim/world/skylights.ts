// Holes in the roofs of tall underworld halls, open up to the land: where they are, which tiles are open, the pit up top
import { shapesNear } from './siteShape';
import type { Chunk, RealmDef } from '../../types';
import { CHUNK_SIZE } from '../../types';
import { TILES, tileCode } from '../../content/tiles';
import { CONTENT, latticeRealmDef } from '../../content';
import { hash2, valueNoise } from './noise';
import { landOf } from './terrain';
import { wayHit } from './roads';
import { nodeKey, PITCH, planFor } from './underPlan';
import { dugAt, hall, hasHall, underFloor } from './underSpot';
import { inHall } from './underRooms';
import { tierPlan } from './underTiers';

/**
 * Some tall halls of the underworld (`lattice.skylights`) have a hole in the roof right up to the land: a ragged hole over
 * the middle (in a tiered hall, over its open well) and a few cracks running from it, all a pure function of the seed, so
 * every machine opens the same ones. Under the land, underworld.ts leaves their roof open and lines the shaft with rock;
 * on the land, chunkgen.ts lays the same tiles as a sinkhole and fissures, the ground sunk round them (`skySink`). The
 * land over one is kept clear: no place (and so no barrow), way or water within `clear` m. Sun, moon and rain come in
 * through them as they do anywhere open (render/env.ts, render/lighting.ts, volume.openSky).
 */
export type Skylights = NonNullable<NonNullable<RealmDef['lattice']>['skylights']>;

export interface Skylight {
  /** Middle of the hole (metres), its radius, and the hall's clear height under it. */
  cx: number;
  cy: number;
  r: number;
  ceil: number;
  /** The hall it opens (node), for anything that wants the room's bounds. */
  i: number;
  j: number;
  hx: number;
  hy: number;
  cracks: { angle: number; len: number; wob: number }[];
}

/** Where a shaft opens at its top, down in the realm beneath (m). */
export function shaftTop(s: Skylight): number {
  const L = latticeRealmDef(CONTENT)?.lattice;
  return underFloor() + Math.round(s.ceil) + (L?.shell ?? 2) + (L?.skylights?.chimney ?? 0);
}

/** How deep the rain pool under a hole is at tile (x, y) (metres below the floor; 0: none). Wide enough that a body dropping straight down any part of the hole lands in it. */
export function poolAt(seed: number, x: number, y: number): number {
  const S = skylightDef();
  if (!S) return 0;
  const s = skylightOf(seed, Math.floor(x / PITCH), Math.floor(y / PITCH));
  return s && Math.hypot(x + 0.5 - s.cx, y + 0.5 - s.cy) < s.r * 1.2 + S.pool.rim ? S.pool.depth : 0;
}

export const skylightDef = (): Skylights | undefined => latticeRealmDef(CONTENT)?.lattice?.skylights;

/**
 * The land a chunk's skylights read (openSkylights asks the halls round its middle, and each that may hold one checks the
 * ways and water round it), a box a hall: what chunk building readies first, so no way or plan is worked out all at once.
 * Only the cheap roll is asked here, so the box may hold halls that turn out to have no skylight.
 */
export function skylightLand(seed: number, x0: number, y0: number, x1: number, y1: number): [number, number, number, number][] {
  const S = skylightDef();
  const out: [number, number, number, number][] = [];
  if (!S) return out;
  const reach = S.clear + S.radius[1] + S.crackLen[1];
  const n = Math.ceil((CHUNK_SIZE + PITCH) / PITCH);
  const ci = Math.floor((x0 + x1) / 2 / PITCH);
  const cj = Math.floor((y0 + y1) / 2 / PITCH);
  for (let j = cj - n; j <= cj + n; j++) {
    for (let i = ci - n; i <= ci + n; i++) {
      if (hash2(seed + 4601, i, j) < S.share) out.push([i * PITCH - reach, j * PITCH - reach, (i + 1) * PITCH + reach, (j + 1) * PITCH + reach]);
    }
  }
  return out;
}

const cache = new Map<number, Skylight | null>();
let cacheSeed = Number.NaN;

/** The skylight of the hall of node (i, j), or null. */
export function skylightOf(seed: number, i: number, j: number): Skylight | null {
  const S = skylightDef();
  if (!S) return null;
  if (seed !== cacheSeed || cache.size > 8192) {
    cache.clear();
    cacheSeed = seed;
  }
  const k = nodeKey(i, j);
  let s = cache.get(k);
  if (s === undefined) {
    s = make(seed, i, j, S);
    cache.set(k, s);
  }
  return s;
}

function make(seed: number, i: number, j: number, S: Skylights): Skylight | null {
  if (!(hash2(seed + 4601, i, j) < S.share) || !hasHall(seed, i, j) || planFor(seed, i, j).boost.has(nodeKey(i, j))) return null;
  const h = hall(seed, i, j);
  if (Math.min(h.hx, h.hy) < S.minHall) return null;
  const mid = dugAt(seed, h.cx, h.cy);
  if (mid.spot !== 'hall' || mid.ceil < S.minCeil) return null;
  // In a tiered hall the hole stands over the open well, so the light falls all the way to the floor.
  const g = inHall(seed, h.cx, h.cy);
  const tp = g ? tierPlan(seed, g) : null;
  const room = tp ? Math.min(tp.W, tp.D) / 2 - tp.band - 0.5 : Math.min(h.hx, h.hy) - 1.8;
  const [lo, hi] = S.radius;
  const r = Math.min(room, lo + hash2(seed + 4602, i, j) * (hi - lo));
  if (r < 1) return null;
  // The land over it stays clear of places (their barrows too), ways and water.
  const land = landOf(seed);
  const px = h.cx + 0.5;
  const py = h.cy + 0.5;
  const reach = S.clear + r + S.crackLen[1];
  for (const site of shapesNear(seed, px, py, (x, y) => land.rawGround(x, y, 3))) if (Math.hypot(px - site.cx, py - site.cy) < site.radius + reach) return null;
  const q = reach / 2;
  for (let oy = -q; oy <= q; oy += q) for (let ox = -q; ox <= q; ox += q) if (wayHit(land, px + ox, py + oy, q * 1.5)) return null;
  if (land.waterNear(px, py, reach)) return null;
  // Nor does one open in the sea bed: its solid tiles would stand in every keel's way, and no sun reaches down there.
  const dry = 1.5;
  for (const [ox, oy] of [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]] as const) if (land.rawGround(px + ox, py + oy, 3) < dry) return null;
  const n = S.cracks[0] + Math.floor(hash2(seed + 4603, i, j) * (S.cracks[1] - S.cracks[0] + 1));
  const cracks: Skylight['cracks'] = [];
  for (let c = 0; c < n; c++) {
    const angle = (hash2(seed + 4604 + c, i, j) + c / n) * Math.PI * 2;
    const len = S.crackLen[0] + hash2(seed + 4610 + c, i, j) * (S.crackLen[1] - S.crackLen[0]);
    cracks.push({ angle, len, wob: hash2(seed + 4616 + c, i, j) * 100 });
  }
  return { cx: px, cy: py, r, ceil: mid.ceil, i, j, hx: h.hx, hy: h.hy, cracks };
}

/** What of the roof over tile (x, y) is open to the sky: 0 none, 1 the hole, 2 a crack. */
export function skyOpening(seed: number, x: number, y: number): 0 | 1 | 2 {
  if (!skylightDef()) return 0;
  const s = skylightOf(seed, Math.floor(x / PITCH), Math.floor(y / PITCH));
  if (!s) return 0;
  const dx = x + 0.5 - s.cx;
  const dy = y + 0.5 - s.cy;
  // Cracks stay a tile inside the hall's walls.
  if (Math.abs(dx) > s.hx - 0.5 || Math.abs(dy) > s.hy - 0.5) return 0;
  const d = Math.hypot(dx, dy);
  if (d < s.r * (0.8 + 0.4 * valueNoise(seed + 4620, x / 2.3, y / 2.3))) return 1;
  for (const c of s.cracks) {
    const ux = Math.cos(c.angle);
    const uy = Math.sin(c.angle);
    const along = dx * ux + dy * uy;
    if (along < s.r * 0.6 || along > s.r + c.len) continue;
    const off = (valueNoise(seed + 4621, c.wob + along / 2.5, 0.5) - 0.5) * 1.6;
    if (Math.abs(dx * -uy + dy * ux - off) < 0.55) return 2;
  }
  return 0;
}

/**
 * The shaft over tile (x, y), for the roof there: `lining` when the tile stands round a shaft (its rock rises `chimney` m
 * more), and `open` m above the roof's underside where the widening shaft (`flare`) has eaten up to it (Infinity: not
 * reached). A hole or crack tile is open from the bottom (skyOpening).
 */
export function shaftAt(seed: number, x: number, y: number): { lining: boolean; open: number } {
  const S = skylightDef();
  if (!S) return NONE;
  // A big hall's edge can stand in the next node's square, so look round it too.
  const ni = Math.floor(x / PITCH);
  const nj = Math.floor(y / PITCH);
  let s: Skylight | null = null;
  for (let j = nj - 1; j <= nj + 1; j++) for (let i = ni - 1; i <= ni + 1; i++) {
    const t = skylightOf(seed, i, j);
    if (t && (!s || Math.hypot(x + 0.5 - t.cx, y + 0.5 - t.cy) < Math.hypot(x + 0.5 - s.cx, y + 0.5 - s.cy))) s = t;
  }
  if (!s) return NONE;
  const dx = x + 0.5 - s.cx;
  const dy = y + 0.5 - s.cy;
  const d = Math.hypot(dx, dy);
  const wide = s.r + S.wide;
  const top = wide + (S.chimney + (latticeRealmDef(CONTENT)?.lattice?.shell ?? 2)) * S.flare;
  if (d > top + 1.5) return NONE;
  // The rim keeps a metre of rock at least; the shaft stays inside the hall's walls.
  const inside = Math.abs(dx) <= s.hx - 0.5 && Math.abs(dy) <= s.hy - 0.5;
  return { lining: true, open: !inside || d > top ? Infinity : d <= wide ? 0 : S.flare > 0 ? Math.max(1, (d - wide) / S.flare) : Infinity };
}
const NONE = { lining: false, open: Infinity };

/** The skylights whose hall lies within `reach` m of (x, y). */
export function skylightsNear(seed: number, x: number, y: number, reach: number): Skylight[] {
  const out: Skylight[] = [];
  if (!skylightDef()) return out;
  const n = Math.ceil(reach / PITCH);
  const ci = Math.floor(x / PITCH);
  const cj = Math.floor(y / PITCH);
  for (let j = cj - n; j <= cj + n; j++) {
    for (let i = ci - n; i <= ci + n; i++) {
      const s = skylightOf(seed, i, j);
      if (s && Math.hypot(s.cx - x, s.cy - y) <= reach) out.push(s);
    }
  }
  return out;
}

/** 1 under a skylight's hole, falling to 0 at `reach` m out from its rim: how near the sky is, down here. */
export function skyNearness(seed: number, x: number, y: number, reach: number): number {
  let k = 0;
  for (const s of skylightsNear(seed, x, y, reach + 3)) k = Math.max(k, 1 - Math.max(0, Math.hypot(s.cx - x, s.cy - y) - s.r) / reach);
  return Math.max(0, k);
}

/** How far the land is sunk at corner point (x, y) over a skylight (metres): a funnel down into the hole, a shallow line along a crack. */
export function skySink(seed: number, x: number, y: number): number {
  const S = skylightDef();
  if (!S) return 0;
  const s = skylightOf(seed, Math.floor(x / PITCH), Math.floor(y / PITCH));
  if (!s) return 0;
  const d = Math.hypot(x - s.cx, y - s.cy);
  if (d > s.r + s.cracks.reduce((m, c) => Math.max(m, c.len), 0) + 2) return 0;
  const hole = d < s.r ? S.sink : d < s.r + 1.5 ? S.sink * (1 - (d - s.r) / 1.5) ** 2 : 0;
  // A crack's line lowers the corners on it a little (the tiles beside it share their corners).
  let crack = 0;
  for (let k = 0; k < 4 && crack === 0; k++) {
    const tx = Math.floor(x - (k & 1));
    const ty = Math.floor(y - (k >> 1));
    if (skyOpening(seed, tx, ty) === 2) crack = Math.min(0.5, S.sink * 0.2);
  }
  return Math.max(hole, crack);
}

/** The land over skylights in chunk `c` (after its tiles are laid): the hole and its cracks, the ground sunk round them, boulders on the rim. */
export function openSkylights(c: Chunk, seed: number): void {
  const S = skylightDef();
  if (!S) return;
  const ox = c.cx * CHUNK_SIZE;
  const oy = c.cy * CHUNK_SIZE;
  if (!skylightsNear(seed, ox + CHUNK_SIZE / 2, oy + CHUNK_SIZE / 2, CHUNK_SIZE + PITCH).length) return;
  const W = CHUNK_SIZE + 1;
  for (let j = 0; j <= CHUNK_SIZE; j++) for (let i = 0; i <= CHUNK_SIZE; i++) c.height[j * W + i] = (c.height[j * W + i] ?? 0) - skySink(seed, ox + i, oy + j);
  const hole = tileCode(S.hole);
  const crack = tileCode(S.crack);
  const rim = tileCode(S.rim);
  for (let j = 0; j < CHUNK_SIZE; j++) {
    for (let i = 0; i < CHUNK_SIZE; i++) {
      const x = ox + i;
      const y = oy + j;
      const o = skyOpening(seed, x, y);
      let kind = o === 1 ? hole : o === 2 ? crack : null;
      if (kind === null && hash2(seed + 4630, x, y) < 0.35 && [skyOpening(seed, x - 1, y), skyOpening(seed, x + 1, y), skyOpening(seed, x, y - 1), skyOpening(seed, x, y + 1)].includes(1)) kind = rim;
      if (kind === null) continue;
      const k = j * CHUNK_SIZE + i;
      c.kind[k] = kind;
      c.fuel[k] = TILES[kind].fuel;
    }
  }
}
