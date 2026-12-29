import type { WardPass } from './districts';
import type { Bereft } from '../families';
import type { DressDef } from '../art';
import type { FactionId, ItemId, MaterialId, ThingId } from './ids';
import type { ItemStack } from '../items';
import type { AiMode } from '../entities';
import type { Effect } from '../effects';


/** What a person trades besides the trade box (every person barters there: talk.trade). */
/**
 * One kind of gift (rules.gifts, sim/social/giving.ts): the first row that fits the thing and the one it is for. `eases`: it sates a need of theirs at least
 * this pressing; `heals`: they are below this share of health; `warmth`: it keeps the cold off and they feel at least this much; `tag`: things so tagged
 * (`young`: only to children); `coin`: this much silver to one whose want of it is `short`. They `use` it there and then, `wear` it, `hold` it or `keep` it.
 */
export interface GiftDef {
  key: 'meal' | 'cure' | 'warm' | 'toy' | 'posy' | 'alms' | 'larder';
  eases?: number;
  heals?: number;
  warmth?: number;
  tag?: string;
  young?: true;
  coin?: number;
  short?: number;
  does: 'use' | 'wear' | 'hold' | 'keep';
  stance: string;
  secs: number;
  warms: number;
  /** Told of and thanked as a good deed (rules.good `gave`). */
  good?: true;
}

export interface TradeDef {
  /** Item categories or ids they like to buy: paid closer to value (they still buy anything). */
  favours?: readonly string[];
  /** Mends the worn weapon in your hands for a price. */
  /**
   * Mends what you hold and wear of these `materials` (all, if none listed): each piece costs `price` x its share worn
   * away x (1 + its value x `worth`). {price} in the label is the whole bill.
   */
  mend?: { label: string; price: number; done: string; broke: string; materials?: readonly MaterialId[]; worth?: number; whole?: string };
  /** Tends your body for a price: `use` lands on you like a draught; `whole` when there is nothing to tend. */
  /** Teaches the first of `recipes` you do not know for a price ({what}, {price} in the label). */
  teach?: { recipes: readonly string[]; label: string; price: number; done: string; broke: string; ask: { label: string; say: string } };
  tend?: { label: string; /** The same for another of the party ({who}): a hired hand, a horse. */ other: string; doneOther: string; price: number; use: Effect[]; /** What they take off the rack to the badly hurt of their own place (sim/ai/shopHands.ts). */ gives?: ItemId; done: string; broke: string; whole: string };
  /** What they make at their workplace from what is on their rack: kept `keep` of each there, and made to order for a fee + the goods ({what}, {price}). */
  make?: { recipes: readonly string[]; keep: number; label: string; price: number; done: string; busy: string; out: string; broke: string };
  /** Lets you work at their workplace for `seconds` ({what}, {price} in the label); while they stand by it, it is theirs. */
  rent?: { label: string; price: number; seconds: number; done: string; broke: string; theirs: string };
}

export interface RoleDef {
  /** Added to the greeting. */
  greeting: string;
  /** What they keep on the rack (filled again from their place's store). */
  stock: ItemStack[];
  /** What their work adds to their place's store: carried there by hand when seen (a farmer's grain), a day's worth by the clock for time unseen. */
  yields?: ItemStack[];
  /** What they carry for their work from the start (a farmer's sickle): in the bag, taken in hand for the job, made up from their place's store. */
  tools?: readonly ItemId[];
  /** Takes better arms and armour than their own off the racks of the place's sellers, of what was bought in or made beyond their usual stock (sim/ai/shopHands.ts). */
  arms?: true;
  /** Their yield grows in the place's fields: burnt rows not yet sown again cut it (rules.places.goods.field). */
  fields?: true;
  trade?: TradeDef;
  /** What people in this job wear (colours and features from their look). */
  dress?: DressDef;
  /** Where they spend each part of the day (missing parts follow `rules.routine`). */
  routine?: Routine;
  /** A child: no trade, no work, no jobs or errands; only talk. */
  young?: true;
  /** Done with work for good (elders): no trade, no errands. */
  old?: true;
  /**
   * How much more than others they know and tell: times as many deeds and town events kept in mind, how many of the nearest
   * unfound places they can name, times as ready to strike up talk, and times as likely to talk of news.
   */
  knows?: { keep: number; places: number; talk: number; gossip: number };
  /** What they say when asked about themselves. */
  about?: string;
  /** The creature they are (content/creatures.ts); default 'villager'. Guards are armed and armoured. */
  body?: ThingId;
  /** What the sign beside the door of the building they work in reads (a shop's sign); none, no sign. */
  sign?: string;
}

/** The four parts of the day (content/day.ts tells which it is). */
export type DayPart = 'night' | 'morning' | 'afternoon' | 'evening';

/**
 * Where someone spends each part of the day, and where they shelter when it rains by day. Each is a
 * list of place words; one is picked per person per day. A word is 'home', 'square' (the open
 * middle of the place), 'edge' (out past the houses: fields, pastures) or a building recipe id
 * ('tavern', 'smithy'...). A word the place has no spot for is skipped.
 */
export type Routine = Partial<Record<DayPart | 'rain', readonly string[]>>;

/** The words of conversation: topic labels and answer templates (content/talk.ts). */
export interface TalkDef {
  /** Labels of the topics and menus. */
  ask: { where: string; about: string; self: string; rumour: string; need: string; me: string; back: string; farewell: string; watch: string; trade: string };
  /** Charisma: each level past the first adds `perLevel` to how kindly people answer; under `cold` they answer curtly, over `warm` gladly; `reserve` for kinds without their own. */
  charm: { perLevel: number; /** How much the party's standing in their town (-1..1) moves how a townsperson takes a traveller (talk, prices). */
    name: number; reserve: readonly [number, number]; cold: number; warm: number };
  /** How someone takes you, shown in the window: the word for each regard under its number (the last covers the rest). */
  moods: readonly [number, string][];
  /** Said before an answer by tone (cold, warm); a cold person turns personal questions away with `cold.no`. */
  tone: { cold: readonly string[]; warm: readonly string[]; no: readonly string[] };
  /** About themselves: what they are keenest on (a behaviour kind) and what they need most (a need id), each a few lines. */
  likes: Readonly<Record<string, readonly string[]>>;
  needs: Readonly<Record<string, readonly string[]>>;
  content: readonly string[];
  /** What they think of someone ({name}) and of you, by feeling: good, fair, bad; `known` opens what they heard you did. */
  opinion: { good: readonly string[]; fair: readonly string[]; bad: readonly string[] };
  ofYou: { good: readonly string[]; fair: readonly string[]; bad: readonly string[]; known: readonly string[] };
  noNews: readonly string[];
  /** People talking to each other (sim/social/chat.ts): see ChatRules. */
  /** What someone says of their own family when asked about themselves: {who} their other half, {list} names. */
  family: Record<'wed' | 'court' | 'sweet' | 'due' | 'children' | 'child' | 'raised' | 'of' | 'orphan' | 'was', string> & { /** The same told to a neighbour who asks how things are at home, one thing at a time. */ chat: Readonly<Record<string, readonly string[]>>; /** By a dead one's kin, of what they were to them. */ bereft: Record<Bereft[number], string> };
  together: ChatRules;
  /** Said when a menu of topics opens. */
  prompt: string;
  /** Where a place is: {what} {dir} {dist}. */
  place: readonly string[];
  /** Where a person is now: {name} {role} {at} {dir} {dist}. */
  person: readonly string[];
  /** Asked about themselves without an `about` line: {role}. */
  self: string;
  /** Asked where they themselves are. */
  me: string;
  /** How far, by the metres they are under (the last entry covers anything further). */
  dist: readonly [number, string][];
  /** Where someone is, by place word ('building' fills {what} with a building's name). */
  at: { home: string; square: string; edge: string; building: string };
  /** Paying a troupe (sim/social/tunes.ts): the asks, their answers, and what the room says to whoever stood it a round. */
  tunes: { ask: string; round: string; sung: string; stood: string; broke: string; over: string; thanks: readonly string[] };
  /** A travel scroll's page (sim/wayfaring.ts). */
  scroll: { title: string; ask: string; place: string; more: string; again: string; no: string; none: string; wait: string; reads: string; friend: string; /** A companion out of reach of the reading. */ left: string };
  /** Below this feeling for the party, people will not give directions. */
  refuseBelow: number;
  refuse: readonly string[];
  /** How folk speak of their own place's record (sim/places): under `afraid` safety they are uneasy; past `good`/`bad` standing they say what the place thinks of the party. */
  town: { afraid: number; good: number; bad: number; uneasy: readonly string[]; liked: readonly string[]; hated: readonly string[]; /** Wealth at or above / below which folk speak of good or lean times. */ rich: number; lean: number; flush: readonly string[]; poor: readonly string[] };
  /** Asked for news, people pass on a deed they know of: lines by deed ({doer}, {whom}, {place}, {when}); `when` = today, yesterday, earlier. */
  gossip: { lines: Readonly<Record<string, readonly string[]>>; mine: Readonly<Record<string, readonly string[]>>; when: readonly [string, string, string] };
  /** Talk of a far country: {tell} its own words, then {dir} and {dist}. */
  lands: readonly string[];
  /** What folk ask each other of the food put by in their town's store, by `season` or far country (`land`; `plain`: only on plain land), and the answer: `good` with the larder at `together.fed` full or better, else `bad`. */
  larder: readonly { season?: string; land?: string; ask: readonly string[]; good: readonly string[]; bad: readonly string[] }[];
  /** Hiring folk into the party: option labels ({fee}) and their answers. */
  /** Trading with a friend (sim/social/friendTrade.ts). */
  friend: { open: string; given: string; offered: string; gone: string; turned: string; done: string; role: string; take: string; decline: string; farewell: string };
  /** Said to those aboard a craft that robbers of the sea are after ({ship}), or are done with. */
  sea: { chased: string; slipped: string; squall: string; robbed: string; nothing: string; /** Hailed: the headman's words, what is offered, terms kept, broken, a chest fished out, and turning back from a kept harbour. */ hail: readonly string[]; terms: string; spared: string; broken: readonly string[]; bait: string; harbour: string };
  /** Paid passage with a travelling group: the offer ({place}, {fee}), answers, and what they say on the way and when there. */
  passage: { greet: string; idle: string; offer: string; paid: string; broke: string; booked: string; come: string; left: string };
  /** Crews below ground and the marks they go by (sim/social/trailTalk.ts, sim/trailMarks.ts): what they say first ({name}), lost or not; the way to their stair ({dir}, {dist}); offering to lead them out; and what is written of it ({name}, {fee}). */
  trail: { greet: string; greetHome: string; greetLost: string; ask: string; way: string; wayLost: string; lead: string; leading: string; thanks: string; thanksOnly: string; journal: string };
  party: { hire: string; joined: string; broke: string; gear: string; wait: string; hide: string; come: string; waits: string; hides: string; comes: string; waiting: string; lost: string; dismiss: string; left: string; /** Parting when what they came with had to be handed back, and when it is gone; their purse reached for. */ mine: string; robbed: string; purse: string; full: string; wage: string; owed: string; paid: string; grumble: readonly string[]; quit: readonly string[] };
  /** Doors kept at night (tile `watch`): how long they leave it open, their answer, and the notice at a barred one. */
  /** `seconds`: how long a guard who agreed holds the gate up; `pass`: how long a keeper who opened it at night to walk through holds it. */
  /** What is cut on a grave ({name}, {trade}, {by}, {day}) by how they went (`<how>By` when it is known whose hand), and what kin say to flowers brought (sim/graves.ts). */
  graves: { how: Readonly<Record<string, string>>; flowers: string; worn: string; thanks: readonly string[] };
  /** Giving someone something they can use (sim/social/giving.ts): the ask, the choice ({item}), nothing fit to give, and what they say, by the gift's row (rules.gifts). */
  gifts: { ask: string; give: string; none: string } & Readonly<Record<'meal' | 'cure' | 'warm' | 'toy' | 'posy' | 'grief' | 'alms' | 'larder' | 'captive' | 'treat', readonly string[]>>;
  /** What whoever sits up by the fire says (sim/ai/nightWatch.ts): waking the camp ({what}, {dir}), beasts at the edge of the light, no wood left, and in the morning. `counts`: words for two, three... */
  night: Readonly<Record<'wake' | 'counts' | 'eyes' | 'bare' | 'quiet' | 'circled', readonly string[]>>;
  watch: { yes: string; barred: string; seconds: number; pass: number };
  /**
   * The law (sim/social/law.ts): what a witness cries out (`cry`, by deed), what the watch says coming to you ({fine}),
   * the option to pay ({fine}) and its answers, what a guard says to someone who owes, folk who will not talk to you,
   * and the journal after a killing seen or unseen.
   */
  /** Folk seeing to trouble in their place (sim/ai/tending.ts): said once on getting there; {name} the dead. */
  /** Owed thanks by a traveller they got up: what the traveller can say ({fee}), said to it, and said when they have not got it. */
  /** A hand in your purse (sim/ai/filching.ts): what you notice, a companion's warning, what the thief says found out or hurt, and what you can say to one you have run down. */
  filch: { lighter: string; warn: string[]; foiled: string[]; dropped: string[]; caught: string; take: string; took: string; keep: string; kept: string };
  saved: { ask: string; paid: string; broke: string; owe: string };
  after: { /** To a traveller who puts wood on their stack or their fire. */ wood: readonly string[]; /** To a traveller struck down ({name}): kneeling by them, once they are up, and to one woken in town, found on the road. */ rescue: Readonly<Record<'lift' | 'up' | 'found', readonly string[]>>; /** Raiders at the stores; getting indoors from a raid; the watch taking a prisoner, and tying them up. */ stores: readonly string[]; shelter: readonly string[]; seize: readonly string[]; held: readonly string[]; douse: readonly string[]; ring: readonly string[]; look: readonly string[]; body: readonly string[]; bury: readonly string[]; mend: readonly string[]; /** To whoever brings back stolen goods, and what a place asked about a raid says is still missing ({taken}). */ thanks: readonly string[]; missing: string; sow: readonly string[]; perform: readonly string[]; cheer: readonly string[]; /** Said by a grave, and to a traveller who comes to stand there; and round a pair just wed. */ mourn: readonly string[]; came: Readonly<Record<'mourn' | 'wedding', readonly string[]>>; wedding: readonly string[] };
  /** Prisoners (sim/social/captiveTalk.ts): what they say, by how they are held, and what a traveller may say to them. */
  captive: { kneel: string; noRope: string; led: string; held: string; ask: Readonly<Record<'bind' | 'spare' | 'camp' | 'loose' | 'cut' | 'handOver', string>>; bound: string; camp: string; noCamp: string; mum: string; spared: string; handed: string; poor: string; shed: readonly string[]; slip: readonly string[]; freed: readonly string[] };
  /** A crafter with an order: set back by a fright, or unable to finish it. */
  order: { again: string; back: string };
  /** What is called out to a traveller who did a place good (`rules.good`). */
  good: Readonly<Record<string, readonly string[]>>;
  law: { cry: Readonly<Record<string, readonly string[]>>; /** What is cried, and how the asker is turned away, where there is no watch to call. */ lone: Readonly<Record<string, readonly string[]>>; shunLone: readonly string[]; stop: readonly string[]; pay: string; /** Owning up to a guard who does not know them. */ own: string; /** Said when the asker fits the look of whoever did it. */ like: string; /** What a guard orders of a traveller: told, and once it is done (`blows`: defied, they come to them at once; else it goes on the slate). */ orders: Readonly<Record<'colours' | 'grounds', { tell: readonly string[]; done: readonly string[]; blows?: true }>>; /** Private ground: told on being shut out of it ({ways}), what each pass is called and what is said when it lets them by. */ barred: string; passes: Readonly<Record<WardPass | 'leave', { need: string; let: string }>>; /** Silver for a day's leave of it, and given. */ leave: string; left: string; /** A sanctuary's peace broken; one who will not have seen anything. */ peace: string; blind: readonly string[]; payFor: string; point: string; known: string; paidFor: string; pointed: string; paid: string; broke: string; owe: string; shun: readonly string[]; seen: string; unseen: string; fight: readonly string[] };
  trade: TradeRules;
}

/**
 * Bartering in the trade box. A seller asks value x (1 + `sell.ask` - `sell.regard` x regard - `sell.need` x their need of coin);
 * a buyer pays value x (`buy.pay` + `buy.regard` x regard + `buy.favoured` if favoured + `buy.need` x the need it eases), at most `buy.most`.
 * Coin is coin. Regard (feeling + charisma - reserve) is held to -1..1.
 */
export interface TradeRules {
  sell: { ask: number; regard: number; need: number };
  buy: { pay: number; regard: number; favoured: number; need: number; most: number };
  /** Share short of their price they still take (`tolerance` + `lenience` x regard); feeling lost per share short. */
  tolerance: number;
  lenience: number;
  short: number;
  /** Feeling gained per silver given over the price (`gift`), at most `most` a deal and `day` a day from one traveller. */
  most: number;
  day: number;
  gift: number;
  /** Worth (silver) a deal must move to teach all of `xp`; a smaller one teaches its share. */
  lesson: number;
  /** Charisma practice per deal. */
  xp: number;
  said: { fair: readonly string[]; grudging: readonly string[]; glad: readonly string[]; no: readonly string[] };
  /** Folk selling to each other: the seller names a price ({item}, {price}), or has none to spare. */
  folk: { price: readonly string[]; none: readonly string[] };
  /** A visiting trader offering its goods ({item}, {n}, {price}, {name}) and asking for what it came to buy ({item}). */
  visit: { offer: readonly string[]; ask: readonly string[] };
  /** Asking a seller to go for more silver ({n}), what they say, and what a healer says bringing a draught and a guard taking up arms ({item}). */
  fund: { label: string; go: readonly string[]; nurse: readonly string[]; arm: readonly string[] };
}

/** When people strike up talk with each other and what about; the lines are bark moments (content/barksChat.ts). */
export interface ChatRules {
  /** Feeling gained for each other over a talk that went well, lost over one that did not; and how full (0..1) a larder must be to be spoken well of. */
  gain: number;
  loss: number;
  fed: number;
  /** How often (0..1) talk of news is talk of a far country, when there is one to tell of. */
  far: number;
  /** Chance a second that a free talker starts talking to someone within `reach`, raised by `company` times their need for company. */
  chance: number;
  company: number;
  reach: number;
  /** Seconds between one's last word and the other's first; a traveller within `overhear` metres writes overheard news in the journal. */
  gap: number;
  overhear: number;
  /** Exchanges per conversation (they take turns asking), `close` more between friends and family, and how often each topic is asked, when it is there to ask about. */
  turns: number;
  close: number;
  /** Seconds before the same two strike up again. */
  again: number;
  /** Chances: the other asks the same back (`back.<topic>`), a new topic is led in with a `chat.bridge` line, a greeting goes by the hour (`chat.hello.<day part>`). */
  back: number;
  bridge: number;
  hour: number;
  topics: Readonly<Record<string, number>>;
  /** What they may be busy with and still stop to talk ('' = nothing), and how they must be moving (never mid-walk). */
  while: readonly string[];
  modes: readonly AiMode[];
  /** What takes one of them away with a word (`chat.leave`); anything else breaks it off mid-breath. */
  leave: readonly string[];
}

export interface FactionDef {
  name: string;
  /** Members hurt each other with blows and spells (default no: wild animals do not mind). */
  friendlyFire?: boolean;
  /** Starting feeling towards other factions, -1..1 (missing = 0). */
  feels: Record<FactionId, number>;
}
