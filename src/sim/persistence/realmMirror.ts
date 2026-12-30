// The save host's running copy of a realm another machine runs: now and then the runner sends what changed since last time
import { strFromU8, strToU8, unzlib, unzlibSync, zlib, zlibSync } from 'fflate';
import type { Chunk, Entity, RealmId, SimEvent, SimState, VolumeBrick, VolumeBrickData } from '../../types';
import { brickKey, packKey } from '../../types';
import { type SavedChunk, packChunks } from './persistence';
import { PACK_VERSION, LAND, type RealmPack, landOf } from './realmPack';

/** Fields sent whole, and only when they differ from what was sent last time. */
const WHOLE = ['players', 'absent', 'weather', 'cheats', 'catchUp', 'burning', 'damp', 'temp', 'later', 'wear', 'regions', 'locations', 'loaded', 'asleep', 'groups', ...LAND] as const;
type Whole = (typeof WHOLE)[number];

/** One copy's worth of changes: against copy `base` (-1: from nothing, everything is in it). */
export interface RealmCopyNews {
  copy: 1;
  realm: RealmId;
  seed: number;
  n: number;
  base: number;
  tick: number;
  rng: number;
  nextEntityId: number;
  /** Things new or changed since the base, live or asleep; an awake thing's `age` is as at tick 0 (add `tick`). */
  things: Entity[];
  /** Things in the base that are gone. */
  gone: number[];
  /** Changed ground (only ground that differs from the seed is ever kept). */
  chunks: SavedChunk[];
  /** Changed 3D bricks, and the keys of all there are (a brick emptied out is dropped). */
  bricks: VolumeBrickData[];
  brickKeys: number[];
  /** Of `WHOLE`, those that changed. */
  whole: Partial<Record<Whole, unknown>>;
}

function wholeOf(state: SimState): Record<Whole, unknown> {
  const land = landOf(state, state.realm);
  return {
    players: state.players,
    absent: state.absent,
    weather: state.weather,
    cheats: state.cheats ?? null,
    catchUp: state.catchUp ?? null,
    burning: [...state.burning],
    damp: [...state.damp],
    temp: [...state.temp],
    later: [...state.later],
    wear: [...state.tileWear],
    regions: [...state.regions],
    locations: state.locations,
    loaded: [...state.chunks.keys()],
    asleep: [...state.asleep].map(([place, folk]) => [place, folk.map((e) => e.id)]),
    groups: state.groups ?? null,
    ledger: land.ledger ?? null,
    herds: land.herds ?? null,
    laid: land.laid ?? null,
    hearts: land.hearts ?? null,
  };
}

/** A copy as the runner made it: the things stay as the text they were checked as, so nothing is written out twice. */
export interface RealmCopyTake {
  news: Omit<RealmCopyNews, 'things'>;
  things: string[];
}

/**
 * The runner's side. `take` is called between ticks (the world is still for it). Its cost is writing each thing out as
 * text once (about 10 ms for a megacity's 4,500 things on a slow machine) and comparing; ground and bricks are only
 * looked at when their change counters moved, and bricks the step already wrote out for friends (`heard`) are not
 * written again. Squeezing (`squeezeCopy`) runs off the main thread. Copies go in order on the sure road, so each
 * builds on the last; when the save host's copy has fallen out of step it asks, and `restart` makes the next one whole.
 */
export class RealmCopyWriter {
  private n = 0;
  private base = -1;
  private things = new Map<number, string>();
  private chunks = new Map<number, { c: Chunk; v: number }>();
  private bricks = new Map<number, { b: VolumeBrick; rev: number }>();
  /** Bricks as the step wrote them out for friends, with the change count they were written at. */
  private written = new Map<number, { data: VolumeBrickData; b: VolumeBrick; rev: number }>();
  private whole = new Map<Whole, string>();
  constructor(readonly realm: RealmId) {}

  restart(): void {
    this.base = -1;
    this.things.clear();
    this.chunks.clear();
    this.bricks.clear();
    this.whole.clear();
  }

  /** A step's events, as it ends: bricks it wrote out for friends are kept so a copy need not write them again. */
  heard(state: SimState, events: readonly SimEvent[]): void {
    if (state.realm !== this.realm || !events.some((e) => e.type === 'volumeChanged')) return;
    const bricks = new Map(state.volume.eachBrick());
    for (const e of events) {
      if (e.type !== 'volumeChanged') continue;
      const k = brickKey(e.brick.bx, e.brick.by, e.brick.bz);
      const b = bricks.get(k);
      if (b) this.written.set(k, { data: e.brick, b, rev: b.rev });
      else this.written.delete(k);
    }
  }

  take(state: SimState): RealmCopyTake {
    if (state.realm !== this.realm) throw new Error(`a copy of ${this.realm} taken from ${state.realm}`);
    const things: string[] = [];
    const now = new Map<number, string>();
    // Everything awake ages a tick every tick: written as its age at tick 0, a resting thing reads the same copy to copy.
    const note = (e: Entity, awake: boolean): void => {
      const age = e.age;
      if (awake) e.age = age - state.tick;
      const text = JSON.stringify(e);
      e.age = age;
      now.set(e.id, text);
      if (this.things.get(e.id) !== text) things.push(text);
    };
    for (const e of state.entities.values()) note(e, true);
    for (const folk of state.asleep.values()) for (const e of folk) note(e, false);
    const gone: number[] = [];
    for (const id of this.things.keys()) if (!now.has(id)) gone.push(id);
    this.things = now;

    const changed = new Map<number, Chunk>();
    const seenChunks = new Map<number, { c: Chunk; v: number }>();
    for (const [k, c] of state.chunks) {
      if (!c.dirty) continue;
      seenChunks.set(k, { c, v: c.version });
      const was = this.chunks.get(k);
      if (!was || was.c !== c || was.v !== c.version) changed.set(k, c);
    }
    this.chunks = seenChunks;

    const bricks: VolumeBrickData[] = [];
    const brickKeys: number[] = [];
    const seenBricks = new Map<number, { b: VolumeBrick; rev: number }>();
    for (const [k, b] of state.volume.eachBrick()) {
      brickKeys.push(k);
      seenBricks.set(k, { b, rev: b.rev });
      const was = this.bricks.get(k);
      if (was && was.b === b && was.rev === b.rev) continue;
      const w = this.written.get(k);
      bricks.push(w && w.b === b && w.rev === b.rev ? w.data : state.volume.exportBrick(b));
    }
    this.bricks = seenBricks;
    this.written.clear();

    const whole: Partial<Record<Whole, unknown>> = {};
    const all = wholeOf(state);
    for (const f of WHOLE) {
      const text = JSON.stringify(all[f]);
      if (this.whole.get(f) === text) continue;
      this.whole.set(f, text);
      whole[f] = JSON.parse(text);
    }

    const news: Omit<RealmCopyNews, 'things'> = {
      copy: 1,
      realm: this.realm,
      seed: state.seed,
      n: ++this.n,
      base: this.base,
      tick: state.tick,
      rng: state.rng,
      nextEntityId: state.nextEntityId,
      gone,
      chunks: packChunks(changed),
      bricks,
      brickKeys,
      whole,
    };
    this.base = news.n;
    return { news, things };
  }
}

/** The copy as text: the things go in as they were checked, last (see `RealmCopyTake`). */
export function copyText(take: RealmCopyTake): string {
  return `${JSON.stringify(take.news).slice(0, -1)},"things":[${take.things.join(',')}]}`;
}

export function packCopyNews(take: RealmCopyTake): Uint8Array {
  return zlibSync(strToU8(copyText(take)), { level: 6 });
}

/** As `packCopyNews`, squeezed off the main thread (a worker in the browser). */
export function squeezeCopy(take: RealmCopyTake, done: (bytes: Uint8Array | null) => void): void {
  zlib(strToU8(copyText(take)), { level: 6 }, (err, out) => done(err ? null : out));
}

export function readCopyNews(bytes: Uint8Array): RealmCopyNews | null {
  try {
    return copyFromText(strFromU8(unzlibSync(bytes)));
  } catch {
    return null;
  }
}

/** As `readCopyNews`, unsqueezed off the main thread; only reading the text is left to it (about 10 ms in a megacity). */
export function openCopy(bytes: Uint8Array, done: (news: RealmCopyNews | null) => void): void {
  unzlib(bytes, (err, out) => {
    if (err) return done(null);
    try {
      done(copyFromText(strFromU8(out)));
    } catch {
      done(null);
    }
  });
}

function copyFromText(text: string): RealmCopyNews | null {
  const v: unknown = JSON.parse(text);
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const ok =
    o['copy'] === 1 &&
    typeof o['realm'] === 'string' &&
    ['seed', 'n', 'base', 'tick', 'rng', 'nextEntityId'].every((k) => typeof o[k] === 'number') &&
    ['things', 'gone', 'chunks', 'bricks', 'brickKeys'].every((k) => Array.isArray(o[k])) &&
    typeof o['whole'] === 'object' &&
    o['whole'] !== null;
  return ok ? (v as RealmCopyNews) : null;
}

/** What the save host makes of a copy: taken in, out of step (ask for a whole one), or old news (ignore). */
export type CopyHeard = 'taken' | 'out of step' | 'old';

/**
 * The save host's side: the realm as of the last copy, as plain data. It costs nothing to keep (no ground is grown from
 * it) until it is needed: `pack()` gives the very package the runner would have made at that tick, for the next runner
 * when this one is lost, or for the save.
 */
export class RealmCopy {
  n = 0;
  tick = -1;
  private seed = 0;
  private rng = 0;
  private nextEntityId = 1;
  private things = new Map<number, Entity>();
  private chunks = new Map<number, SavedChunk>();
  private bricks = new Map<number, VolumeBrickData>();
  private brickKeys: number[] = [];
  private whole: Partial<Record<Whole, unknown>> = {};
  constructor(readonly realm: RealmId) {}

  /** Whether there is a copy at all yet. */
  get ready(): boolean {
    return this.n > 0;
  }

  hear(news: RealmCopyNews): CopyHeard {
    if (news.realm !== this.realm) return 'old';
    if (news.base === -1) {
      if (news.n <= this.n && this.ready) return 'old';
      this.things.clear();
      this.chunks.clear();
      this.bricks.clear();
      this.brickKeys = [];
      this.whole = {};
    } else if (news.base !== this.n) {
      return news.n <= this.n ? 'old' : 'out of step';
    }
    this.n = news.n;
    this.tick = news.tick;
    this.seed = news.seed;
    this.rng = news.rng;
    this.nextEntityId = news.nextEntityId;
    for (const id of news.gone) this.things.delete(id);
    for (const e of news.things) this.things.set(e.id, e);
    for (const c of news.chunks) this.chunks.set(packKey(c.cx, c.cy), c);
    for (const b of news.bricks) this.bricks.set(brickKey(b.bx, b.by, b.bz), b);
    const keep = new Set(news.brickKeys);
    for (const k of this.bricks.keys()) if (!keep.has(k)) this.bricks.delete(k);
    this.brickKeys = news.brickKeys;
    Object.assign(this.whole, news.whole);
    // Changed ground is never let go (worldLoad keeps it), so it is only ever added; `pack` keeps to what is loaded.
    return 'taken';
  }

  /** The realm as a package, with the shared record as the save host holds it (it is the save host's to give). */
  pack(shared: Pick<RealmPack, 'factions' | 'journal' | 'quests' | 'nextQuestId' | 'homes'>): RealmPack | null {
    if (!this.ready) return null;
    const w = this.whole;
    const asleepIds = (w.asleep as [number, number[]][] | undefined) ?? [];
    const sleeping = new Set<number>();
    const asleep: [number, Entity[]][] = asleepIds.map(([place, ids]) => [
      place,
      ids.flatMap((id) => {
        sleeping.add(id);
        const e = this.things.get(id);
        return e ? [e] : [];
      }),
    ]);
    const loaded = (w.loaded as number[] | undefined) ?? [];
    const pack: RealmPack = {
      pack: PACK_VERSION,
      seed: this.seed,
      realm: this.realm,
      tick: this.tick,
      rng: this.rng,
      nextEntityId: this.nextEntityId,
      players: (w.players as RealmPack['players'] | undefined) ?? {},
      absent: (w.absent as RealmPack['absent'] | undefined) ?? {},
      weather: w.weather as RealmPack['weather'],
      factions: shared.factions,
      journal: shared.journal,
      quests: shared.quests,
      nextQuestId: shared.nextQuestId,
      homes: shared.homes,
      entities: [...this.things.values()].filter((e) => !sleeping.has(e.id)).map((e) => ({ ...e, age: e.age + this.tick })),
      asleep,
      loaded,
      // In the order the realm holds them, so the package is the very one the runner would make.
      chunks: loaded.flatMap((k) => this.chunks.get(k) ?? []),
      volume: this.brickKeys.flatMap((k) => this.bricks.get(k) ?? []),
      burning: (w.burning as number[] | undefined) ?? [],
      damp: (w.damp as number[] | undefined) ?? [],
      temp: (w.temp as [number, number][] | undefined) ?? [],
      later: (w.later as [number, number][] | undefined) ?? [],
      wear: (w.wear as [number, number][] | undefined) ?? [],
      regions: (w.regions as number[] | undefined) ?? [],
      locations: (w.locations as RealmPack['locations'] | undefined) ?? [],
    };
    if (w.groups) pack.groups = w.groups as NonNullable<RealmPack['groups']>;
    if (w.catchUp !== null && w.catchUp !== undefined) pack.catchUp = w.catchUp as number;
    if (w.cheats !== null && w.cheats !== undefined) pack.cheats = w.cheats as NonNullable<RealmPack['cheats']>;
    Object.assign(pack, landOf(w as Parameters<typeof landOf>[0], this.realm));
    return JSON.parse(JSON.stringify(pack)) as RealmPack;
  }
}
