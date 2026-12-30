// The year's shapes: how long it is, how far its warmth, light and rain swing, its seasons by name, and how growing things turn with it

/** A name for a stretch of the year, from phase `from` (0..1) until the next one's. */
export interface SeasonDef {
  readonly id: string;
  readonly name: string;
  readonly from: number;
}

export interface YearDef {
  /** Days in a year. */
  readonly days: number;
  /** Phase (0 = the first day of spring .. 1) at which day 1 begins. */
  readonly start: number;
  /** How much warmer the air is at the height of summer and colder in the depth of winter (share of the 0..1 warmth scale), and how far (phase) the warmth lags behind the light. */
  readonly warm: { readonly up: number; readonly down: number; readonly lag: number };
  /** How far the sun's path rises in summer and sinks in winter (share of its height): long days, long nights, long winter shadows. */
  readonly light: number;
  /** Share by which living growth burns more readily at the height of summer, and less in deep winter. */
  dry: number;
  /** Added to how wet the air is (content/sky.ts mass): the two wet times are spring and autumn, `summer` dries it. */
  readonly wet: { readonly swing: number; readonly summer: number };
  /**
   * Snow that lies for the season: over land whose air is colder than `from` (whole at `full`), its edge ragged by `ragged`
   * over patches `patch` m wide. It is a rule of the place and the day, never stored: only what has been cleared of it is (matter state `bared`).
   */
  readonly lie: { readonly from: number; readonly full: number; readonly ragged: number; readonly patch: number };
  /**
   * Water freezes for the season where the air is colder than `from` at the bank, `out` colder still `reach` m out, and `flow` colder where it runs
   * at full pace, ragged by `ragged` over patches `patch` m wide; it is thickest `hard` below that. A rule of the place and the day, as `lie`.
   */
  readonly ice: { readonly from: number; readonly out: number; readonly reach: number; readonly flow: number; readonly ragged: number; readonly patch: number; readonly hard: number };
  /** Meltwater: round phase `at` (and `width` either side) running water runs up to `more` faster. */
  readonly flood: { readonly at: number; readonly width: number; readonly more: number };
  /** Cold land turns earlier in autumn and later in spring: phase per unit of warmth away from `mid`. */
  readonly early: { readonly mid: number; readonly by: number };
  readonly seasons: readonly SeasonDef[];
}

/** One moment in how a growing thing turns: at phase `at` its colour is multiplied by `tint` and it keeps this share of itself (leaves, blooms). */
export interface TurnKey {
  readonly at: number;
  readonly tint: readonly [number, number, number];
  readonly keep?: number;
}

/** What the year's functions need of the clock. */
export interface YearClock {
  readonly day: number;
  readonly time: number;
}
