// Where the clouds are: one pure function of the sky data, the weather and a map spot (rain, shade, sky and fog agree).
/**
 * Where the clouds are. One pure function of the sky data, the weather (cover, storminess, how far
 * the wind has carried them) and a spot on the map, so the simulation (does it rain here?), the
 * renderer (what does the sky look like?) and every friend's game all agree. Each layer's shapes come
 * from a small tileable pattern made once from its seed.
 */
import type { CloudLayerDef, SkyDef, WeatherState } from '../types';
import { GROUND_MAX, airGround, airMoisture, airWater } from './airWet';
import { N, cloudPattern, mixed } from './cloudPatterns';
import { SKY } from './sky';

/** How much a fully wet or dry spot moves a layer's cloud edge (pattern units), at `wet` 1. */
export const MOIST_SHIFT = 0.5;

/** Share of the sky this layer covers right now (0..1). */
export function layerCover(layer: CloudLayerDef, w: WeatherState): number {
  const c = layer.cover;
  return Math.max(0, Math.min(1, c.base + c.perCloud * w.cloud + c.perRain * w.rain));
}

/** Cloud thickness of one layer over a map spot, 0 (clear) .. 1 (thick). `cover` from layerCover. */
export function layerDensity(layer: CloudLayerDef, w: WeatherState, cover: number, x: number, y: number): number {
  if (cover <= 0) return 0;
  return colDens(layer, w, edgeAt(layer, cover, x, y), x, y);
}

/** Where a layer's cloud edge sits before the land shifts it (pattern units): set by the cover, so `cover` really is the share of sky. */
export function layerEdge(layer: CloudLayerDef, cover: number): number {
  // Centred on the soft edge: half-thick cloud covers `cover` of the sky.
  return levelFor(layer, 1 - cover) - Math.max(0.01, layer.softness) / 2;
}

/** Where a layer's cloud edge sits over a spot: shifted by the land's moisture and open water close by (clouds swell over damp land as they drift across it). */
function edgeAt(layer: CloudLayerDef, cover: number, x: number, y: number): number {
  const wet = layer.wet ?? 0;
  const water = layer.water ?? 0;
  return layerEdge(layer, cover) - (layer.land ? (layer.land.hills * airGround(x, y)) / 1000 : 0) - (wet > 0 ? wet * (airMoisture(x, y) - 0.5) * MOIST_SHIFT : 0) - (water > 0 ? water * airWater(x, y) * SKY.damp.shift : 0);
}

/** Lowest base and highest top any cloud of a layer reaches (metres), the land's lift included. */
export function layerSpan(L: CloudLayerDef): [number, number] {
  const g = L.land;
  const th = (L.thickness ?? 0) <= 0 ? FLAT : L.thickness ?? 0;
  return g ? [L.height - g.dry, L.height + g.dry + g.ground * GROUND_MAX + th * (1 + g.grow)] : [L.height, L.height + th];
}

/** A layer's cloud over a spot, as the land sets it (`land`): its base height and its thickness (metres). gpuAirFill does the same. */
function slab(L: CloudLayerDef, x: number, y: number): [number, number] {
  const th = (L.thickness ?? 0) <= 0 ? FLAT : L.thickness ?? 0;
  const g = L.land;
  if (!g) return [L.height, th];
  const mo = airMoisture(x, y);
  const gr = airGround(x, y);
  return [L.height + g.dry * (0.5 - mo) * 2 + g.ground * gr, th * (1 + g.grow * Math.max(-1, Math.min(1, (mo - 0.5) * 2 + gr / 600)))];
}

/** Column density for a known edge `t`. */
function colDens(layer: CloudLayerDef, w: WeatherState, t: number, x: number, y: number): number {
  const p = cloudPattern(layer);
  const s = layer.stretch ?? 1;
  // Stretch along the wind: turn into the wind's frame (fixed direction east-west is fine for wisps).
  const u = ((x - (w.drift?.x ?? 0)) / (layer.scale * s)) * (N / 4);
  const v = ((y - (w.drift?.y ?? 0)) / layer.scale) * (N / 4);
  // Two looks at the pattern at unrelated sizes, so its repeat never shows across the sky.
  const k = (mixed(p, u, v) - t) / Math.max(0.01, layer.softness);
  return k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
}

const levels = new WeakMap<CloudLayerDef, Float32Array>();

/** The mixed value below which share `q` of the sky lies (q 0..1), measured once per layer. */
export function levelFor(layer: CloudLayerDef, q: number): number {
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
  const f = Math.max(0, Math.min(1, q)) * 100;
  const k = Math.min(99, Math.floor(f));
  const a = l[k] ?? 0;
  const b = l[k + 1] ?? 1;
  // Fully covered: drop the threshold below the lowest value so softness still reads as solid.
  return q >= 1 ? a - 1 : a + (b - a) * (f - k);
}

/**
 * Density of cloud at a point INSIDE a layer's slab: `hf` is the height through it, 0 (flat base) .. 1 (top).
 * The column density (layerDensity) says how much cloud there is over the spot; the tower and billow
 * of the layer shape it into heaps with flat bottoms, lumpy sides and bright tops. Flat layers
 * (no thickness) are just the column density. Only the sky is drawn from this — rain and shade stay on
 * the column, so what you see overhead and what falls on you agree.
 */
export function cloudDensity3(layer: CloudLayerDef, w: WeatherState, cover: number, x: number, y: number, hf: number): number {
  if (cover <= 0) return 0;
  const t = edgeAt(layer, cover, x, y);
  if ((layer.thickness ?? 0) <= 0) return colDens(layer, w, t, x, y);
  const [lo, th] = slab(layer, x, y);
  return shape(layer, w, t, x, y, hf, lo + hf * th);
}

/**
 * The air over a spot as a column of `nz` cells `cell` tall (and `wide` across), the lowest starting at height `z0`: every layer that
 * passes through a cell adds its cloud (cloudDensity3 × opacity × the share of the cell the layer fills), so all layers
 * live in one grid of air cells (the air levels) and draw in one pass, nearest first. A cell wider than a quarter of
 * a layer's shapes averages 2 × 2 spots, so far clouds thin out instead of flickering. Writes into `dens` the density
 * (0..1+) and into `lite` the density × brightness (tint, storm bellies). `covers` = layerCover of each layer.
 */
export function airColumn(sky: SkyDef, w: WeatherState, covers: readonly number[], x: number, y: number, z0: number, cell: number, nz: number, dens: Float32Array, lite: Float32Array, wide = cell): void {
  dens.fill(0, 0, nz);
  lite.fill(0, 0, nz);
  const z1 = z0 + nz * cell;
  sky.layers.forEach((L, li) => {
    const cover = covers[li] ?? 0;
    const flat = (L.thickness ?? 0) <= 0;
    const [lo0, hi0] = layerSpan(L);
    if (cover <= 0 || hi0 <= z0 || (lo0 >= z1 && !(L.rain && w.rain > 0.01))) return;
    const sub = wide * 4 > L.scale ? 2 : 1;
    const bright = (L.tint[0] + L.tint[1] + L.tint[2]) / 765;
    const storm = L.belly * (0.55 + 0.45 * w.rain);
    for (let sy = 0; sy < sub; sy++) {
      for (let sx = 0; sx < sub; sx++) {
        const px = x + ((sx + 0.5) / sub - 0.5) * wide;
        const py = y + ((sy + 0.5) / sub - 0.5) * wide;
        const t = edgeAt(L, cover, px, py);
        // This cloud's own base and thickness, as the land under it sets them (dry land lifts the base, hills raise it and feed it).
        const [lo, th] = slab(L, px, py);
        const hi = lo + th;
        const k0 = Math.max(0, Math.floor((lo - z0) / cell));
        const k1 = Math.min(nz, Math.ceil((hi - z0) / cell));
        const col = flat || L.rain ? colDens(L, w, t, px, py) : 0;
        for (let k = k0; k < k1; k++) {
          const a = Math.max(lo, z0 + k * cell);
          const b = Math.min(hi, z0 + (k + 1) * cell);
          if (b <= a) continue;
          // A tall cell averages up to 4 heights through the layer (gpuAirFill does the same).
          const nh = flat ? 1 : Math.max(1, Math.min(4, Math.ceil((b - a) / (th * 0.12))));
          for (let h = 0; h < nh; h++) {
            const hf = (a + ((b - a) * (h + 0.5)) / nh - lo) / th;
            const d = ((flat ? col : shape(L, w, t, px, py, hf, lo + hf * th)) * L.opacity * ((b - a) / cell)) / (sub * sub * nh);
            if (d <= 0) continue;
            dens[k] = (dens[k] ?? 0) + d;
            lite[k] = (lite[k] ?? 0) + d * bright * (1 - storm * (1 - hf));
          }
        }
        // Rain falling from a cloud wet enough: a grey veil from its base to the ground, seen from afar.
        const r = L.rain ? rainFrom(col, w) : 0;
        if (r > 0) {
          for (let k = 0; k < nz && z0 + k * cell < lo; k++) {
            const share = (Math.min(lo, z0 + (k + 1) * cell) - (z0 + k * cell)) / cell;
            const d = (sky.rain.veil * r * share) / (sub * sub);
            dens[k] = (dens[k] ?? 0) + d;
            lite[k] = (lite[k] ?? 0) + d * sky.rain.lite;
          }
        }
      }
    }
  });
}

/** Cloud density of the air at one point (0..1+) and its brightness: the same rule as the air cells, for a single spot. */
export function airAt(sky: SkyDef, w: WeatherState, x: number, y: number, z: number): { dens: number; lite: number } {
  airColumn(sky, w, sky.layers.map((l) => layerCover(l, w)), x, y, z - 0.5, 1, 1, ONE_D, ONE_L);
  const d = ONE_D[0] ?? 0;
  return { dens: d, lite: d > 0 ? (ONE_L[0] ?? 0) / d : 1 };
}
const ONE_D = new Float32Array(1);
const ONE_L = new Float32Array(1);
/** A flat sheet (no thickness) is kept as a slab this tall (metres). */
const FLAT = 30;

/** How far into a cloud's edge (pattern units, past the soft edge) its top reaches full height: heaps rise to a rounded middle. */
const DOME = 0.25;

/** A whole-number hash of a 3D lattice point to 0..1 (gpuAirFill hash3 is the same bit for bit). */
function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(seed, 0x165667b1);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 8) / 16777216;
}
/** Smooth 3D value noise (0..1), the same size every way. */
function noise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const s = (f: number): number => f * f * (3 - 2 * f);
  const fx = s(x - ix);
  const fy = s(y - iy);
  const fz = s(z - iz);
  const l = (a: number, b: number, f: number): number => a + (b - a) * f;
  const at = (i: number, j: number, k: number): number => hash3(ix + i, iy + j, iz + k, seed);
  return l(l(l(at(0, 0, 0), at(1, 0, 0), fx), l(at(0, 1, 0), at(1, 1, 0), fx), fy), l(l(at(0, 0, 1), at(1, 0, 1), fx), l(at(0, 1, 1), at(1, 1, 1), fx), fy), fz);
}
/**
 * Round lumps in 3D (0..1): two sizes of 3D noise, a sixth and a fourteenth of the layer's shapes, the same size up as across
 * (one 2D sheet slid with height made lumps far taller than wide: the streaks).
 */
function lumps(layer: CloudLayerDef, w: WeatherState, x: number, y: number, z: number): number {
  const u = (x - (w.drift?.x ?? 0)) / (layer.scale * (layer.stretch ?? 1));
  const v = (y - (w.drift?.y ?? 0)) / layer.scale;
  const h = z / layer.scale;
  return noise3(u * 6, v * 6, h * 6, layer.seed) * 0.65 + noise3(u * 14 + 17.5, v * 14 + 3.25, h * 14, layer.seed + 1) * 0.35;
}

/**
 * A heap at height `z` (`hf` of the way up its slab): flat base, a rounded top that rises toward the cloud's thick middle
 * (a dome: low at the edge, round on top), and round 3D lumps on its sides and top. Tops lean a little with height.
 */
function shape(layer: CloudLayerDef, w: WeatherState, t: number, x: number, y: number, hf: number, z: number): number {
  const p = cloudPattern(layer);
  const sx = x + hf * layer.scale * 0.05;
  const m = mixed(p, ((sx - (w.drift?.x ?? 0)) / (layer.scale * (layer.stretch ?? 1))) * (N / 4), ((y - (w.drift?.y ?? 0)) / layer.scale) * (N / 4));
  const soft = Math.max(0.01, layer.softness);
  const k = (m - t) / soft;
  if (k <= 0) return 0;
  const d = k >= 1 ? 1 : k * k * (3 - 2 * k);
  const r = Math.min(1, (m - t) / (soft + DOME));
  const tower = layer.tower ?? 0;
  const top = 1 - tower + tower * r * (2 - r);
  const edge = (top - hf) / 0.22 + (lumps(layer, w, x, y, z) - 0.5) * (layer.billow ?? 0.6);
  if (edge <= 0) return 0;
  const body = edge >= 1 ? 1 : edge * edge * (3 - 2 * edge);
  return Math.min(1, d * 1.15) * body * Math.min(1, hf / 0.05);
}

/**
 * How hard a rain cloud of column density `d` rains (0..1): only where the cloud is thick enough, sooner and harder the
 * wetter the air (`w.rain`, the water the clouds carry). Dry air rains nowhere.
 */
export function rainFrom(d: number, w: WeatherState): number {
  if (w.rain <= 0.01 || d <= 0) return 0;
  const from = SKY.rain.from * (1 - 0.4 * w.rain);
  const k = Math.max(0, Math.min(1, (d - from) / (1 - from)));
  return k * (0.4 + 0.6 * w.rain);
}

/** How hard it is raining on this spot (0..1): only under a rain cloud thick enough, so rain comes and goes as the wind carries the clouds over. */
export function rainAt(sky: SkyDef, w: WeatherState, x: number, y: number): number {
  if (w.rain <= 0.01) return 0;
  let r = 0;
  for (const l of sky.layers) if (l.rain) r = Math.max(r, rainFrom(layerDensity(l, w, layerCover(l, w), x, y), w));
  return r;
}

/**
 * How soaked open ground is here (0..1): the rain that fell on it lately. The clouds ride the wind, so the cloud that
 * rained here `age` seconds ago is now `wind × age` further downwind; older rain counts for less as the ground dries.
 */
export function soakAt(w: WeatherState, x: number, y: number): number {
  if (w.rain <= 0.01) return 0;
  let s = 0;
  for (const [age, keep] of SOAK) s = Math.max(s, keep * rainAt(SKY, w, x + w.wind.x * age, y + w.wind.y * age));
  return Math.min(1, s * 1.2);
}
/** Looks back in time (seconds) and how much of that rain is still on the ground. */
const SOAK: readonly (readonly [number, number])[] = [[0, 1], [120, 0.95], [360, 0.8], [900, 0.55], [1800, 0.3]];

/** How overcast it is overhead (0 clear .. 1 grey), from the clouds over the spot: sky colour, light and music follow it. */
export function overcastAt(sky: SkyDef, w: WeatherState, x: number, y: number): number {
  return Math.min(1, (1 - sunThrough(sky, w, x, y)) * 1.6);
}

/** Share of sunlight reaching this spot through every layer (1 = clear sky, lower under clouds). */
export function sunThrough(sky: SkyDef, w: WeatherState, x: number, y: number): number {
  let light = 1;
  for (const l of sky.layers) {
    if (l.shadow <= 0) continue;
    const d = layerDensity(l, w, layerCover(l, w), x, y);
    if (d > 0) light *= 1 - d * l.shadow;
  }
  return light;
}
