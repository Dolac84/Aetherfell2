// Quest rows (jobs folk put to travellers) and guilds (sides a traveller can join and rise in), as data
import type { RoleId, SiteId } from './ids';

/**
 * What must happen in the shared world for a quest to be done; sim/quests.ts checks each the same way for every row:
 * - cull: `count` of a creature kind die by a traveller's hand;
 * - fetch: `count` of an item (or a kind of item, such as food) handed over, into the place's store;
 * - find: a traveller reaches a spot (where a lost one was last);
 * - escort: a caravan comes safe to its next stop with a traveller by.
 */
export type QuestGoal = 'cull' | 'fetch' | 'find' | 'escort';

/**
 * A job a place's folk put to travellers. With `on`, the place puts it after one of those town-record events befell it
 * (its foe, its lost one, its caravan); without, a giver offers it now and then while the world shows the need: the
 * creature really about (`near`), the store really short.
 * Words take {place} {by} {count} {plural} {reward} {what} {where}.
 */
export interface QuestDef {
  goal: QuestGoal;
  /** Jobs whose folk put it, first free one first. */
  givers: readonly RoleId[];
  on?: readonly string[];
  /** cull: creature kind (else the event's foe); fetch: item or kind of item. */
  target?: string;
  count?: number;
  /** cull from an event: at most this many of how many came. */
  most?: number;
  /** A cull counts only kills this far (m) past the place's edge; a standing one is put only while one is about there. */
  near?: number;
  /** Explore: how the journal names the place. */
  what?: string;
  /** What is asked for comes from this far country: asked anywhere else that is not too far from it ({where}: which way). */
  from?: string;
  /** Only put at these kinds of place. */
  sites?: readonly SiteId[];
  /** How often it is picked beside the giver's other standing jobs (default 1). */
  weight?: number;
  /** Only for members of this guild of at least this rank (sim/guilds.ts). */
  guild?: string;
  rank?: number;
  /** Silver, out of the place's purse (less if it holds less), plus `each` a head (per 100 health) or a portion. */
  reward: number;
  each?: number;
  title: string;
  offer: string;
  ask: string;
  turnIn: string;
  thanks: string;
  /** From an event that took one of theirs: the dead one's own kin ask first, in these words ({dead}, {kin}: what they were to them), and like you `regard` better for it. */
  kin?: { offer: string; ask: string; thanks: string; regard: number };
  /** What the journal says when it is done out there (find, escort). */
  found?: string;
}

/**
 * A body of folk a traveller can join: its members are the folk of `roles`; they take you in once you stand well
 * enough in their place. Jobs done for its members raise your rank, deeds against it (`against`: town-record rows
 * judged on you) lower it, and leaving it (falling below rank 0) is being thrown out. Rank is liked: its members
 * meet you warmer (`regard` per rank: prices, hiring, tone), the law forgives `pardon` of a fine per rank.
 */
export interface GuildDef {
  name: string;
  /** The sash its people wear, folk and travellers alike. */
  sash: string;
  roles: readonly RoleId[];
  /** Standing in the asking place (-1..1) a traveller needs to be taken in, and the silver it costs. */
  join: { standing: number; fee: number };
  /** Rank titles and the points each needs (first at 0). */
  ranks: readonly { title: string; at: number; /** What it is worth, said on reaching it. */ gives?: string }[];
  /** Points a job done for a member gives, per 10 silver it paid. */
  per: number;
  against: Readonly<Record<string, number>>;
  regard: number;
  pardon?: number;
  /** Share off what fellow members ask a traveller for each paid work, by the traveller's rank (1: for nothing); goods used are still paid for. */
  perks?: Partial<Record<'mend' | 'teach' | 'make' | 'rent' | 'tend', readonly number[]>>;
  /** Words: the ask to join, their yes, their no (too little standing / too little silver), greeting by rank ({rank} {name}), thrown out. */
  words: { ask: string; yes: string; low: string; poor: string; greet: string; out: string };
}
