// Cues as data: stingers, style changes and on-beat reactions, each a few notes in the current key and band.
import type { InstrumentId } from './instruments';
import type { LayerRole } from './styleTypes';
import type { SignalName } from './signals';
import type { Sway } from './sway';

/** Where on the music's grid a cue lands: right away, next sixteenth, eighth, beat or bar. */
export type GridUnit = 'now' | 'step' | 'eighth' | 'beat' | 'bar';

/**
 * An instrument, `@role` = whatever the current style plays in that role (so cues sound like the place), or
 * `@lead` = one of the style's lead voices (StyleDef.leads), picked fresh for each reaction.
 */
export type Voice = InstrumentId | `@${LayerRole}` | '@lead';

export interface CueNote {
  voice: Voice;
  /** Used when the style has no layer for `@role`. */
  or?: InstrumentId;
  /** Scale degree above the current chord root (or the key's tonic with `key`). */
  deg?: number;
  key?: boolean;
  /** Raw semitones above the key's tonic, ignoring the mode (a bright major chord after a fight). */
  semi?: number;
  /** Register centre as a MIDI note (drums: the pitch). Default 60. */
  oct?: number;
  /** Sixteenth steps after the grid point (fractions are fine). */
  at?: number;
  /** Held length in sixteenth steps. Default 2. */
  len?: number;
  vel?: number;
  bright?: number;
  /** Play the whole current chord in this register. */
  chord?: boolean;
}

/**
 * The reaction language: the band itself answers you, pitched, in key and on the grid, in the current style's own
 * roles plus one bell family. Never drums, noise or booms: those belong to the sound effects, so the two never clash.
 * Stingers (style changes, big moments) may use any voice.
 */
export const REACTION_KIT: readonly Voice[] = ['@lead', '@melody', '@stab', '@bass', '@counter', '@arp', 'bell', 'celesta', 'lyre', 'harp', 'glass', 'handbell', 'psaltery'];

export interface CueDef {
  grid: GridUnit;
  /** A stinger, free of the reaction language (style changes, discoveries, your death). */
  stinger?: boolean;
  notes: readonly CueNote[];
  /** Other ways to say the same thing; each playing picks one of `notes` or these. */
  forms?: readonly (readonly CueNote[])[];
  /** How it bends the band already playing (the main way reactions are heard: the music itself answers). */
  sway?: Sway;
  /** Seconds before this cue may sound again. */
  cooldown?: number;
  /** Opens by quoting the world's own theme. */
  theme?: { voice: Voice; or?: InstrumentId; oct: number; count: number; vel: number };
  /** Nudges the mood afterwards. */
  feed?: { signal: SignalName; value: number; secs: number };
  /** Play another cue instead when a mood signal is at least `min`. */
  alt?: { when: SignalName; min: number; cue: string };
}

const run = (voice: Voice, n: number, oct: number, gap: number, vel: number, key = false): CueNote[] =>
  Array.from({ length: n }, (_, k) => ({ voice, deg: k, oct, at: k * gap, len: 2, vel, key }));

const chordOf = (voice: Voice, semis: readonly number[], vel: number): CueNote[] => semis.map((semi) => ({ voice, semi, oct: 54, len: 16, vel }));

export const CUES = {
  // --- Fight reactions: the band itself leans in (spells, traps and breakage have strong sound effects, so the music leaves them be) ---
  strike: {
    grid: 'step', cooldown: 0.12, notes: [],
    sway: { len: 4, gain: { perc: 1.45, bass: 1.25, stab: 1.2 }, tone: 0.2 },
  },
  strikeHeavy: {
    grid: 'step', cooldown: 0.4, notes: [],
    sway: { len: 8, gain: { all: 1.12, perc: 1.5, bass: 1.4, stab: 1.3 }, tone: 0.35, fill: true },
    forms: [[{ voice: '@bass', or: 'bowedBass', deg: 0, oct: 38, len: 4, vel: 0.65 }]],
  },
  kill: {
    grid: 'beat', cooldown: 0.5,
    notes: [{ voice: '@melody', or: 'warHorn', deg: 4, oct: 67, len: 2, vel: 0.45 }, { voice: '@melody', or: 'warHorn', deg: 7, oct: 67, at: 2, len: 6, vel: 0.5 }],
    forms: [[], [{ voice: '@melody', or: 'warHorn', deg: 0, oct: 67, len: 6, vel: 0.45 }]],
    sway: { len: 16, gain: { all: 1.15, melody: 1.3, counter: 1.2 }, tone: 0.45, oct: { melody: 1 }, lean: 3 },
  },
  hurt: {
    grid: 'step', cooldown: 0.35, notes: [],
    sway: { len: 12, gain: { all: 0.55, bass: 1.3, perc: 1.2 }, tone: -0.8, hold: 0.6 },
  },
  block: {
    grid: 'step', cooldown: 0.15, notes: [],
    sway: { len: 4, gain: { perc: 1.35, stab: 1.25 }, tone: 0.15, hold: 0.7 },
  },
  parry: {
    grid: 'step', cooldown: 0.25,
    notes: [],
    forms: [[{ voice: '@melody', or: 'warHorn', deg: 4, oct: 69, len: 4, vel: 0.45 }]],
    sway: { len: 8, gain: { all: 1.1, melody: 1.35, arp: 1.3 }, tone: 0.55, oct: { melody: 1, arp: 1 } },
  },
  charged: { grid: 'step', cooldown: 0.5, notes: [], sway: { len: 8, gain: { arp: 1.4, ostinato: 1.35, pad: 1.2 }, tone: 0.5, oct: { arp: 1 } } },
  fallen: {
    grid: 'now', cooldown: 5, stinger: true,
    notes: [{ voice: 'choir', chord: true, oct: 55, len: 24, vel: 0.4 }, { voice: 'cello', key: true, oct: 36, len: 24, vel: 0.55 }],
    sway: { len: 48, gain: { all: 0.2 }, tone: -1 },
  },
  // --- Moving and doing ------------------------------------------------------------------------
  landHard: { grid: 'step', cooldown: 0.6, notes: [], sway: { len: 4, gain: { bass: 1.45, perc: 1.35 }, tone: -0.25 } },
  glide: { grid: 'eighth', cooldown: 2, notes: [], sway: { len: 16, gain: { pad: 1.3, arp: 1.35, perc: 0.6 }, tone: 0.5, oct: { arp: 1 } } },
  pickup: { grid: 'eighth', cooldown: 0.2, notes: [], sway: { len: 4, gain: { melody: 1.25, arp: 1.35 }, tone: 0.25 } },
  open: { grid: 'eighth', cooldown: 1, notes: [], sway: { len: 8, gain: { arp: 1.4, melody: 1.2 }, tone: 0.3, oct: { arp: 1 } } },
  unlock: {
    grid: 'beat', cooldown: 1, notes: [{ voice: '@melody', or: 'harp', deg: 4, oct: 72, len: 4, vel: 0.35 }],
    forms: [[]],
    sway: { len: 8, gain: { arp: 1.3 }, tone: 0.35, lean: 3 },
  },
  jammed: { grid: 'eighth', cooldown: 0.8, notes: [], sway: { len: 6, gain: { all: 0.8 }, tone: -0.45, hold: 0.5 } },
  draw: { grid: 'eighth', cooldown: 3, notes: [], sway: { len: 8, gain: { all: 1.1, perc: 1.35, bass: 1.35 }, tone: 0.2, fill: true } },
  trade: { grid: 'beat', cooldown: 6, notes: [], sway: { len: 16, gain: { melody: 1.2, arp: 1.3 }, tone: 0.25, lean: 3 } },
  // --- The world -------------------------------------------------------------------------------
  friend: {
    grid: 'bar', cooldown: 5,
    notes: [{ voice: '@melody', or: 'horn', deg: 0, key: true, oct: 64, len: 3, vel: 0.45 }, { voice: '@melody', or: 'horn', deg: 4, key: true, oct: 64, len: 3, vel: 0.45, at: 4 }, { voice: '@melody', or: 'horn', deg: 7, key: true, oct: 64, len: 8, vel: 0.5, at: 8 }],
    sway: { len: 32, gain: { all: 1.12, melody: 1.2 }, tone: 0.3, lean: 3 },
  },
  farewell: {
    grid: 'bar', cooldown: 5,
    notes: [{ voice: '@melody', or: 'horn', deg: 7, key: true, oct: 64, len: 3, vel: 0.4 }, { voice: '@melody', or: 'horn', deg: 4, key: true, oct: 64, len: 3, vel: 0.4, at: 4 }, { voice: '@melody', or: 'horn', deg: 0, key: true, oct: 64, len: 8, vel: 0.4, at: 8 }],
    sway: { len: 32, gain: { all: 0.85 }, tone: -0.3, lean: 5 },
  },
  realm: {
    grid: 'beat', cooldown: 5, stinger: true, notes: [{ voice: '@drone', or: 'drone', key: true, oct: 36, len: 32, vel: 0.55 }, { voice: 'bowl', key: true, oct: 72, len: 16, vel: 0.35 }],
    forms: [[{ voice: 'tubularBell', key: true, oct: 55, len: 24, vel: 0.45 }, { voice: '@drone', or: 'drone', key: true, oct: 36, len: 32, vel: 0.5 }], [{ voice: 'lowChoir', key: true, oct: 43, len: 32, vel: 0.5 }]],
    sway: { len: 32, gain: { all: 0.45 }, tone: -0.6 },
  },
  // A job asks (rising, left hanging) and is answered (the same rise coming home).
  jobTaken: {
    grid: 'beat', cooldown: 4,
    notes: [{ voice: '@lead', or: 'lyre', deg: 0, key: true, oct: 62, len: 3, vel: 0.5 }, { voice: '@lead', or: 'lyre', deg: 2, key: true, oct: 62, at: 3, len: 1, vel: 0.4 }, { voice: '@lead', or: 'lyre', deg: 4, key: true, oct: 62, at: 4, len: 8, vel: 0.5 }],
    sway: { len: 16, gain: { bass: 1.25, perc: 1.15 }, tone: 0.2, fill: true },
  },
  jobDone: {
    grid: 'beat', cooldown: 4,
    notes: [{ voice: '@lead', or: 'lyre', deg: 4, key: true, oct: 66, len: 3, vel: 0.5 }, { voice: '@lead', or: 'lyre', deg: 6, key: true, oct: 66, at: 3, len: 1, vel: 0.45 }, { voice: '@lead', or: 'lyre', deg: 7, key: true, oct: 66, at: 4, len: 12, vel: 0.6 }, { voice: 'harp', chord: true, key: true, oct: 60, at: 4, len: 12, vel: 0.35 }],
    sway: { len: 24, gain: { all: 1.1, melody: 1.2 }, tone: 0.4, lean: 3 },
  },
  raised: {
    grid: 'bar', cooldown: 6, stinger: true,
    notes: [{ voice: 'horn', deg: 0, key: true, oct: 60, len: 2, vel: 0.5 }, { voice: 'horn', deg: 0, key: true, oct: 60, at: 3, len: 1, vel: 0.45 }, { voice: 'horn', deg: 4, key: true, oct: 62, at: 4, len: 4, vel: 0.55 }, { voice: 'horn', deg: 7, key: true, oct: 66, at: 8, len: 12, vel: 0.6 }, { voice: 'strings', chord: true, key: true, oct: 58, at: 8, len: 14, vel: 0.35 }, { voice: 'timpani', at: 8, vel: 0.4 }],
    sway: { len: 28, gain: { all: 0.7 }, tone: 0.35 },
  },
  learned: { grid: 'eighth', cooldown: 6, notes: [{ voice: 'celesta', deg: 1, key: true, oct: 76, len: 2, vel: 0.45 }, { voice: 'celesta', deg: 4, key: true, oct: 76, at: 1, len: 6, vel: 0.5 }], sway: { len: 12, gain: { arp: 1.2 }, tone: 0.35 } },
  ready: { grid: 'eighth', cooldown: 4, notes: [{ voice: 'handbell', deg: 4, key: true, oct: 72, len: 2, vel: 0.4 }, { voice: 'handbell', deg: 7, key: true, oct: 72, at: 2, len: 8, vel: 0.45 }], sway: { len: 12, gain: { melody: 1.15 }, tone: 0.25 } },
  morning: {
    grid: 'now', cooldown: 30,
    notes: [{ voice: 'harp', deg: 0, key: true, oct: 55, len: 8, vel: 0.35 }, { voice: 'harp', deg: 4, key: true, oct: 62, at: 2, len: 8, vel: 0.35 }, { voice: 'psaltery', deg: 7, key: true, oct: 67, at: 5, len: 8, vel: 0.4 }, { voice: 'psaltery', deg: 9, key: true, oct: 67, at: 9, len: 14, vel: 0.45 }],
    sway: { len: 40, gain: { all: 0.6, melody: 1.2 }, tone: 0.4 },
  },
  dread: { grid: 'beat', cooldown: 20, notes: [{ voice: '@bass', key: true, deg: 0, oct: 38, len: 12, vel: 0.6 }, { voice: '@bass', key: true, deg: 1, oct: 38, at: 12, len: 10, vel: 0.5 }], sway: { len: 32, gain: { all: 0.7, bass: 1.4 }, tone: -0.5 } },
  // Somebody with a score to settle: a drum, and a low horn that climbs a step at a time and will not come home.
  rival: {
    grid: 'now', cooldown: 8, stinger: true,
    notes: [{ voice: 'timpani', vel: 0.6 }, { voice: 'timpani', at: 3, vel: 0.4 }, { voice: 'horn', key: true, deg: 0, oct: 50, at: 4, len: 3, vel: 0.55 }, { voice: 'horn', key: true, deg: 1, oct: 50, at: 8, len: 3, vel: 0.5 }, { voice: 'horn', key: true, deg: 5, oct: 50, at: 12, len: 14, vel: 0.6 }, { voice: 'strings', key: true, deg: 0, oct: 38, at: 4, len: 24, vel: 0.45 }],
    forms: [[{ voice: 'timpani', vel: 0.6 }, { voice: 'lowChoir', key: true, deg: 0, oct: 43, at: 2, len: 10, vel: 0.5 }, { voice: 'lowChoir', key: true, deg: 1, oct: 43, at: 12, len: 14, vel: 0.5 }, { voice: 'timpani', at: 12, vel: 0.5 }]],
    sway: { len: 32, gain: { all: 0.45, perc: 0.3 }, tone: -0.4 },
  },
  // Somebody begging: one thin voice falling, nothing under it.
  plea: {
    grid: 'now', cooldown: 8, stinger: true,
    notes: [{ voice: 'fiddle', key: true, deg: 5, oct: 62, len: 6, vel: 0.45 }, { voice: 'fiddle', key: true, deg: 4, oct: 62, at: 6, len: 4, vel: 0.4 }, { voice: 'fiddle', key: true, deg: 2, oct: 62, at: 10, len: 14, vel: 0.42 }],
    sway: { len: 32, gain: { all: 0.35, perc: 0.1 }, tone: -0.3 },
  },
  // Two who walked together: fiddle and cello on one note, then each going its own way until they grate, and only the low one left.
  torn: {
    grid: 'now', cooldown: 8, stinger: true,
    notes: [{ voice: 'fiddle', key: true, deg: 4, oct: 62, len: 6, vel: 0.42 }, { voice: 'cello', key: true, deg: 4, oct: 50, len: 6, vel: 0.45 }, { voice: 'fiddle', key: true, deg: 5, oct: 62, at: 6, len: 6, vel: 0.44 }, { voice: 'cello', key: true, deg: 3, oct: 50, at: 6, len: 6, vel: 0.45 }, { voice: 'fiddle', key: true, deg: 6, oct: 62, at: 12, len: 5, vel: 0.4 }, { voice: 'cello', key: true, deg: 1, oct: 50, at: 12, len: 16, vel: 0.5 }],
    sway: { len: 32, gain: { all: 0.4, perc: 0.15 }, tone: -0.35 },
  },
  // --- Stingers --------------------------------------------------------------------------------
  discover: {
    grid: 'beat', cooldown: 3, stinger: true,
    theme: { voice: 'horn', oct: 66, count: 4, vel: 0.8 },
    feed: { signal: 'wonder', value: 1, secs: 20 },
    sway: { len: 32, gain: { all: 0.55 }, tone: 0.35 },
    notes: [
      ...run('harp', 12, 66, 0.25, 0.4, true),
      { voice: 'choir', chord: true, key: true, oct: 62, at: 8, len: 20, vel: 0.5 },
      { voice: 'horn', key: true, oct: 64, at: 8, len: 16, vel: 0.6 },
      { voice: 'timpani', vel: 0.55, at: 8 },
    ],
    forms: [
      [...run('handbell', 6, 72, 0.5, 0.35, true), { voice: 'tubularBell', key: true, oct: 60, at: 4, len: 24, vel: 0.45 }, { voice: 'choir', chord: true, key: true, oct: 62, at: 4, len: 20, vel: 0.5 }],
      [{ voice: 'choir', chord: true, key: true, oct: 60, len: 24, vel: 0.5 }, { voice: 'choir', key: true, deg: 4, oct: 72, at: 4, len: 8, vel: 0.4 }, { voice: 'choir', key: true, deg: 7, oct: 72, at: 12, len: 16, vel: 0.45 }],
      [...run('cimbalom', 10, 64, 0.25, 0.35, true), { voice: 'lowWhistle', key: true, deg: 4, oct: 72, at: 4, len: 12, vel: 0.5 }, { voice: 'strings', chord: true, key: true, oct: 60, at: 4, len: 16, vel: 0.4 }],
    ],
  },
  rune: { grid: 'eighth', cooldown: 2, sway: { len: 16, gain: { all: 0.7, arp: 1.3 }, tone: 0.45, oct: { arp: 1 } }, forms: [[...run('handbell', 5, 76, 1, 0.5, true), { voice: 'glass', key: true, oct: 64, len: 16, vel: 0.6 }]], notes: [...run('celesta', 7, 79, 1, 0.7, true), { voice: 'glass', key: true, oct: 64, len: 16, vel: 0.7 }, { voice: 'glass', deg: 4, key: true, oct: 64, len: 16, vel: 0.6 }, { voice: 'bell', key: true, oct: 76, at: 7, len: 12, vel: 0.6 }] },
  skill: { grid: 'eighth', cooldown: 2, sway: { len: 12, gain: { all: 0.75, melody: 1.3 }, tone: 0.4, lean: 3 }, notes: [...run('harp', 3, 72, 1, 0.7, true), { voice: 'celesta', deg: 7, key: true, oct: 79, at: 3, len: 8, vel: 0.6 }] },
  // --- Style changes (styles name these as `enter` / `leave`) ----------------------------------
  clash: {
    grid: 'now', stinger: true, notes: [{ voice: 'taiko', vel: 0.9 }, { voice: 'taiko', vel: 0.6, at: 3 }, { voice: 'taiko', vel: 0.8, at: 4 }],
    forms: [
      [{ voice: 'taiko', vel: 0.9 }, { voice: 'taiko', vel: 0.7, at: 2 }, { voice: 'warHorn', key: true, oct: 48, at: 4, len: 12, vel: 0.5 }],
      [{ voice: 'timpani', vel: 0.8 }, { voice: 'timpani', vel: 0.6, at: 1 }, ...chordOf('spiccato', [0, 7, 12], 0.4)],
      [{ voice: 'lowChoir', key: true, oct: 43, len: 16, vel: 0.55 }, { voice: 'taiko', vel: 0.85, at: 4 }],
    ],
  },
  relief: {
    grid: 'now', stinger: true, alt: { when: 'triumph', min: 0.15, cue: 'victory' },
    notes: [...chordOf('strings', [0, 7, 12, 15, 19], 0.6), { voice: 'timpani', vel: 0.8 }],
  },
  victory: {
    grid: 'now', stinger: true,
    notes: [...chordOf('horn', [0, 7, 12, 14, 19], 0.6), { voice: 'timpani', vel: 0.8 }, { voice: 'crash', vel: 0.4 }],
    forms: [[...chordOf('shawm', [0, 7, 12, 16], 0.5), { voice: 'bodhran', vel: 0.9 }, { voice: 'bodhran', vel: 0.6, at: 2 }, { voice: 'bodhran', vel: 0.9, at: 3 }, { voice: 'tubularBell', key: true, oct: 64, at: 4, len: 16, vel: 0.5 }]],
  },
  depths: {
    grid: 'now', stinger: true, notes: [{ voice: 'bell', key: true, oct: 36, len: 24, vel: 0.6 }],
    sway: { len: 24, gain: { all: 0.6 }, tone: -0.5 },
    forms: [
      [{ voice: 'gong', vel: 0.5 }, { voice: 'lowChoir', key: true, oct: 36, len: 32, vel: 0.6 }, { voice: 'wraith', key: true, deg: 4, oct: 64, at: 6, len: 16, vel: 0.35 }],
      [{ voice: 'bowl', key: true, oct: 60, len: 24, vel: 0.45 }, { voice: 'bowl', key: true, deg: 1, oct: 60, at: 3, len: 24, vel: 0.35 }],
      [{ voice: 'throatSong', key: true, oct: 40, len: 32, vel: 0.6 }, { voice: 'tubularBell', key: true, deg: 1, oct: 48, at: 4, len: 24, vel: 0.4 }],
    ],
  },
  sweep: {
    grid: 'now', stinger: true, notes: [{ voice: 'swell', vel: 0.6 }, ...run('harp', 10, 62, 0.4, 0.55, true)],
    forms: [[{ voice: 'swell', vel: 0.5 }, ...run('celesta', 8, 72, 0.5, 0.45, true)], [...chordOf('choir', [0, 7, 16], 0.45), ...run('dulcimer', 6, 67, 0.75, 0.45, true)], [...run('psaltery', 8, 67, 0.5, 0.45, true), { voice: 'handbell', key: true, oct: 79, at: 4, len: 8, vel: 0.35 }]],
  },
  mourn: {
    grid: 'now', stinger: true, notes: [{ voice: 'cello', key: true, oct: 36, len: 20, vel: 0.7 }],
    forms: [[{ voice: 'duduk', key: true, deg: 4, oct: 60, len: 8, vel: 0.5 }, { voice: 'duduk', key: true, deg: 2, oct: 60, at: 8, len: 16, vel: 0.45 }], [{ voice: 'monks', key: true, oct: 48, len: 24, vel: 0.5 }, { voice: 'bell', key: true, oct: 60, at: 4, len: 16, vel: 0.4 }], [{ voice: 'gamba', key: true, deg: 2, oct: 55, len: 8, vel: 0.5 }, { voice: 'gamba', key: true, deg: 1, oct: 55, at: 8, len: 6, vel: 0.45 }, { voice: 'gamba', key: true, oct: 55, at: 14, len: 16, vel: 0.45 }]],
  },
  rise: {
    grid: 'now', stinger: true, notes: [{ voice: 'rise', key: true, oct: 54, len: 8, vel: 0.6 }],
    forms: [[{ voice: 'swell', vel: 0.5 }, { voice: 'timpani', vel: 0.6, at: 6 }], [...run('spiccato', 6, 50, 0.5, 0.5, true), { voice: 'rise', key: true, oct: 54, len: 6, vel: 0.5 }]],
  },
  // --- Arrangement turns (conductor, `TWISTS.turn`): a small fill as the band changes shape mid-section ---
  turn: {
    grid: 'bar', cooldown: 6, stinger: true, notes: [{ voice: 'swell', vel: 0.3 }, { voice: 'bell', key: true, deg: 4, oct: 72, at: 4, len: 12, vel: 0.25 }],
    sway: { len: 8, tone: 0.25 },
    forms: [
      run('harp', 5, 67, 0.5, 0.35),
      [{ voice: '@lead', or: 'flute', deg: 4, oct: 72, len: 6, vel: 0.35 }, { voice: '@lead', or: 'flute', deg: 2, oct: 72, at: 6, len: 10, vel: 0.3 }],
      [{ voice: 'glass', chord: true, oct: 72, len: 16, vel: 0.25 }],
      [{ voice: 'choir', chord: true, oct: 64, len: 12, vel: 0.3 }],
      [{ voice: '@pad', or: 'strings', chord: true, oct: 60, len: 12, vel: 0.3 }],
      [...run('psaltery', 4, 67, 0.5, 0.3), { voice: 'handbell', deg: 4, oct: 76, at: 3, len: 8, vel: 0.25 }],
      [{ voice: '@counter', or: 'oud', deg: 0, oct: 60, len: 2, vel: 0.35 }, { voice: '@counter', or: 'oud', deg: 1, oct: 60, at: 2, len: 2, vel: 0.3 }, { voice: '@counter', or: 'oud', deg: 2, oct: 60, at: 4, len: 6, vel: 0.35 }],
    ],
  },
} satisfies Record<string, CueDef>;

export type CueId = keyof typeof CUES;
export const CUE_TABLE: Readonly<Record<string, CueDef>> = CUES;
