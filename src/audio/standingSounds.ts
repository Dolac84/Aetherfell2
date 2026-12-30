// What things are heard doing as they stand there, as data by a thing's `sounds`: a pot on the boil, a forge drawing, a sign or a pennant in the wind
import type { AmbientPart } from './ambientSounds';

export interface StandingSound {
  /** Seconds between playings; in the wind the shorter the harder it blows. */
  every: readonly [number, number];
  far: number;
  /** Wind (m/s) it takes to stir it; none = it needs none. */
  wind?: number;
  parts: readonly AmbientPart[];
}

export const STANDING_SOUNDS: Readonly<Record<string, StandingSound>> = {
  // Bubbles rising through something thick and breaking, over a low simmer.
  boil: { every: [0.3, 0.7], far: 14, parts: [{ wave: 'sine', freq: [170, 340], dur: 0.07, level: 0.032, count: [2, 5], gap: 0.09, to: 1.8, attack: 0.004 }, { noise: 'bandpass', freq: [500, 800], dur: 0.9, level: 0.03, q: 1, attack: 0.25, hold: 0.5 }] },
  // Air pulled in under the coals and a coal shifting.
  draught: { every: [1.3, 2], far: 16, parts: [{ noise: 'lowpass', freq: [170, 240], dur: 2.6, level: 0.04, attack: 0.9, hold: 0.45, to: 1.3 }, { noise: 'bandpass', freq: [1800, 3200], dur: 0.03, level: 0.07, count: [0, 2], gap: 0.4, q: 3, attack: 0.001, at: 0.6 }] },
  // Iron eyes grating as the board swings out and back.
  hangs: { every: [5, 15], far: 14, wind: 2.5, parts: [{ wave: 'sawtooth', freq: [210, 330], dur: 0.45, level: 0.09, count: [1, 2], gap: 0.8, drift: 0.8, to: 1.25, band: 1500, q: 5, tremolo: 0.7, tremoloRate: 24, attack: 0.1 }] },
  // Cloth cracking at its free end.
  flaps: { every: [0.8, 3], far: 16, wind: 2, parts: [{ noise: 'bandpass', freq: [600, 1000], dur: 0.07, level: 0.16, count: [2, 6], gap: 0.13, q: 0.9, to: 0.6, attack: 0.008 }] },
  // Old holiness: a breath of a chord, felt more than heard, and only close by.
  hallowed: { every: [4, 7], far: 7, parts: [{ wave: 'sine', freq: [107, 113], dur: 5, level: 0.007, attack: 2, hold: 0.5 }, { wave: 'sine', freq: [163, 167], dur: 5, level: 0.005, attack: 2.4, hold: 0.55 }, { wave: 'sine', freq: [326, 334], dur: 4, level: 0.0016, attack: 2, hold: 0.55, tremolo: 0.4, tremoloRate: 3 }] },
};
