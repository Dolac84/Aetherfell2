// How a person stands with a traveller: the one ladder every choice reads (talk, hire, follow, fight, favours), what they hold against them, and the bond of someone who walks with them
import type { FactionId } from './defs/ids';

/** Strangers and neighbours, from worst to best; then the four ways someone who walks with a traveller takes them. */
export type StanceId = 'rival' | 'shuns' | 'cold' | 'wary' | 'civil' | 'friendly' | 'warm' | HandStage;
export type HandStage = 'sworn' | 'shaken' | 'torn' | 'cowed';

/** What a person may be asked that takes some trust. */
export type AskId = 'hire' | 'letThrough' | 'cover' | 'word';
/** What stands in the way of one ask whatever they think of you. */
export type BarId = 'watch' | 'old' | 'nursing' | 'feud';

/** The ways of having it out with someone who walks with you. */
export type AmendId = 'vow' | 'amends' | 'explain' | 'obey' | 'free';

export type CauseId = 'score' | 'child' | 'killing' | 'fire' | 'harm' | 'theft' | 'blow' | 'unpaid' | 'kin' | 'town' | 'plain';

/** What someone has against a traveller, in particulars. */
export interface Cause {
  id: CauseId;
  whom?: string;
  place?: string;
}

export interface StanceDef {
  /** The word in the talk window (and its colour there: render/ui/layout.ts). */
  mood: string;
  /** How far they would put themselves out: an ask wants so much of it. */
  trust: number;
  /** They will open their mouth to you at all. */
  talks: boolean;
  /** Strangers: with a regard under this. */
  upTo?: number;
  /** Hands: with a feeling of at least this. */
  from?: number;
  follows?: boolean;
  fights?: boolean;
  /** How much further back they keep than one who is easy with you. */
  slack?: number;
}

export interface CauseDef {
  /** The deeds (news) it is read from; `own`: only when done to this very person, else only when done to another. */
  did?: readonly string[];
  own?: true;
  /** After "because of": said of them under the crosshair and in the journal. */
  note: string;
  /** Will not talk; will not do it; what would mend it; a hand's words to your face. {who} you, {whom}, {place}. */
  shun: readonly string[];
  refuse: readonly string[];
  mend: string;
  doubt: readonly string[];
  /** Silver can make it good. */
  silver?: true;
}

export interface StanceRules {
  rows: Readonly<Record<StanceId, StanceDef>>;
  /** A feeling under `cold`: against a traveller, goes by their own dealings only, no favours. Under `shuns`: wants nothing to do with them. */
  cold: number;
  shuns: number;
  /** All they know of a traveller's deeds against people they care for: from `grave` they lend no hand (unless they feel at least `forgive`), from `dread` they shun. Forgotten after `fades` days. */
  grave: number;
  dread: number;
  forgive: number;
  fades: number;
  asks: Readonly<Record<AskId, { trust: number; bars?: readonly BarId[] }>>;
  bars: Readonly<Record<BarId, readonly string[]>>;
  causes: Readonly<Record<CauseId, CauseDef>>;
  hands: HandRules;
  word: WordRules;
}

/** Someone who walks with a traveller. */
export interface HandRules {
  /** Joining, a paid day and a foe brought down together warm them, up to `most`. */
  joined: number;
  paid: number;
  fought: number;
  most: number;
  /** A deed weighs so much more done to one of their own town, or to their kin; so much less when the other struck first, or on the side they left for you. */
  town: number;
  kin: number;
  answered: number;
  turned: number;
  /** Only told of it, not there. */
  hearsay: number;
  /** From this weight a deed is something they speak up about, and breaks a promise (which then weighs `broken` times as much). */
  speaks: number;
  broken: number;
  /** Ticks a torn one waits to be answered; metres they come up to you. */
  waits: number;
  near: number;
  /** Told as a notice ({name}, {why}) as they come to each stage; and said by them when it is all right again. */
  told: Readonly<Record<HandStage, string>>;
  /** Under the crosshair, after their name ({why}). */
  seen: Readonly<Record<Exclude<HandStage, 'sworn'>, string>>;
  eased: readonly string[];
  /** They cheer what they would have done themselves. */
  cheers: readonly string[];
  /** How likely they are to say so; how much worse reasons they do not take leave it. */
  cheer: number;
  vexed: number;
  /** Gone for good: what they say, and the journal ({name}, {why}); a cowed one is just gone. */
  goes: readonly string[];
  left: string;
  slipped: string;
  /** What each way of wronging them leaves between you (content/scores.ts). */
  marks: Readonly<Record<'forsworn' | 'cowed', string>>;
  /** Having it out: what you may say, and what they answer ({who}, {n} silver); `no` when it does not take. */
  open: string;
  silence: string;
  ask: Readonly<Record<AmendId, string>>;
  yes: Readonly<Record<AmendId, readonly string[]>>;
  no: Readonly<Record<'explain' | 'obey', readonly string[]>>;
  /** How far your word, silver, reasons or leave to go bring them round. */
  mends: Readonly<Record<'vow' | 'amends' | 'explain' | 'free', number>>;
  /** Amends are so many days' wages. */
  days: number;
  /** Your reasons are heard out: this likely, plus so much for each level of charisma past the first and each day they have walked with you, less by how much they still hold against you. */
  explain: { base: number; charm: number; day: number; weight: number };
  /** Threatened, they do as told: the odds of a fight with you, plus so much for each level of charisma past the first; a cowed one slips off in the dark once `slips` ticks have gone. */
  obey: { charm: number; least: number };
  slips: number;
}

/** Someone close to a rival of yours carries word to them. */
export interface WordRules {
  ask: string;
  yes: readonly string[];
  /** In the rival's page: where to look for one. In the journal: the word carried ({name} them, {by} who), and when that ended it. */
  knows: string;
  carried: string;
  ended: string;
  mark: string;
  /** How much a go-between's word is worth to them, by what they are to each other; and that of one who walks with you. */
  eases: number;
  ties: Readonly<Record<'kin' | 'home' | 'guild' | 'side', number>>;
  hand: number;
  /** Face to face: your own hand named to speak for you, what they say, and what the rival makes of it. */
  let: string;
  vouches: readonly string[];
  swayed: string;
  unmoved: string;
}

/** The tie between someone and the traveller they walk with. */
export interface Bond {
  /** Whose hand they are: the traveller's key in `state.players`. */
  to: string;
  /** The side they came from, and go back to. */
  from: FactionId;
  /** Day they joined. */
  since: number;
  stage: HandStage;
  why?: Cause;
  /** You gave them your word on this day; and broke it. */
  vow?: number;
  broke?: true;
  /** What you have tried since they last had something to say. */
  tried?: AmendId[];
  /** Tick they stopped following, or were cowed; and whether they have come to have it out. */
  torn?: number;
  said?: true;
}
