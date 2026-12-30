// What stuff sounds like, as data: a recipe per sound class, rows for stuff with a character of its own, and a voice worked out from its name for everything else
import type { SoundClass } from '../../types';
import { hashString, stable } from './vary';

/**
 * What stuff sounds like when it is struck, dropped, broken or walked on, as one small recipe per
 * material sound class. Every tile and thing made of a material sounds the same way, and heavier
 * things sound lower and longer. A new material picks a sound class and is done.
 */
export interface StrikeRecipe {
  /** Evens the classes out: how much louder than its layers alone a blow on it is. */
  gain?: number;
  /** Body thump in Hz (0 = none). */
  thud: number;
  /** Resonant partials as ratios of `ring` Hz; empty = it does not ring. */
  partials: readonly number[];
  ring: number;
  /** Seconds the ring lasts. */
  ringDecay: number;
  /** The noisy part of the strike. */
  noise: { type: BiquadFilterType; freq: number; q: number; to?: number };
  /** Little bits rattling loose (splinters, grit, glass). */
  debris: number;
  debrisBand: [number, number];
  /** Underfoot: how long and how soft a step is; `grit` = tiny crunches per step (snow, sand, gravel, grass). */
  step: { dur: number; attack: number; level: number; grit: number };
}

const RECIPES: Readonly<Record<SoundClass, StrikeRecipe>> = {
  soft: { gain: 1.35, thud: 90, partials: [], ring: 0, ringDecay: 0, noise: { type: 'bandpass', freq: 1100, q: 0.7 }, debris: 0, debrisBand: [800, 1500], step: { dur: 0.1, attack: 0.01, level: 1.4, grit: 3 } },
  wood: { thud: 160, partials: [1, 2.3], ring: 380, ringDecay: 0.12, noise: { type: 'bandpass', freq: 900, q: 2 }, debris: 3, debrisBand: [600, 1800], step: { dur: 0.07, attack: 0.003, level: 2, grit: 0 } },
  stone: { thud: 110, partials: [1, 3.1], ring: 1300, ringDecay: 0.06, noise: { type: 'bandpass', freq: 2700, q: 0.6 }, debris: 4, debrisBand: [1500, 4000], step: { dur: 0.05, attack: 0.002, level: 2.1, grit: 1 } },
  metal: { thud: 140, partials: [1, 2.76, 5.4, 8.9], ring: 620, ringDecay: 0.9, noise: { type: 'highpass', freq: 3000, q: 0.8 }, debris: 1, debrisBand: [2500, 5000], step: { dur: 0.05, attack: 0.002, level: 2, grit: 0 } },
  flesh: { gain: 1.7, thud: 80, partials: [], ring: 0, ringDecay: 0, noise: { type: 'lowpass', freq: 500, q: 0.7 }, debris: 0, debrisBand: [500, 900], step: { dur: 0.09, attack: 0.01, level: 0.9, grit: 0 } },
  water: { gain: 1.35, thud: 70, partials: [], ring: 0, ringDecay: 0, noise: { type: 'bandpass', freq: 900, q: 1.2, to: 300 }, debris: 4, debrisBand: [600, 1400], step: { dur: 0.18, attack: 0.01, level: 1.3, grit: 0 } },
  glass: { thud: 0, partials: [1, 2.4, 4.2, 6.8], ring: 2200, ringDecay: 0.25, noise: { type: 'highpass', freq: 4000, q: 1 }, debris: 6, debrisBand: [2500, 5500], step: { dur: 0.04, attack: 0.002, level: 1.8, grit: 2 } },
  snow: { gain: 1.4, thud: 60, partials: [], ring: 0, ringDecay: 0, noise: { type: 'bandpass', freq: 1700, q: 0.6 }, debris: 0, debrisBand: [1200, 2200], step: { dur: 0.16, attack: 0.03, level: 1, grit: 6 } },
  ice: { thud: 120, partials: [1, 2.9], ring: 1100, ringDecay: 0.08, noise: { type: 'highpass', freq: 3600, q: 1.5 }, debris: 3, debrisBand: [3000, 5000], step: { dur: 0.05, attack: 0.002, level: 1.9, grit: 1 } },
  sand: { gain: 1.3, thud: 70, partials: [], ring: 0, ringDecay: 0, noise: { type: 'bandpass', freq: 2800, q: 0.6 }, debris: 0, debrisBand: [2000, 3500], step: { dur: 0.12, attack: 0.02, level: 1, grit: 5 } },
};

/** How a stuff differs from its sound class: multipliers, and whatever parts of the recipe are its own. */
interface Timbre {
  pitch?: number;
  /** How long it rings, and how bright and gritty a knock on it is. */
  ring?: number;
  bright?: number;
  debris?: number;
  partials?: readonly number[];
  noise?: StrikeRecipe['noise'];
  step?: Partial<StrikeRecipe['step']>;
  /** How soaked it always is, 0..1: it squelches underfoot. */
  wet?: number;
}

/**
 * By gear material, material, surface or thing id, whichever a struck body is known by (the more particular wins). Only
 * what the ear would know at once needs a row: a stuff without one still gets a voice of its own (`DRIFT`).
 */
export const TIMBRES: Readonly<Record<string, Timbre>> = {
  // Metals: how long and how high they sing.
  iron: { pitch: 0.86, ring: 0.6, bright: 0.8 },
  steel: { pitch: 1.25, ring: 1.35, bright: 1.25, partials: [1, 2.76, 5.4, 8.9] },
  bronze: { pitch: 0.74, ring: 1.6, bright: 0.65, partials: [1, 2, 2.4, 3, 4.5] },
  copper: { pitch: 0.68, ring: 0.8, bright: 0.7, partials: [1, 2.1, 3.4] },
  oldIron: { pitch: 0.6, ring: 1.3, bright: 0.6, partials: [1, 1.52, 2.76, 4.1] },
  ironWood: { pitch: 0.55, ring: 0.16, bright: 0.5 },
  coin: { pitch: 1.2, ring: 1.2, bright: 1.2, partials: [1, 2.2, 3.9, 6.1] },
  // Woods: a bow stave snaps back, a log answers low, a dry shingle claps.
  oak: { pitch: 0.82, ring: 1.1, bright: 0.85 },
  'wood.ash': { pitch: 1.12, ring: 1.3, bright: 1.1 },
  yew: { pitch: 1.3, ring: 0.8, bright: 0.9 },
  bone: { pitch: 1.8, ring: 0.6, bright: 1.7, partials: [1, 2.7, 4.4] },
  logs: { pitch: 0.6, ring: 0.7, bright: 0.7 },
  hull: { pitch: 0.55, ring: 1.6, bright: 0.7 },
  hullTar: { pitch: 0.55, ring: 0.9, bright: 0.5 },
  shingles: { pitch: 1.4, ring: 0.6, bright: 1.4, debris: 1.5 },
  bookshelf: { pitch: 0.8, ring: 0.3, bright: 0.55 },
  hedge: { pitch: 1.3, ring: 0, bright: 2.2, debris: 2 },
  thatch: { ring: 0, bright: 1.7, step: { dur: 0.15, attack: 0.02, grit: 6, level: 0.9 } },
  // Stones: burnt clay is dull, slate and marble answer clear, rubble grinds.
  brick: { pitch: 0.9, ring: 0.6, bright: 0.65, debris: 1.4 },
  kilnBrick: { pitch: 0.8, ring: 0.8, bright: 0.6 },
  marble: { pitch: 1.35, ring: 2.6, bright: 1.25, debris: 0.6 },
  slate: { pitch: 1.6, ring: 2, bright: 1.35, partials: [1, 2.3, 4.6] },
  basalt: { pitch: 0.7, ring: 1.8, bright: 0.8 },
  flowstone: { pitch: 1.8, ring: 2.6, bright: 1.3, debris: 0.7 },
  cryptStone: { pitch: 0.7, ring: 0.9, bright: 0.6 },
  ruin: { pitch: 0.85, ring: 0.4, bright: 0.75, debris: 2 },
  skyRock: { pitch: 1.5, ring: 1.4, bright: 0.9, debris: 0.8 },
  mineRock: { pitch: 0.8, ring: 0.5, bright: 0.85, debris: 1.7 },
  sandstone: { pitch: 0.75, ring: 0.3, bright: 0.6, debris: 1.6, step: { grit: 3 } },
  plaster: { pitch: 0.7, ring: 0, bright: 0.5, debris: 1.5 },
  plasterRose: { pitch: 0.7, ring: 0, bright: 0.5, debris: 1.5 },
  plasterOchre: { pitch: 0.7, ring: 0, bright: 0.5, debris: 1.5 },
  daub: { pitch: 0.6, ring: 0, bright: 0.4, debris: 1.2 },
  ore: { pitch: 0.95, ring: 1.6, bright: 1.1, partials: [1, 2.76, 4.2] },
  tiledFloor: { pitch: 1.7, ring: 1.8, bright: 1.3 },
  cobble: { pitch: 0.9, step: { grit: 2 } },
  gravel: { pitch: 0.9, ring: 0, bright: 0.75, debris: 2, step: { dur: 0.12, attack: 0.01, level: 1.5, grit: 9 } },
  clay: { pitch: 0.4, ring: 0.45, bright: 0.45, partials: [1, 1.6, 2.7], debris: 1.4 },
  aether: { pitch: 0.8, ring: 3, bright: 1.1 },
  // Soft stuff: hide slaps, scale rattles, cloth hardly speaks.
  fur: { bright: 1.1, pitch: 1.25 },
  serpentScale: { bright: 2.4, pitch: 1.5, debris: 1, partials: [1, 2.9] },
  linen: { bright: 1.5, pitch: 1.4 },
  wool: { bright: 0.6, pitch: 0.9 },
  // Grounds.
  grass: { noise: { type: 'bandpass', freq: 1900, q: 0.5 }, step: { dur: 0.13, attack: 0.02, level: 0.85, grit: 4 } },
  rushes: { noise: { type: 'bandpass', freq: 2700, q: 0.8 }, step: { dur: 0.17, attack: 0.03, level: 0.8, grit: 7 } },
  sedge: { noise: { type: 'bandpass', freq: 1500, q: 0.6 }, step: { dur: 0.17, attack: 0.03, level: 0.8, grit: 5 }, wet: 0.45 },
  brush: { noise: { type: 'bandpass', freq: 2900, q: 0.7 }, step: { dur: 0.12, attack: 0.012, level: 0.75, grit: 8 } },
  mud: { noise: { type: 'lowpass', freq: 720, q: 0.9, to: 320 }, step: { dur: 0.17, attack: 0.02, level: 0.8, grit: 0 }, wet: 0.7 },
  peat: { noise: { type: 'lowpass', freq: 650, q: 0.7, to: 300 }, step: { dur: 0.16, attack: 0.02, level: 0.75, grit: 0 }, wet: 0.6 },
  road: { bright: 0.8, step: { dur: 0.08, grit: 2 } },
  ash: { noise: { type: 'bandpass', freq: 1400, q: 0.6 }, step: { dur: 0.1, grit: 4 } },
};

/** How far a stuff without words of its own strays from its class, worked out from its name: pitch, brightness, ring, and each partial. */
const DRIFT = { pitch: 0.28, bright: 0.4, ring: 0.5, partial: 0.09 };

export interface Voiced extends StrikeRecipe {
  /** How soaked it always is, 0..1. */
  wet: number;
}

const known = new Map<string, Voiced>();

/** The recipe of a stuff: its class, then every name it goes by from the general to the particular, then the drift of the last one. */
export function voiced(cls: string, names: readonly string[] = []): Voiced {
  const key = names.length ? `${cls}|${names.join('|')}` : cls;
  const had = known.get(key);
  if (had) return had;
  const r: Voiced = { ...(RECIPES[cls as SoundClass] ?? RECIPES.soft), wet: 0 };
  const shift = (pitch: number, bright: number, ring: number): void => {
    r.thud *= Math.sqrt(pitch);
    r.ring *= pitch;
    r.ringDecay *= ring;
    r.noise = { ...r.noise, freq: r.noise.freq * bright, ...(r.noise.to ? { to: r.noise.to * bright } : {}) };
    r.debrisBand = [r.debrisBand[0] * bright, r.debrisBand[1] * bright];
  };
  for (const n of names) {
    const row = TIMBRES[n];
    if (!row) continue;
    if (row.noise) r.noise = row.noise;
    if (row.partials) {
      r.partials = row.partials;
      if (!r.ring) Object.assign(r, { ring: 900, ringDecay: 0.05 });
    }
    if (row.ring === 0) r.partials = [];
    if (row.step) r.step = { ...r.step, ...row.step };
    r.wet = Math.max(r.wet, row.wet ?? 0);
    r.debris = Math.round(r.debris * (row.debris ?? 1));
    shift(row.pitch ?? 1, row.bright ?? 1, row.ring || 1);
  }
  const last = names[names.length - 1];
  if (last) {
    const id = hashString(last);
    const k = TIMBRES[last] ? 0.3 : 1;
    const by = (d: number, slot: number): number => (1 + d) ** (k * stable(id, slot));
    shift(by(DRIFT.pitch, 0), by(DRIFT.bright, 1), by(DRIFT.ring, 2));
    r.partials = r.partials.map((m, i) => (i ? m * by(DRIFT.partial, 3 + i) : m));
  }
  known.set(key, r);
  return r;
}
