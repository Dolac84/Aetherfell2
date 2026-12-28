// Sustained voices as data: the spectrum each instrument's tone source makes, the body that colours it, and how its players breathe, bow and drift.

/** [Hz, Q, gain]: a body resonance (violin plate, cello air cavity, a horn's bell). */
export type Resonance = readonly [number, number, number];

export interface Ensemble {
  /**
   * The tone before the body: saw = a bowed string (every harmonic, falling 1/k), odd = a closed pipe or a soft pad
   * (odd harmonics strong), flute = an open pipe (the fundamental and a little second), brass = rich and bright.
   */
  source: 'saw' | 'odd' | 'flute' | 'brass';
  /** Extra slope in dB per octave (soft tone), and how much brighter the loud variant is. */
  tilt: number;
  brighter: number;
  /** Where the bow or breath excites the tube or string: harmonics at multiples of 1/pos fall silent (0 = none). */
  pos?: number;
  body: readonly Resonance[];
  /** Above this the body passes little. */
  top: number;
  /** How many players, how far apart they tune (cents) and how wide they sit (0 mono .. 1 wide). */
  players: number;
  spread: number;
  width: number;
  /** Vibrato: rate (Hz), depth (cents), and how long after the start it begins (seconds). */
  vibrato: readonly [number, number, number];
  /** Slow wandering of pitch per player (cents). */
  drift: number;
  /** Breath or bow hair: level against the tone, band centre (times the pitch), its Q, and the burst at the start. */
  noise: readonly [number, number, number, number];
  /** Cents the note starts flat and rises from (a brass lip, a singer's scoop). */
  scoop?: number;
}

export const ENSEMBLES = {
  /** A string section: four players, wide, a slow vibrato that blooms after the bow settles. */
  strings: { source: 'saw', tilt: -1.5, brighter: 2.5, pos: 0.11, body: [[290, 2.5, 1.2], [480, 3, 0.9], [2600, 1.2, 1.1]], top: 6500, players: 4, spread: 9, width: 0.85, vibrato: [5.3, 7, 0.25], drift: 4, noise: [0.025, 6, 0.8, 0.18] },
  /** A solo fiddle: one bright player, a quicker, wider vibrato and a little rosin on the attack. */
  fiddle: { source: 'saw', tilt: 0, brighter: 2, pos: 0.13, body: [[280, 3, 1.5], [460, 4, 1.2], [2800, 1.5, 1.8]], top: 7000, players: 1, spread: 0, width: 0, vibrato: [5.9, 13, 0.16], drift: 3, noise: [0.035, 7, 0.7, 0.35] },
  /** Cellos and basses together: dark body, a deep air resonance. */
  cello: { source: 'saw', tilt: -2, brighter: 2, pos: 0.12, body: [[110, 3, 1.5], [220, 3, 1], [620, 2, 0.6], [1800, 1.5, 0.5]], top: 4500, players: 2, spread: 5, width: 0.4, vibrato: [5, 9, 0.3], drift: 3, noise: [0.02, 5, 0.8, 0.25] },
  /** A wooden flute: the fundamental, a soft octave, breath around it, a chiff at the start. */
  flute: { source: 'flute', tilt: -1, brighter: 3, body: [[1500, 1, 0.3]], top: 5000, players: 1, spread: 0, width: 0, vibrato: [5.1, 10, 0.3], drift: 3, noise: [0.07, 2.2, 1.6, 0.6] },
  /** An ocarina: rounder still, darker, a slow vibrato. */
  ocarina: { source: 'flute', tilt: -5, brighter: 2, body: [], top: 2500, players: 1, spread: 0, width: 0, vibrato: [4.4, 11, 0.35], drift: 4, noise: [0.05, 3, 2, 0.4] },
  /** A pair of horns: rich brass, warmer when soft, a little scoop up into the note. */
  horn: { source: 'brass', tilt: -3.5, brighter: 4, body: [[450, 1.5, 1], [1100, 1.8, 0.7]], top: 3200, players: 2, spread: 4, width: 0.3, vibrato: [5, 4, 0.35], drift: 2, noise: [0.01, 4, 1, 0.12], scoop: 25 },
  /** A warm pad: soft hollow tones, many players, wide, no vibrato, only drift. */
  warmPad: { source: 'odd', tilt: -4, brighter: 2.5, body: [[700, 0.7, 0.4]], top: 3000, players: 4, spread: 12, width: 1, vibrato: [0.25, 3, 0.2], drift: 6, noise: [0, 1, 1, 0] },
  /** Bare throats, four to a note: no body of their own, the patch sings them through its vowels (choir, monks, low choir). */
  throats: { source: 'saw', tilt: 0, brighter: 0.5, body: [], top: 9000, players: 4, spread: 10, width: 0, vibrato: [4.8, 8, 0.33], drift: 3, noise: [0, 1, 1, 0] },
  /** Bare detuned saws that beat slowly together, for a pad's own filter to shape. */
  saws: { source: 'saw', tilt: 0, brighter: 0.5, body: [], top: 9000, players: 4, spread: 15, width: 0, vibrato: [0.2, 2, 0.2], drift: 3, noise: [0, 1, 1, 0] },
} as const satisfies Record<string, Ensemble>;

export type EnsembleId = keyof typeof ENSEMBLES;

/** Rendered at the modelled-note rate, as an onset (long enough for the vibrato to bloom) then a sustain that loops with a crossfade (seconds). */
export const RENDER = { onset: 0.62, fade: 0.12, loop: 1.1 };
