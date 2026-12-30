// Travelling groups as data: every kind (sky companies, raider bands, caravans…), the journeys their needs send them on, and each group's record (a unit by the clock far off, real near a traveller)
import type { ItemId, RealmId, SiteId, ThingId } from './defs/ids';
import type { DayPart } from './defs/social';
import type { ItemStack } from './items';
import type { Vec2 } from './math';
import type { Entity } from './entities';
import type { SimContext } from './state';
import type { ColdCamp } from './scores';

/**
 * One kind of journey a group makes. Its needs pick it (the one that eases the most pressing ones), it decides where
 * they go, and once there they stay a while and those needs are eased.
 */
export interface JourneyDef {
  /** A known place of one of `sites` (not the one they are at), their own home, open water (`sea`), another group (`prey`), where they last heard the traveller they have a score with was (`quarry`), or some hall below ground (`hall`). */
  to: 'place' | 'home' | 'prey' | 'quarry' | 'sea' | 'hall';
  /** For `to: 'hall'` (below ground): how far from home the hall they pick is (m). For `to: 'sea'`: how far out from where they lie they go to open water (m), and the kinds and number of fish they come back with from far off (up close: what their net really took). */
  out?: readonly [number, number];
  catches?: { goods: readonly ItemId[]; count: readonly [number, number] };
  /** Hunting: how near its end of the leg its prey must be, far off, to be caught (m, default 200). */
  near?: number;
  sites?: readonly SiteId[];
  /** Kinds of group it hunts, for `to: 'prey'`. */
  prey?: readonly string[];
  /** A ship sets down there (moored at the edge of the place) rather than holding over it. */
  land?: boolean;
  /** How far from the place's middle they stop, in its radii (default 1: at its edge). */
  off?: number;
  /** Posts whose keepers go ashore while a ship is set down there. */
  /** Its hands ashore fall on the place as raiders do (rob, fight, set it alight) until the stay is up. */
  storms?: true;
  ashore?: readonly string[];
  /** Game hours they stay once there. */
  stay: readonly [number, number];
  /** Places whose safety is below this are on guard (raided lately): the group looks elsewhere, and turns back if it finds one so on arriving. */
  wary?: number;
  /** How much of each need being there eases (0..1; below 0 it brings that need on: a full hold wants selling). */
  eases: Readonly<Record<string, number>>;
  /** How strongly each need calls for it, when that is not simply what it eases. */
  pull?: Readonly<Record<string, number>>;
  /** Hunting: how much each need of a robbed prey grows. */
  robs?: Readonly<Record<string, number>>;
  /** Hunting: share of a robbed prey's cargo carried off (the town it was bound for goes without). */
  takes?: number;
  /** They go after what lies there: this share of the place's finds (chests, urns, loose things) they carry off, to sell where they next trade. Gone badly, those who went ashore die there and the rest fly on (sim/delving.ts). */
  finds?: number;
  /** Chance, far from anyone, that it goes badly: a group counted by heads loses one or two, any other is lost whole (hunting: the chance the prey is). */
  risk: number;
  /** Notes left on the place's record on getting there (content/places.ts): `note` when it goes well, `fails` when it does not. */
  note?: string;
  fails?: string;
  /** The raid (content/raids.ts) it is when it falls on a place a traveller is at. */
  raid?: string;
  /** It carries word: the bad deeds heard of at one stop told at the next (rules.law). */
  word?: true;
  /** Down in a hall they open and empty what lies within `reach` metres; far off, `rolls` of the loot table `loot` is what they came by. */
  digs?: { reach: number; loot: string; rolls: number };
  /** Far off, the chance they are never heard of again when the stay is up (those who lost their way). */
  perish?: number;
  /** Goods it sets out carrying (`stacks` kinds of `goods`, `count` of each, from its home town's stores: sim/groupGoods.ts), sold to the place's folk there; far off they go into its store. */
  cargo?: { goods: readonly ItemId[]; stacks: readonly [number, number]; count: readonly [number, number] };
  /** Days apart: no two groups on this journey bound for one place at once, nor one where its `note` was left fewer than this many days ago. */
  apart?: number;
  /** Asks after the traveller they have a score with: only someone who wants it settled goes, and there they learn what the place's folk know (sim/rivals.ts). */
  asks?: true;
  /** Makes camp where it stops: that is its home from then on. */
  camps?: true;
  /** Earns silver at odd jobs there, and spends it on arms against how their traveller fights (sim/rivalArms.ts). */
  arms?: true;
  /** Wounds close over the stay. */
  heals?: true;
  /** Goes where most folk are: bigger places weigh more against distance (by area). */
  draw?: true;
  /** Goes for silver: places weigh by their wealth (stores' silver against what they were founded with). */
  rich?: true;
  /** What it buys there from the place's folk with what it took for its goods. */
  buys?: readonly ItemId[];
  /** Hunting: only prey within this many metres of where it sets off. */
  reach?: number;
  /** Notes on the record of its home town (the nearest place of its kind's homes): `tells` on getting there (hunting: on catching its prey), `missed` when it is lost (where it was last). */
  tells?: string;
  missed?: string;
  /** While on it (out or there), places within this many metres of where it is bound are on guard: bands pass them over, no raid starts there or on a traveller near it. */
  wards?: number;
  /** There by day, its members put on a show where they stand (rules.groups.show): folk of the place gather to watch unless they are afraid, and the crowd is what eases `need`, up to `most` watchers; `note` goes on the place's record with the crowd's size. */
  show?: { most: number; need: string; note: string };
  /** What folk say of a group on it: {name}, {place} where it is bound, {prey} the group it hunts, {dir} and {dist} where it is. */
  told: string;
}

/** A ship's company: the ship, the posts kept aboard (one person each, in this order), where off-watch hands sleep. */
export interface GroupShipDef {
  thing: ThingId;
  posts: readonly string[];
  rest: ThingId;
  /** Share of its legs flown up in the clouds (rules.groups.ship.clouds). */
  clouds: number;
  /** A ship of the sea: she comes in at a place's pier, or runs up on a beach (Location.falls); a place with no such landing is not hers to visit. */
  lands?: 'pier' | 'beach';
}

/** One kind of travelling group (content/groups.ts). */
/** Beasts a band rides: what they are, how likely a band has them (0..1), and how much faster than on foot it goes. */
export interface MountsDef {
  thing: ThingId;
  chance: number;
  pace: number;
}

export interface TrailMarksDef {
  /** The mark, and what is left of one knocked down. */
  thing: ThingId;
  down: ThingId;
  /** The journey of those whose marks were touched, and the kinds of group that follow the marks in. */
  strays: string;
  /** Silver a head for whoever leads them back to a mark they know, or to their stair. */
  thanks: readonly [number, number];
  /** The chance a trip that some beast blunders into one of their marks while they are at work. */
  mishap: number;
  /** What a crew that never came up leaves standing, their names scratched on it, and the last line of it: they had strayed, or were set upon. */
  last: { thing: ThingId; strayed: string; slain: string };
}

export interface GroupDef {
  /** How it is about near a traveller (a row of rules.groups.ways): 'sky' and 'sea' a ship and crew, 'ground' people on foot and a camp. */
  way: string;
  names: readonly string[];
  /** How many roam the land at once. */
  count: number;
  /** The realm it travels (absent: the land). */
  realm?: RealmId;
  /** No fixed home: each makes its own in a hall this far from a traveller (m), by a way up to the land with `stair`, and is let go once they are well past it. */
  near?: { span: readonly [number, number]; stair?: true };
  /** What it leaves at every hall it goes through on its way in, to find the way out by (sim/trailMarks.ts). */
  marks?: TrailMarksDef;
  /** Its people each go by a name of this style (content/names.ts); the group remembers who is left. */
  folk?: string;
  /** Beasts of burden it leads. */
  leads?: { thing: ThingId; count: readonly [number, number] };
  /** Keeps its camp clear of lived places (`rules.places.outside`): robbers, never carters. */
  shuns?: true;
  /** Kinds of place they make their home by, and how far out past its edge (m). */
  homes: readonly SiteId[];
  out: readonly [number, number];
  /** Who they are. */
  member: ThingId;
  /** A written thing (with `writes`) one of them carries, marked with the group's id. */
  writ?: ItemId;
  /** What each of them carries to work with (players' instruments). */
  carries?: ItemId;
  /** What the first of them carries to light the road by night. */
  light?: ItemId;
  /** Counted by heads, [low, high] (a raid or a fight thins them); absent: a ship's company, one per post, lost whole. */
  size?: readonly [number, number];
  /** Metres a second far off; absent: its ship's full speed times rules.groups.ship.pace. */
  pace?: number;
  /** Crews: how many times worse a sea they put out in than others will (1). */
  bold?: number;
  /** Air colder than this (warmth 0..1) keeps them by their home: no road is taken till it eases. */
  winters?: number;
  /** How fast each need grows, per game hour (0..1). */
  needs: Readonly<Record<string, number>>;
  journeys: readonly string[];
  /** Game hours before a group that is gone is replaced by a new one at its home. */
  renew: number;
  /** What their camp holds, set out round its middle near a traveller; a `stash` holds their plunder and is only there while not taken. */
  pitch?: readonly { thing: ThingId; at: readonly [number, number]; stash?: true }[];
  ship?: GroupShipDef;
  /** Some of the kind go on horseback, a beast each. */
  mounts?: MountsDef;
  /** It takes travellers along for this much silver a kilometre (sim/social/passage.ts). */
  fare?: number;
  /** One person who got away from a traveller (`Group.person`), not a band of its `member`s: they carry its `writ`, and leave a cold camp behind. */
  lone?: true;
}

export type GroupStage = 'out' | 'there';

/**
 * A travelling group. Far from everyone it is only this record, on a straight leg by the clock (nothing steps, nothing
 * is built); near a traveller its way (rules.groups.ways) builds it for real (`live`) and it goes the same leg.
 */
export interface Group {
  id: number;
  kind: string;
  name: string;
  home: Vec2;
  /** 0 (met) .. 1 (pressing), by need id. */
  needs: Record<string, number>;
  journey: string;
  stage: GroupStage;
  /** The leg: from where, to where, from tick to tick (`stage` 'there': waiting at `to` until `end`). */
  from: Vec2;
  to: Vec2;
  start: number;
  end: number;
  /** On foot, or at sea: the road it keeps to between `from` and `to` (points in order, passed ones dropped once it is about). */
  via?: Vec2[];
  /** The place (location id) or group (hunting) it is bound for. */
  target?: number;
  /** How many of them are left (a kind counted by heads). */
  size?: number;
  /** Beasts it still has (a kind with `mounts`, once met): fewer than its people, and it goes on foot. */
  horses?: number;
  /** About for real: its things (a ship first, then nothing else; on foot its members and camp). */
  live?: number[];
  /** Flying this leg up in the clouds: the height it cruises at (m), coming down near its end. */
  high?: number;
  /** About on the road and getting no nearer: the least it had left to go (m), looks since, and how often it has tried another way. */
  stall?: { left: number; looks: number; tries: number };
  /** Goods it had when it came in to trade up close: what it sold of them is how much its trade eased its needs. */
  brought?: number;
  /** It fell on its target live this stay: once is enough. */
  hit?: boolean;
  /** At sea, the tick it gave chase to a craft (hooked to her: the fight's own count). */
  chase?: number;
  /** At sea: whether the terms it hailed a craft with still hold, how many hands it had then, and what it fishes out (thrown over to it). */
  terms?: 'offered' | 'broken';
  bait?: number;
  many?: number;
  /** What its people carried off by hand, in the strongbox at its camp. */
  loot?: ItemStack[];
  /** Most watchers its show drew this stay. */
  crowd?: number;
  /** Its stash was taken; a raid that went its way fills it again. `stash`: the id of the one set out at its camp now. */
  looted?: boolean;
  stash?: number;
  /** How many legs it has come to the end of, and whether the last was seen by a traveller (an escort). */
  came?: number;
  seen?: boolean;
  /** Word it carries: bad deeds (row, by whom, of whom) heard of at its last stop, told at the next. */
  word?: { what: string; by: string; of: number }[];
  /** The traveller its players sing of, in every town they come to. */
  song?: string;
  /** The goods it carries now (its journey's `cargo`; up close, in its people's bags). */
  cargo?: ItemStack[];
  /** What each of them is called (its kind's `folk`). */
  roster?: string[];
  /** Finds prised out of the hall it is working, so far. */
  dug?: number;
  /** What it found in old places (item ids): goods to it, wherever it trades next. */
  haul?: ItemId[];
  /** Travellers who paid to come along (players' keys), each to a place (location id). */
  fares?: { by: string; to: number }[];
  /** Its next leg, chosen early because someone asked where it goes next. */
  ahead?: { id: string; to: Vec2; target?: number };
  /** Ticks it has waited at this stop for a fare to come. */
  held?: number;
  /** A `lone` group far off: the very person, kept whole (about for real, they are in the world). */
  person?: Entity;
  /** The marks along its way in, from its home on: the first `laid` stand, or were touched since. */
  trail?: { marks: TrailMark[]; laid: number };
  /** Those who lost their way: the traveller they follow out (entity id). */
  led?: number;
  /** Camps it has left (newest last), until a traveller comes by them. */
  camps?: ColdCamp[];
  /** Gone: a new group of its kind takes its place at `end`. */
  lost?: boolean;
}

/** One mark on a trail: where, the way out from there (radians), and what somebody did to it. */
export interface TrailMark {
  x: number;
  y: number;
  a: number;
  /** Where its arrow points now, when somebody turned it. */
  now?: number;
  down?: boolean;
  /** Standing there for real. */
  id?: number;
}

/** Travellers of the realm who died far from anyone, lying where they fell with what they had on them. */
export interface Fallen {
  x: number;
  y: number;
  body: ThingId;
  n: number;
  goods: ItemStack[];
  /** What they were called, if their kind goes by name. */
  who?: string[];
  /** Left standing where they died, and what is scratched on it. */
  last?: { thing: ThingId; text: string };
}

/** Every group of a realm, and the next id to give. */
export interface Groups {
  list: Group[];
  next: number;
  fallen?: Fallen[];
  /** Ships whose company was lost far from anyone, afloat still for whoever finds them first. */
  adrift?: Derelict[];
}

/** What is left of a lost ship: where she drifts, what of her goods is still aboard, and what came upon her. Built near a traveller. */
export interface Derelict {
  name: string;
  thing: ThingId;
  at: Vec2;
  goods?: ItemStack[];
  /** What did it, when it was not the sea: another ship ('foes'), or a creature of it (its thing id). */
  by?: string;
  /** Gone down for good at this tick. */
  until: number;
  /** About for real now: her id. */
  live?: number;
}

/** How groups of one way are kept near travellers (rules.groups.ways). Metres. */
export interface GroupWayRules {
  /** Built when a traveller in the land comes this near, folded back once nobody is within `fold`; at most `most` at once, nearest first. */
  show: number;
  fold: number;
  most: number;
  /** A called group (the cheat) is set this far to the side of whoever called. */
  call: number;
  /** Townsfolk speak of groups this near. */
  talk: number;
  /** A fare-paying traveller this near the group (or aboard its ship) is with it. */
  board: number;
}

/** How groups are kept (rules.groups). */
export interface GroupRules {
  /** Ticks between looks at every group (legs, arrivals, who comes near). */
  every: number;
  ways: Readonly<Record<string, GroupWayRules>>;
  /** Share of each kind of goods in its home town's stores a group may carry off as cargo (the town keeps the rest). */
  spare: number;
  /** Pieces of arms bought off travellers a trading journey takes along from its home's stores, to sell where it goes. */
  arms: number;
  /** Most people of all groups about at once (a ship's company, a band's members), the nearest groups first: what costs, not how many groups. */
  bodies: number;
  /** A place raid near a traveller comes from a raider group within `reach` of it; one bound for a place with a traveller within `near` leaves it to the live raid. */
  raid: { reach: number; near: number };
  /** Shows, in the tavern at these `parts` of the day: ticks between looks, how far folk come from, the ring they stand in round the players (m), how safe the place must feel for folk to come out. */
  show: { every: number; reach: number; ring: readonly [number, number]; safe: number; parts: readonly DayPart[] };
  /** Ships: their share of full speed far off, how near is there, seconds a ship waits for its crew ashore, cloud cruising heights. */
  ship: { pace: number; near: number; recall: number; clouds: readonly [number, number] };
  /**
   * Ships lost at sea: at most `most` left adrift for `days`, built when a traveller is within `show`, `planks` of her side gone, `rags` of her sail torn, and this full of water;
   * `kept`: share of her goods still aboard, `left`: when another ship robbed her; `signs`: what lies about her, by what did it ('sea', 'foes', a creature). Crews stay in when it rains harder than `keepsIn`
   * (times their `bold`), and the worst storm makes a voyage `peril` times likelier again to end badly.
   */
  adrift: { most: number; days: number; show: number; planks: number; rags: number; flood: readonly [number, number]; kept: number; left: number; signs: Readonly<Record<string, readonly ItemId[]>>; keepsIn: number; peril: number };
  /** A band about that gets no `gain` m nearer in `looks` looks tries another road; stuck again `back` times, it turns back (on its way home: camps there). */
  stuck: { gain: number; looks: number; back: number };
  /** Visitors who come to trade: how far round where they come in sellers are looked for, how near they stand to deal, ticks between offers. */
  deal: { reach: number; near: number; every: number };
  /**
   * Paid passage (sim/social/passage.ts): a group waits for a fare not yet with it while they are within `wait` m, a
   * `step` of game minutes at a time and `hold` game hours at most; each silver paid eases its coin need by `ease`.
   */
  fares: { wait: number; step: number; hold: number; ease: number };
}

/** A way of being about near a traveller (wired in sim/simLoop.ts): builds a group where its record says, keeps it (false: a record again, or lost). */
export interface GroupWay {
  make(ctx: SimContext, g: Group): boolean;
  keep(ctx: SimContext, g: Group, players: readonly Entity[]): boolean;
}

/** True for a well-formed Groups from a save or another computer (anything else is dropped and the groups start anew). */
export function isGroups(v: unknown): v is Groups {
  if (typeof v !== 'object' || v === null) return false;
  const { list, next } = v as { list?: unknown; next?: unknown };
  const n = (x: unknown): boolean => typeof x === 'number' && Number.isFinite(x);
  const pt = (x: unknown): boolean => typeof x === 'object' && x !== null && n((x as Vec2).x) && n((x as Vec2).y);
  return (
    Number.isInteger(next) &&
    Array.isArray(list) &&
    (v as Groups).adrift?.every((d) => pt(d?.at) && typeof d.thing === 'string' && n(d.until)) !== false &&
    list.length <= 512 &&
    list.every((g: unknown) => {
      if (typeof g !== 'object' || g === null) return false;
      const o = g as Record<string, unknown>;
      return Number.isInteger(o.id) && typeof o.kind === 'string' && typeof o.name === 'string' && typeof o.journey === 'string' && (o.stage === 'out' || o.stage === 'there') &&
        pt(o.home) && pt(o.from) && pt(o.to) && n(o.start) && n(o.end) && (o.high === undefined || n(o.high)) && (o.live === undefined || Array.isArray(o.live)) && typeof o.needs === 'object' && o.needs !== null;
    })
  );
}
