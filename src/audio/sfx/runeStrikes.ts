// Each rune worked into a spell as a thing heard: an element's own stuff caught in the hand, a form's movement of the air, an augment's push on it (rows played by spells.ts)
import type { AugmentPart, DeliveryType } from '../../types';
import type { Element, SoundLayer } from './spellVoices';

/** The stuff itself, short and close, a layer or three: struck, scooped, cracked or shaken into being. */
export const ELEMENT_STRIKES: Readonly<Partial<Record<Element, readonly SoundLayer[]>>> = {
  // A spark scraped and catching: scratch, flare, spit.
  flame: [
    { src: 'noise', filter: 'highpass', hz: [2600, 3400], fixed: true, level: 0.2, dur: 0.18, attack: 0.004 },
    { src: 'noise', hz: [260, 340], to: 3, q: 0.8, level: 0.5, dur: 0.9, delay: 0.12, attack: 0.05 },
    { src: 'noise', filter: 'highpass', hz: [2200, 5200], fixed: true, q: 1, level: 0.2, dur: 0.05, attack: 0.002, count: [2, 4], scatter: 0.8, delay: 0.2 },
  ],
  // A hand dragged up through water, drops running off it.
  water: [
    { src: 'noise', hz: [500, 640], to: 2.1, q: 1, level: 0.42, dur: 0.6, attack: 0.05 },
    { src: 'sine', hz: [240, 330], to: 2.4, level: 0.16, dur: 0.16, attack: 0.004 },
    { src: 'sine', hz: [600, 1300], to: 1.6, level: 0.07, dur: 0.1, count: [2, 4], scatter: 0.7, delay: 0.3 },
  ],
  // Ice taking hold: dry ticks running together over a creak.
  frost: [
    { src: 'noise', hz: [2600, 5400], fixed: true, q: 7, level: 0.42, dur: 0.05, attack: 0.001, count: [4, 7], scatter: 0.6 },
    { src: 'noise', hz: [700, 900], to: 1.5, q: 9, level: 0.3, dur: 0.6, attack: 0.08 },
  ],
  // A breath snatched past the ear.
  wind: [{ src: 'noise', hz: [420, 560], to: 3.2, q: 1.6, level: 0.75, dur: 0.9, attack: 0.09 }],
  // A stone set down on stone, grit running from it.
  earth: [
    { src: 'sine', hz: [62, 78], from: 2, glide: 0.04, level: 0.3, dur: 0.5, attack: 0.003 },
    { src: 'noise', filter: 'lowpass', hz: [420, 560], to: 0.4, level: 0.5, dur: 0.35, attack: 0.003 },
    { src: 'noise', hz: [500, 1500], fixed: true, q: 3, level: 0.18, dur: 0.05, attack: 0.002, count: [3, 5], scatter: 0.7, delay: 0.2 },
  ],
  // Static jumping a gap: two hard snaps and the buzz between.
  storm: [
    { src: 'noise', filter: 'highpass', hz: [2600, 4200], fixed: true, level: 0.42, dur: 0.04, attack: 0.001, count: [2, 3], scatter: 0.6 },
    { src: 'sawtooth', hz: [88, 104], level: 0.14, dur: 0.6, attack: 0.004, tremolo: 0.85, trem: 46, band: { at: 9, q: 2 } },
  ],
  // A heart beating twice, and leaves stirring open round it.
  life: [
    { src: 'sine', hz: [58, 66], from: 1.5, glide: 0.05, level: 0.34, dur: 0.24, attack: 0.012 },
    { src: 'sine', hz: [52, 58], from: 1.4, glide: 0.05, level: 0.24, dur: 0.24, attack: 0.012, delay: 0.42 },
    { src: 'noise', hz: [1900, 2900], fixed: true, q: 1.2, level: 0.2, dur: 0.2, attack: 0.05, count: [2, 4], scatter: 0.8 },
  ],
  // A hum forced through a throat.
  echo: [
    { src: 'sawtooth', hz: [150, 170], to: 1.12, level: 0.2, dur: 0.8, attack: 0.04, band: { at: 4.2, q: 5 } },
    { src: 'sawtooth', hz: [153, 174], to: 1.12, level: 0.12, dur: 0.8, attack: 0.06, band: { at: 7.6, q: 7 } },
  ],
  // The room shut out.
  hush: [{ src: 'noise', filter: 'lowpass', hz: [1500, 1900], to: 0.08, level: 0.55, dur: 0.8, attack: 0.14 }],
  // Something soft giving way, and a bubble out of it.
  venom: [
    { src: 'noise', hz: [420, 560], to: 0.5, q: 2.5, level: 0.45, dur: 0.5, attack: 0.02 },
    { src: 'sine', hz: [130, 210], to: 1.9, level: 0.16, dur: 0.14, count: [2, 3], scatter: 0.6, delay: 0.2 },
  ],
};

/** The hand's movement of the air as each form is wound up, the length of the whole gathering. */
export const FORM_WINDS: Readonly<Record<DeliveryType, readonly SoundLayer[]>> = {
  // Drawn back, tightening.
  bolt: [{ src: 'noise', hz: [240, 300], to: 2.6, q: 2.2, level: 0.2, dur: 1, attack: 0.1, hold: 0.5 }],
  // Narrowing to a thread.
  beam: [{ src: 'noise', hz: [900, 1100], to: 3.4, q: 8, level: 0.3, dur: 1, attack: 0.15, hold: 0.6 }],
  // A long low drag across.
  cone: [{ src: 'noise', filter: 'lowpass', hz: [260, 330], to: 2.2, level: 0.26, dur: 1, attack: 0.12, hold: 0.5 }],
  // Everything pulled in and down.
  nova: [
    { src: 'noise', hz: [1200, 1500], to: 0.16, q: 1.2, level: 0.24, dur: 1, attack: 0.3, hold: 0.4 },
    { src: 'sine', hz: [70, 80], to: 0.6, level: 0.12, dur: 1, attack: 0.3, hold: 0.4 },
  ],
  // A breath in.
  body: [{ src: 'noise', hz: [900, 1100], to: 1.7, q: 1.1, level: 0.2, dur: 1, attack: 0.35, hold: 0.3 }],
  // A palm drawn up steel.
  brand: [{ src: 'noise', hz: [1900, 2300], to: 1.9, q: 11, level: 0.34, dur: 1, attack: 0.1, hold: 0.6 }],
  // Strokes scratched on slate.
  glyph: [{ src: 'noise', hz: [1500, 2600], to: 1.4, fixed: true, q: 4, level: 0.24, dur: 0.17, attack: 0.012, count: [4, 4], scatter: 0.85 }],
  // Small wings trying the air.
  sprite: [{ src: 'noise', hz: [650, 950], to: 1.4, q: 1.5, level: 0.2, dur: 0.07, attack: 0.012, count: [7, 10], scatter: 0.9 }],
};

/** What each dial an augment turns is heard as, on whatever the spell is made of; `over`: heard when it stands above this. */
export const DIAL_SOUNDS: readonly { dial: keyof Pick<AugmentPart, 'power' | 'speed' | 'area' | 'copies' | 'seek' | 'lasting'>; over: number; layers: readonly SoundLayer[] }[] = [
  // Weight coming down.
  { dial: 'power', over: 1.1, layers: [{ src: 'sine', hz: [44, 52], from: 1.9, glide: 0.2, level: 0.3, dur: 1.1, attack: 0.03 }, { src: 'noise', filter: 'lowpass', hz: [190, 240], level: 0.45, dur: 1, attack: 0.08 }] },
  // A lash.
  { dial: 'speed', over: 1.1, layers: [{ src: 'noise', hz: [1300, 1700], to: 3, q: 1.4, level: 0.5, dur: 0.16, attack: 0.01, count: [2, 2], scatter: 0.4 }] },
  // Room opening on every side.
  { dial: 'area', over: 1.2, layers: [{ src: 'noise', hz: [700, 900], to: 0.35, q: 0.4, level: 0.32, dur: 1.2, attack: 0.16 }] },
  // Two knocks for two.
  { dial: 'copies', over: 0, layers: [{ src: 'noise', hz: [620, 760], q: 5, level: 0.55, dur: 0.07, attack: 0.002 }, { src: 'noise', hz: [780, 900], q: 5, level: 0.5, dur: 0.07, attack: 0.002, delay: 0.3 }] },
  // Air whistling round, hunting.
  { dial: 'seek', over: 0, layers: [{ src: 'noise', hz: [1100, 1300], to: 1.7, q: 14, level: 0.55, dur: 0.45, attack: 0.08 }, { src: 'noise', hz: [1900, 2100], to: 0.7, q: 14, level: 0.4, dur: 0.45, attack: 0.08, delay: 0.4 }] },
  // Embers settling, slow to go out.
  { dial: 'lasting', over: 1, layers: [{ src: 'noise', filter: 'lowpass', hz: [900, 1100], to: 0.3, level: 0.26, dur: 1.9, attack: 0.1, hold: 0.7 }] },
];
