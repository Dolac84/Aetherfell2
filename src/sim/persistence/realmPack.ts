// One realm as it stands, to hand to the machine that runs it next: everything the save keeps, and what the save lets go
import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import type { Chunk, Entity, FactionId, Home, JournalEntry, Ledger, Location, Quest, RealmId, RealmWorld, SimState, Groups, Volume, VolumeBrickData, WeatherState, WorldCheats } from '../../types';
import { emptyQueues, isLedger, isGroups, unpackKey } from '../../types';
import { CONTENT } from '../../content';
import { type Regen, type SavedChunk, loadVolume, packChunks, unpackChunks } from './persistence';

/**
 * A save is made to be small: townsfolk with nothing lasting are left out, people of far places are woken, untouched
 * ground is regrown later. A realm handed to another machine must run on from the very tick it was frozen, as if it had
 * never moved, so a package keeps all of that too: every thing, the sleeping places as they sleep, which ground is
 * loaded. Other realms are not in it: one realm per package (docs/AUTHORITY.md).
 */
export const PACK_VERSION = 1;

export interface RealmPack {
  pack: number;
  seed: number;
  realm: RealmId;
  tick: number;
  rng: number;
  nextEntityId: number;
  catchUp?: number;
  players: Record<string, number>;
  absent: Record<string, Entity>;
  weather: WeatherState;
  cheats?: WorldCheats;
  factions: Record<FactionId, Record<FactionId, number>>;
  journal: JournalEntry[];
  quests: Quest[];
  nextQuestId: number;
  homes: Home[];
  groups?: Groups;
  ledger?: Ledger;
  herds?: SimState['herds'];
  laid?: SimState['laid'];
  hearts?: SimState['hearts'];
  entities: Entity[];
  asleep: [number, Entity[]][];
  /** Every loaded piece of ground, in the order the world holds them; the untouched ones are regrown from the seed. */
  loaded: number[];
  /** Ground changed since it grew. */
  chunks: SavedChunk[];
  volume: VolumeBrickData[];
  burning: number[];
  damp: number[];
  temp: [number, number][];
  later: [number, number][];
  wear: [number, number][];
  regions: number[];
  locations: Location[];
}

/** The active realm as plain data, sharing nothing with the live state (safe to keep while the realm runs on). */
/** What the land's realm keeps beside its world: handed over, copied and saved with it, whoever runs it. A new such field of the state goes here. */
export const LAND = ['ledger', 'herds', 'laid', 'hearts'] as const;
type Land = Pick<SimState, (typeof LAND)[number]>;

/** The land's records, for its own realm only (none for any other). */
export function landOf(from: Land, realm: RealmId): Land {
  if (CONTENT.realms[realm]?.ground !== 'surface') return {};
  return Object.fromEntries(LAND.flatMap((k) => (from[k] ? [[k, from[k]]] : []))) as Land;
}

export function realmPackOf(state: SimState): RealmPack {
  const loaded = [...state.chunks.keys()];
  const pack: RealmPack = {
    pack: PACK_VERSION,
    seed: state.seed,
    realm: state.realm,
    tick: state.tick,
    rng: state.rng,
    nextEntityId: state.nextEntityId,
    players: state.players,
    absent: state.absent,
    weather: state.weather,
    factions: state.factions,
    journal: state.journal,
    quests: state.quests,
    nextQuestId: state.nextQuestId,
    homes: state.homes ?? [],
    ...landOf(state, state.realm),
    entities: [...state.entities.values()],
    asleep: [...state.asleep],
    loaded,
    chunks: packChunks(state.chunks),
    volume: state.volume.allBricks(),
    burning: [...state.burning],
    damp: [...state.damp],
    temp: [...state.temp],
    later: [...state.later],
    wear: [...state.tileWear],
    regions: [...state.regions],
    locations: state.locations,
    ...(state.groups ? { groups: state.groups } : {}),
  };
  if (state.catchUp !== undefined) pack.catchUp = state.catchUp;
  if (state.cheats !== undefined) pack.cheats = state.cheats;
  // One copy through text: nothing in the package is the live world's own object.
  return JSON.parse(JSON.stringify(pack)) as RealmPack;
}

export function packRealm(state: SimState): Uint8Array {
  return zipPack(realmPackOf(state));
}

/** A package squeezed to send. */
export function zipPack(p: RealmPack): Uint8Array {
  return zlibSync(strToU8(JSON.stringify(p)), { level: 6 });
}

export function readRealmPack(bytes: Uint8Array): RealmPack | null {
  let v: unknown;
  try {
    v = JSON.parse(strFromU8(unzlibSync(bytes)));
  } catch {
    return null;
  }
  return isRealmPack(v) ? v : null;
}

function isRealmPack(v: unknown): v is RealmPack {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    o['pack'] === PACK_VERSION &&
    typeof o['seed'] === 'number' &&
    typeof o['realm'] === 'string' &&
    typeof o['tick'] === 'number' &&
    typeof o['rng'] === 'number' &&
    typeof o['players'] === 'object' &&
    o['players'] !== null &&
    typeof o['factions'] === 'object' &&
    o['factions'] !== null &&
    ['entities', 'asleep', 'loaded', 'chunks', 'volume', 'burning', 'damp', 'temp', 'later', 'wear', 'regions', 'locations', 'journal', 'quests', 'homes'].every((k) => Array.isArray(o[k]))
  );
}

/** A world with the packed realm active and no other: what the machine that runs it next starts from. */
export function stateFromPack(p: RealmPack, regen: Regen, makeVolume: () => Volume): SimState {
  const changed = unpackChunks(p.chunks, p.seed, p.realm, regen);
  const chunks = new Map<number, Chunk>();
  for (const k of p.loaded) {
    const { x, y } = unpackKey(k);
    chunks.set(k, changed.get(k) ?? regen(p.seed, x, y, p.realm));
  }
  // Changed ground always comes back, listed or not (an older package, or one cut short).
  for (const [k, c] of changed) if (!chunks.has(k)) chunks.set(k, c);
  const state: SimState = {
    version: 3,
    seed: p.seed,
    tick: p.tick,
    rng: p.rng,
    nextEntityId: p.nextEntityId,
    entities: new Map(p.entities.map((e) => [e.id, e])),
    asleep: new Map(p.asleep),
    players: p.players,
    chunks,
    realm: p.realm,
    stash: {},
    volume: loadVolume(makeVolume(), p.volume),
    tileChanges: new Set(),
    burning: new Set(p.burning),
    damp: new Set(p.damp),
    temp: new Map(p.temp),
    later: new Map(p.later),
    tileWear: new Map(p.wear),
    regions: new Set(p.regions),
    locations: p.locations,
    weather: p.weather,
    factions: p.factions,
    journal: p.journal,
    quests: p.quests,
    nextQuestId: p.nextQuestId,
    absent: p.absent,
    homes: p.homes,
    ...(isGroups(p.groups) ? { groups: p.groups } : {}),
    ...(isLedger(p.ledger) ? { ledger: p.ledger } : {}),
    ...(p.herds ? { herds: p.herds } : {}),
    ...(p.laid ? { laid: p.laid } : {}),
    ...(p.hearts ? { hearts: p.hearts } : {}),
    queues: emptyQueues(),
  };
  if (p.catchUp !== undefined) state.catchUp = p.catchUp;
  if (p.cheats !== undefined) state.cheats = p.cheats;
  return state;
}

/** Whose character waits in `realm`: one set aside there, or (from before characters kept their realm) in the active one. */
function waitsIn(state: SimState, e: Entity, realm: RealmId): boolean {
  return (e.player?.leftIn ?? state.realm) === realm;
}

/**
 * The active realm, to hand to the friend who runs it from now on (src/party): as `realmPackOf`, but with only the
 * characters set aside in it, and those taken out of this world's (they wait there now). The realm itself stays loaded
 * here until the caller lets it go (`swapRealm` without keeping it, or `Simulation.enterPack`).
 */
export function packActive(state: SimState): RealmPack {
  const p = realmPackOf(state);
  p.absent = {};
  for (const [pid, e] of Object.entries(state.absent)) {
    if (!waitsIn(state, e, state.realm)) continue;
    if (e.player) e.player.leftIn = state.realm;
    p.absent[pid] = JSON.parse(JSON.stringify(e)) as Entity;
    delete state.absent[pid];
  }
  return p;
}

/**
 * A realm set aside here (`stash`), to hand to the friend who runs it from now on: taken out of the stash with the
 * characters waiting in it. Its ground goes as changed pieces only (the rest regrows where it is needed), so the friend
 * starts at once. Null if it is not set aside here.
 */
export function packStashed(state: SimState, realm: RealmId): RealmPack | null {
  const w = state.stash[realm];
  if (!w || realm === state.realm) return null;
  const absent: Record<string, Entity> = {};
  for (const [pid, e] of Object.entries(state.absent)) {
    if (e.player?.leftIn !== realm) continue;
    absent[pid] = e;
    delete state.absent[pid];
  }
  const away = Math.max(0, state.tick - w.leftAt);
  const pack: RealmPack = {
    pack: PACK_VERSION,
    seed: state.seed,
    realm,
    tick: state.tick,
    rng: state.rng,
    nextEntityId: state.nextEntityId,
    players: {},
    absent,
    weather: state.weather,
    factions: state.factions,
    journal: state.journal,
    quests: state.quests,
    nextQuestId: state.nextQuestId,
    homes: state.homes ?? [],
    ...landOf(state, realm),
    entities: w.entities,
    asleep: [],
    loaded: [],
    chunks: packChunks(w.chunks),
    volume: w.volume.allBricks(),
    burning: w.burning,
    damp: w.damp,
    temp: w.temp,
    later: w.later,
    wear: w.tileWear,
    regions: w.regions,
    locations: w.locations,
    ...(w.groups ? { groups: w.groups } : {}),
  };
  // Time went on there while nobody was in it (fires, rain): as the party's own swap into it would catch up.
  if (away > 0) pack.catchUp = Math.min(away, 200);
  if (state.cheats !== undefined) pack.cheats = state.cheats;
  delete state.stash[realm];
  return JSON.parse(JSON.stringify(pack)) as RealmPack;
}

/** A package as a world to keep or play here: the realm, its sleepers, and its characters (all set aside, in it). */
export interface PackedWorld {
  world: RealmWorld;
  asleep: [number, Entity[]][];
  /** Every character of the realm, the ones that were playing too: they join again to play here. */
  absent: Record<string, Entity>;
}

/** Opens a package into a world (changed ground only: the rest regrows where it is needed). */
export function worldOfPack(p: RealmPack, regen: Regen, makeVolume: () => Volume): PackedWorld {
  const entities = new Map(p.entities.map((e) => [e.id, e]));
  const absent: Record<string, Entity> = {};
  for (const [pid, e] of Object.entries(p.absent)) absent[pid] = e;
  for (const [pid, id] of Object.entries(p.players)) {
    const e = entities.get(id);
    if (!e?.player) continue;
    entities.delete(id);
    if (e.actor) e.actor.holding = null;
    e.player.dialogue = null;
    delete e.player.scene;
    absent[pid] = e;
  }
  for (const e of Object.values(absent)) if (e.player) e.player.leftIn = p.realm;
  const world: RealmWorld = {
    chunks: unpackChunks(p.chunks, p.seed, p.realm, regen),
    volume: loadVolume(makeVolume(), p.volume) as RealmWorld['volume'],
    entities: [...entities.values()],
    burning: p.burning,
    damp: p.damp,
    temp: p.temp,
    later: p.later,
    tileWear: p.wear,
    regions: p.regions,
    locations: p.locations,
    ...(isGroups(p.groups) ? { groups: p.groups } : {}),
    leftAt: p.tick,
  };
  return { world, asleep: p.asleep, absent };
}

/** A realm handed back with nobody left in it: set aside here (`stash`), its characters waiting in it. */
export function stashPack(state: SimState, p: RealmPack, regen: Regen, makeVolume: () => Volume): boolean {
  if (p.realm === state.realm) return false;
  const w = worldOfPack(p, regen, makeVolume);
  for (const [, list] of w.asleep) w.world.entities.push(...list);
  state.stash[p.realm] = w.world;
  Object.assign(state.absent, w.absent);
  Object.assign(state, landOf(p, p.realm));
  return true;
}
