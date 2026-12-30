// How someone looks to others: the rows of content/looksSeen.ts, and a look as a town remembers it

/** A number for each kind of onlooker: by their role, else their kind (thing id), else their side; none, nothing. */
export type ByWho<T> = Readonly<Record<string, T>>;

/** Something about a look that others act on. The first that is new to them is what they remark on. */
export interface SeenDef {
  /** What shows it: blood on them (0..1 at the worst spot), limbs lost, a side's colours worn, plates worn, nothing on the chest, or the worth of what is worn. */
  by: 'blood' | 'lost' | 'colours' | 'plates' | 'coatless' | 'worth';
  least: number;
  /** Lifts or lowers how kindly they are taken (`regard`: tone, prices, gates, hiring). */
  feel?: ByWho<number>;
  /** Unsettles those near (as a wound does: `rules.senses.alarm`). */
  fear?: ByWho<number>;
  /** Added to what sellers ask, as a share of the worth. */
  asks?: number;
  /** What an onlooker's body does as they notice (a stance of content/posturesDeeds.ts). */
  act?: ByWho<string>;
  /** Better without it: once it is gone they say so. */
  bad?: true;
}

export interface SeenRules {
  rows: Readonly<Record<string, SeenDef>>;
  /** Noticed within `within` m; not seen for `again` s, they are met anew; an onlooker's body holds its reaction `secs`; who likes them minds only `liked` of what is bad. */
  within: number;
  again: number;
  secs: number;
  liked: number;
  /** Blood on whoever strikes (within `reach` m) and is struck: a blow's share, a point of harm's, a kill's; washed off a second by water and by rain or a bucket; dried and worn off by itself. */
  blood: { reach: number; blow: number; harm: number; kill: number; chest: number; water: number; wet: number; fade: number; tint: number };
  /** Wearing a side's colours: how its own take them, how near (m) they may be found out, the chance a second (less by charisma), and how far the cry carries. */
  guise: { feel: number; near: number; chance: number; perLevel: number; cry: number; fine: number };
  /** Share of the clothes a witness saw that must still be worn to be known by them. */
  match: number;
}

/** How a doer looked to those who saw them: what they had on and what they lacked, and in words. */
export interface LookNote {
  marks: string[];
  words: string;
}
