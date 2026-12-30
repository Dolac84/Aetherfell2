// Harmony as data: how chords move in each family of modes, the cadences that close or open a phrase, borrowed and applied colour, how mood bends it.
import type { ChordColor, ModeId } from './theory';

export type Family = 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian' | 'mixolydian';

export const FAMILY: Readonly<Record<ModeId, Family>> = {
  ionian: 'major', lydian: 'lydian', mixolydian: 'mixolydian', aeolian: 'minor', harmonicMinor: 'minor', melodicMinor: 'minor',
  dorian: 'dorian', phrygian: 'phrygian', phrygianDominant: 'phrygian', locrian: 'phrygian',
};

/** A chord in a formula: degree (0 = tonic), maybe borrowed from a mode on the same tonic, an inversion, a colour. */
export interface ChordTok {
  d: number;
  b?: ModeId;
  inv?: number;
  c?: ChordColor;
  /** Applied: the chord borrows the key of this degree (III major in a major key is {d: 2, of: 5}). */
  of?: number;
}

type Moves = readonly (readonly (readonly [number, number])[])[];

/**
 * Where each degree likes to go next, [degree, weight], indexed by degree. Major and minor pull tonic, predominant,
 * dominant, home; the modes lean on their own colour chords (dorian's major IV, phrygian's flat II, mixolydian's flat VII).
 */
export const MOVES: Readonly<Record<Family, Moves>> = {
  major: [[[3, 3], [4, 2], [5, 2.5], [1, 1.5], [2, 0.6]], [[4, 4], [3, 1], [6, 0.6], [2, 0.5]], [[5, 3], [3, 2], [1, 0.8]], [[4, 3.5], [0, 2], [1, 1.5], [5, 0.5], [6, 0.4]], [[0, 5], [5, 2], [3, 0.6], [2, 0.3]], [[3, 3], [1, 3], [4, 1.5], [2, 1]], [[0, 4], [2, 1]]],
  minor: [[[5, 3], [3, 3], [6, 2], [4, 1.5], [2, 1], [1, 0.5]], [[4, 4], [0, 0.5], [5, 0.5]], [[5, 2.5], [3, 2], [6, 1]], [[4, 3], [0, 2], [6, 1.5], [5, 1]], [[0, 4], [5, 1.5], [3, 0.5]], [[6, 3], [3, 2], [4, 2], [1, 1.5], [0, 1]], [[0, 3], [2, 3], [5, 1]]],
  dorian: [[[3, 4], [6, 2], [1, 2], [4, 1], [2, 1]], [[0, 2], [3, 1.5], [6, 1]], [[3, 2], [6, 1], [1, 1]], [[0, 4], [6, 1], [1, 1], [4, 0.6]], [[0, 2], [3, 1]], [[6, 2], [3, 1]], [[0, 3], [3, 2], [2, 0.6]]],
  phrygian: [[[1, 4], [6, 2], [3, 2], [5, 1.5]], [[0, 5], [6, 1], [2, 0.5]], [[1, 2], [3, 1]], [[1, 2], [0, 2], [6, 1]], [[5, 1], [0, 1]], [[6, 2], [1, 2], [4, 0.5]], [[0, 2], [1, 2], [5, 1]]],
  lydian: [[[1, 4], [5, 1.5], [4, 1.5], [6, 0.5], [2, 1]], [[0, 4], [4, 1], [2, 1]], [[1, 2], [5, 1.5]], [[4, 1], [0, 1]], [[0, 3], [1, 2], [5, 1]], [[1, 2], [0, 2], [4, 1]], [[0, 2], [1, 1]]],
  mixolydian: [[[6, 4], [3, 3], [4, 1], [1, 1], [5, 0.6]], [[3, 2], [6, 1], [0, 1]], [[3, 2], [6, 1]], [[0, 4], [6, 1.5], [4, 0.6]], [[0, 2], [6, 1], [3, 1]], [[6, 2], [3, 1.5], [1, 1]], [[3, 3], [0, 3], [4, 0.6]]],
};

export type CadenceKind = 'closed' | 'open' | 'deceptive';

/** Phrase endings. Closed comes home, open stops on a question (usually the dominant), deceptive turns aside at the door. */
export interface Cadence {
  kind: CadenceKind;
  chords: readonly ChordTok[];
  w: number;
}

const V7: ChordTok = { d: 4, c: 'seventh' };
const VH: ChordTok = { d: 4, b: 'harmonicMinor' };

export const CADENCES: Readonly<Record<Family, readonly Cadence[]>> = {
  major: [
    { kind: 'closed', chords: [{ d: 1, c: 'seventh' }, V7, { d: 0 }], w: 3 },
    { kind: 'closed', chords: [{ d: 3 }, { d: 4 }, { d: 0 }], w: 3 },
    { kind: 'closed', chords: [{ d: 3 }, { d: 0 }], w: 1.5 },
    { kind: 'closed', chords: [{ d: 3, b: 'aeolian' }, { d: 0 }], w: 0.8 },
    { kind: 'closed', chords: [{ d: 5, b: 'aeolian' }, { d: 6, b: 'aeolian' }, { d: 0 }], w: 0.8 },
    { kind: 'open', chords: [{ d: 1 }, { d: 4 }], w: 2 },
    { kind: 'open', chords: [{ d: 3 }, { d: 4, c: 'sus4' }], w: 1.5 },
    { kind: 'open', chords: [{ d: 0 }, { d: 3 }], w: 0.6 },
    { kind: 'deceptive', chords: [{ d: 3 }, V7, { d: 5 }], w: 1 },
    { kind: 'deceptive', chords: [{ d: 4 }, { d: 5, b: 'aeolian' }], w: 0.6 },
  ],
  minor: [
    { kind: 'closed', chords: [{ d: 3 }, VH, { d: 0 }], w: 3 },
    { kind: 'closed', chords: [{ d: 1, b: 'phrygian', inv: 1 }, VH, { d: 0 }], w: 0.8 },
    { kind: 'closed', chords: [{ d: 5 }, { d: 6 }, { d: 0 }], w: 3 },
    { kind: 'closed', chords: [{ d: 3 }, { d: 0 }], w: 1.5 },
    { kind: 'closed', chords: [{ d: 6 }, { d: 0 }], w: 1.5 },
    { kind: 'open', chords: [{ d: 3, inv: 1 }, VH], w: 2 },
    { kind: 'open', chords: [{ d: 5 }, VH], w: 1.5 },
    { kind: 'open', chords: [{ d: 0 }, { d: 6 }], w: 0.8 },
    { kind: 'deceptive', chords: [VH, { d: 5 }], w: 1.2 },
  ],
  dorian: [
    { kind: 'closed', chords: [{ d: 3 }, { d: 0 }], w: 3 },
    { kind: 'closed', chords: [{ d: 6 }, { d: 0 }], w: 2 },
    { kind: 'closed', chords: [{ d: 1 }, { d: 3 }, { d: 0 }], w: 1.5 },
    { kind: 'closed', chords: [{ d: 3 }, VH, { d: 0 }], w: 0.6 },
    { kind: 'open', chords: [{ d: 0 }, { d: 3 }], w: 2 },
    { kind: 'open', chords: [{ d: 2 }, { d: 6 }], w: 1 },
    { kind: 'deceptive', chords: [{ d: 3 }, { d: 6 }, { d: 2 }], w: 1 },
  ],
  phrygian: [
    { kind: 'closed', chords: [{ d: 1 }, { d: 0 }], w: 4 },
    { kind: 'closed', chords: [{ d: 6 }, { d: 1 }, { d: 0 }], w: 2 },
    { kind: 'closed', chords: [{ d: 3 }, { d: 1 }, { d: 0, b: 'phrygianDominant' }], w: 1 },
    { kind: 'open', chords: [{ d: 6 }, { d: 1 }], w: 2 },
    { kind: 'open', chords: [{ d: 3 }, { d: 5 }], w: 1 },
    { kind: 'deceptive', chords: [{ d: 1 }, { d: 5 }], w: 1 },
  ],
  lydian: [
    { kind: 'closed', chords: [{ d: 1 }, { d: 0 }], w: 3 },
    { kind: 'closed', chords: [{ d: 4 }, { d: 1 }, { d: 0 }], w: 1.5 },
    { kind: 'closed', chords: [{ d: 6, b: 'mixolydian' }, { d: 0 }], w: 0.8 },
    { kind: 'open', chords: [{ d: 0 }, { d: 1 }], w: 2 },
    { kind: 'open', chords: [{ d: 5 }, { d: 4 }], w: 1 },
    { kind: 'deceptive', chords: [{ d: 1 }, { d: 5 }], w: 1 },
  ],
  mixolydian: [
    { kind: 'closed', chords: [{ d: 6 }, { d: 3 }, { d: 0 }], w: 3 },
    { kind: 'closed', chords: [{ d: 6 }, { d: 0 }], w: 3 },
    { kind: 'closed', chords: [{ d: 3 }, { d: 0 }], w: 1.5 },
    { kind: 'open', chords: [{ d: 0 }, { d: 6 }], w: 2 },
    { kind: 'open', chords: [{ d: 3 }, { d: 4, b: 'ionian' }], w: 1 },
    { kind: 'deceptive', chords: [{ d: 4, b: 'ionian' }, { d: 5 }], w: 0.8 },
  ],
};

/** Colour borrowed from the parallel modes: [degree, mode, weight, how much tension (dark) or wonder (bright) favours it]. */
export interface Borrow {
  d: number;
  from: ModeId;
  w: number;
  dark: number;
  bright: number;
}

const B = (d: number, from: ModeId, w: number, dark: number, bright: number): Borrow => ({ d, from, w, dark, bright });

export const BORROWS: Readonly<Record<Family, readonly Borrow[]>> = {
  major: [B(3, 'aeolian', 2, 0.6, 0), B(5, 'aeolian', 2, 0.2, 0.8), B(6, 'aeolian', 2, 0, 0.7), B(2, 'aeolian', 1, 0.2, 0.6), B(1, 'phrygian', 0.6, 1, 0)],
  minor: [B(4, 'harmonicMinor', 3, 0.6, 0), B(3, 'dorian', 1.5, 0, 0.5), B(6, 'harmonicMinor', 0.8, 0.8, 0), B(1, 'phrygian', 1, 1, 0)],
  dorian: [B(4, 'harmonicMinor', 1, 0.5, 0), B(5, 'aeolian', 1, 0.6, 0), B(1, 'phrygian', 0.6, 1, 0)],
  phrygian: [B(0, 'phrygianDominant', 1.5, 0.5, 0.3), B(3, 'dorian', 0.8, 0, 0.4)],
  lydian: [B(3, 'ionian', 1, 0, 0.3), B(5, 'aeolian', 1, 0, 0.8), B(6, 'mixolydian', 0.8, 0, 0.5)],
  mixolydian: [B(3, 'aeolian', 1, 0.5, 0), B(5, 'aeolian', 1.5, 0, 0.7), B(4, 'ionian', 1, 0, 0)],
};

/** Chromatic mediants: a chord a third away that shares a note with the tonic, the sound of wonder and of looking far. */
export const MEDIANTS: Readonly<Record<Family, readonly ChordTok[]>> = {
  major: [{ d: 5, b: 'aeolian' }, { d: 2, b: 'aeolian' }, { d: 2, of: 5 }, { d: 5, of: 1 }],
  minor: [{ d: 0, b: 'ionian' }, { d: 3, b: 'dorian' }, { d: 1, of: 4 }],
  dorian: [{ d: 5, b: 'aeolian' }, { d: 0, b: 'ionian' }],
  phrygian: [{ d: 0, b: 'phrygianDominant' }, { d: 3, b: 'dorian' }],
  lydian: [{ d: 5, b: 'aeolian' }, { d: 2, b: 'aeolian' }],
  mixolydian: [{ d: 5, b: 'aeolian' }, { d: 2, b: 'aeolian' }],
};

/** How eagerly a style reaches for each device (chances, scaled by mood below). Styles may override any of them. */
export interface HarmonyFlavour {
  /** A section keeps the style's own written progression for its phrase bodies (identity) instead of walking `MOVES`. */
  written: number;
  /** A chord is approached by its own dominant (V/x or vii°/x). */
  applied: number;
  /** A chord is swapped for its borrowed twin (`BORROWS`). */
  borrow: number;
  /** A phrase visits a chromatic mediant (`MEDIANTS`). */
  mediant: number;
  /** Chords may change halfway through a bar near a cadence. */
  split: number;
  /** The bass holds the tonic (or the dominant before an ending) while chords move above it. */
  pedal: number;
  /** A cadence's last chord leans on a suspended fourth before it resolves. */
  sus: number;
  /** A chord stands on its third so the bass moves by step. */
  inversion: number;
  /** Phrases end open (half cadence) on the first of a pair: question and answer. */
  open: number;
  /** The next chord is the one a step up or down, the whole harmony sliding in parallel. */
  plane: number;
}

export const FLAVOUR: HarmonyFlavour = { written: 0.4, applied: 0.14, borrow: 0.12, mediant: 0.04, split: 0.35, pedal: 0.15, sus: 0.3, inversion: 0.35, open: 0.6, plane: 0.03 };

/** How the mood leans on harmony: danger pulls dominants, dark borrowings and pedals; wonder pulls mediants and bright colour. */
export const MOOD_BEND = {
  tension: { applied: 0.2, borrow: 0.12, pedal: 0.3, mediant: 0, sus: 0.1 },
  wonder: { applied: 0, borrow: 0.15, pedal: 0, mediant: 0.3, sus: 0.15 },
  /** Chance an applied chord is the darker leading-tone seventh instead of a dominant, rising with tension. */
  diminished: 0.15,
  /** Chance a minor family ends a section on a major tonic (Picardy third), rising with wonder. */
  picardy: 0.12,
};

/** Key moves between sections of one style: semitones, weight, and extra weight from tension or wonder. */
export const KEY_MOVES: readonly { by: number; w: number; tension?: number; wonder?: number }[] = [
  { by: 0, w: 5 }, { by: 7, w: 1.5 }, { by: 5, w: 1.5 }, { by: 2, w: 0.6 }, { by: -2, w: 0.6 },
  { by: 3, w: 0.3, wonder: 2 }, { by: -3, w: 0.3, wonder: 1 }, { by: 4, w: 0.2, wonder: 2 }, { by: -4, w: 0.2, wonder: 1.5 },
  { by: 1, w: 0.1, tension: 1.5 }, { by: 6, w: 0.05, tension: 0.6 },
];

/** A lift raises the key: up a step, a fourth, a fifth, or (tense) a semitone, or (wondrous) a major third. */
export const LIFT_MOVES: readonly { by: number; w: number; tension?: number; wonder?: number }[] = [
  { by: 2, w: 2 }, { by: 5, w: 1.5 }, { by: 7, w: 1.5 }, { by: 1, w: 0.3, tension: 2 }, { by: 4, w: 0.3, wonder: 2 }, { by: 3, w: 0.3, wonder: 1 },
];
