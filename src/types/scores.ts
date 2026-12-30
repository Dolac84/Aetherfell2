// Old scores: what really passed between one person and one traveller, what that person has found out since, and what the traveller has learned of them
import type { DamageKind } from './effects';
import type { ItemId, ThingId } from './defs/ids';
import type { Vec2 } from './math';
import type { ComingRules } from './comings';

/** One thing that happened between the two (a row of content/scores.ts), where and when. */
export interface ScoreMark {
  what: string;
  tick: number;
  day: number;
  place: string;
  /** The body part lost, the thing taken. */
  part?: string;
  /** What did it to that part: it shows there from then on (ScoreRules.scars). */
  harm?: DamageKind;
  item?: ItemId;
  /** Who spoke for the traveller. */
  by?: string;
  /** How much this one weighs, when not its row's `heat` (silver paid eases by what it was worth to them). */
  heat?: number;
}

/**
 * What lies between its holder and one traveller (by name): only what those two did to each other, never what was done to
 * someone else. `heard`: the last place the holder found out the traveller was at, and when they were there.
 */
export interface Score {
  with: string;
  marks: ScoreMark[];
  heard?: { place: number; tick: number };
  /** Tick they last came face to face. */
  met?: number;
  /** Ticks they have watched the traveller from afar, taking in how they fight; the kind of harm they last had arms made against. */
  watched?: number;
  ready?: DamageKind;
  /** Face to face: until this tick they hold off and hear the traveller out. */
  stand?: number;
  /** They have had their say this time. */
  said?: true;
  /** An agreed fight: until when, and the health each began with (over once either is down to half of it). */
  duel?: { until: number; mine: number; theirs: number };
  /** Let go or made good: nothing more is wanted (until something new happens). */
  settled?: true;
  /** The first mark that still counts: those before it were settled. */
  from?: number;
  /** The place whose folk sent them the wrong way. */
  misled?: number;
  /** How they mean to come at the traveller (content/comings.ts), and how they last did. */
  way?: string;
  tried?: string;
}

/** What a traveller knows of someone they have a score with (their journal): what passed, and every trace come across since. */
export interface RivalNote {
  name: string;
  /** What they looked like when last heard of ("a one-handed raider"). */
  look: string;
  marks: string[];
  word: { day: number; text: string }[];
  /** How it ended, once known. */
  over?: string;
}

/** One kind of mark. Words may say {who} the traveller, {name} the holder, {part}, {item}, {place}. */
export interface ScoreMarkDef {
  /** How much it makes them want it settled (0 none); below 0 it eases that. */
  heat: number;
  /** Said as it happens; said on meeting again. */
  vows: readonly string[];
  meets: readonly string[];
  /** In the traveller's journal; in the holder's own papers. */
  note: string;
  writes: string;
}

export interface ScoreRules {
  /** How a traveller with scars is spoken of. */
  scarred: string;
  /** What each kind of harm leaves to be seen on the part it hurt: the wrapping's colours (none: nothing shows). */
  scars: Partial<Record<DamageKind, readonly string[]>>;
  marks: Readonly<Record<string, ScoreMarkDef>>;
  /** The kind of travelling group someone who got away becomes, and the name style they are called by. */
  group: string;
  names: string;
  /** Lost a limb of a body part: what it is called, added to their name, and how folk describe them. */
  parts: Readonly<Record<string, { word: string; called: string; look: string }>>;
  /** The mark for getting away with less than `hurt` of their health from a traveller's blows; for laying one low; for taking from their fallen bag (within `loot` m of it). */
  fled: string;
  hurt: number;
  felled: string;
  took: string;
  loot: number;
  maimed: string;
  spared: string;
  misled: string;
  unpaid: string;
  /** Ticks before the same thing counts again. */
  again: number;
  /** Someone who panics more than `steady` times as easily as most of their kind wants it settled only `timid` as badly. */
  timid: number;
  steady: number;
  /** Below this want they leave it be; each `settle` journey that comes to nothing eases it. */
  cold: number;
  /** Metres they put between themselves and the fight before making camp. */
  away: number;
  /** Their camp there keeps this far (m) from the edge of any place. */
  clearOf: number;
  /** Asking in a place: word of the traveller from places within `word` m of it, at most `stale` days old. */
  word: number;
  stale: number;
  /** Metres they make the traveller out from while waiting for them, and are recognised from. */
  spot: number;
  greet: number;
  /** Out of every traveller's sight and this far (m) from them, someone with a score is away. */
  slip: number;
  /** Ticks before they have words again. */
  regreet: number;
  /** Traces a traveller's journal keeps for each. */
  keep: number;
  /** Days with nothing left to settle, take back or be thanked for before they are let go. */
  forget: number;
  /** Cold camps each leaves behind (the oldest is lost), the thing that marks one, the paper left there and carried. */
  camps: number;
  ash: ThingId;
  ashLabel: string;
  paper: ItemId;
  /** In their papers: where they have heard the traveller is, or that nobody would say. */
  heard: string;
  unheard: string;
  /** In the journal: got away, met again, dead by the traveller's hand, dead otherwise. */
  gotAway: string;
  metAgain: string;
  killed: string;
  died: string;
  /** They dropped out of the story far off, or went back home. */
  quiet: string;
  wentHome: string;
  /** Notes on a nearby place's record when one of them is found dead. */
  deadNote: string;
  /** Note on a place whose folk have a traveller in plain sight (looked at every `look` ticks). */
  seenNote: string;
  look: number;
  /** Ticks they watch before they have seen enough, and how near they let the traveller come meanwhile. */
  watch: number;
  shy: number;
  /** What each kind of harm is called when they speak of how a traveller fights; `plan` in their papers, `strange` when they have seen nothing. */
  ways: Readonly<Partial<Record<DamageKind, string>>>;
  plan: string;
  strange: string;
  /** Silver a stay at odd jobs earns them (out of the place's stores), and the note on a place's record when its smith made them something. */
  wage: number;
  armedNote: string;
  /** Townsfolk with a score: ticks between looks at who sets out, days they think it over; notes as they leave and come home; how keen they are on a fight by then. */
  out: number;
  brood: number;
  leftNote: string;
  homeNote: string;
  resolve: number;
  /** Deeds of the law (rules.law.crimes) and of hiring done to someone that they hold as a mark. */
  deeds: Readonly<Record<string, string>>;
  /** Traces covered with a place's folk: ticks they keep quiet for. */
  hush: number;
  parley: ParleyRules;
  comings: ComingRules;
}

/** Talking it out, face to face. Labels say {who} (whose score it is), {item}, {n}; answers likewise. */
export interface ParleyRules {
  /** Ticks they hold off when they meet the traveller again; how they feel once it is settled. */
  ticks: number;
  peace: number;
  /** Walking away is enough for someone who wants it no more than this (each level of the asker's charisma adds `charm`), or who is beaten down. */
  truce: number;
  charm: number;
  /** A duel lasts at most this long; it is over at this share of the health either began with. */
  duel: number;
  half: number;
  /** Below this sum of marks they owe enough to come along if asked. */
  owes: number;
  /** Before the labels when it is a friend's score that is being talked over. */
  friend: string;
  ask: Readonly<Record<'give' | 'pay' | 'duel' | 'truce' | 'join' | 'part' | 'leave', string>>;
  yes: Readonly<Record<'give' | 'pay' | 'duel' | 'truce' | 'join' | 'part' | 'half', string>>;
  no: string;
  greet: Readonly<Record<'wants' | 'owes' | 'even' | 'with', string>>;
  enough: string;
  leave: string;
  won: string;
  lost: string;
  /** Marks each way of making it good leaves. */
  marks: Readonly<Record<'give' | 'pay' | 'duel' | 'truce' | 'join', string>>;
  joined: string;
  parted: string;
  /** With townsfolk, about whoever may come asking: {place} another town. */
  cover: { hush: string; lie: string; yes: string; no: string };
}

/** Where someone camped and moved on: set out for real (cold ash, a paper) when a traveller comes by. */
export interface ColdCamp extends Vec2 {
  tick: number;
}
