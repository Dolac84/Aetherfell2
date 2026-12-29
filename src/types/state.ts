import type { Groups } from './groups';
import type { Ledger, PlaceNote } from './places';
import type { Heart } from './hearts';
import type { Chunk, TileAccess } from './tiles';
import type { Entity } from './entities';
import type { Content, FactionId, ItemId, RealmId, ThingId } from './defs';
import type { EffectRequest } from './effects';
import type { SimEvent } from './events';
import type { JournalEntry, Location, Quest, WeatherState } from './world';
import type { LooseStack } from './items';
import type { MatterAccess } from './matter';
import type { WorldCheats } from './cheats';
import type { PassageRef, StructureDef, StructureReport, StructureSite, Volume } from './volume';

export const TICK_RATE = 20;
export const TICK_DT = 1 / TICK_RATE;

/** Requests between systems. A producer pushes; the owning system drains it each tick. */
export interface SimQueues {
  /** Everything that harms, heals, heats, soaks, shoves… — applied by the effects system. */
  effects: EffectRequest[];
  /** Interactions: a player poked something at a tile/entity. Cleared at the end of the tick. */
  /** `z`: the cell height of a door of the 3D layer (left out: the ground). */
  use: { player: number; tileX: number; tileY: number; z?: number; entity: number | null }[];
  /** Deaths with credit. Cleared at the end of the tick. */
  kills: { killer: number; def: ThingId; victim: number; /** It burned in a fire `killer` lit (who may be far off by then). */ burnt?: true }[];
  /** A party taking a way into another realm (the sim loop swaps the realms after the systems have run). */
  /** `wiped`: carried off by a party wipe, so no way back is raised where they wake (they must find a real one). */
  /** `magic`: carried by a spell or scroll (no way back is raised; `z` set, they land on that very spot, even in the same realm). */
  /** `near`: a scroll's: whoever stands near the reader goes, the rest stay. */
  /** `passage`: walked through a passage; its twin is met (raised if need be) in the other realm and the party walks on. */
  travel: { to: RealmId; x: number; y: number; by: number; wiped?: boolean; magic?: boolean; near?: boolean; lamp?: number; z?: number; passage?: PassageRef; /** Through a hole between the realms: who is in it (they go on through the air; the rest of the party follows on foot). */ through?: number[] }[];
  /** Things called to a spot (a horn calling the airship): their own system answers. Cleared at the end of the tick. */
  /** `horn`: the item blown (its `#deed` names the one craft it calls; none: the nearest of the kind, for cheats and checks). */
  calls: { thing: ThingId; x: number; y: number; by: number; horn?: ItemId }[];
  /** What happened to the land's places this tick, for their records (sim/places). Cleared once applied. */
  places: PlaceNote[];
}

/** One way taken into another realm (an entry of `SimQueues.travel`). */
export type TravelTicket = SimQueues['travel'][number];

/**
 * Travellers who left this realm while others stayed (a party that parts): their characters, whoever went with them
 * and what they carried, taken out of the realm as they were, for the realm they went to (`arrive` sets them down there).
 */
export interface Departure {
  ticket: TravelTicket;
  from: RealmId;
  tick: number;
  /** The travellers' characters, by player id. */
  players: Record<string, Entity>;
  /** Hired folk who went along and everything any of them carried. */
  things: Entity[];
}

/**
 * What a realm keeps while the party is somewhere else: its tiles, cells, things, places and the clocks
 * on them. Exactly the fields of SimState that describe "the world around you" — swapping realms swaps
 * these in and out and nothing else, so every system works unchanged in every realm.
 */
export interface RealmWorld {
  chunks: Map<number, Chunk>;
  volume: Volume;
  /** Everything but the travellers (who are in the active realm's `entities` along with it). */
  entities: Entity[];
  burning: number[];
  damp: number[];
  temp: [number, number][];
  later: [number, number][];
  tileWear: [number, number][];
  regions: number[];
  locations: Location[];
  /** Its travelling groups (sim/groupClock.ts). */
  groups?: Groups;
  /** When the party left (sim tick): the realm catches up on this much time when they come back. */
  leftAt: number;
}

export interface SimState {
  version: number;
  seed: number;
  tick: number;
  rng: number;
  nextEntityId: number;
  entities: Map<number, Entity>;
  /** People and things of places far from everyone, by place id: out of the live world until someone comes near
   * (sim/world/placeSleep.ts). Never saved or sent on its own: saves and realm changes put them back in `entities`. */
  asleep: Map<number, Entity[]>;
  /** peer id → entity id */
  players: Record<string, number>;
  chunks: Map<number, Chunk>;
  /** The realm the party is in; the fields below (chunks, volume, entities, places…) describe it. */
  realm: RealmId;
  /** The other realms, set aside as they were left. */
  stash: Record<RealmId, RealmWorld>;
  /** Passes of the realm just entered still to catch up on the time it was left (a few run each tick, `travel.ts`). */
  catchUp?: number;
  /** The 3D layer: floors above floors, roofs, stairs, bridges. */
  volume: Volume;
  /** Tile keys changed this tick (emitted as tileChanged events). */
  tileChanges: Set<number>;
  /** Tile keys currently on fire. */
  burning: Set<number>;
  /** Tile keys with local wetness that is drying out. */
  damp: Set<number>;
  /** Temperature of spots warmer or colder than their surroundings (spot key -> degrees, 0 = surroundings; absent = 0). */
  temp: Map<number, number>;
  /** Tiles that change by themselves (ash greening over): tile key → tick when it turns. */
  later: Map<number, number>;
  /** Damage on breakable tiles (doors, fences…): tile key → wear taken so far. It mends over time. */
  tileWear: Map<number, number>;
  locations: Location[];
  /** Region keys whose locations are registered. */
  regions: Set<number>;
  weather: WeatherState;
  /** World-wide debug cheats (frozen minds, day speed). Optional: absent = none. */
  cheats?: WorldCheats;
  /** How each faction feels about each other one, -1..1. */
  factions: Record<FactionId, Record<FactionId, number>>;
  journal: JournalEntry[];
  quests: Quest[];
  nextQuestId: number;
  /**
   * Characters of travellers who are not here right now (they left, or the world was loaded
   * without them), by their player id. Joining again with the same id brings them back as they were.
   */
  absent: Record<string, Entity>;
  /** Homes travellers claimed by setting down a bed or hearth they made (missing in older saves). */
  homes?: Home[];
  /** Travelling groups of the realm the party is in (sim/groupClock.ts), host only but for ships' legs; absent until the first are known. */
  groups?: Groups;
  /** The land realm's town records (sim/places), host only; absent until something happens at a place. */
  ledger?: Ledger;
  /** Who is behind each burning spot (spot key -> who lit the fire it caught from). Never saved: a fire does not outlast its story by much. */
  lit?: Map<number, number>;
  /** Fresh prints in soft ground that eyes and noses can read (sim/trails.ts): tile key -> the last one pressed there. Never saved: they fill in within `TRACKS.life`. */
  trails?: Map<number, TrailPrint>;
  /** Wild beasts left in each stretch of land (sim/herds.ts): key -> [count, tick it was last counted]; host only. */
  herds?: Record<string, [number, number]>;
  /** The hearts of the wonders the party has come within sight of, and where each is now (sim/world/hearts.ts). */
  hearts?: Heart[];
  /** Spots of the land built or tilled by travellers (spot key): theirs, never a town's (sim/whose.ts). */
  laid?: Record<string, 1>;
  /** The code friends join this world by while it is hosted: kept with the save, so a save host that reloads opens
   * the same door and its party finds it again. */
  partyCode?: string;
  queues: SimQueues;
}

export interface Rng {
  next(): number;
  range(a: number, b: number): number;
  int(n: number): number;
  chance(p: number): boolean;
  pick<T>(arr: readonly T[]): T;
}

export interface SpatialQuery {
  /** Entities whose centre lies within r of (x, y). */
  near(x: number, y: number, r: number): Entity[];
  /** Every thing that acts (has `actor`), moves, is held, is in flight, is a spell or a craft, as of the start of this tick: systems for doers
   *  and movers walk this instead of every thing (a city's thousands of resting props cost them nothing). */
  lively(): readonly Entity[];
  /** The rest whose turn it is this tick ((tick + id) % rules.lod.rest === 0): with lively(), all a system that looks at
   *  resting things now and then needs to walk. */
  resting(): readonly Entity[];
  /** Things whose kind does something by itself where it stands (`reactsByItself`), and things on a chain or rope. Made at the
   *  start of a step: what gains a status or a chain within it is on them from the next. */
  reacting(): readonly Entity[];
  tethered(): readonly Entity[];
}

export type SpawnInit = Partial<Omit<Entity, 'id' | 'def' | 'pos'>>;

/** Everything a system may use. Built by simLoop — systems never import each other. */
export interface SimContext {
  state: SimState;
  tiles: TileAccess;
  /** Stuff at a place, ground or 3D cell alike: fire, wet, oil, soot, wear, material. Use this, not tiles, for anything that happens TO matter. */
  matter: MatterAccess;
  query: SpatialQuery;
  rng: Rng;
  emit(e: SimEvent): void;
  /** Everything emitted so far this tick: a system late in the order reacts to what the others did (barks). */
  readonly heard: readonly SimEvent[];
  /** Creates an entity from a thing definition. */
  spawn(thing: ThingId, x: number, y: number, init?: SpawnInit): Entity;
  /** Tumbles items out into the world as loose objects. */
  /** Spills items as loose things; `site` marks them a place's own (taking them is theft). */
  dropItems(x: number, y: number, z: number, items: readonly LooseStack[], site?: number): void;
  /** Breaks an item here: its `onBreak` burst lands on the spot and what it breaks into tumbles out (`by` caused it). */
  breakItem(item: ItemId, x: number, y: number, z: number, by: number | null, entity?: number): void;
  /** Raises a building from a recipe into the 3D layer. */
  build(def: StructureDef, site: StructureSite, seed?: number): StructureReport;
  /** Every definition registry. */
  content: Content;
  dt: number;
  /** Near enough a player for things here to act (rules.awake). Far things sleep: their ground may not be loaded, and
   * reading it would build it again every time the world forgets it. */
  awake(x: number, y: number): boolean;
  /** A party may part here: a way takes whoever stands near it and the others stay (they need not all gather first). */
  readonly parting?: boolean;
  /** Ticks between looks for a thing here (rules.lod.pace): 1 beside a player, more further out. Brains and the like
   * scale their own waits by it, so a city of hundreds costs about what the few people round you cost. */
  every(x: number, y: number): number;
}

export type SimSystem = (ctx: SimContext) => void;

export function emptyQueues(): SimQueues {
  return { effects: [], use: [], kills: [], travel: [], calls: [], places: [] };
}

/** A spot claimed as home: who it belongs to (player ids), how far it reaches, and whether a town's guard watches it. */
export interface Home {
  realm: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  owners: string[];
  guarded: boolean;
  /** When a traveller was last by it (tick): long empty, it is the likelier to be found with raiders in it. */
  seen?: number;
}

/** One print in the ground: who left it, when, where (its tile's middle) and how deep it was pressed (the ground's `print.dent`). */
export interface TrailPrint {
  by: number;
  at: number;
  x: number;
  y: number;
  realm: string;
  dent: number;
}
