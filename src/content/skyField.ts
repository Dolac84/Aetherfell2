// Where the clouds are: one pure function of the sky data, the wind's drift, the air mass and a map spot (rain, shade, sky and fog agree).
/**
 * Every layer's cloud over a spot (its column) comes from a small tileable pattern, shifted by how much of the sky the
 * layer covers there; that cover follows how wet the air over the spot is (skyWeather.ts `wetAt`), and the air, the
 * pattern and all, rides the wind. So the sim (does it rain here?), the renderer (gpu/gpuSkyMap.ts runs the same rule
 * in GLSL) and every friend's game agree. Heaps get their 3D shape from `shape` (flat base, dome top, round lumps).
 */
import type { CloudLayerDef, SkyDef, WeatherState } from '../types';
import { GROUND_MAX, airGround, airMoisture, airWater } from './airWet';
import { N, cloudPattern, mixed } from './cloudPatterns';
import { SKY } from './sky';
import { rainFrom, wetAt } from './skyWeather';

/** How much a fully wet or dry spot moves a layer's cloud edge (pattern units), at `wet` 1. */
export const MOIST_SHIFT = 0.5;
/** A flat sheet (no thickness) is kept as a slab this tall (metres). */
export const FLAT = 30;
/** How far into a cloud's edge (pattern units, past the soft edge) its top reaches full height: heaps rise to a rounded middle. */
export const DOME = 0.25;

/** Share of the sky a layer covers where the air is this wet (0..1). */
export function layerCover(layer: CloudLayerDef, wet: number): number {
  const c = layer.cover;
  return Math.max(0, Math.min(1, c.base + c.perCloud * wet + c.perRain * stormOf(wet)));
}

/** How stormy air this wet is (0..1): only the wettest cores of the air mass. */
export function stormOf(wet: number): number {
  const k = Math.max(0, Math.min(1, (wet - SKY.mass.storm) / (1 - SKY.mass.storm)));
  return k * k * (3 - 2 * k);
}

/** Where a layer's cloud edge sits before the land shifts it (pattern units): set by the cover, so `cover` really is the share of sky. */
export function layerEdge(layer: CloudLayerDef, cover: number): number {
  return levelFor(layer, 1 - cover) - Math.max(0.01, layer.softness) / 2;
}

/** Lowest base and highest top any cloud of a layer reaches (metres), the land's lift included. */
export function layerSpan(L: CloudLayerDef): [number, number] {
  const g = L.land;
  const th = (L.thickness ?? 0) <= 0 ? FLAT : L.thickness ?? 0;
  return g ? [L.height - g.dry, L.height + g.dry + g.ground * GROUND_MAX + th * (1 + g.grow)] : [L.height, L.height + th];
}

/** A layer's cloud over one spot: `e` how far past its edge (pattern units, <= 0 clear), its base `lo` and thickness `th` (metres), the air's wetness. */
export interface Column { e: number; lo: number; th: number; wet: number }

/** The column of one layer over a spot (gpuSkyMap fills the same per map texel). */
export function column(L: CloudLayerDef, w: WeatherState, x: number, y: number): Column {
  const wet = wetAt(w, x, y);
  const cover = layerCover(L, wet);
  const th0 = (L.thickness ?? 0) <= 0 ? FLAT : L.thickness ?? 0;
  const g = L.land;
  const mo = airMoisture(x, y);
  const gr = airGround(x, y);
  const lo = g ? L.height + g.dry * (0.5 - mo) * 2 + g.ground * gr : L.height;
  const th = g ? th0 * (1 + g.grow * Math.max(-1, Math.min(1, (mo - 0.5) * 2 + gr / 600))) : th0;
  if (cover <= 0) return { e: -1, lo, th, wet };
  const t = layerEdge(L, cover) - (g ? (g.hills * gr) / 1000 : 0) - (L.wet ? L.wet * (mo - 0.5) * MOIST_SHIFT : 0) - (L.water ? L.water * airWater(x, y) * SKY.damp.shift : 0);
  const u = ((x - (w.drift?.x ?? 0)) / (L.scale * (L.stretch ?? 1))) * (N / 4);
  const v = ((y - (w.drift?.y ?? 0)) / L.scale) * (N / 4);
  return { e: mixed(cloudPattern(L), u, v) - t, lo, th, wet };
}

/** Column density (0..1) for a column's `e`: the soft edge. */
export function densOf(L: CloudLayerDef, e: number): number {
  const k = e / Math.max(0.01, L.softness);
  return k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
}

/** Cloud thickness of one layer over a map spot, 0 (clear) .. 1 (thick). */
export function layerDensity(L: CloudLayerDef, w: WeatherState, x: number, y: number): number {
  return densOf(L, column(L, w, x, y).e);
}

const levels = new WeakMap<CloudLayerDef, Float32Array>();

/** The 101 pattern levels of a layer: entry k is the value below which k% of the sky lies (gpuSkyMap uploads it). */
export function levelTable(layer: CloudLayerDef): Float32Array {
  let l = levels.get(layer);
  if (!l) {
    const p = cloudPattern(layer);
    const M = 160;
    const vals = new Float32Array(M * M);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) vals[j * M + i] = mixed(p, i * 1.37 + 0.31, j * 1.37 + 0.73);
    vals.sort();
    l = new Float32Array(101);
    for (let k = 0; k <= 100; k++) l[k] = vals[Math.min(vals.length - 1, Math.floor((k / 100) * vals.length))] ?? 0;
    levels.set(layer, l);
  }
  return l;
}

/** The mixed value below which share `q` of the sky lies (q 0..1). */
export function levelFor(layer: CloudLayerDef, q: number): number {
  const l = levelTable(layer);
  const f = Math.max(0, Math.min(1, q)) * 100;
  const k = Math.min(99, Math.floor(f));
  const a = l[k] ?? 0;
  const b = l[k + 1] ?? 1;
  // Fully covered: drop the threshold below the lowest value so softness still reads as solid.
  return q >= 1 ? a - 1 : a + (b - a) * (f - k);
}

/** A whole-number hash of a 3D lattice point to 0..1 (the GLSL hash3 is the same bit for bit). */
export function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(seed, 0x165667b1);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 8) / 16777216;
}
/** Smooth 3D value noise (0..1); `wrap` > 0 repeats it every `wrap` lattice steps (the GPU's lump texture). */
export function noise3(x: number, y: number, z: number, seed: number, wrap = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const s = (f: number): number => f * f * (3 - 2 * f);
  const fx = s(x - ix);
  const fy = s(y - iy);
  const fz = s(z - iz);
  const l = (a: number, b: number, f: number): number => a + (b - a) * f;
  const m = (v: number): number => (wrap > 0 ? ((v % wrap) + wrap) % wrap : v);
  const at = (i: number, j: number, k: number): number => hash3(m(ix + i), m(iy + j), m(iz + k), seed);
  return l(l(l(at(0, 0, 0), at(1, 0, 0), fx), l(at(0, 1, 0), at(1, 1, 0), fx), fy), l(l(at(0, 0, 1), at(1, 0, 1), fx), l(at(0, 1, 1), at(1, 1, 1), fx), fy), fz);
}
/** Lattice size and seed of the repeating lump noise (gpuSkyMap builds its 3D texture from the same hashes). */
export const LUMP_WRAP = 64;
export const LUMP_SEED = 7;
/** Where a layer reads the lump noise (so layers never share lumps). */
export function lumpShift(L: CloudLayerDef): [number, number, number] {
  return [(L.seed * 13.7) % 64, (L.seed * 7.3) % 64, (L.seed * 3.1) % 64];
}

/** Round lumps in 3D (0..1): two sizes, a sixth and a fourteenth of the layer's shapes, the same size up as across. */
function lumps(L: CloudLayerDef, w: WeatherState, x: number, y: number, z: number): number {
  const [ox, oy, oz] = lumpShift(L);
  const u = (x - (w.drift?.x ?? 0)) / (L.scale * (L.stretch ?? 1));
  const v = (y - (w.drift?.y ?? 0)) / L.scale;
  const h = z / L.scale;
  const n = (a: number, b: number, c: number): number => noise3(a, b, c, LUMP_SEED, LUMP_WRAP);
  return n(u * 6 + ox, v * 6 + oy, h * 6 + oz) * 0.65 + n(u * 14 + oy, v * 14 + oz, h * 14 + ox) * 0.35;
}

/**
 * Density of cloud at height `z` in a layer over a spot whose column is `c`: flat base, a rounded top rising toward the
 * cloud's thick middle (a dome), round 3D lumps on its sides and top. Flat layers are just the column density.
 */
export function shape(L: CloudLayerDef, w: WeatherState, c: Column, x: number, y: number, z: number): number {
  const hf = (z - c.lo) / c.th;
  if (hf < 0 || hf > 1 || c.e <= 0) return 0;
  const d = densOf(L, c.e);
  if ((L.thickness ?? 0) <= 0) return d;
  const soft = Math.max(0.01, L.softness);
  const r = Math.min(1, c.e / (soft + DOME));
  const tower = L.tower ?? 0;
  const top = 1 - tower + tower * r * (2 - r);
  const edge = (top - hf) / 0.22 + (lumps(L, w, x, y, z) - 0.5) * (L.billow ?? 0.6);
  if (edge <= 0) return 0;
  const body = edge >= 1 ? 1 : edge * edge * (3 - 2 * edge);
  return Math.min(1, d * 1.15) * body * Math.min(1, hf / 0.05);
}

/** Cloud density of the air at one point (0..1+, every layer and falling rain) and its brightness: what you stand in. */
export function airAt(sky: SkyDef, w: WeatherState, x: number, y: number, z: number): { dens: number; lite: number } {
  let dens = 0;
  let lite = 0;
  for (const L of sky.layers) {
    const [lo0, hi0] = layerSpan(L);
    if (z >= hi0 || (z < lo0 && !L.rain)) continue;
    const c = column(L, w, x, y);
    const d = shape(L, w, c, x, y, z) * L.opacity;
    dens += d;
    lite += d * ((L.tint[0] + L.tint[1] + L.tint[2]) / 765) * (1 - L.belly * (0.55 + 0.45 * c.wet) * (1 - (z - c.lo) / c.th));
    if (L.rain && z < c.lo) {
      // Falling rain: a curtain from the cloud's base down, as dense as the march draws it.
      const v = (sky.rain.veil * rainFrom(densOf(L, c.e), c.wet)) / sky.look.ext;
      dens += v;
      lite += v * sky.rain.lite;
    }
  }
  return { dens, lite: dens > 0 ? lite / dens : 1 };
}
