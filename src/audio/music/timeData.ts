// Musical time as data: how each meter can stretch, shrink, regroup or alternate, and how freely a style bends tempo.
import type { MeterId } from './styleTypes';

/** What a meter can turn into for a bar or a section. */
export interface MeterAlts {
  /** A longer bar at a cadence: the phrase takes a breath before it closes. */
  extend?: MeterId;
  /** A shorter bar at a half cadence: the music presses on before the phrase has quite finished. */
  truncate?: MeterId;
  /** Same length, beats regrouped (3/4 against 6/8, 6/4 against 12/8): the bar before a cadence pulls against the pulse. */
  hemiola?: MeterId;
  /** Partners for a mixed-meter section: bars alternate home and partner (4+3, 3+2, 6/8+9/8). */
  mix?: readonly MeterId[];
  /** The same length grouped another way, for the next section (5 as 3+2 or 2+3). */
  regroup?: readonly MeterId[];
}

export const METER_ALTS: Readonly<Partial<Record<MeterId, MeterAlts>>> = {
  four: { extend: 'sixFour', truncate: 'two', mix: ['three', 'two'] },
  three: { extend: 'four', truncate: 'two', hemiola: 'sixEight', mix: ['two'] },
  sixEight: { extend: 'nine', hemiola: 'three', mix: ['nine'] },
  two: { extend: 'three', mix: ['three'] },
  five: { extend: 'sixFour', truncate: 'four', mix: ['four'], regroup: ['five23'] },
  five23: { extend: 'sixFour', truncate: 'four', mix: ['four'], regroup: ['five'] },
  seven: { extend: 'four', truncate: 'sixEight', mix: ['sixEight'], regroup: ['seven322'] },
  seven322: { extend: 'four', truncate: 'sixEight', mix: ['sixEight'], regroup: ['seven'] },
  nine: { extend: 'twelve', truncate: 'sixEight', hemiola: 'nine2223', mix: ['sixEight'], regroup: ['nine2223'] },
  nine2223: { extend: 'twelve', truncate: 'sixEight', hemiola: 'nine', regroup: ['nine'] },
  eleven: { extend: 'twelve', truncate: 'nine' },
  twelve: { truncate: 'nine', hemiola: 'sixFour', mix: ['nine'], regroup: ['sixFour'] },
  sixFour: { truncate: 'four', hemiola: 'twelve', regroup: ['twelve'] },
};

/** How freely a style bends time. Styles override any of these in their `time` field. */
export interface TimeFlavour {
  /** Chance the next section keeps the meter. */
  keep: number;
  /** Chance a new section regroups the same length instead (5 as 2+3). */
  regroup: number;
  /** Chance a meter change keeps the beat and lets the tempo jump with it (metric modulation). */
  metric: number;
  /** Per closed cadence: the bar is lengthened. */
  extend: number;
  /** Per half cadence mid-section: the bar is shortened. */
  truncate: number;
  /** Per cadence in a meter that has one: the bar before pulls across the beat. */
  hemiola: number;
  /** Per section: bars alternate two meters throughout. */
  mixed: number;
  /** Beats per minute a section may drift from the last. */
  drift: number;
  /** Depth of the push and pull over each phrase (a share of the tempo). */
  rubato: number;
  /** Chance a closing section slows into its last bars, and how far (tempo share at the end). */
  rit: number;
  ritTo: number;
  /** Tempo share a lift section has gathered by its end. */
  accel: number;
}

export const TIME: TimeFlavour = {
  keep: 0.45, regroup: 0.25, metric: 0.3, extend: 0.14, truncate: 0.08, hemiola: 0.35, mixed: 0.08,
  drift: 6, rubato: 0.025, rit: 0.55, ritTo: 0.88, accel: 1.07,
};

/** The adventure bends time: danger presses on and tightens, wonder breathes and lingers. */
export const MOOD_TIME = {
  tension: { truncate: 0.12, mixed: 0.1, rubato: -0.018, rit: -0.4, accel: 0.06, extend: -0.08 },
  wonder: { extend: 0.14, rubato: 0.02, rit: 0.2, ritTo: -0.05, metric: 0.1 },
  /** Where in a style's tempo range each mood pulls (0 = bottom, 1 = top). */
  tensionPull: 0.45,
  wonderPull: -0.25,
} as const;

/** Tempo ratios a metric modulation may jump by when the beat itself stays the same length (triplet pivots). */
export const PIVOTS = [1.5, 2 / 3, 4 / 3, 0.75] as const;
