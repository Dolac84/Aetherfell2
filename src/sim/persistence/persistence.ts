import { strFromU8, strToU8, unzlibSync, zlib, zlibSync } from 'fflate';
import type { Chunk, ShownState, Entity, Heart, Home, JournalEntry, Ledger, Location, Quest, RealmId, RealmWorld, SimState, Groups, Volume, VolumeBrick, VolumeBrickData, WeatherState, FactionId } from '../../types';
import { SHOWN_STATES, emptyQueues, isLedger, isGroups, packKey } from '../../types';
import { CONTENT } from '../../content';
import { keepFolk } from './keepFolk';

/** Version 3: players know runes and carry a prepared spell. Older saves are refused. */
export const SAVE_VERSION = 3;

/** A changed chunk as saved. A state that is nowhere on it is left out. */
export interface SavedChunk extends Partial<Record<ShownState, number[]>> {
  cx: number;
  cy: number;
  kind: number[];
  fuel: number[];
  door?: number[];
}

/** A realm the party is not in, as saved: the same pieces as the active world. */
interface SavedRealm {
  chunks: SavedChunk[];
  volume: VolumeBrickData[];
  entities: Entity[];
  burning: number[];
  damp: number[];
  temp: [number, number][];
  later: [number, number][];
  wear: [number, number][];
  regions: number[];
  locations: Location[];
  leftAt: number;
  groups?: Groups;
}

interface SaveFile {
  version: number;
  seed: number;
  tick: number;
  rng: number;
  nextEntityId: number;
  entities: Entity[];
  players: Record<string, number>;
  chunks: SavedChunk[];
  burning: number[];
  damp: number[];
  temp: [number, number][];
  later?: [number, number][];
  /** Damage on doors and the like (added after version 3; older saves simply have none). */
  wear?: [number, number][];
  regions: number[];
  locations: Location[];
  weather: WeatherState;
  factions: Record<FactionId, Record<FactionId, number>>;
  journal: JournalEntry[];
  quests: Quest[];
  nextQuestId: number;
  homes?: Home[];
  /** The land realm's travelling groups (older saves start their own). */
  groups?: Groups;
  ledger?: Ledger;
  herds?: Record<string, [number, number]>;
  laid?: Record<string, 1>;
  hearts?: Heart[];
  /** Characters of travellers who were not present (added after version 3; older saves have none). */
  absent?: Record<string, Entity>;
  /** The 3D layer, a brick at a time (added after version 3; older saves have none). */
  volume?: VolumeBrickData[];
  /** Which realm the party is in (added later; older saves are all surface). */
  realm?: RealmId;
  /** The realms the party has left, as they were. */
  stash?: Record<RealmId, SavedRealm>;
  /** The co-op code this world was last hosted by (added later). */
  partyCode?: string;
}

const filled = (a: Uint8Array): number[] | undefined => (a.some((v) => v !== 0) ? Array.from(a) : undefined);

function packChunk(c: Chunk): SavedChunk {
  const out: SavedChunk = { cx: c.cx, cy: c.cy, kind: Array.from(c.kind), fuel: Array.from(c.fuel) };
  for (const s of [...SHOWN_STATES, 'door'] as const) {
    const v = filled(c[s]);
    if (v) out[s] = v;
  }
  return out;
}

export function packChunks(chunks: ReadonlyMap<number, Chunk>): SavedChunk[] {
  return [...chunks.values()].filter((c) => c.dirty).map(packChunk);
}

/** Each changed chunk's saved text, kept until it changes again (its `version`), so a save writes out only what is new. */
const texts = new WeakMap<Chunk, { version: number; text: string }>();

function chunkText(c: Chunk): string {
  let t = texts.get(c);
  if (t?.version !== c.version) texts.set(c, (t = { version: c.version, text: JSON.stringify(packChunk(c)) }));
  return t!.text;
}

/** The same for each brick of the 3D layer, by its `rev`: a town or a wonder left as it was costs a save nothing. One on
 * fire is always written anew, since fuel burned away does not raise its `rev`. */
const brickTexts = new WeakMap<VolumeBrick, { rev: number; text: string }>();

function volumeText(v: Volume): string {
  const out: string[] = [];
  for (const [, b] of v.eachBrick()) {
    let t = brickTexts.get(b);
    if (t?.rev !== b.rev || b.matter?.fire.some((f) => f > 0)) brickTexts.set(b, (t = { rev: b.rev, text: JSON.stringify(v.exportBrick(b)) }));
    out.push(t!.text);
  }
  return `[${out.join(',')}]`;
}

/** The JSON of `rest` with these chunks as its `chunks` and this 3D layer as its `volume`. */
function withLand(chunks: ReadonlyMap<number, Chunk>, volume: Volume, rest: object): string {
  const list = [...chunks.values()].filter((c) => c.dirty).map(chunkText);
  return `{"chunks":[${list.join(',')}],"volume":${volumeText(volume)},${JSON.stringify(rest).slice(1)}`;
}

export function unpackChunks(list: SavedChunk[], seed: number, realm: RealmId, regen: Regen): Map<number, Chunk> {
  const chunks = new Map<number, Chunk>();
  for (const sc of list) {
    const c = regen(seed, sc.cx, sc.cy, realm);
    c.kind.set(sc.kind);
    c.fuel.set(sc.fuel);
    for (const s of [...SHOWN_STATES, 'door'] as const) {
      const v = sc[s];
      if (v) c[s].set(v);
      else c[s].fill(0);
    }
    c.dirty = true;
    c.version = 1;
    chunks.set(packKey(sc.cx, sc.cy), c);
  }
  return chunks;
}

export type Regen = (seed: number, cx: number, cy: number, realm: RealmId) => Chunk;

/** Only changed chunks are stored — everything else regrows from the seed. */
export function serialize(state: SimState): Uint8Array {
  return zlibSync(strToU8(saveText(state)), { level: 6 });
}

/** As `serialize`, but squeezed off the main thread (a worker in the browser): most of a save's time is the squeezing,
 * which would otherwise freeze the game for a moment each autosave. The world is read at once; `done` gets null on failure. */
export function serializeSoon(state: SimState, done: (bytes: Uint8Array | null) => void): void {
  const text = strToU8(saveText(state));
  zlib(text, { level: 6 }, (err, out) => done(err ? null : out));
}

/** The save file as text (what `serialize` squeezes). */
function saveText(state: SimState): string {
  const kept = keepFolk(CONTENT, [...state.entities.values(), ...[...state.asleep.values()].flat()], state.locations);
  const stash: string[] = [];
  for (const [id, w] of Object.entries(state.stash)) {
    const set: Omit<SavedRealm, 'chunks' | 'volume'> = {
      entities: w.entities.filter((e) => !e.dead),
      burning: w.burning,
      damp: w.damp,
      temp: w.temp,
      later: w.later,
      wear: w.tileWear,
      regions: w.regions,
      locations: w.locations,
      ...(w.groups ? { groups: w.groups } : {}),
      leftAt: w.leftAt,
    };
    stash.push(`${JSON.stringify(id)}:${withLand(w.chunks, w.volume, set)}`);
  }
  const file: Omit<SaveFile, 'chunks' | 'volume' | 'stash'> = {
    version: SAVE_VERSION,
    seed: state.seed,
    tick: state.tick,
    rng: state.rng,
    nextEntityId: state.nextEntityId,
    entities: kept.entities,
    players: state.players,
    burning: [...state.burning],
    damp: [...state.damp],
    temp: [...state.temp],
    later: [...state.later],
    wear: [...state.tileWear],
    regions: [...state.regions],
    locations: kept.locations,
    weather: state.weather,
    factions: state.factions,
    journal: state.journal,
    quests: state.quests,
    homes: state.homes ?? [],
    ...(state.groups ? { groups: state.groups } : {}),
    ...(state.ledger ? { ledger: state.ledger } : {}),
    ...(state.herds ? { herds: state.herds } : {}),
    ...(state.laid ? { laid: state.laid } : {}),
    ...(state.hearts ? { hearts: state.hearts } : {}),
    nextQuestId: state.nextQuestId,
    absent: state.absent,
    realm: state.realm,
    partyCode: state.partyCode,
  };
  return `${withLand(state.chunks, state.volume, file).slice(0, -1)},"stash":{${stash.join(',')}}}`;
}

function isSaveFile(v: unknown): v is SaveFile {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    o.version === SAVE_VERSION &&
    typeof o.seed === 'number' &&
    typeof o.tick === 'number' &&
    Array.isArray(o.entities) &&
    Array.isArray(o.chunks) &&
    typeof o.weather === 'object' &&
    typeof o.players === 'object' &&
    // Read straight into the world, so a save without them would build half a world: refuse it.
    typeof o.rng === 'number' &&
    typeof o.factions === 'object' &&
    o.factions !== null
  );
}

/** Things whose kind has left the game (the old press-E stairs) stay behind with the save; limbs once only counted, not told apart, are whole again. */
const known = (list: Entity[]): Entity[] => {
  for (const e of list) for (const k of ['severed', 'limbHarm'] as const) if (Object.values(e[k] ?? {}).some((v) => !Array.isArray(v))) delete e[k];
  return list.filter((e) => e.def in CONTENT.things);
};

/**
 * Rebuilds a state from bytes. `regen` regrows a pristine chunk from the seed so saved
 * values can be laid over it (heights are never stored).
 */
export function deserialize(bytes: Uint8Array, regen: Regen, makeVolume: () => Volume): SimState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(unzlibSync(bytes)));
  } catch {
    return null;
  }
  if (!isSaveFile(parsed)) return null;
  const f = parsed;
  const realm = typeof f.realm === 'string' ? f.realm : 'overworld';
  const chunks = unpackChunks(f.chunks, f.seed, realm, regen);
  const stash: Record<RealmId, RealmWorld> = {};
  for (const [id, w] of Object.entries(f.stash ?? {})) {
    stash[id] = {
      chunks: unpackChunks(w.chunks, f.seed, id, regen),
      volume: loadVolume(makeVolume(), w.volume),
      entities: known(w.entities),
      burning: w.burning,
      damp: w.damp,
      temp: w.temp,
      later: w.later,
      tileWear: w.wear,
      regions: w.regions,
      locations: w.locations,
      ...(isGroups(w.groups) ? { groups: w.groups } : {}),
      leftAt: w.leftAt,
    };
  }
  return {
    version: f.version,
    seed: f.seed,
    tick: f.tick,
    rng: f.rng,
    nextEntityId: f.nextEntityId,
    entities: new Map(known(f.entities).map((e) => [e.id, e])),
    asleep: new Map(),
    players: f.players,
    chunks,
    realm,
    stash,
    volume: loadVolume(makeVolume(), f.volume),
    tileChanges: new Set(),
    burning: new Set(f.burning),
    damp: new Set(f.damp),
    temp: new Map(Array.isArray(f.temp) ? f.temp : []),
    later: new Map(Array.isArray(f.later) ? f.later : []),
    tileWear: new Map(Array.isArray(f.wear) ? f.wear : []),
    regions: new Set(f.regions),
    locations: f.locations,
    weather: f.weather,
    factions: f.factions,
    journal: f.journal,
    quests: f.quests,
    homes: Array.isArray(f.homes) ? f.homes : [],
    ...(isGroups(f.groups) ? { groups: f.groups } : {}),
    ...(isLedger(f.ledger) ? { ledger: f.ledger } : {}),
    ...(typeof f.herds === 'object' && f.herds !== null ? { herds: f.herds } : {}),
    ...(typeof f.laid === 'object' && f.laid !== null ? { laid: f.laid } : {}),
    ...(Array.isArray(f.hearts) ? { hearts: f.hearts } : {}),
    nextQuestId: f.nextQuestId,
    absent: typeof f.absent === 'object' && f.absent !== null ? f.absent : {},
    partyCode: typeof f.partyCode === 'string' && /^[A-Z0-9]{6}$/.test(f.partyCode) ? f.partyCode : undefined,
    queues: emptyQueues(),
  };
}

export function loadVolume(v: Volume, bricks: VolumeBrickData[] | undefined): Volume {
  if (Array.isArray(bricks)) for (const b of bricks) v.importBrick(b);
  v.takeDirty();
  return v;
}

/** The browser key of save slot `n` (slot 1 keeps the old key); its backup is the same key with `.backup`. */
export function saveKey(n: number): string {
  return n <= 1 ? 'no-grave-but-the-road.save' : `no-grave-but-the-road.save.${n}`;
}

/** Puts a serialized world in a save slot, the save it replaces kept as that slot's backup; false when it cannot (storage full or blocked). */
export function storeSave(bytes: Uint8Array, key = saveKey(1)): boolean {
  try {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const old = localStorage.getItem(key);
    try {
      if (old) localStorage.setItem(`${key}.backup`, old);
    } catch {
      // No room for the backup as well: the new save still goes in.
    }
    const b64 = btoa(bin);
    try {
      localStorage.setItem(key, b64);
    } catch {
      // The older backup is what takes the room: the newest world matters more.
      localStorage.removeItem(`${key}.backup`);
      localStorage.setItem(key, b64);
    }
    return true;
  } catch {
    return false;
  }
}

/** A load gives the world (and `note` when it came from the backup), or the plain sentence to show instead. */
export type LoadResult = { state: SimState; failure: null; note?: string } | { state: null; failure: string };

function bytesOf(b64: string | null): Uint8Array | null {
  if (!b64) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    // Damaged: kept as an empty save, so the load says so instead of "no save".
    return new Uint8Array(0);
  }
}

/** The saves localStorage holds under `key`; `forget` drops them, unless the newest has changed since. */
export function localSaves(key: string): { newest: Uint8Array | null; backup: Uint8Array | null; forget: () => void } {
  try {
    const b64 = localStorage.getItem(key);
    return {
      newest: bytesOf(b64),
      backup: bytesOf(localStorage.getItem(`${key}.backup`)),
      forget: () => {
        if (localStorage.getItem(key) !== b64) return;
        localStorage.removeItem(key);
        localStorage.removeItem(`${key}.backup`);
      },
    };
  } catch {
    return { newest: null, backup: null, forget: () => undefined };
  }
}

/** Opens the first of `saves` (newest first) that can be read. */
export function openSaved(saves: readonly Uint8Array[], regen: Regen, makeVolume: () => Volume): LoadResult {
  if (!saves.length) return { state: null, failure: 'There is no save to continue from.' };
  for (const [n, bytes] of saves.entries()) {
    try {
      const state = deserialize(bytes, regen, makeVolume);
      if (state) return { state, failure: null, ...(n ? { note: 'The last save was damaged, so the one before it was opened.' } : {}) };
    } catch {
      // Damaged: the one before it, then.
    }
  }
  return { state: null, failure: 'That save is damaged or from an older version, so it cannot be opened.' };
}
