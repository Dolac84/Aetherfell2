// Needs (hunger, rest, coin...) and the errands that meet them: data read by the shared needs, behaviour and away-life systems
import type { Vec2 } from '../math';
import type { BehaviourKind } from './brains';
import type { ItemCategory } from './items';
import type { RealmId, RoleId, StatusId, ThingId } from './ids';

export type NeedId = string;

/** A place word where a need eases each game hour the person is there, maybe paying or earning coin by the hour. */
export interface NeedPlace {
  ease: number;
  pay?: number;
  earn?: number;
  /** Only with a fire burning by it. */
  fire?: true;
}

export interface NeedDef {
  /** How much it grows in a game day (needs run 0..1). */
  perDay: number;
  /** The same for townsfolk, where a town's stores set the pace (`goods.eat` portions a day); else `perDay`. */
  folk?: number;
  /** How much more a person wants each behaviour when this need is full: like x (1 + need x weight). */
  drives: Partial<Record<BehaviourKind, number>>;
  /** Routine place words where it eases ('work' = the first place of their morning routine). */
  at?: Record<string, NeedPlace>;
  /** What eases it wherever they are: other folk awake within `reach` m of them (`among`), or a job in hand (`busy`). */
  among?: NeedPlace & { reach: number };
  busy?: NeedPlace;
  /** How pressing it is, on the whole, for someone who has lived an ordinary day unseen (about: from nothing to twice this). */
  lived?: number;
}

/** Something a person sets out to do far from home when a need presses: a journey, a hunt, a way down. */
export interface ErrandDef {
  need: NeedId;
  /** Least the need must be to set out. */
  above: number;
  /** Another place along the road, a spot in the wild, or a way down into the underworld. */
  to: 'town' | 'wild' | 'below';
  /** How far out it looks (m), least and most. */
  range: [number, number];
  /** Game hours spent there. */
  stay: [number, number];
  /** Only people who like this behaviour at least this much go (the bold delve). */
  like?: { do: BehaviourKind; least: number };
  /** How much each of a person's likes draws them to it (a keen hunter hunts sooner than a homebody). */
  drawn?: Partial<Record<BehaviourKind, number>>;
  /** How much a job (role) draws them to it: the need may be that much less pressing (above / (1 + pull)). */
  jobs?: Partial<Record<RoleId, number>>;
  /** The spot is in another realm, through the way's `door` point (a way down). */
  realm?: RealmId;
  /** Laid at the spot when the party comes upon them there (kept as a trace after they go). */
  camp?: ThingId;
  /** Pulled behind them on the road while the party is near (a trader's handcart), loaded from `loot`. */
  cart?: { thing: ThingId; loot: string };
  /** How many of their prey are about when the party comes upon them at the spot. */
  quarry?: [number, number];
  /** In the wild: hunt an animal whose own drops hold this kind of item. */
  prey?: ItemCategory;
  /** In the wild: to where something grows that gives an item of this tag (a tile's yield). */
  grows?: string;
  /** Chance of never coming back at even odds; scaled by the danger met against the person's health and skills. */
  risk: number;
  /** Work done at the spot with a tool of this kind (a pick's 'quarry'): only those who carry one go; there they strike the rock that yields to it, the richest first, and pick up what it gives. */
  dig?: string;
  /** Below: what is found there (a loot table rolled at the depth reached). */
  loot?: string;
  /** Needs met once it is done. */
  eases: Record<NeedId, number>;
  /** Kinds of item sold for coin when there. */
  sell?: ItemCategory[];
  /** What they bring home to their place's store, by category (the rest stays in their bag). */
  store?: ItemCategory[];
  /** Most companions who go along (housemates, or those whose own needs call them to it). */
  band?: number;
  /** The deed they tell of afterwards (talk.gossip lines); the prey, or the place they went, is its `whom`. */
  story?: string;
}

export type ErrandStage = 'out' | 'there' | 'back' | 'lost';

/** A person's errand under way. The same data whether they are walking it in front of you or far away (sim/world/awayLife.ts). */
export interface Errand {
  kind: string;
  stage: ErrandStage;
  /** The way, from home to the spot (road points for a journey); out walks it forwards, back backwards. */
  way: Vec2[];
  /** Tick the stage began and is due to end (walking time at `rules.life.pace`, or the stay). */
  start: number;
  end: number;
  /** Next waypoint while walking it in the live world. */
  next: number;
  prey?: ThingId;
  /** How deep a way down they went (0..1). */
  deep?: number;
  /** The way's point where it passes into the errand's realm. */
  door?: number;
  /** The party has come upon them at the spot (its scene is laid once). */
  met?: boolean;
  /** Going as a party: the leader's id, their place in the file (0 leads) and how many go. */
  band?: { lead: number; slot: number; size: number };
}

/** Life while nobody is near (sim/world/awayLife.ts) and what saves keep of a place's people. */
export interface LifeRules {
  /** Ticks between needs updates, and between looks at those far away. */
  every: number;
  /** Ticks between each place deciding who sets out, how many it sends at most, and how many are out world-wide at most. */
  plan: number;
  send: number;
  out: number;
  /** Walking pace on an errand (m/s). */
  pace: number;
  /** How near its far end (m) a walker counts as having got there: their camp and quarry are laid only there. */
  scene: number;
  /** Share of health mended, and how much feelings fade towards nothing, each game hour away. */
  heal: number;
  fade: number;
  /** Feelings fainter than this are forgotten; a person with nothing lasting is remade from the seed instead of saved. */
  faint: number;
  /** Hours for an ordinary life out of sight to bring a person's needs near where it has them (content/needs.ts `lived`). */
  lives: number;
  /** Most people with something lasting a place keeps in a save (beyond those who must stay: hired, quests, errands, maimed). */
  keep: number;
  /** Side of the squares far things are filed in (m). */
  area: number;
  /** Parties: least feeling between companions, how much each companion shares the danger, and the walking gap (m). */
  band: { bond: number; share: number; gap: number };
}

/**
 * Travellers' own needs (rules.travel), only while the world's Traveller needs switch is on (sim/world/travelNeeds.ts).
 * Each need here but the chill one grows as townsfolk's do (its perDay in content/needs.ts) and eases by the same `sate`
 * food and beds; the chill one follows how cold it is where you stand. Past a stage's level you have its status, and
 * statuses slow stamina and healing (StatusDef rest and mend). Nothing here ever hurts.
 */
export interface TravelRules {
  /** Ticks between looks. */
  every: number;
  /** Stages of each need, lowest first: from `at` on, you have `status` (a higher stage takes the lower one's place). */
  stages: Record<NeedId, readonly { at: number; status: StatusId }[]>;
  /** The need that follows the land's chill (the frost on the screen reads the same numbers), and how fast it rises
   * toward it and falls back, per game hour. */
  chill: { need: NeedId; rise: number; fall: number; /** The most townsfolk ever feel (they know when to go in), and the air's chill by day from which they keep indoors. */ hardy: number; bitter: number; /** Share of the cold that gets to someone hard at a job. */ work: number };
  /** Full: food that eases only needs that are all below this is refused. */
  full: number;
}
