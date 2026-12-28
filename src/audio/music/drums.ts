// Drums, shakers and struck metal as data: what rings, what rattles and what hits it (rendered by drumRender.ts).

/** [frequency ratio, level, seconds to silence]. */
export type Mode = readonly [number, number, number];

export interface Drum {
  /** The pitch of ratio 1 (Hz) when played at middle C. */
  hz: number;
  /** Follows the pitch it is asked for, made anew every few semitones (timpani, log drum). */
  pitched?: boolean;
  modes?: readonly Mode[];
  /** Milliseconds the beater stays on: a soft one smothers the high modes, a stick lets them sing. */
  contact?: number;
  /** The blow stretches the skin: the pitch starts this share higher (below 0: lower) and settles over `settle` s. */
  sag?: number;
  settle?: number;
  /** Each mode is really two a hair apart (share of its pitch), so the ring slowly beats. */
  twin?: number;
  /** Bursts of noise, the hand or stick itself: [centre Hz, Q, level, seconds, seconds to rise]. */
  noise?: readonly (readonly [number, number, number, number, number?])[];
  /** Snare wires, thrown about by the skin: [centre Hz, level, seconds]. */
  wires?: readonly [number, number, number];
  /** Sheet metal: `n` modes strewn between two pitches (Hz), ringing `secs` low down and less up high, the highs blooming over `bloom` s. */
  metal?: { n: number; lo: number; hi: number; secs: number; level: number; bloom?: number; dark?: number };
  /** Many small collisions (beads, jingles, links): how many over how long, what they ring at (Hz) and for how long; `run` = in order, not at random. */
  grains?: { n: number; over: number; at: readonly number[]; secs: number; level: number; run?: boolean };
  /** Struck more than once, each blow a little different: [seconds, level]. */
  blows?: readonly (readonly [number, number])[];
  /** Held: struck over and over so it can be drawn out for as long as wanted. */
  held?: boolean;
  /** Different recordings of the same stroke, dealt out so no two in a row are alike. */
  takes?: number;
  /** Longest it is let ring (s), and samples a second when it has no high sparkle to keep. */
  secs: number;
  rate?: number;
}

/** A round skin's own modes, ringing `s` seconds at the bottom. */
const skin = (s: number, high = 1): Mode[] => [
  [1, 1, s], [1.594, 0.75 * high, s * 0.62], [2.136, 0.55 * high, s * 0.48], [2.296, 0.42 * high, s * 0.45], [2.653, 0.34 * high, s * 0.36],
  [2.918, 0.28 * high, s * 0.32], [3.156, 0.22 * high, s * 0.28], [3.5, 0.18 * high, s * 0.24], [4.06, 0.13 * high, s * 0.2], [4.6, 0.1 * high, s * 0.16],
];

const DARK = 24000;

export const DRUMS = {
  /** Barrel drum: a great skin over a wooden shell, struck with a heavy stick. */
  taiko: { hz: 66, modes: [...skin(1.1), [3.3, 0.22, 0.2], [7.4, 0.1, 0.07]], contact: 3.2, sag: 0.2, settle: 0.07, twin: 0.008, noise: [[1300, 0.8, 0.5, 0.03], [300, 1, 0.4, 0.05]], secs: 1.5, rate: DARK },
  /** Ritual drum: huge, slack and slow, hit with a padded beater. */
  ritualDrum: { hz: 43, modes: skin(2, 1.1), contact: 6, sag: 0.3, settle: 0.16, twin: 0.012, noise: [[420, 0.7, 0.6, 0.09]], secs: 2.4, rate: DARK },
  /** Concert bass drum: more air than knock. */
  bassDrum: { hz: 47, modes: skin(1.7, 0.9), contact: 9, sag: 0.1, settle: 0.1, twin: 0.02, noise: [[150, 0.6, 1.1, 0.22, 0.01]], secs: 2, rate: DARK },
  lowTom: { hz: 105, modes: skin(0.65), contact: 1.8, sag: 0.12, settle: 0.05, twin: 0.006, noise: [[2300, 0.9, 0.3, 0.018], [500, 1, 0.3, 0.03]], secs: 0.9, rate: DARK },
  snare: { hz: 186, modes: [[1, 1, 0.2], [1.62, 0.9, 0.16], [2.2, 0.5, 0.12], [2.9, 0.4, 0.09], [3.8, 0.3, 0.07], [5.1, 0.2, 0.05]], contact: 0.7, sag: 0.05, settle: 0.02, twin: 0.02, noise: [[4200, 0.7, 0.7, 0.01]], wires: [4300, 1.5, 0.2], takes: 4, secs: 0.4 },
  frameDum: { hz: 96, modes: skin(0.6, 0.8), contact: 4, sag: 0.1, settle: 0.05, twin: 0.015, noise: [[700, 0.9, 0.5, 0.025]], secs: 0.8, rate: DARK },
  frameTek: { hz: 420, modes: [[1, 0.6, 0.09], [1.59, 0.9, 0.08], [2.3, 1, 0.07], [3.1, 0.8, 0.05], [4.4, 0.6, 0.04], [6.2, 0.4, 0.03]], contact: 0.4, twin: 0.02, noise: [[3400, 0.8, 0.8, 0.012]], takes: 4, secs: 0.2 },
  bodhranLow: { hz: 88, modes: skin(0.42, 0.9), contact: 3, sag: 0.14, settle: 0.05, twin: 0.01, noise: [[1700, 1, 0.45, 0.014], [420, 1, 0.3, 0.03]], takes: 4, secs: 0.6, rate: DARK },
  bodhranHigh: { hz: 128, modes: skin(0.24, 1.2), contact: 1.4, sag: 0.08, settle: 0.04, twin: 0.01, noise: [[2300, 1, 0.5, 0.012]], takes: 4, secs: 0.35, rate: DARK },
  doum: { hz: 118, modes: skin(0.45, 0.7), contact: 2.2, sag: 0.18, settle: 0.05, twin: 0.006, noise: [[900, 1, 0.4, 0.02]], secs: 0.6, rate: DARK },
  tek: { hz: 540, modes: [[1, 0.6, 0.11], [1.6, 1, 0.1], [2.14, 0.8, 0.08], [2.9, 0.7, 0.06], [4.1, 0.5, 0.05], [5.7, 0.4, 0.035]], contact: 0.3, twin: 0.012, noise: [[5200, 0.8, 0.7, 0.008]], takes: 4, secs: 0.22 },
  /** Kettledrum: the modes that carry a pitch ring, the rest die at once. */
  timpani: { hz: 261.63, pitched: true, modes: [[1, 1, 2.2], [1.5, 0.75, 1.7], [1.98, 0.5, 1.3], [2.44, 0.35, 1], [2.9, 0.22, 0.7], [0.85, 0.5, 0.25], [1.7, 0.35, 0.2], [3.4, 0.15, 0.5]], contact: 3.4, sag: 0.012, settle: 0.1, twin: 0.0015, noise: [[500, 0.7, 0.5, 0.05]], takes: 2, secs: 2.3, rate: DARK },
  /** Slit log: two tongues over a hollow, warm and round. */
  logDrum: { hz: 261.63, pitched: true, modes: [[1, 1, 0.6], [2.76, 0.28, 0.16], [5.1, 0.14, 0.07], [0.62, 0.3, 0.12]], contact: 2.6, twin: 0.002, noise: [[900, 1.2, 0.4, 0.012]], takes: 2, secs: 0.7, rate: DARK },
  /** Clay pot: the hand closes the mouth and the air inside swoops up. */
  uduBloop: { hz: 122, modes: [[1, 1, 0.55], [2.02, 0.12, 0.2], [7.1, 0.12, 0.07], [11.3, 0.07, 0.05]], contact: 5, sag: -0.28, settle: 0.09, noise: [[600, 1, 0.25, 0.03]], takes: 4, secs: 0.6, rate: DARK },
  uduTap: { hz: 760, modes: [[1, 1, 0.12], [1.73, 0.8, 0.09], [2.6, 0.5, 0.06], [3.9, 0.35, 0.04]], contact: 0.7, twin: 0.01, noise: [[2600, 1, 0.4, 0.008]], takes: 4, secs: 0.2 },
  /** Boots on boards, a few people never quite together. */
  stomp: { hz: 74, modes: [[1, 1, 0.22], [1.9, 0.8, 0.14], [3.3, 0.5, 0.09], [5.6, 0.35, 0.06], [8.9, 0.2, 0.04]], contact: 5, sag: 0.08, settle: 0.04, twin: 0.03, noise: [[900, 0.6, 0.7, 0.025], [260, 0.8, 0.6, 0.05]], blows: [[0, 1], [0.013, 0.7], [0.027, 0.6], [0.044, 0.35]], takes: 4, secs: 0.4, rate: DARK },
  clap: { hz: 1100, noise: [[1250, 1.6, 1, 0.016], [2300, 1.4, 0.6, 0.011], [780, 2, 0.4, 0.02]], blows: [[0, 0.8], [0.009, 1], [0.017, 0.7], [0.03, 0.6], [0.041, 0.35]], takes: 4, secs: 0.16 },
  woodblock: { hz: 880, modes: [[1, 1, 0.1], [1.43, 0.45, 0.07], [2.36, 0.4, 0.05], [3.9, 0.2, 0.03]], contact: 0.5, noise: [[3000, 1, 0.35, 0.005]], secs: 0.16 },
  bones: { hz: 1900, modes: [[1, 1, 0.045], [1.57, 0.8, 0.035], [2.7, 0.5, 0.025]], contact: 0.25, twin: 0.03, noise: [[4200, 1, 0.4, 0.005]], blows: [[0, 1], [0.036, 0.55], [0.063, 0.7], [0.083, 0.3]], takes: 4, secs: 0.2 },
  shaker: { hz: 6000, grains: { n: 130, over: 0.1, at: [4300, 5600, 7400, 9100], secs: 0.004, level: 1 }, takes: 5, secs: 0.17 },
  tambourine: { hz: 240, modes: [[1, 0.5, 0.09], [1.6, 0.3, 0.06]], contact: 1.5, noise: [[1800, 1, 0.25, 0.012]], grains: { n: 46, over: 0.16, at: [4700, 5900, 7300, 8800, 10400], secs: 0.05, level: 1 }, takes: 4, secs: 0.4 },
  sleighBells: { hz: 3000, grains: { n: 34, over: 0.2, at: [2650, 3120, 3560, 4080, 4700, 5900, 7300], secs: 0.14, level: 1 }, takes: 4, secs: 0.5 },
  chains: { hz: 3000, grains: { n: 22, over: 0.3, at: [1750, 2480, 3330, 4210, 5650, 7200], secs: 0.09, level: 1 }, noise: [[3500, 1, 0.12, 0.2, 0.03]], takes: 4, secs: 0.55 },
  /** Finger cymbals: two small thick plates that ring almost on a note. */
  zills: { hz: 3150, modes: [[1, 1, 1.1], [1.46, 0.55, 0.8], [2.21, 0.5, 0.6], [2.95, 0.35, 0.4], [3.4, 0.2, 0.3]], contact: 0.1, twin: 0.004, noise: [[7000, 1, 0.3, 0.004]], takes: 3, secs: 0.9 },
  triangleOpen: { hz: 1660, modes: [[1, 0.5, 2.4], [1.97, 0.7, 2.6], [2.83, 1, 2.2], [3.78, 0.8, 1.9], [4.9, 0.7, 1.5], [6.4, 0.5, 1.1], [7.9, 0.3, 0.8]], contact: 0.08, twin: 0.0018, secs: 2, takes: 2 },
  triangleShut: { hz: 1660, modes: [[1, 0.5, 0.09], [1.97, 0.7, 0.08], [2.83, 1, 0.08], [3.78, 0.8, 0.07], [4.9, 0.7, 0.05], [6.4, 0.5, 0.04]], contact: 0.08, secs: 0.13, takes: 3 },
  anvil: { hz: 980, modes: [[1, 0.8, 1.1], [1.61, 1, 0.9], [2.42, 0.8, 0.8], [3.33, 0.7, 0.6], [4.57, 0.5, 0.45], [6.1, 0.4, 0.3], [8.3, 0.3, 0.2]], contact: 0.12, twin: 0.003, noise: [[5000, 0.8, 0.5, 0.006], [600, 1, 0.3, 0.03]], takes: 3, secs: 1.1 },
  /** Hanging cymbal under soft mallets, and the same metal struck hard with a stick. */
  cymbal: { hz: 400, metal: { n: 100, lo: 260, hi: 11000, secs: 2, level: 1, bloom: 0.05, dark: 0.5 }, secs: 1.9, takes: 2 },
  crash: { hz: 400, metal: { n: 130, lo: 300, hi: 14500, secs: 3.4, level: 1, bloom: 0.008, dark: -0.6 }, noise: [[7000, 0.5, 0.5, 0.05]], secs: 3, takes: 1 },
  /** The same cymbal rolled: held for as long as a swell needs. */
  roll: { hz: 400, metal: { n: 80, lo: 300, hi: 13000, secs: 1.6, level: 1, dark: -0.3 }, held: true, takes: 1, secs: 1.4 },
  /** Great gong: the low hum first, then the shimmer climbing out of it. */
  gong: { hz: 68, modes: [[1, 1, 7], [1.63, 0.6, 6], [2.38, 0.5, 5], [2.97, 0.4, 4.4], [3.9, 0.35, 3.8]], contact: 7, twin: 0.006, metal: { n: 70, lo: 230, hi: 4200, secs: 4.6, level: 0.8, bloom: 0.5, dark: 0.4 }, takes: 1, secs: 5, rate: DARK },
  heartbeat: { hz: 47, modes: [[1, 1, 0.24], [1.9, 0.4, 0.12]], contact: 11, sag: 0.25, settle: 0.06, noise: [[110, 0.8, 0.5, 0.08, 0.01]], blows: [[0, 1], [0.21, 0.7]], secs: 0.6, rate: DARK },
  /** A run of tiny bells brushed from high to low. */
  bellTree: { hz: 3000, grains: { n: 26, over: 1.1, at: [9400, 2500], secs: 0.7, level: 1, run: true }, takes: 2, secs: 1.9 },
  /** A player's breath before a phrase. */
  breath: { hz: 1500, noise: [[1700, 0.7, 1, 0.12, 0.09], [3800, 0.8, 0.4, 0.1, 0.1]], takes: 3, secs: 0.3, rate: DARK },
} satisfies Record<string, Drum>;

export type DrumId = keyof typeof DRUMS;
