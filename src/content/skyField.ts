// Where the clouds are: one pure function of the sky data, the weather and a map spot (rain, shade, sky and fog agree).
/**
 * Where the clouds are. One pure function of the sky data, the weather (cover, storminess, how far
 * the wind has carried them) and a spot on the map, so the simulation (does it rain here?), the
 * renderer (what does the sky look like?) and every friend's game all agree. Each layer's shapes come
 * from a small tileable pattern made once from its seed.
 */
import type { CloudLayerDef, SkyDef, WeatherState } from '../types';
import { airMoisture, airWater } from './airWet';
import { N, cloudPattern, hash, mixed, sample } from './cloudPatterns';
import { SKY } from './sky';

/**
 * The weather fronts (`SkyDef.front`): one huge pattern carried by the wind like every cloud, so weather is local: where
 * the front is high every layer with `front` thickens (storms, overcast, mist), where it is low the sky clears. It
 * slowly turns into the next of a row of looks (one each `front.days`), so storms grow and die without a snap. One
 * pure function of the weather, so the sim (rain), the sky and every friend agree. About -0.4 (clear) .. 0.4 (stormy).
 */
export function frontPhase(w: WeatherState): { ax: number; ay: number; bx: number; by: number; f: number; norm: number } {
  const F = SKY.front;
  const t = (w.day + w.time) / F.days;
  const i = Math.floor(t);
  const r = t - i;
  const f = r * r * (3 - 2 * r);
  // Mixing two looks dulls the contrast midway; dividing by this keeps it.
  const norm = 1 / Math.sqrt((1 - f) * (1 - f) + f * f);
  return { ax: hash(i, 1, F.seed) * N, ay: hash(i, 2, F.seed) * N, bx: hash(i + 1, 1, F.seed) * N, by: hash(i + 1, 2, F.seed) * N, f, norm };
}

export function frontAt(w: WeatherState, x: number, y: number, ph = frontPhase(w)): number {
  const F = SKY.front;
  const p = cloudPattern(F);
  const u = ((x - (w.drift?.x ?? 0)) / F.scale) * (N / 4);
  const v = ((y - (w.drift?.y ?? 0)) / F.scale) * (N / 4);
  const a = mixed(p, u + ph.ax, v + ph.ay) - 0.5;
  const b = mixed(p, u + ph.bx, v + ph.by) - 0.5;
  return (a * (1 - ph.f) + b * ph.f) * ph.norm;
}

/** How much of the weather is here (0 clear country .. 1 under the front): for what is felt over a wide area (overcast, soaked ground). */
export function frontShare(w: WeatherState, x: number, y: number): number {
  const k = Math.max(0, Math.min(1, (frontAt(w, x, y) + 0.12) / 0.24));
  return k * k * (3 - 2 * k);
}

/** How soaked open ground is here (0..1): the land's wetness after rain, where the weather has been. */
export function soakAt(w: WeatherState, x: number, y: number): number {
  return w.wetness > 0 ? w.wetness * frontShare(w, x, y) : 0;
}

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
  return colDens(layer, w, edgeAt(layer, w, cover, x, y), x, y);
}

/** Where a layer's cloud edge sits before the land shifts it (pattern units): set by the cover, so `cover` really is the share of sky. */
export function layerEdge(layer: CloudLayerDef, cover: number): number {
  // Centred on the soft edge: half-thick cloud covers `cover` of the sky.
  return levelFor(layer, 1 - cover) - Math.max(0.01, layer.softness) / 2;
}

/** Where a layer's cloud edge sits over a spot: shifted by the weather front, the land's moisture and open water close by. */
function edgeAt(layer: CloudLayerDef, w: WeatherState, cover: number, x: number, y: number): number {
  const wet = layer.wet ?? 0;
  const water = layer.water ?? 0;
  const front = layer.front ?? 0;
  return layerEdge(layer, cover) - (front > 0 ? front * SKY.front.shift * frontAt(w, x, y) : 0) - (wet > 0 ? wet * (airMoisture(x, y) - 0.5) * MOIST_SHIFT : 0) - (water > 0 ? water * airWater(x, y) * SKY.damp.shift : 0);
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
  const t = edgeAt(layer, w, cover, x, y);
  const th = layer.thickness ?? 0;
  return th <= 0 ? colDens(layer, w, t, x, y) : shape(layer, w, t, x, y, hf);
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
    const th = flat ? FLAT : L.thickness ?? 0;
    const lo = L.height;
    const hi = lo + th;
    if (cover <= 0 || hi <= z0 || lo >= z1) return;
    const sub = wide * 4 > L.scale ? 2 : 1;
    const k0 = Math.max(0, Math.floor((lo - z0) / cell));
    const k1 = Math.min(nz, Math.ceil((hi - z0) / cell));
    const bright = (L.tint[0] + L.tint[1] + L.tint[2]) / 765;
    const storm = L.belly * (0.55 + 0.45 * w.rain);
    for (let sy = 0; sy < sub; sy++) {
      for (let sx = 0; sx < sub; sx++) {
        const px = x + ((sx + 0.5) / sub - 0.5) * wide;
        const py = y + ((sy + 0.5) / sub - 0.5) * wide;
        const t = edgeAt(L, w, cover, px, py);
        const col = flat ? colDens(L, w, t, px, py) : 0;
        for (let k = k0; k < k1; k++) {
          const a = Math.max(lo, z0 + k * cell);
          const b = Math.min(hi, z0 + (k + 1) * cell);
          if (b <= a) continue;
          const hf = ((a + b) / 2 - lo) / th;
          const d = (flat ? col : shape(L, w, t, px, py, hf)) * L.opacity * ((b - a) / cell) / (sub * sub);
          if (d <= 0) continue;
          dens[k] = (dens[k] ?? 0) + d;
          lite[k] = (lite[k] ?? 0) + d * bright * (1 - storm * (1 - hf));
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

function shape(layer: CloudLayerDef, w: WeatherState, t: number, x: number, y: number, hf: number): number {
  // Tops lean a little with height, so heaps are not straight pillars.
  const d = colDens(layer, w, t, x + hf * layer.scale * 0.05, y);
  if (d <= 0) return 0;
  const tower = layer.tower ?? 0;
  const p = cloudPattern(layer);
  const s = layer.stretch ?? 1;
  const u = ((x - (w.drift?.x ?? 0)) / (layer.scale * s)) * (N / 4) * 2.7 + hf * 31;
  const v = ((y - (w.drift?.y ?? 0)) / layer.scale) * (N / 4) * 2.7 - hf * 17;
  const bump = (sample(p, u, v) - 0.5) * (layer.billow ?? 0.6);
  // The height this spot rises to: all the way where the cloud is thick, only a little at its edge.
  const top = 1 - tower + tower * d;
  const edge = (top - hf) / 0.22 + bump;
  if (edge <= 0) return 0;
  const body = edge >= 1 ? 1 : edge * edge * (3 - 2 * edge);
  const base = Math.min(1, hf / 0.05);
  return Math.min(1, d * 1.15) * body * base;
}

/** How hard it is raining on this spot (0..1): the weather's storminess, but only under storm cells. */
export function rainAt(sky: SkyDef, w: WeatherState, x: number, y: number): number {
  if (w.rain <= 0.01) return 0;
  let under = 0;
  let any = false;
  for (const l of sky.layers) {
    if (!l.rain) continue;
    any = true;
    under = Math.max(under, layerDensity(l, w, layerCover(l, w), x, y));
  }
  return any ? w.rain * Math.min(1, under * 1.6) : w.rain;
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
