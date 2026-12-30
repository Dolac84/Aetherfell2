// What a district of a city is like to live in and deal with (content/districts.ts), beside how it is built (defs/sites.ts)
import type { OutfitEntry } from '../gear';
import type { ItemStack } from '../items';
import type { RoleId, ThingId } from './ids';

/** What lets a traveller onto private ground: a name well or very well thought of, rank in the watch, fine clean clothes, one of theirs beside them, work for someone there, a prisoner on a rope. */
export type WardPass = 'known' | 'trusted' | 'ranked' | 'fine' | 'company' | 'errand' | 'prisoner';

export interface WardLife {
  /** How likely each trade is to settle here (1 for one not named, 0 never while there is room elsewhere). */
  folk?: Readonly<Record<RoleId, number>>;
  /** What they dress in: colours by art slot (a uniform keeps its own), and the share of them with each feature. */
  colors?: Readonly<Record<string, readonly string[]>>;
  features?: Readonly<Record<string, number>>;
  /** What is really on them, in place of their kind's own outfit. */
  wears?: readonly OutfitEntry[];
  /** Goods on a trade's rack here over its own. */
  wares?: Readonly<Record<RoleId, readonly ItemStack[]>>;
  /** The coin on them against anyone's. */
  purse?: number;
  /** How much a bad look (blood, rags, raider red) weighs with them against anyone's. */
  mind?: number;
  /** Laid over what a seller asks and gives (0.1: a tenth more for what they sell and for what you bring). */
  asks?: number;
  /** What a craftsman's work costs here against anywhere (mending, orders, lessons, a bench). */
  work?: number;
  /** How far a good turn goes with them, and how little silver their jobs pay for it. */
  thanks?: number;
  /** The share of them who tell the watch nothing of a small wrong. */
  hush?: number;
  /** The share of them with a hand for other people's purses. */
  thieves?: number;
  /** Nobody is taken by the watch in here, so long as they shed no blood in it. */
  sanctuary?: true;
  /** Private ground: strangers are turned out (always, or after dark), and fined if they will not go. */
  keep?: { when?: 'night'; passes: readonly WardPass[]; fine: number };
  /** What stands by a share of the doors. */
  yard?: readonly { thing: ThingId; share: number }[];
  /** How it feels to stand in, by the score's signals (audio/music/signals.ts). */
  air?: Readonly<Record<string, number>>;
}

export interface DistrictWays extends WardLife {
  name: string;
  wealth: number;
  /** What its signpost says, told once on coming into it. */
  sign: string;
}
