// Magic at work as data: what each element sounds like while it flies, lingers, clings to a body or gathers in a hand (short overlapping breaths, strung together by magicSounds.ts)
import type { Element, SoundLayer } from './spellVoices';

const SPIT: SoundLayer = { src: 'noise', filter: 'highpass', hz: [2200, 5500], fixed: true, q: 1, level: 0.07, dur: 0.05, attack: 0.002, count: [1, 3], scatter: 0.8 };

/** `dur` is a share of one breath; each swells in and dies away inside it, so neighbours melt into one another. */
export const ELEMENT_RUNS: Readonly<Record<Element, readonly SoundLayer[]>> = {
  flame: [{ src: 'noise', filter: 'lowpass', hz: [420, 620], level: 0.06, dur: 1, attack: 0.1, hold: 0.4 }, SPIT],
  water: [{ src: 'noise', hz: [600, 900], to: 0.8, q: 1, level: 0.065, dur: 1, attack: 0.1, hold: 0.4 }, { src: 'sine', hz: [380, 900], to: 1.7, level: 0.03, dur: 0.18, count: [1, 3], scatter: 0.7 }],
  frost: [{ src: 'noise', filter: 'highpass', hz: [4200, 5200], fixed: true, level: 0.085, dur: 1, attack: 0.12, hold: 0.4 }, { src: 'noise', hz: [2400, 5200], fixed: true, q: 7, level: 0.09, dur: 0.05, attack: 0.001, count: [0, 3], scatter: 0.8 }],
  wind: [{ src: 'noise', hz: [520, 900], to: 1.3, q: 2.2, level: 0.2, dur: 1, attack: 0.12, hold: 0.4 }],
  earth: [{ src: 'noise', filter: 'lowpass', hz: [150, 220], level: 0.075, dur: 1, attack: 0.1, hold: 0.4 }, { src: 'noise', hz: [300, 900], fixed: true, q: 3, level: 0.06, dur: 0.12, attack: 0.002, count: [1, 3], scatter: 0.8 }],
  life: [{ src: 'noise', hz: [520, 640], to: 1.3, q: 1.4, level: 0.06, dur: 1, attack: 0.2, hold: 0.4 }, { src: 'noise', hz: [1900, 3000], fixed: true, q: 1.2, level: 0.05, dur: 0.25, attack: 0.05, count: [1, 3], scatter: 0.7 }],
  venom: [{ src: 'noise', hz: [500, 700], q: 3, level: 0.08, dur: 1, attack: 0.1, hold: 0.4 }, { src: 'sine', hz: [170, 320], to: 1.6, level: 0.035, dur: 0.25, count: [1, 3], scatter: 0.7 }],
  blade: [{ src: 'noise', filter: 'highpass', hz: [3000, 3600], fixed: true, level: 0.05, dur: 1, attack: 0.1, hold: 0.3 }, { src: 'sine', hz: [880, 920], level: 0.01, dur: 1, attack: 0.1, chord: [1, 2.76], step: 0.002 }],
  arcane: [{ src: 'sine', hz: [225, 235], level: 0.035, dur: 1, attack: 0.12, hold: 0.4, tremolo: 0.4, trem: 7 }, { src: 'sine', hz: [700, 1300], to: 1.5, level: 0.012, dur: 0.3, count: [0, 2], scatter: 0.6 }],
  storm: [{ src: 'sawtooth', hz: [55, 65], level: 0.05, dur: 1, attack: 0.08, hold: 0.4, tremolo: 0.7, trem: 38, band: { at: 6, q: 3 } }, { ...SPIT, count: [2, 5], level: 0.14 }],
  oil: [{ src: 'sine', hz: [130, 190], to: 0.7, level: 0.05, dur: 0.35, count: [1, 2], scatter: 0.5 }, { src: 'noise', filter: 'lowpass', hz: [380, 460], level: 0.05, dur: 1, attack: 0.12, hold: 0.4 }],
  summon: [{ src: 'noise', hz: [900, 1300], to: 1.4, q: 3, level: 0.06, dur: 1, attack: 0.2, hold: 0.4 }],
  warmth: [{ src: 'noise', filter: 'lowpass', hz: [480, 580], level: 0.06, dur: 1, attack: 0.15, hold: 0.4 }, { src: 'triangle', hz: [215, 225], level: 0.015, dur: 1, attack: 0.2, hold: 0.4 }],
  daze: [{ src: 'triangle', hz: [560, 620], level: 0.014, dur: 1, attack: 0.15, hold: 0.4, vibrato: 0.08, rate: 5 }],
  echo: [{ src: 'sawtooth', hz: [150, 170], level: 0.045, dur: 1, attack: 0.15, hold: 0.4, vibrato: 0.02, rate: 5, band: { at: 4.5, q: 6 } }, { src: 'noise', hz: [1400, 1900], q: 5, level: 0.03, dur: 1, attack: 0.15, hold: 0.4 }],
  hush: [{ src: 'noise', filter: 'lowpass', hz: [170, 240], level: 0.09, dur: 1, attack: 0.2, hold: 0.4 }],
};
