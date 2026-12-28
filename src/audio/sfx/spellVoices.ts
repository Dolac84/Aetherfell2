// Spell sound recipes as data: each element (heat, wind, water…) and each delivery (bolt, wave, nova, ward) is a list of layers
/**
 * Every spell, status and trap sound is built from these rows by one player (spells.ts). A layer
 * is filtered noise or an oscillator with a pitch, a sweep, a length and a level; repeats make
 * crackles, bubbles and chimes. Pitches scale with the spell (power, colour, speed) unless `fixed`,
 * lengths with how long the spell sounds, levels with how big a burst is. A new sound is a new row.
 */

import type { DeliveryType } from '../../types';

/** The sonic ingredients effects are made of. */
export type Element = 'flame' | 'water' | 'frost' | 'wind' | 'earth' | 'life' | 'venom' | 'blade' | 'arcane' | 'storm' | 'oil' | 'summon' | 'warmth' | 'daze' | 'echo' | 'hush';

export interface SoundLayer {
  /** 'noise' = filtered noise, else an oscillator wave. */
  src: 'noise' | OscillatorType;
  /** Noise filter (default bandpass). */
  filter?: BiquadFilterType;
  /** Start pitch (tone) or filter centre (noise) in Hz, picked in this range. */
  hz: readonly [number, number];
  /** End pitch as a multiple of the start. */
  to?: number;
  /** Slides in from this multiple of the pitch over `glide` seconds. */
  from?: number;
  glide?: number;
  /** Runs its sweep backwards when the spell falls inward (a wave, a harmful status). */
  follow?: boolean;
  /** Pitch is not scaled by the spell (clicks, crackles). */
  fixed?: boolean;
  q?: number;
  level: number;
  /** Length as a multiple of the sound's length. */
  dur: number;
  /** Seconds; default the shape's attack on a cast, a click on a burst. */
  attack?: number;
  hold?: number;
  /** Repeats: how many, scattered over `scatter` of the length. */
  count?: readonly [number, number];
  scatter?: number;
  /** Starts after this fraction of the length. */
  delay?: number;
  /** Repeats stepped up these pitch ratios, `step` seconds apart (chimes). */
  chord?: readonly number[];
  step?: number;
  /** Share of the pitch it wavers by. */
  vibrato?: number;
  rate?: number;
  tremolo?: number;
  trem?: number;
  /** Shapes a tone through a resonant band at this multiple of its pitch. */
  band?: { at: number; q: number };
  /** Plays only this often (0..1). */
  chance?: number;
}

export interface ElementSound {
  cast: readonly SoundLayer[];
  burst: readonly SoundLayer[];
}

const CRACKLE: SoundLayer = { src: 'noise', filter: 'highpass', hz: [2000, 6000], fixed: true, q: 1, level: 0.09, dur: 0.03, attack: 0.002, count: [5, 9], scatter: 1 };

export const ELEMENT_SOUNDS: Record<Element, ElementSound> = {
  // A whoomp as it catches, a roar underneath, crackles spitting off.
  flame: {
    cast: [
      { src: 'noise', hz: [300, 420], to: 6, follow: true, q: 0.9, level: 0.22, dur: 1 },
      { src: 'noise', filter: 'lowpass', hz: [500, 600], to: 0.4, level: 0.16, dur: 1.2 },
      { src: 'sawtooth', hz: [110, 130], to: 1.8, level: 0.035, dur: 0.8, band: { at: 3, q: 2 } },
      CRACKLE,
    ],
    burst: [
      { src: 'sine', hz: [52, 60], from: 2.6, glide: 0.1, level: 0.22, dur: 1.1, attack: 0.004 },
      { src: 'noise', filter: 'lowpass', hz: [1100, 1300], to: 0.1, level: 0.3, dur: 1.4 },
      { src: 'noise', filter: 'highpass', hz: [2800, 3200], fixed: true, to: 0.5, level: 0.05, dur: 1.2, delay: 0.1 },
      { ...CRACKLE, count: [8, 14], scatter: 1.4 },
    ],
  },
  // A rushing sweep, a whistle riding over it, a low buffet and quick swishes.
  wind: {
    cast: [
      { src: 'noise', hz: [480, 540], to: 3.6, follow: true, q: 0.9, level: 0.26, dur: 1.2, attack: 0.05 },
      { src: 'noise', hz: [1100, 1500], to: 0.5, follow: true, q: 9, level: 0.12, dur: 0.9, delay: 0.08, attack: 0.08 },
      { src: 'noise', filter: 'lowpass', hz: [160, 200], level: 0.16, dur: 1, attack: 0.04 },
      { src: 'noise', filter: 'highpass', hz: [2500, 4000], fixed: true, to: 0.5, level: 0.06, dur: 0.18, count: [2, 3], scatter: 0.6 },
    ],
    burst: [
      { src: 'noise', filter: 'lowpass', hz: [600, 700], to: 0.15, level: 0.26, dur: 1 },
      { src: 'noise', hz: [1200, 1600], to: 0.4, q: 10, level: 0.1, dur: 0.9 },
    ],
  },
  // A wet slosh, then bubbles popping and drops falling back.
  water: {
    cast: [
      { src: 'noise', hz: [850, 950], to: 0.35, q: 0.8, level: 0.16, dur: 1 },
      { src: 'sine', hz: [450, 1100], to: 1.7, level: 0.035, dur: 0.07, count: [5, 9], scatter: 1 },
    ],
    burst: [
      { src: 'noise', hz: [1400, 1700], to: 0.25, q: 0.6, level: 0.3, dur: 0.7 },
      { src: 'sine', hz: [110, 130], from: 2.5, glide: 0.06, level: 0.12, dur: 0.4 },
      { src: 'sine', hz: [400, 1200], to: 1.6, level: 0.04, dur: 0.06, count: [8, 14], scatter: 1.2 },
      { src: 'sine', hz: [1500, 2500], to: 0.7, level: 0.025, dur: 0.05, count: [3, 6], scatter: 1, delay: 0.5 },
    ],
  },
  // Ice locking across a pond: dry cracks running off, a strained creak, a cold hiss; it lands with a crackle of it shattering.
  frost: {
    cast: [
      { src: 'noise', hz: [2400, 5200], fixed: true, q: 7, level: 0.15, dur: 0.045, attack: 0.001, count: [6, 10], scatter: 0.7 },
      { src: 'noise', filter: 'highpass', hz: [4000, 4400], fixed: true, to: 0.5, level: 0.11, dur: 0.9 },
      { src: 'noise', hz: [620, 820], to: 1.7, q: 5, level: 0.1, dur: 0.8, attack: 0.06 },
      { src: 'triangle', hz: [1800, 2600], to: 1.3, level: 0.008, dur: 0.1, count: [2, 3], scatter: 0.5 },
    ],
    burst: [
      { src: 'noise', filter: 'highpass', hz: [2500, 5000], fixed: true, q: 2, level: 0.12, dur: 0.03, count: [9, 14], scatter: 0.8 },
      { src: 'noise', filter: 'highpass', hz: [2400, 2600], fixed: true, level: 0.18, dur: 0.3 },
      { src: 'sine', hz: [130, 150], to: 0.5, level: 0.08, dur: 1.2 },
      { src: 'sine', hz: [2000, 4000], level: 0.02, dur: 0.5, count: [3, 5], scatter: 0.6 },
    ],
  },
  // A deep shove through the ground with grit rattling loose.
  earth: {
    cast: [
      { src: 'sine', hz: [48, 60], from: 2.2, glide: 0.12, level: 0.13, dur: 1.2 },
      { src: 'noise', filter: 'lowpass', hz: [300, 340], to: 0.3, level: 0.18, dur: 1.3, attack: 0.01 },
      { src: 'noise', hz: [200, 600], fixed: true, q: 3, level: 0.1, dur: 0.06, count: [5, 9], scatter: 1 },
    ],
    burst: [
      { src: 'sine', hz: [40, 50], from: 2.5, glide: 0.1, level: 0.2, dur: 1.2, attack: 0.004 },
      { src: 'noise', filter: 'lowpass', hz: [380, 420], to: 0.25, level: 0.26, dur: 1.4 },
      { src: 'noise', hz: [250, 900], fixed: true, q: 3, level: 0.1, dur: 0.05, count: [8, 13], scatter: 1.2, delay: 0.1 },
    ],
  },
  // A heart, slow and close, leaves opening all round it and a warm breath let out.
  life: {
    cast: [
      { src: 'sine', hz: [60, 68], from: 1.5, glide: 0.06, level: 0.13, dur: 0.35, attack: 0.012 },
      { src: 'sine', hz: [54, 60], from: 1.4, glide: 0.06, level: 0.09, dur: 0.35, attack: 0.012, delay: 0.4 },
      { src: 'noise', hz: [1900, 3000], fixed: true, q: 1.2, level: 0.07, dur: 0.22, attack: 0.05, count: [4, 7], scatter: 0.9 },
      { src: 'noise', hz: [520, 620], to: 1.5, q: 1.4, level: 0.13, dur: 1.3, attack: 0.25, hold: 0.3 },
      { src: 'triangle', hz: [212, 224], to: 1.12, level: 0.03, dur: 1.4, attack: 0.3, hold: 0.3 },
    ],
    burst: [
      { src: 'noise', hz: [1700, 2800], fixed: true, q: 1.1, level: 0.09, dur: 0.2, attack: 0.03, count: [6, 9], scatter: 0.9 },
      { src: 'noise', hz: [600, 700], to: 1.6, q: 1.2, level: 0.16, dur: 1, attack: 0.08 },
      { src: 'sine', hz: [60, 68], from: 1.5, glide: 0.06, level: 0.12, dur: 0.35, attack: 0.01 },
      { src: 'triangle', hz: [220, 232], to: 1.12, level: 0.03, dur: 1.1, attack: 0.1 },
    ],
  },
  // A wet, buzzing gurgle with sour bubbles.
  venom: {
    cast: [
      { src: 'sawtooth', hz: [130, 150], to: 0.65, level: 0.045, dur: 1, vibrato: 0.15, rate: 9, band: { at: 5, q: 2 } },
      { src: 'noise', hz: [550, 650], q: 4, level: 0.12, dur: 0.9 },
      { src: 'sine', hz: [180, 320], to: 1.6, level: 0.04, dur: 0.09, count: [3, 6], scatter: 1 },
    ],
    burst: [
      { src: 'noise', hz: [500, 600], to: 0.5, q: 2, level: 0.22, dur: 1.2 },
      { src: 'sawtooth', hz: [90, 110], level: 0.04, dur: 1.4, tremolo: 0.8, trem: 18, band: { at: 6, q: 3 } },
      { src: 'sine', hz: [150, 300], to: 1.7, level: 0.045, dur: 0.1, count: [5, 9], scatter: 1.2 },
    ],
  },
  // A bright metal ring and a slice of air.
  blade: {
    cast: [
      { src: 'sine', hz: [800, 1000], level: 0.05, dur: 0.6, chord: [1, 2.76, 5.4], step: 0.002, attack: 0.002 },
      { src: 'noise', filter: 'highpass', hz: [3000, 3200], fixed: true, to: 2, level: 0.12, dur: 0.15 },
    ],
    burst: [
      { src: 'sine', hz: [800, 1000], level: 0.05, dur: 0.6, chord: [1, 2.76, 5.4], step: 0.002, attack: 0.002 },
      { src: 'noise', filter: 'highpass', hz: [3000, 3200], fixed: true, to: 2, level: 0.12, dur: 0.15 },
    ],
  },
  // Thick glugs and a slick smear.
  oil: {
    cast: [
      { src: 'sine', hz: [150, 210], to: 0.6, level: 0.08, dur: 0.15, count: [2, 3], scatter: 0.6 },
      { src: 'noise', filter: 'lowpass', hz: [480, 520], to: 0.4, level: 0.12, dur: 1 },
    ],
    burst: [
      { src: 'sine', hz: [120, 180], to: 0.6, level: 0.09, dur: 0.15, count: [3, 5], scatter: 0.8 },
      { src: 'noise', filter: 'lowpass', hz: [480, 520], to: 0.4, level: 0.16, dur: 1 },
    ],
  },
  // Something drawn up out of nothing.
  summon: {
    cast: [
      { src: 'sine', hz: [1150, 1250], from: 0.25, glide: 1, level: 0.05, dur: 1.3, attack: 0.05 },
      { src: 'noise', hz: [580, 620], to: 5, q: 1, level: 0.08, dur: 1.3, attack: 0.1 },
    ],
    burst: [
      { src: 'sine', hz: [1150, 1250], from: 0.25, glide: 0.6, level: 0.05, dur: 1.3, attack: 0.05 },
      { src: 'noise', hz: [580, 620], to: 5, q: 1, level: 0.1, dur: 1.3, attack: 0.05 },
    ],
  },
  // A soft swelling glow.
  warmth: {
    cast: [
      { src: 'triangle', hz: [430, 450], from: 0.75, glide: 0.4, level: 0.022, dur: 1.4, hold: 0.2, attack: 0.08 },
      { src: 'noise', filter: 'lowpass', hz: [1000, 1100], level: 0.15, dur: 1.4, attack: 0.1 },
    ],
    burst: [
      { src: 'triangle', hz: [430, 450], from: 0.75, glide: 0.3, level: 0.04, dur: 1.4, hold: 0.5, attack: 0.05 },
      { src: 'noise', filter: 'lowpass', hz: [580, 620], level: 0.08, dur: 1.4, attack: 0.05 },
    ],
  },
  // Two wobbling tones sagging out of tune: a head ringing.
  daze: {
    cast: [
      { src: 'triangle', hz: [580, 620], to: 0.63, level: 0.04, dur: 1.2, vibrato: 0.12, rate: 5 },
      { src: 'triangle', hz: [620, 660], to: 0.56, level: 0.025, dur: 1.2, vibrato: 0.1, rate: 4, delay: 0.05 },
    ],
    burst: [
      { src: 'triangle', hz: [580, 620], to: 0.63, level: 0.04, dur: 1.2, vibrato: 0.12, rate: 5 },
      { src: 'triangle', hz: [620, 660], to: 0.56, level: 0.025, dur: 1.2, vibrato: 0.1, rate: 4, delay: 0.05 },
    ],
  },
  // Breath through a throat: two vowel bands humming apart and beating; it lands as a struck bowl that answers itself, fainter each time.
  echo: {
    cast: [
      { src: 'sawtooth', hz: [150, 175], to: 1.35, level: 0.07, dur: 0.9, attack: 0.05, vibrato: 0.02, rate: 6, band: { at: 4.2, q: 6 } },
      { src: 'sawtooth', hz: [152, 178], to: 1.35, level: 0.05, dur: 0.9, attack: 0.05, band: { at: 7.5, q: 8 } },
      { src: 'noise', hz: [1500, 1900], to: 0.6, q: 4, level: 0.06, dur: 0.6, attack: 0.08 },
    ],
    burst: [
      { src: 'noise', filter: 'lowpass', hz: [700, 900], to: 0.3, level: 0.34, dur: 0.5, attack: 0.002 },
      { src: 'noise', hz: [900, 1100], to: 0.5, q: 2, level: 0.22, dur: 0.35, attack: 0.002, count: [3, 3], scatter: 0.2 },
      { src: 'sawtooth', hz: [92, 104], to: 0.7, level: 0.09, dur: 1, attack: 0.004, tremolo: 0.6, trem: 17, band: { at: 5, q: 3 } },
      { src: 'sine', hz: [380, 430], level: 0.03, dur: 0.9, chord: [1, 2.71, 5.2], step: 0.004, attack: 0.003, tremolo: 0.35, trem: 6 },
    ],
  },
  // Sound drawn in and shut away: a breath that darkens to nothing, a soft low close.
  hush: {
    cast: [
      { src: 'noise', filter: 'lowpass', hz: [1700, 2000], to: 0.08, level: 0.2, dur: 0.9, attack: 0.15 },
      { src: 'sine', hz: [110, 125], to: 0.5, level: 0.09, dur: 1, attack: 0.08 },
    ],
    burst: [
      { src: 'noise', filter: 'lowpass', hz: [1300, 1600], to: 0.07, level: 0.26, dur: 0.7, attack: 0.02 },
      { src: 'sine', hz: [78, 90], to: 0.55, level: 0.14, dur: 0.9, attack: 0.01 },
    ],
  },
  // Plain magic: glittering rising pings over a soft hum.
  // A dry crack, an electric buzz and crackle; bursting, a crack and rolling thunder.
  storm: {
    cast: [
      { src: 'noise', filter: 'highpass', hz: [3000, 5000], to: 0.5, fixed: true, level: 0.16, dur: 0.12, attack: 0.001 },
      { src: 'sawtooth', hz: [55, 65], level: 0.035, dur: 0.8, tremolo: 0.6, trem: 40, band: { at: 6, q: 3 } },
      { ...CRACKLE, count: [8, 14] },
    ],
    burst: [
      { src: 'noise', filter: 'highpass', hz: [2500, 3000], fixed: true, level: 0.24, dur: 0.08, attack: 0.001 },
      { src: 'sine', hz: [45, 55], from: 1.5, glide: 0.1, level: 0.2, dur: 1.2, delay: 0.05, attack: 0.004 },
      { src: 'noise', filter: 'lowpass', hz: [380, 420], to: 0.3, level: 0.15, dur: 1.5, delay: 0.08 },
      CRACKLE,
    ],
  },
  arcane: {
    cast: [
      { src: 'sine', hz: [500, 1200], to: 1.8, level: 0.05, dur: 0.15, count: [4, 7], scatter: 0.5 },
      { src: 'sine', hz: [220, 240], level: 0.03, dur: 1, tremolo: 0.4, trem: 7, attack: 0.05 },
    ],
    burst: [
      { src: 'sine', hz: [500, 1400], to: 1.8, level: 0.05, dur: 0.15, count: [5, 8], scatter: 0.6 },
      { src: 'noise', hz: [1800, 2200], to: 0.4, q: 2, level: 0.1, dur: 0.6 },
    ],
  },
};

/** How each delivery leaves the hand, under the elements: what makes a bolt, a wave, a nova and a ward sound unlike each other. */
export const DELIVERY_SOUNDS: Record<DeliveryType, readonly SoundLayer[]> = {
  // A tight snap and an airy zip that rises away from you.
  bolt: [
    { src: 'noise', filter: 'highpass', hz: [1800, 2200], to: 2.5, level: 0.1, dur: 0.45, attack: 0.003 },
    { src: 'sine', hz: [300, 340], to: 2, level: 0.03, dur: 0.3, attack: 0.003 },
  ],
  // A broad push of air rolling away in front.
  cone: [
    { src: 'noise', filter: 'lowpass', hz: [900, 1000], to: 0.3, level: 0.14, dur: 1.1, attack: 0.03 },
  ],
  // A drawn breath, a deep thump and a ring of air rushing outward.
  nova: [
    { src: 'noise', hz: [300, 340], to: 3, q: 1.5, level: 0.08, dur: 0.25, attack: 0.15 },
    { src: 'sine', hz: [45, 55], from: 3, glide: 0.08, level: 0.12, dur: 0.9, delay: 0.2, attack: 0.004 },
    { src: 'noise', hz: [400, 450], to: 5, q: 0.8, level: 0.2, dur: 1, delay: 0.2, attack: 0.01 },
    { src: 'noise', filter: 'lowpass', hz: [700, 800], to: 0.2, level: 0.15, dur: 1.2, delay: 0.22 },
  ],
  // A searing line: a bright hiss and a hard edge of tone.
  beam: [
    { src: 'noise', hz: [2800, 3200], to: 0.4, q: 3, level: 0.12, dur: 0.5, attack: 0.002 },
    { src: 'sawtooth', hz: [600, 700], to: 0.5, level: 0.035, dur: 0.5, attack: 0.002, band: { at: 2, q: 3 } },
  ],
  // Hot metal quenched as the spell sinks into the blade: a scrape up its length, the hiss, a dull shiver of steel.
  brand: [
    { src: 'noise', hz: [2000, 2300], to: 1.8, q: 9, level: 0.16, dur: 0.35, attack: 0.02 },
    { src: 'noise', filter: 'highpass', hz: [3400, 3800], to: 0.4, level: 0.1, dur: 1, attack: 0.03, delay: 0.2 },
    { src: 'triangle', hz: [410, 450], chord: [1, 2.76], step: 0.002, level: 0.02, dur: 0.5, attack: 0.003, delay: 0.2 },
  ],
  // The hand slapped down flat, and the sign scorching into the ground.
  glyph: [
    { src: 'sine', hz: [95, 115], from: 1.8, glide: 0.05, level: 0.16, dur: 0.3, attack: 0.003 },
    { src: 'noise', hz: [900, 1200], to: 0.4, q: 0.9, level: 0.2, dur: 0.12, attack: 0.002 },
    { src: 'noise', filter: 'highpass', hz: [2600, 3000], to: 0.6, level: 0.05, dur: 1.2, attack: 0.08, delay: 0.2, hold: 0.3 },
  ],
  // Wings unfolding and beating off upward, a thread of a whistle after them.
  sprite: [
    { src: 'noise', hz: [700, 1000], to: 1.5, q: 1.4, level: 0.13, dur: 0.08, attack: 0.01, count: [6, 9], scatter: 0.8 },
    { src: 'noise', hz: [1500, 1800], to: 1.9, q: 12, level: 0.12, dur: 0.9, attack: 0.2, delay: 0.1 },
  ],
  // A breath held and pressed in against the ribs.
  body: [
    { src: 'noise', hz: [1500, 1800], to: 0.3, q: 1.3, level: 0.13, dur: 0.9, attack: 0.2, hold: 0.2 },
    { src: 'sine', hz: [78, 88], from: 1.5, glide: 0.1, level: 0.12, dur: 0.6, attack: 0.02, delay: 0.3 },
  ],
};
