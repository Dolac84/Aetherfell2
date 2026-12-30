// Tales: a real piece of gear with somebody's name on it, what became of them, where it is now and who would know it (sim/tales.ts, content/tales.ts)
import type { Vec2 } from './math';
import type { Bereft } from './families';
import type { GearRoll } from './gear';
import type { ItemId, RealmId } from './defs';

/** One of these is one object in the world: the id of the piece carries its number (`gear:sword:iron:fine#12`). */
export interface Tale {
  id: number;
  /** The piece as it was when it was lost. */
  item: ItemId;
  /** What became of its owner (a row of `tales.ways`). */
  how: string;
  dead: string;
  /** Their home (a place of the land) and its name, and those they left there, by seat. */
  place: number;
  town: string;
  kin: Bereft;
  day: number;
  /** Where it is: not yet come upon with a band, in a place or on the ground; `out` in the world; `home` with its own again (or laid on a grave: `laid`). */
  held: 'band' | 'site' | 'ground' | 'out' | 'home';
  laid?: true;
  band?: number;
  site?: number;
  at?: Vec2;
  realm?: RealmId;
  /** The name of the place or band it went with, for the telling. */
  where?: string;
  /** Who killed them: a name; and the body it was, with `hid` while nobody knows whose hand it was. */
  by?: string;
  body?: number;
  hid?: true;
  /** Their kin have told the party the rest of it. */
  told?: true;
  /** Who has known it on whom, and on which day (`seat:name:day`), newest last. */
  knew?: string[];
}

export interface TaleWay {
  /** What their kin say of it: {dead}, {item}, {where}, {dir}, {dist}, {kin} what they were to each other. */
  tells: string;
  /** What is known of the piece once they have. */
  note: string;
}

export interface TaleRules {
  /** Ticks between looks; metres a traveller comes within before a lost piece is there; metres it is known from; most tales kept. */
  every: number;
  near: number;
  see: number;
  most: number;
  /** Losses a place already has when first seen: one try per `per` houses at `chance`; the kinds of old place gone into and how far, how far off a band may be, what the piece was. */
  found: { chance: number; per: number; sites: readonly string[]; reach: number; bands: number; band: number; roll: GearRoll };
  /** The name on it, for something held and something worn. */
  mark: { held: string; worn: string };
  ribbons: readonly number[];
  ways: Record<string, TaleWay>;
  /** Feelings: given back, sold back, worn in front of them after they said whose it was, worn by whoever killed for it, taken again from them or a grave. */
  warms: { given: number; sold: number; flaunt: number; killer: number; robbed: number };
  /** Share of its worth asked when it is sold back. */
  price: number;
  /** What they say: on knowing it, seeing it again, on its owner's killer, a thief's, on it robbed from them, on a neighbour; and what they say having it back. */
  knew: readonly string[];
  flaunt: readonly string[];
  killer: readonly string[];
  thief: readonly string[];
  robbed: readonly string[];
  folk: readonly string[];
  dear: readonly string[];
  given: readonly string[];
  sold: readonly string[];
  laid: readonly string[];
  ask: { who: string; give: string; sell: string; poor: string };
  /** Journal lines: found, given back, laid on a grave, found out. */
  journal: { found: string; given: string; sold: string; laid: string; out: string };
}
