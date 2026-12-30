// How someone with a score comes at their traveller: the ways there are, what makes a person choose each, and the rules of lying in wait

/** What there is to a person that a way may suit (sim/comings.ts reads them off the person, 0..1). */
export type ComingTrait = 'bold' | 'timid' | 'maimed' | 'beaten';

export interface ComingDef {
  /** How readily anyone takes it, and how much more so for each trait. */
  base: number;
  suits: Readonly<Partial<Record<ComingTrait, number>>>;
  /** In their papers. */
  plan: string;
  /** What the folk of a place they wait by see of it, when not the journey's own note (content/places.ts). */
  note?: string;
}

export interface ComingRules {
  ways: Readonly<Record<string, ComingDef>>;
  /** How much chance has to do with the choice. */
  whim: number;
  /** While waiting by a place they know a traveller this near (m) is about, and keep to its edge (in its radii). */
  prowl: number;
  edge: number;
  ambush: {
    /** Metres ahead of the traveller, and aside from their way, that cover is looked for. */
    ahead: readonly [number, number];
    aside: readonly [number, number];
    /** Ticks they lie there at most; metres they spring at, and lose heart at. */
    ticks: number;
    springs: number;
    loses: number;
    /** Looked straight at (within `arc` radians, `sees` metres) for `ticks` ticks, they know they are found out. */
    spotted: { arc: number; sees: number; ticks: number };
    /** Ticks between the sounds of them shifting, and how near (m) one of the traveller's own makes them out. */
    stirs: number;
    warned: number;
    marks: Readonly<Record<'sprung' | 'seen', string>>;
    /** One of the traveller's own, making them out: {dir}. */
    warns: readonly string[];
    seen: string;
    bored: string;
    journal: string;
  };
}

