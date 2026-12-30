// The climate of a point, pure of the seed: moisture, warmth and the biome they and the height make.
import type { BiomeId } from '../../types';
import { CONTENT } from '../../content';
import { countryIn, countryOf, countryShift } from './countries';
import { fbm } from './noise';

/** Moisture 0..1 at a point: wet land grows forests and marshes, dry land steppe. */
export function moistureAt(seed: number, x: number, y: number): number {
  const m = CONTENT.world.moisture;
  return fbm(seed + m.salt, x / m.scale, y / m.scale, m.octaves) + countryShift(seed, x, y, 'wet');
}

/** Warmth of the land at sea level at a point (not kept to 0..1): a slow field of warm and cold lands. */
export function landWarmth(seed: number, x: number, y: number): number {
  const h = CONTENT.world.heat;
  const lie = (fbm(seed + h.salt, x / h.scale, y / h.scale, h.octaves) - 0.5) * h.contrast;
  return lie * (1 - CONTENT.world.countries.steady * countryIn(seed, x, y)) + h.mid + countryShift(seed, x, y, 'warm');
}

/** That warmth `g` m up, 0..1: colder with height. */
export function heatUp(warmth: number, g: number): number {
  return Math.max(0, Math.min(1, warmth - Math.max(0, g) * CONTENT.world.heat.lapse));
}

/** Warmth 0..1 at a point `g` m high, by the land alone (biomes ask this; the season never moves it). */
export function heatAt(seed: number, x: number, y: number, g: number): number {
  return heatUp(landWarmth(seed, x, y), g);
}

let table: typeof CONTENT.biomes | undefined;
let rows: [string, (typeof CONTENT.biomes)[string]][] = [];
/** The first biome (in content order) whose country, height, moisture and warmth bounds fit this point. */
export function biomeOf(seed: number, x: number, y: number, g: number): BiomeId {
  let m = Number.NaN;
  let h = Number.NaN;
  let last: BiomeId = 'meadow';
  if (table !== CONTENT.biomes) (table = CONTENT.biomes), (rows = Object.entries(table));
  for (const [id, b] of rows) {
    last = id;
    const w = b.when;
    if (w.below !== undefined && !(g < w.below)) continue;
    if (w.above !== undefined && !(g > w.above)) continue;
    if (w.country !== undefined && w.country !== countryOf(seed, x, y)) continue;
    if (w.wetter !== undefined || w.drier !== undefined) {
      if (Number.isNaN(m)) m = moistureAt(seed, x, y);
      if (w.wetter !== undefined && !(m > w.wetter)) continue;
      if (w.drier !== undefined && !(m < w.drier)) continue;
    }
    if (w.warmer !== undefined || w.colder !== undefined) {
      if (Number.isNaN(h)) h = heatAt(seed, x, y, g);
      if (w.warmer !== undefined && !(h > w.warmer)) continue;
      if (w.colder !== undefined && !(h < w.colder)) continue;
    }
    return id;
  }
  return last;
}
