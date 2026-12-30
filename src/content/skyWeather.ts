// Weather as a consequence of the wind: how wet the drifting air is over a spot, and the rain, soak and overcast that follow.
/**
 * There is no global weather. The air mass (`SkyDef.mass`) is a slow pattern of wet and dry air in the wind's drifting
 * frame: wet air grows cloud, its wettest cores grow storm cells, and thick storm cells rain. All of it rides the wind,
 * so a storm is seen coming from far off, rains as it passes over and leaves wet ground behind (`soakAt`).
 */
import type { SkyDef, WeatherState } from '../types';
import { column, densOf, layerDensity, noise3 } from './skyField';
import { SKY } from './sky';
import { BREATH } from './particles';
import { seasonWet } from './yearClock';

/** How far under the freezing line the open air is (<= 0: above it), for the air's warmth `heat` (tiles.heat) and `night` 0..1. */
export function airChill(heat: number, night: number): number {
  return BREATH.cold + BREATH.night * night - heat;
}

/** Share of what the clouds let fall here that comes down as snow (0 rain .. 1 snow), by the air's chill (`SkyDef.snow`). */
export function snowShare(chill: number): number {
  const S = SKY.snow;
  return Math.max(0, Math.min(1, (chill - S.from) / (S.full - S.from)));
}

/** How wet the air over a spot is right now (0 dry .. 1 storm-wet), carried by the wind and changing shape slowly. gpuSkyMap does the same in GLSL. */
export function wetAt(w: WeatherState, x: number, y: number): number {
  if (w.hold !== undefined) return w.hold;
  const M = SKY.mass;
  const u = (x - (w.drift?.x ?? 0)) / M.scale;
  const v = (y - (w.drift?.y ?? 0)) / M.scale;
  const s = (w.day + w.time) * M.change;
  const n = noise3(u, v, s, M.seed) * 0.6 + noise3(u * 2.7 + 3.1, v * 2.7 + 7.7, s * 1.6, M.seed + 1) * 0.4;
  return Math.max(0, Math.min(1, (n - 0.5) * M.contrast + 0.5 + M.bias + seasonWet(w)));
}

/** How hard a rain cloud of column density `d` rains (0..1) in air this wet: only thick cores, sooner and harder the wetter. */
export function rainFrom(d: number, wet: number): number {
  if (wet <= 0.01 || d <= 0) return 0;
  const from = SKY.rain.from * (1 - 0.4 * wet);
  const k = Math.max(0, Math.min(1, (d - from) / (1 - from)));
  return k * (0.4 + 0.6 * wet);
}

/** How hard it is raining on this spot (0..1): only under a rain cloud thick enough, and with height `z` only below its base (none above the clouds). */
export function rainAt(sky: SkyDef, w: WeatherState, x: number, y: number, z?: number): number {
  let r = 0;
  for (const l of sky.layers) {
    if (!l.rain) continue;
    const c = column(l, w, x, y);
    const under = z === undefined ? 1 : Math.max(0, Math.min(1, (c.lo - z) / 30));
    r = Math.max(r, rainFrom(densOf(l, c.e), c.wet) * under);
  }
  return r;
}

/**
 * How soaked open ground is here (0..1): the rain that fell on it lately. The clouds ride the wind, so the cloud that
 * rained here `age` seconds ago is now `wind × age` further downwind; older rain counts for less as the ground dries.
 */
export function soakAt(w: WeatherState, x: number, y: number): number {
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
    const d = layerDensity(l, w, x, y);
    if (d > 0) light *= 1 - d * l.shadow;
  }
  return light;
}
