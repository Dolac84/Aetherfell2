// Rhythm as data: cycles that pull against the bar, what figures are made of, and how fills and runs go.
export const WEAVES = {
  /** Chance per part when the vibe has no say. */
  chance: 0.18,
  /** Notes in a moving part's figure, and steps in a drum's cycle, that never line up with the bar until they are made to. */
  notes: [3, 5, 6, 7] as readonly number[],
  cycles: [6, 10, 12, 14, 7] as readonly number[],
  /** Even notes across a stretch of steps: triplets against pairs, five against four, four against three. */
  tuplets: [[3, 4], [3, 8], [5, 8], [4, 6], [2, 6]] as readonly (readonly [number, number])[],
  /** Chance a woven arp takes a tuplet instead of an odd figure. */
  tuplet: 0.4,
  /** Drums that may run free at once. */
  drums: 1,
  /** Chance the drums fall to half speed. */
  half: 0.06,
  /** Times that much in a fight, which should not lose its drive. */
  fight: 0.4,
};

export const RIFFS = {
  /** What an ostinato is made of: degrees above the chord's root, 7 the octave, -1 a gap. */
  notes: [{ deg: 0, w: 3 }, { deg: 4, w: 1.7 }, { deg: 7, w: 1.5 }, { deg: 2, w: 1 }, { deg: 1, w: 0.25 }, { deg: 6, w: 0.3 }, { deg: -1, w: 0.6 }] as readonly { deg: number; w: number }[],
  leaps: [1, 1, 1, 2, 2, 3] as readonly number[],
  /** Chance an arp takes a fresh figure over the shape its place is written with. */
  arp: 0.45,
};

export const FILLS = {
  /** Chance of a fill into a new section, at the end of a phrase, anywhere else. */
  last: 0.8,
  phrase: 0.35,
  stray: 0.04,
  spans: [{ beats: 1, w: 3, last: 1 }, { beats: 2, w: 1.2, last: 2 }, { beats: 8, w: 0.1, last: 0.7 }] as readonly { beats: number; w: number; last: number }[],
  /** Which sixteenths it strikes: every one, pairs, dotted, gallop, broken. */
  gaits: [{ on: [1], w: 1.2 }, { on: [1, 0], w: 1.5 }, { on: [1, 0, 0], w: 1 }, { on: [1, 1, 0], w: 0.8 }, { on: [1, 0, 1, 1], w: 1.4 }, { on: [1, 1, 0, 1, 0], w: 0.6 }] as readonly { on: readonly number[]; w: number }[],
  /** Chance a phrase ends with a moving part running into the next chord, and for how many steps. */
  run: 0.3,
  runs: [3, 4, 6, 7] as readonly number[],
};
