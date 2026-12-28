// Running water: which way and how fast the water runs at a spot and how white it is, from the lean of its surface (physics, picture and spray share it); and the open sea's swell.
import type { CurrentRules, SwellRules } from './defs';
import type { ReadonlyTiles } from './tiles';

/** The current at a spot: velocity (m/s), white water 0..1 (rapids, falls) and the surface's lean (m per m). */
export interface Current {
  x: number;
  y: number;
  rush: number;
  drop: number;
}

export const ease = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type Waters = Pick<ReadonlyTiles, 'waterLevel' | 'ground' | 'info' | 'flood'>;

/** The open, unfrozen water surface here, or NaN. */
export function surfaceAt(tiles: Waters, x: number, y: number): number {
  const lvl = tiles.waterLevel(x, y);
  if (tiles.ground(x, y) >= lvl) return Number.NaN;
  const info = tiles.info(x, y);
  return info.level && !info.liquid ? Number.NaN : lvl;
}

/** Lean of the surface between two neighbours `k` m either side, or one side where the other is bank. */
function lean(hi: number, lo: number, h0: number, k: number): number {
  if (!Number.isNaN(hi) && !Number.isNaN(lo)) return (hi - lo) / (2 * k);
  if (!Number.isNaN(hi)) return (hi - h0) / k;
  if (!Number.isNaN(lo)) return (h0 - lo) / k;
  return 0;
}

const RING: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];
/** About how far (m) the bank is, looked for in 1 m rings out to `reach` (the terrain shader looks the same way). */
function bankDistance(tiles: Waters, reach: number, x: number, y: number): number {
  for (let s = 1; s <= reach; s++) for (const [dx, dy] of RING) if (Number.isNaN(surfaceAt(tiles, x + dx * s, y + dy * s))) return s - 0.5;
  return reach;
}

/**
 * Fills `out` with the current at (x, y) and returns true, or false off open water. The water runs down its surface's
 * lean, read 2 m either way (the terrain shader reads the same neighbours, so what you see is what carries you):
 * lakes are level and still, a river runs at `speed`, its steep stretches rush white and faster; near the bank
 * (`bank` m) it slows and calms.
 */
export function waterCurrent(tiles: Waters, c: CurrentRules, x: number, y: number, out: Current): boolean {
  out.x = out.y = out.rush = out.drop = 0;
  const h0 = surfaceAt(tiles, x, y);
  if (Number.isNaN(h0)) return false;
  const K = 2;
  const dx = lean(surfaceAt(tiles, x + K, y), surfaceAt(tiles, x - K, y), h0, K);
  const dy = lean(surfaceAt(tiles, x, y + K), surfaceAt(tiles, x, y - K), h0, K);
  const m = Math.hypot(dx, dy);
  if (m < 1e-5) return true;
  out.drop = m;
  const near = ease(0, c.bank, bankDistance(tiles, c.bank, x, y));
  const flood = tiles.flood();
  const rush = ease(c.rush[0], c.rush[1], m) * near;
  out.rush = Math.min(1, rush * flood);
  const v = (flood * c.speed * ease(c.steep[0], c.steep[1], m) * (1 + rush * (c.rushSpeed - 1)) * near) / m;
  out.x = -dx * v;
  out.y = -dy * v;
  return true;
}

/** Water over a tile's corner (x, y), the one rule chunks and the drawn ground share (a tile is water when its own
 * corner is): a river or lake over its bed (`level`: its surface where one covers the spot), or the sea; NaN when dry. */
export function cornerWater(ground: number, level: number | undefined): number {
  if (level !== undefined && level > ground) return level;
  return ground < 0 ? 0 : NaN;
}

/** A dry corner beside water takes the lowest water of the three tiles west, north and north-west that share it (NaN:
 * none), so banks meet the water on one line, drawn and walked alike. */
export function shoreLevel(a: number, b: number, c: number): number {
  const m = Math.min(Number.isNaN(a) ? Infinity : a, Number.isNaN(b) ? Infinity : b, Number.isNaN(c) ? Infinity : c);
  return m < Infinity ? m : NaN;
}

/** One running wave: its crest height, the way it runs (wave number along x and y) and where in its cycle it is. */
export interface SwellWave {
  amp: number;
  kx: number;
  ky: number;
  ph: number;
}

/** How high the open sea runs in this wind, under this much rain (0..1). */
export const swellHeight = (r: SwellRules, wind: { x: number; y: number }, rain: number): number => (r.base + Math.hypot(wind.x, wind.y) * r.wind) * (1 + r.storm * Math.min(1, rain));

/** The sea's waves at a moment (seconds): the sim floats on these and the water is drawn with them. */
export function swellWaves(r: SwellRules, wind: { x: number; y: number }, rain: number, seconds: number): SwellWave[] {
  const h = swellHeight(r, wind, rain);
  const w = Math.hypot(wind.x, wind.y) || 1;
  const n = r.waves.length;
  return r.waves.map((len, i) => {
    const a = (i / n) * Math.PI * 2;
    const c = Math.max(0, (Math.cos(a) * wind.x + Math.sin(a) * wind.y) / w);
    const k = (Math.PI * 2) / len;
    return { amp: (h * c * c * 4) / n, kx: Math.cos(a) * k, ky: Math.sin(a) * k, ph: -((Math.sqrt(9.8 * k) * seconds) % (Math.PI * 2)) };
  });
}

/** How much of the swell runs here: only the sea (level 0) carries it, unfrozen, and it dies away toward the bank. */
export function swellShare(tiles: Waters, r: SwellRules, x: number, y: number): number {
  if (surfaceAt(tiles, x, y) !== 0) return 0;
  return ease(0, r.shore, bankDistance(tiles, r.shore, x, y));
}

/** Height of the waves over the still water at (x, y), at full share. */
export function swellAt(waves: readonly SwellWave[], x: number, y: number): number {
  let h = 0;
  for (const s of waves) if (s.amp > 0.001) h += s.amp * Math.sin(s.kx * x + s.ky * y + s.ph);
  return h;
}
