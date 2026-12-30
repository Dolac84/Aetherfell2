// Families: what a place keeps of who is whose, by seat (sim/kin.ts), and the rules of courting, births and growing up (rules.family)
/** What a place knows of one of its people past what the seed says, by seat (sim/kin.ts). */
export interface Kin {
  given?: string;
  family?: string;
  role?: string;
  /** The seat whose house they live in (left out: their own). */
  home?: number;
  /** Their parents' seats (born here), and the tick they were born. */
  of?: [number, number];
  born?: number;
  /** Their sweetheart's seat and how far it has come (0..1); `wed` once they share a house. */
  fond?: { seat: number; n: number; wed?: true };
  /** The tick old age takes them (a child's is set as it grows up). */
  until?: number;
  /** An elder's trade before they put it down: they can still teach it. */
  was?: string;
  /** A child on the way: the tick it is due. */
  due?: number;
}

/** Who a dead or missing one leaves behind, by seat: what they lost in them. */
export type Bereft = Readonly<Record<number, 'wed' | 'child' | 'parent' | 'sibling'>>;

/** How families live (rules.family): times in game days, chances a day. */
export interface FamilyRules {
  /** Days from birth to grown, and the share of that they keep to a parent all day. */
  grown: number;
  clings: number;
  /** Days a grown person has left, fewest and most, before old age takes them in their sleep. */
  span: [number, number];
  /** What they become for their last `days` of that, their work put down. */
  old: { role: string; days: number };
  /** A child's height against a grown body's, at birth and just before grown. */
  size: [number, number];
  /** Two single people who get on in talk: the chance a spark takes, how fond it leaves them, what each good (or sour) talk adds, and what a day unseen adds. */
  take: number;
  spark: number;
  talk: number;
  sour: number;
  unseen: number;
  /** Fond enough that the town talks of it. */
  court: number;
  /** A fed couple under a roof with room: chance a day of a child (times how full the larder is, squared: few risk it on a thin one), days until it comes, hunger past which they wait. */
  child: number;
  carry: number;
  fed: number;
  /** Square metres of floor each of a household needs. */
  space: number;
  /** Metres within which a companion is gone along with. */
  reach: number;
  /** Families a place starts with: chance two neighbours are wed, most children each, chance two single ones are courting. */
  found: { wed: number; children: number; court: number };
  /** Time nobody saw: hunger a fed day eases, and past `at` the share of health a day without food takes. */
  starve: { ease: number; at: number; harm: number };
}
