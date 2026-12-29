// Town records: what each lived-in place of the land remembers (coin, safety, the party's name there, what happened lately, its store)
import type { Vec2 } from './math';
import type { ItemId, RealmId } from './defs/ids';
import type { ItemStack } from './items';
import type { NpcData } from './npc';
import type { Bereft, Kin } from './families';
import type { Tale } from './tales';
import type { LookNote } from './looks';

/** Something that happened at or to a place, as its folk remember it (`by`: who did it or whom it befell). */
export interface PlaceEvent {
  what: string;
  day: number;
  by?: string;
  /** One of theirs dead or missing: their name, and the kin they leave (who ask about it themselves). */
  dead?: string;
  kin?: Bereft;
  /** Raids: who came and how many. Lost: where they were last, and in which realm. */
  foe?: string;
  n?: number;
  at?: Vec2;
  realm?: RealmId;
  /** A quest was made of it (content/quests.ts). */
  asked?: true;
  /** The band (id) it was. */
  band?: number;
  /** The deed heard of (news: the one it was done to), so a place hears of it once. */
  of?: number;
  /** Someone with a score (types/scores.ts): who it was, how they looked, which traveller it was about, and their camp. */
  who?: number;
  look?: string;
  whom?: string;
  got?: string;
  fear?: string;
}

/**
 * A place's record, kept by the host for places of the land realm only (state.ledger) and never sent to friends:
 * events change it (sim/places), and prices, talk, newcomers and quests read it.
 */
export interface PlaceBook {
  /** The days are too cold to be about in. */
  bitter?: true;
  /** 0 (afraid) .. 1 (at ease): raids and deaths lower it, quiet days bring it back. */
  safety: number;
  /** -1 .. 1 by traveller name: what this place thinks of each (their own deeds, and a share of their companions'). */
  standing: Record<string, number>;
  /** Seats emptied by deaths, waiting for newcomers. */
  empty: number[];
  /** Day its folk about last came home with the rest of their day's work. */
  worked?: number;
  /** Its people's families, by seat; how many have been born here; and the houses left when their holder moved in with another. */
  kin?: Record<number, Kin>;
  births?: number;
  houses?: Record<number, Pick<NpcData, 'home' | 'door'>>;
  /** Tick its families were last looked at. */
  kinAt?: number;
  /** What happened lately, newest last (`rules.places.log` at most). */
  log: PlaceEvent[];
  /** Tick of the last upkeep. */
  kept: number;
  /** The quests its folk have open for travellers (content/quests.ts) and the tick each was put. */
  quests?: { id: number; at: number }[];
  /** The day each of its folk (by name) last put a job of their own. */
  asked?: Record<string, number>;
  /** Silver owed to its watch, by traveller name, for what they were seen to do here (content/places.ts `wanted`). */
  wanted?: Record<string, number>;
  /** How each of them looked to whoever saw it, by name: what its watch goes by. */
  looks?: Record<string, LookNote>;
  /** Travellers (by name) already pointed out to its watch for what they owe now: telling again earns nothing. */
  pointed?: string[];
  /** Carried off by raiders and not brought back yet, by kind. */
  missing?: Record<string, number>;
  /** What fire and blows took of its buildings, to mend from its store (sim/places/aftermath.ts): [x, y, z, shape, tile] for each spot, flat. */
  burnt?: number[];
  /** Spots of `burnt` somebody has set out to do: [x, y, z, shape, tile, who] for each, flat. One not done when its doer lets it go is `burnt` again. */
  inHand?: number[];
  /** Tick the next burnt spot may be mended. */
  mendAt?: number;
  /** Its dead still to bury, where they fell; `by` is whoever went to see to them. */
  dead?: { name: string; x: number; y: number; z: number; /** For the stone: their trade, the day, how they went and by whose hand; and what goes in the ground with them. */ role?: string; day?: number; how?: string; killer?: string; goods?: ItemStack[]; /** Which of the place's graves is meant for them. */ plot?: number; by?: number }[];
  /** Its graves and whose they are (sim/graves.ts). */
  plots?: Grave[];
  /** Graves laid by the place so far (the next one goes in the row after them). */
  graves?: number;
  /** Tick each traveller was last seen here by its folk, by name (what they can tell whoever asks). */
  seen?: Record<string, number>;
  /** What its folk were asked to say of a traveller: nothing (until tick `until`), or that they went to `place`. */
  cover?: Record<string, { until: number; place?: number }>;
  /** Adventurers went through it before anyone raised it: the share of its finds that are gone. */
  picked?: number;
  /** Adventurers who died there and nobody has come upon yet: their names, what they were (thing id) and what they had on them. */
  fallen?: { who: string[]; body: string; goods: ItemStack[]; tick: number }[];
  /** Notes for a place below while the party is out of its realm (the land's wait on the ledger). */
  waiting?: PlaceNote[];
}

/** A grave and what is cut on it: `how` picks the words (`talk.graves.how`), `by` whose hand it was; `laid`: the day flowers were last put on it. */
export interface Grave {
  x: number;
  y: number;
  /** A traveller's: the world it stands in. */
  realm?: string;
  name: string;
  role?: string;
  day: number;
  how: string;
  by?: string;
  laid?: number;
  goods?: ItemStack[];
}

/** Every place's record, by location id. */
export interface Ledger {
  books: Record<number, PlaceBook>;
  /** Notes for places of the land while the party is out of it (sim/homes.ts). */
  waiting?: PlaceNote[];
  /** Pieces of gear with somebody's name on them (sim/tales.ts), and the next one's number. Friends are sent those that are out in the world. */
  tales?: Tale[];
  taleNext?: number;
}

/** A note to a place's record: sim systems queue these (state.queues.places) and the place system applies them. */
export interface PlaceNote {
  place: number;
  /** A row of content/places.ts. */
  what: string;
  by?: string;
  /** What it does to `by`'s standing, times this. */
  much?: number;
  /** A death: the seat it emptied. */
  seat?: number;
  /** Whose it was, and the kin they leave (left out: worked out from the seat). */
  dead?: string;
  kin?: Bereft;
  /** The band (id) it came from: a raid by one of them eases its needs and sends it home. */
  band?: number;
  /** Where it happened, and in which realm (a lost person's last known spot). */
  at?: Vec2;
  realm?: RealmId;
  /** It happened up close, for real: whatever was carried off went by hand (raiders' bags), so no share of the stores is taken by the count. */
  byHand?: true;
  /** Goods brought home to the place's store (a hunt, a trapline, a mine). */
  goods?: ItemStack[];
  /** Raids: who came (a thing id) and how many. */
  foe?: string;
  n?: number;
  /** The law: the fine it adds to what `by` owes here, or silver paid into the purse (a fine paid off). */
  fine?: number;
  pay?: number;
  /** The deed heard of (news), so a place hears of it once. */
  of?: number;
  who?: number;
  look?: string;
  whom?: string;
  /** What they had made there, and what against. */
  got?: string;
  fear?: string;
}

/** What one kind of event does to a place's record (content/places.ts). */
export interface PlaceEventDef {
  safety?: number;
  coin?: number;
  standing?: number;
  /** Share of the purse and the store taken (raids). */
  take?: number;
  /** The doer owes the watch the note's fine (true), or is quits with it (false). */
  wanted?: boolean;
  /** Silver the doer now owes this place's watch (word of a crime done elsewhere: a price on their head). */
  bounty?: number;
  /** Its note lays one of the place's dead (by name, `by`) to rest. */
  buries?: true;
  /** Its note says a traveller (`by`) was seen there: what folk tell whoever asks after them. */
  sees?: true;
  /** Folk remember it and tell of it: {by} who, {place} the place, {when} how long ago. Left out: not kept in the log. */
  told?: string;
  /** Kept as this event instead when a beast did it (its thing is then the event's `foe`). */
  beast?: string;
  /** One of its own died in {by}'s pay: their kin hold it against {by}. */
  mourned?: number;
  /** Everyday news of its families: the log keeps only the latest two, so it never crowds out raids and fires. */
  homely?: true;
}

/** How the records are kept (rules.places). */
export interface PlaceRules {
  /** Ticks between upkeep of every record. */
  every: number;
  /** Events a place remembers. */
  log: number;
  /** Days an event is still talked about. */
  fresh: number;
  /** Safety regained per game day, and standing drifting back toward 0 per game day. */
  calm: number;
  forget: number;
  /** How well off a place is found, from the poorest to the richest: a share of the `purse` its stores start with. */
  fortune: [number, number];
  /** How far past a lived place's edge (m) robbers keep their camps and ambushes. */
  outside: number;
  /** What sellers hang up by wealth: quality steps for each whole `wealth` above or below 1 (`most` either way), and the chance a day a ware is changed for one that suits it. */
  racks: { perWealth: number; most: number; change: number };
  /** A new store's silver, for each of the folk it keeps. */
  purse: number;
  /**
   * A seller's till: silver out of the store nearest them, on the rack with their wares. Each keeps `share` of what that store was
   * founded with, within `range`; the store never lets go of the last `keep` of its founding silver. Bought-in wares past `shelf`
   * stacks are carried from the rack to the store.
   */
  till: { share: number; range: readonly [number, number]; keep: number; shelf: number };
  /** Newcomers: a place takes in one newcomer to an empty seat with this chance a day (less below `safety`, by how safe it feels), `each` more for every other empty seat (empty houses draw families). */
  settle: { safety: number; perDay: number; each: number };
  /** Below this safety its folk keep indoors by day (the rain routine). */
  keepIn: number;
  /** Metres round a place within which a deed done there counts for it (beyond its radius). */
  reach: number;
  /** A traveller's deed rubs off on the friends with them: this share of its standing on each player within `reach` metres of the doer. */
  share: { of: number; reach: number };
  /** How a place's wealth (silver in its stores against what they were founded with) draws newcomers: their chance times wealth, held within [lo, hi]. */
  wealth: [number, number];
  goods: GoodsRules;
  /**
   * Quests: offered for an event at most `fresh` days old; one nobody took is dropped `stale` days after; `reach` m counts as
   * finding a spot; at most `open` at once a place; each of its folk puts a standing job every `every` days, sooner and
   * paid up to `liked` more the better the party stands there, and by `wealth` more or less by how well off the asker's district is.
   */
  quests: { fresh: number; stale: number; reach: number; open: number; every: number; liked: number; wealth: number };
}

/** How a place's store is kept and how it moves prices (rules.places.goods). */
export interface GoodsRules {
  /** Metres a seller goes to the store for more silver when a traveller asks. */
  fetch: number;
  /** Food each of its folk eat from the store a day, and the days of it the place likes to keep (its larder). */
  eat: number;
  larder: number;
  /** What a new store's larder starts with, and the share of the folk's wants it starts with besides. */
  food: ItemId;
  start: number;
  /** Share of a field worker's yield lost for each burnt field spot not yet sown again. */
  field: number;
  /** A store keeps at most `cap` times what is wanted of a thing, or `loose` of a thing nobody wants. */
  cap: number;
  loose: number;
  /** Most days caught up at once when folk come back into sight; a gap under `unseen` game hours was watched (all done by hand). */
  most: number;
  unseen: number;
  /** How much hungrier each of its folk get when the larder runs dry (they go hunting). */
  pang: number;
  /** Portions of food a townsperson keeps about them to eat; more they carry to the store. */
  own: number;
  /** Prices: ((wanted + 1) / (had + 1)) ^ bite, held within `price`. */
  bite: number;
  price: [number, number];
}

/**
 * The law in the land's places (rules.law): what a place's folk see, they judge, and only that place.
 * - `see` metres a townsperson notices a deed in (`dark` times that by night), with a clear line to it;
 * - a theft owes `fine` times what was taken (at least `least` silver), a killing `blood`;
 * - the watch of a place come to whoever owes it within `call` metres, and give them `wait` seconds to pay;
 * - a place whose standing of you is `shun` or worse will not talk to you;
 * - other places hear of a deed by news (a person told it, a caravan bringing it: `carry` deeds at most) and think
 *   less of you by `heard` (theft and killing rows of content/places.ts);
 * - looked at every `every` ticks.
 */
/** What the law hears (sim/social/law.ts): one of its folk killed, a place's thing taken, its property broken or set alight, a thing that makes its home used. */
export type LawSignal = 'kill' | 'hurt' | 'take' | 'break' | 'burn' | 'use' | 'free' | 'dig';

/** A deed a place judges: what it is heard as (`on`), the row of content/places.ts it is noted as, and what is owed: `fine`, or `worth` times what was taken's value (at least `least`). */
export interface CrimeDef {
  on: LawSignal;
  record: string;
  fine?: number;
  worth?: number;
  /** Small enough for those who will not talk to the watch to have seen nothing (DistrictWays.hush). */
  petty?: true;
  /** Nobody saw it: noted as this row (a body found), and the doer is told nobody saw. */
  unseen?: string;
  /** Seen, it goes in the journal (talk.law.seen). */
  journal?: true;
  /** Only when done to one the whole place holds dear (ThingDef.cherished): this row in place of the plain one, and all its folk turn on the doer. */
  cherished?: true;
}

/** A good deed a place thanks a traveller for (sim/social/goodDeeds.ts). */
export interface GoodDef {
  record: string;
  /** How much of it in a day: flames, meals, wall pieces, graves. */
  times: number;
  /** No thanks on a day this stands in the place's record under the same name. */
  unless?: string;
  near: number;
  stance: string;
  secs: number;
  warms: number;
}

export interface LawRules {
  /** Seconds a blow may be answered by whoever was struck first, and how near (m) a raid's fighting excuses a stray one. */
  answer: number;
  melee: number;
  see: number;
  dark: number;
  least: number;
  /** The same deed by the same hand at the same place within `hush` ticks is one spree: only the fine grows (place row `again`). */
  hush: number;
  again: string;
  crimes: Record<string, CrimeDef>;
  call: number;
  wait: number;
  shun: number;
  carry: number;
  every: number;
  /** A deed (news) and the row of content/places.ts a place that hears of it gets; a place's row and the deed it is (what a caravan carries off). */
  heard: Record<string, string>;
  deeds: Record<string, string>;
  /** Private ground (DistrictWays.keep): the standing that counts as known there and as trusted, the silver a guard takes for a day's leave, and the seconds one gives a stranger to be gone. */
  grounds: { known: number; trusted: number; leave: number; wait: number };
  /** Roles that keep the law (the watch). */
  watch: readonly string[];
}

/**
 * After a raid or a fight (rules.after, sim/places/aftermath.ts, sim/ai/tending.ts): folk within `answer` metres go to put
 * out fires in their place (`douse`: stand within `near`, wet the burning spots within `reach` cells, up to `crew` of
 * them a fire), to see what a death or a crash was (`look`: stand `ticks` there) and to bury their dead (`dig` ticks at
 * a grave by the place: tile `grave` on a tile of `on`, `out` metres past its edge, `row` graves a row `gap` metres
 * apart, `most` dead kept waiting). What fire took of its buildings is mended from its store, `per` spots a game hour by someone working
 * `work` ticks at each, each spot costing one of `cost` (by material; a material not listed is not mended), `most`
 * spots remembered. A look at each place's trouble every `every` ticks: nothing per tick.
 */
/** Prisoners (sim/captives.ts): the item that ties them, metres of rope, seconds its end may trail before they are off, the odds a second they slip it while their captor sleeps; the watch: how far it comes for one, seconds it leaves them to whoever they gave up to, days at the post, silver for one brought in, metres a comrade cuts them loose from. */
export interface CaptiveRules {
  rope: ItemId;
  lead: number;
  leash: number;
  slip: number;
  asleep: number;
  call: number;
  leave: number;
  days: number;
  pay: number;
  free: number;
}

export interface AfterRules {
  every: number;
  answer: number;
  /** Metres nearer someone counts who has the tool for a job. */
  apt: number;
  /** `draw`: how far off water is fetched from; `fill`, `fling`: seconds a bucket takes to fill, and to swing before the water leaves it. */
  douse: { near: number; reach: number; crew: number; soak: number; draw: number; fill: number; fling: number };
  /** Who gathers at a grave and round a wedding, for how many seconds, and how much a traveller standing with them is liked for it. */
  /** A traveller struck down (sim/rescue.ts): heard by folk within `hear` m who do not think worse of them than `least`, asked every `every` ticks, a call good for `lasts`; `lift` ticks to get them up with `hp` of their health (`found`: woken in a town, brought in). `thanks` silver would do; given, it `warms`, forgotten for `days` it `cools`. */
  rescue: { hear: number; least: number; every: number; lasts: number; lift: number; hp: number; found: number; thanks: number; warms: number; days: number; cools: number };
  rites: { mourners: number; mourn: number; guests: number; wed: number; warms: number };
  look: { near: number; ticks: number };
  /** The alarm bell in a raid: `strokes`, or `hour` of them at daybreak, `every` ticks apart; the watch within `call` m turns out. */
  ring: { strokes: number; hour: number; every: number; call: number };
  bury: { dig: number; grave: string; out: number; row: number; gap: number; most: number; on: readonly string[] };
  /** Metres round a spot within which what fell from it is picked up again to mend it. */
  loose: number;
  /** Kinds of stolen goods a place still looks out for, at most. */
  missing: number;
  /** Game hours something nobody holds lies in its streets before one of its folk picks it up and takes it to the store. */
  litter: number;
  mend: { per: number; work: number; most: number; cost: Record<string, string> };
}

/** A place's record as it starts out. */
export const newBook = (tick: number): PlaceBook => ({ safety: 1, standing: {}, empty: [], log: [], kept: tick });

/** A loaded record that looks right enough to use (a bad one is dropped and rebuilt as things happen). */
export function isLedger(v: unknown): v is Ledger {
  if (typeof v !== 'object' || v === null) return false;
  const { books } = v as { books?: unknown };
  if (typeof books !== 'object' || books === null) return false;
  const all = Object.values(books as Record<string, unknown>);
  return all.length <= 100_000 && all.every((b) => typeof b === 'object' && b !== null && typeof (b as PlaceBook).safety === 'number' && Array.isArray((b as PlaceBook).log) && Array.isArray((b as PlaceBook).empty));
}

/** What a place thinks of one traveller (0: never heard of them). */
export function standingOf(b: PlaceBook | undefined, name: string | undefined): number {
  return b && name !== undefined ? (b.standing[name] ?? 0) : 0;
}
