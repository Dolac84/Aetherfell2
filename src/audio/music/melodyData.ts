// Melody as data: contour shapes a motif follows, the forms a four-bar phrase takes, how dissonance is placed and resolved, and how themes come back.

/** Heights (0 = the motif's floor, 1 = its peak) at even points across a two-bar motif; notes are steered between them. */
export const CONTOURS = {
  arch: [0, 0.35, 0.7, 1, 0.6, 0.2],
  valley: [0.8, 0.45, 0.1, 0, 0.35, 0.7],
  rise: [0, 0.2, 0.4, 0.6, 0.8, 1],
  fall: [1, 0.85, 0.6, 0.45, 0.25, 0],
  wave: [0.3, 0.8, 0.4, 0.9, 0.5, 0.2],
  plateau: [0.2, 0.7, 0.75, 0.7, 0.75, 0.1],
  /** A leap up early, then a long stepwise descent filling the gap. */
  leap: [0, 1, 0.85, 0.6, 0.4, 0.2],
} as const satisfies Record<string, readonly number[]>;
export type ContourId = keyof typeof CONTOURS;

/**
 * How the four bars of a melodic phrase are built from the two-bar motif (halves A and B):
 * period = A B | A cadence (question, then the same opening answered); sentence = A, A sequenced with the harmony,
 * A's head fragmented and rising, cadence; answer = A B | both shifted, cadence; rounded = A B | B upside down, cadence.
 */
export const FORMS = { period: 4, sentence: 3, answer: 3, rounded: 2 } as const;
export type MelodyForm = keyof typeof FORMS;

export const MELODY = {
  contour: { arch: 4, valley: 2, rise: 2, fall: 3, wave: 2, plateau: 1, leap: 3 } as Record<ContourId, number>,
  /** How closely notes follow the contour (1 = exactly, 0 = a free walk). */
  pull: 0.65,
  /** After a leap of a fourth or more, the next note steps back the other way (gap fill). */
  gapFill: 0.8,
  /** A strong-beat note off the chord leans on the chord tone a step away before it resolves (appoggiatura). */
  appoggiatura: 0.3,
  /** Share of appoggiaturas that rise into their note instead of falling. */
  rising: 0.3,
  /** The note before a cadence is held over it and falls a step into place (suspension). */
  suspension: 0.5,
  /** Otherwise the cadence note itself may be reached through an appoggiatura. */
  cadenceLean: 0.3,
  /** Where a cadence settles: closed on the tonic, open on the second or fifth of the scale. */
  open: [1, 4, 4, 6] as readonly number[],
  /** A remembered theme of this style comes back as a section's motif, by section kind. */
  recall: { intro: 0.15, main: 0.25, lift: 0.55, break: 0.2, rest: 0.1 } as Record<string, number>,
  /** Themes a style remembers. */
  songbook: 4,
};

/** The adventure shapes the line: danger falls and leaps, wonder rises and arches. */
export const MOOD_MELODY = {
  tension: { fall: 4, valley: 2, leap: 2 } as Partial<Record<ContourId, number>>,
  wonder: { rise: 4, arch: 3, leap: 3 } as Partial<Record<ContourId, number>>,
};

/** Counter descant against the melody: move the other way, avoid parallel fifths and octaves, stay close. */
export const COUNTERPOINT = { contrary: 3, parallel: -12, leap: -0.4, cross: -3, voiceTones: [1, 2, 0] as readonly number[] };
