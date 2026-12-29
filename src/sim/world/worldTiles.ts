import type { BiomeId, Chunk, GroundMaker, ShownState, SimState, TileAccess, TileCellData, TileInfo, TileKind } from '../../types';
import { CHUNK_SIZE, SHOWN_STATES, TICK_RATE, Tile, packKey } from '../../types';
import { TILES } from '../../content/tiles';
import { CONTENT, YEAR } from '../../content';
import { FILMS, MATTER_STATES } from '../../content/matterStates';
import { SURFACES } from '../../content/surfaces';
import { floodAt, lieAt, seasonWarmth, yearIn, yearPhase } from '../../content/yearClock';
import { SeasonIce } from './seasonIce';
import { heatUp, landWarmth } from './climate';
import { chunkRows, emptyChunk } from './chunkgen';
import { buildSpansChunk } from './crossings';
import { generateLatticeChunk, roofLatticeChunk } from './underworld';
import type { Terrain } from './terrain';
import { underDepth } from './underDepth';

const CS = CHUNK_SIZE;
const HW = CHUNK_SIZE + 1;
/** The state the season lays by itself (snow). */
export const SEASON_STATE = SHOWN_STATES.find((s) => MATTER_STATES[s].season);

/**
 * The tile world: lazily generated chunks held in SimState, with change tracking.
 * Every write marks the chunk dirty (so it is saved) and records the tile (so it is synced).
 */
/** A bare bed is remembered this long (ticks) for a heart that may wake it (sim/ecology); by itself nothing comes up. */
const FALLOW = 24 * 60 * TICK_RATE;

export class WorldTiles implements TileAccess {
  /** The chunks last asked for, one a slot by its place in an 8 by 8 square: nearly every look at the land is answered here. */
  private readonly lately: (Chunk | null)[] = new Array<Chunk | null>(64).fill(null);
  /** Chunks being built a few rows a step (grow), by key, with the realm they belong to. */
  private growing = new Map<number, { realm: string; rows: Generator<void, Chunk> }>();
  /** While a step runs, reading ground not made yet never makes it (a stall; the world system makes ground, a few rows a
   * step): it reads as a stand-in, walled off at its rough height. Writes still make it. */
  peek = false;
  /** Other cores that make the land's chunks (null: all of it is made here). */
  maker: GroundMaker | null = null;
  private standIns = new Map<number, Chunk>();
  /** The land's own warmth at each looked-at chunk's four corners (a field kilometres across, so between them it is a straight line). */
  private warmths = new Map<number, readonly [number, number, number, number]>();

  /** The water without the season's ice, which is worked out from it. */
  private readonly bare = {
    info: (x: number, y: number): TileInfo => TILES[this.rawKind(x, y)],
    ground: (x: number, y: number): number => (this.loaded(x, y) ? this.ground(x, y) : Infinity),
    waterLevel: (x: number, y: number): number => (this.loaded(x, y) ? this.waterLevel(x, y) : 0),
    flood: (): number => 1,
    open: (x: number, y: number): boolean | undefined => (this.loaded(x, y) ? this.bare.info(x, y).liquid : undefined),
  };
  private readonly frozen = new SeasonIce(this.bare, (x, y, z) => this.landHeat(x, y, z), (cx, cy) => this.peekChunk(cx, cy));
  /** The season's warmth and meltwater at the clock they were last asked at. */
  private now = { day: Number.NaN, time: Number.NaN, realm: '', warm: 0, flood: 1 };

  constructor(
    private readonly state: SimState,
    readonly terrain: Terrain,
  ) {}

  chunk(cx: number, cy: number): Chunk {
    const at = (cx & 7) | ((cy & 7) << 3);
    const had = this.lately[at];
    if (had && had.cx === cx && had.cy === cy) return had;
    const key = packKey(cx, cy);
    let c = this.state.chunks.get(key);
    if (!c) {
      if (CONTENT.realms[this.state.realm]?.ground === 'lattice') {
        c = generateLatticeChunk(this.state.seed, cx, cy);
        roofLatticeChunk(this.state.volume, this.state.seed, cx, cy);
      } else {
        const rows = this.rowsOf(key, cx, cy);
        let r = rows.next();
        while (!r.done) r = rows.next();
        c = this.finish(key, r.value);
      }
      this.state.chunks.set(key, c);
    }
    this.lately[at] = c;
    return c;
  }

  /** Builds up to `rows` more rows of chunk (cx, cy) and returns the rows left over (it is in memory once done).
   * The halls below are built whole, each costing a chunk's rows (the land's costly pieces they follow are readied first). */
  /** True while a chunk is part built here (its land was readied before its first rows). */
  started(cx: number, cy: number): boolean {
    return this.growing.get(packKey(cx, cy))?.realm === this.state.realm;
  }

  grow(cx: number, cy: number, rows: number): number {
    const key = packKey(cx, cy);
    if (this.state.chunks.has(key)) return rows;
    if (CONTENT.realms[this.state.realm]?.ground === 'lattice') {
      this.chunk(cx, cy);
      return rows - CS;
    }
    const gen = this.rowsOf(key, cx, cy);
    for (; rows > 0; rows--) {
      const r = gen.next();
      if (r.done) {
        this.state.chunks.set(key, this.finish(key, r.value));
        return rows - 1;
      }
    }
    return 0;
  }

  /** The maker for the realm the party is in (only the land is made elsewhere). */
  get helper(): GroundMaker | null {
    return CONTENT.realms[this.state.realm]?.ground === 'surface' ? this.maker : null;
  }

  /** Takes in a chunk made on another core; false while it is not back. */
  adopt(cx: number, cy: number): boolean {
    const c = this.helper?.take(cx, cy);
    if (!c) return false;
    const key = packKey(cx, cy);
    this.state.chunks.set(key, this.finish(key, c));
    return true;
  }

  private rowsOf(key: number, cx: number, cy: number): Generator<void, Chunk> {
    const had = this.growing.get(key);
    if (had && had.realm === this.state.realm) return had.rows;
    if (this.growing.size > 64) this.growing.clear();
    const rows = chunkRows(this.terrain, cx, cy);
    this.growing.set(key, { realm: this.state.realm, rows });
    return rows;
  }

  private finish(key: number, c: Chunk): Chunk {
    this.growing.delete(key);
    this.terrain.laid(c);
    // Bridges and piers over water stand in the 3D layer.
    buildSpansChunk(this.state.volume, this.terrain, c.cx, c.cy);
    return c;
  }

  loaded(x: number, y: number): boolean {
    const cx = Math.floor(Math.floor(x) / CS);
    const cy = Math.floor(Math.floor(y) / CS);
    const had = this.lately[(cx & 7) | ((cy & 7) << 3)];
    return (had && had.cx === cx && had.cy === cy) || this.state.chunks.has(packKey(cx, cy));
  }

  peekChunk(cx: number, cy: number): Chunk | undefined {
    return this.state.chunks.get(packKey(cx, cy));
  }

  loadedChunks(): Iterable<Chunk> {
    return this.state.chunks.values();
  }

  /** Forget the chunks lately asked for (after chunks are unloaded or swapped). */
  resetCache(): void {
    this.lately.fill(null);
  }

  private read(cx: number, cy: number): Chunk {
    const had = this.lately[(cx & 7) | ((cy & 7) << 3)];
    if (had && had.cx === cx && had.cy === cy) return had;
    const key = packKey(cx, cy);
    if (!this.peek || this.state.chunks.has(key) || CONTENT.realms[this.state.realm]?.ground === 'lattice') return this.chunk(cx, cy);
    let s = this.standIns.get(key);
    if (s) return s;
    if (this.standIns.size > 256) this.standIns.clear();
    this.standIns.set(key, (s = emptyChunk(cx, cy)));
    s.kind.fill(Tile.StoneWall);
    s.height.fill(this.terrain.rawGround((cx + 0.5) * CS, (cy + 0.5) * CS, 3));
    return s;
  }

  private at(x: number, y: number, make = false): { c: Chunk; i: number } {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const cx = Math.floor(tx / CS);
    const cy = Math.floor(ty / CS);
    const c = make ? this.chunk(cx, cy) : this.read(cx, cy);
    return { c, i: (ty - cy * CS) * CS + (tx - cx * CS) };
  }

  /** What lies here, the season's ice counted: whatever walks, rolls, burns or looks for water meets ice while it holds. */
  kind(x: number, y: number): TileKind {
    const { c, i } = this.at(x, y);
    const k = (c.kind[i] ?? 0) as TileKind;
    const ice = TILES[k]?.freezesInto;
    return ice !== undefined && this.iceOn(c, i, x, y) > 0 ? ice : k;
  }
  private rawKind(x: number, y: number): TileKind {
    const { c, i } = this.at(x, y);
    return (c.kind[i] ?? 0) as TileKind;
  }
  ice(x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return TILES[c.kind[i] ?? 0]?.freezesInto === undefined ? 0 : this.iceOn(c, i, x, y);
  }
  private iceOn(c: Chunk, i: number, x: number, y: number): number {
    const warm = this.season().warm;
    if (warm >= YEAR.ice.from + YEAR.ice.ragged || !this.loaded(x, y)) return 0;
    const t = (this.frozen.from(c, i, x, y) - warm) / YEAR.ice.hard;
    return t <= 0 ? 0 : Math.max(0, Math.round(255 * Math.min(1, t)) - (c.bared[i] ?? 0));
  }
  flood(): number {
    return this.season().flood;
  }
  private season(): { warm: number; flood: number } {
    const w = this.state.weather;
    const n = this.now;
    if (n.day !== w.day || n.time !== w.time || n.realm !== this.state.realm) {
      const on = yearIn(CONTENT.realms, this.state.realm);
      this.now = { day: w.day, time: w.time, realm: this.state.realm, warm: on ? seasonWarmth(w) : 9, flood: on ? floodAt(yearPhase(w)) : 1 };
    }
    return this.now;
  }
  info(x: number, y: number): TileInfo {
    return TILES[this.kind(x, y)];
  }
  wet(x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return c.wet[i] ?? 0;
  }
  fire(x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return c.fire[i] ?? 0;
  }
  fuel(x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return c.fuel[i] ?? 0;
  }
  oil(x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return c.oil[i] ?? 0;
  }
  soot(x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return c.soot[i] ?? 0;
  }
  frost(x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return c.frost[i] ?? 0;
  }
  shown(s: ShownState, x: number, y: number): number {
    const { c, i } = this.at(x, y);
    const v = c[s][i] ?? 0;
    if (s !== SEASON_STATE) return v;
    const lies = this.seasonLies(x, y);
    return lies > 0 ? Math.min(255, v + Math.max(0, lies - (c.bared[i] ?? 0))) : v;
  }
  stored(s: ShownState, x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return c[s][i] ?? 0;
  }

  /** How thick the season's own snow lies on open ground here were none of it cleared (0..255): a rule of the place and the day. */
  seasonLies(x: number, y: number): number {
    if (!yearIn(CONTENT.realms, this.state.realm)) return 0;
    const inf = TILES[this.rawKind(x, y)];
    if (inf.liquid) return 0;
    const tx = Math.floor(x) + 0.5;
    const ty = Math.floor(y) + 0.5;
    const g = this.ground(tx, ty);
    const l = this.lieOver(tx, ty, g, inf.floor);
    return l > 0 && this.state.volume.openSky(tx, ty, g) ? l : 0;
  }

  sheltered(x: number, y: number): boolean {
    const top = this.state.volume.topAt(x, y);
    return top > -Infinity && top > this.ground(x, y) + 0.01;
  }
  roofs(): number {
    return this.state.volume.version;
  }

  /** The same for any open spot `z` m up made of surface `floor`. */
  lieOver(x: number, y: number, z: number, floor: string): number {
    const l = lieAt(this.seasonHeat(x, y, z), x, y);
    return l > 0 ? Math.round(255 * l * (SURFACES[floor]?.holds ?? 1)) : 0;
  }

  /** The air's warmth at (x, y), `z` m up: the land's own, the season's. */
  private seasonHeat(x: number, y: number, z: number): number {
    return this.landHeat(x, y, z) + seasonWarmth(this.state.weather);
  }
  private landHeat(x: number, y: number, z: number): number {
    const cx = Math.floor(x / CS);
    const cy = Math.floor(y / CS);
    const key = packKey(cx, cy);
    let w = this.warmths.get(key);
    if (!w) {
      const seed = this.state.seed;
      if (this.warmths.size > 4096) this.warmths.clear();
      w = [landWarmth(seed, cx * CS, cy * CS), landWarmth(seed, (cx + 1) * CS, cy * CS), landWarmth(seed, cx * CS, (cy + 1) * CS), landWarmth(seed, (cx + 1) * CS, (cy + 1) * CS)];
      this.warmths.set(key, w);
    }
    const u = x / CS - cx;
    const v = y / CS - cy;
    return heatUp((w[0] * (1 - u) + w[1] * u) * (1 - v) + (w[2] * (1 - u) + w[3] * u) * v, z);
  }
  door(x: number, y: number): number {
    const { c, i } = this.at(x, y);
    return c.door[i] ?? 0;
  }

  ground(x: number, y: number): number {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const cx = Math.floor(tx / CS);
    const cy = Math.floor(ty / CS);
    const c = this.read(cx, cy);
    const li = tx - cx * CS;
    const lj = ty - cy * CS;
    const fx = x - tx;
    const fy = y - ty;
    const h = c.height;
    const b = lj * HW + li;
    const h00 = h[b] ?? 0;
    const h10 = h[b + 1] ?? 0;
    const h01 = h[b + HW] ?? 0;
    const h11 = h[b + HW + 1] ?? 0;
    return h00 + (h10 - h00) * fx + (h01 - h00) * fy + (h00 - h10 - h01 + h11) * fx * fy;
  }

  surface(x: number, y: number): number {
    const g = this.ground(x, y);
    const inf = this.info(x, y);
    if (inf.shape === 'block') return g + inf.height;
    if (inf.level) return Math.max(g, this.waterLevel(x, y));
    return g;
  }

  biome(x: number, y: number): BiomeId {
    return this.terrain.biomeAt(x, y, this.ground(x, y));
  }

  heat(x: number, y: number): number {
    if (!yearIn(CONTENT.realms, this.state.realm)) return this.terrain.heat(x, y, this.ground(x, y));
    return this.seasonHeat(x, y, this.ground(x, y));
  }

  depth(x: number, y: number): number {
    return underDepth(this.state.seed, x, y, this.state.realm);
  }

  waterLevel(x: number, y: number): number {
    // Only water, and what rests on it (ice), stands at the water's height; other ground is just ground, even on a river's bed.
    const { c, i } = this.at(x, y);
    return TILES[c.kind[i] ?? 0]?.level ? (c.level[i] ?? 0) : 0;
  }

  blocked(x: number, y: number): boolean {
    const inf = this.info(x, y);
    if (inf.shape === 'door') return this.door(x, y) < 160;
    return inf.solid;
  }

  cell(x: number, y: number): TileCellData {
    const { c, i } = this.at(x, y);
    const out = { kind: (c.kind[i] ?? 0) as TileKind, fuel: c.fuel[i] ?? 0, door: c.door[i] ?? 0 } as TileCellData;
    for (const s of SHOWN_STATES) out[s] = c[s][i] ?? 0;
    return out;
  }

  private touch(c: Chunk, x: number, y: number, film = false): void {
    if (!film) delete c.filmOnly;
    else if (!c.dirty) c.filmOnly = true;
    c.dirty = true;
    c.version++;
    this.state.tileChanges.add(packKey(Math.floor(x), Math.floor(y)));
  }

  private write(field: ShownState | 'door', x: number, y: number, v: number): void {
    const { c, i } = this.at(x, y, true);
    const nv = Math.max(0, Math.min(255, Math.round(v)));
    if (c[field][i] === nv) return;
    c[field][i] = nv;
    this.touch(c, x, y, FILMS.includes(field as ShownState));
  }

  setKind(x: number, y: number, kind: TileKind): void {
    const { c, i } = this.at(x, y, true);
    if (c.kind[i] === kind) {
      // Melted or broken through: the season's ice is gone from here until the cold closes the hole.
      if (this.ice(x, y) > 0) this.write('bared', x, y, 255);
      return;
    }
    const wet = TILES[c.kind[i] ?? 0]?.level || TILES[kind].level;
    c.kind[i] = kind;
    c.fuel[i] = TILES[kind].fuel;
    // Else the next door hung here would stand open.
    if (TILES[kind].shape !== 'door') c.door[i] = 0;
    if (wet) this.frozen.forget(x, y);
    this.touch(c, x, y);
    // Tiles that change by themselves get their moment now (picked from the spot and the hour, so
    // every replay of the same world agrees).
    const key = packKey(Math.floor(x), Math.floor(y));
    const later = TILES[kind]?.later;
    if (later) {
      const [lo, hi] = later.minutes;
      const r = spotHash(key, this.state.tick);
      this.state.later.set(key, this.state.tick + Math.round((lo + (hi - lo) * r) * 60 * TICK_RATE));
    } else if (TILES[kind]?.sown !== undefined && !TILES[kind].yield) this.state.later.set(key, this.state.tick + FALLOW);
    else this.state.later.delete(key);
  }
  setWet(x: number, y: number, v: number): void {
    this.write('wet', x, y, v);
  }
  setFire(x: number, y: number, v: number): void {
    const before = this.fire(x, y);
    this.write('fire', x, y, v);
    const k = packKey(Math.floor(x), Math.floor(y));
    if (v > 0 && before === 0) this.state.burning.add(k);
    if (v <= 0) this.state.burning.delete(k);
  }
  setFuel(x: number, y: number, v: number): void {
    const { c, i } = this.at(x, y, true);
    const nv = Math.max(0, Math.min(65535, Math.round(v)));
    if (c.fuel[i] === nv) return;
    c.fuel[i] = nv;
    // Not drawn, but saved and copied by `version`.
    c.version++;
  }
  setOil(x: number, y: number, v: number): void {
    this.write('oil', x, y, v);
  }
  setSoot(x: number, y: number, v: number): void {
    this.write('soot', x, y, v);
  }
  setFrost(x: number, y: number, v: number): void {
    this.write('frost', x, y, v);
  }
  setShown(s: ShownState, x: number, y: number, v: number): void {
    if (s === 'fire') this.setFire(x, y, v);
    else if (s === SEASON_STATE) {
      // Under what the season lays, only what has been cleared of it is kept; over it, only what has fallen on top.
      const lies = this.seasonLies(x, y);
      this.write(s, x, y, Math.max(0, v - lies));
      if (lies > 0) this.write('bared', x, y, Math.max(0, lies - v));
    } else this.write(s, x, y, v);
  }
  setDoor(x: number, y: number, v: number): void {
    this.write('door', x, y, v);
  }
  setCell(x: number, y: number, cell: TileCellData): void {
    const { c, i } = this.at(x, y, true);
    // A friend's copy tells films from real changes as the host does, so it can forget dried ground too.
    const film = c.kind[i] === cell.kind && c.fuel[i] === cell.fuel && c.door[i] === cell.door && SHOWN_STATES.every((s) => FILMS.includes(s) || c[s][i] === cell[s]);
    if (!film) delete c.filmOnly;
    else if (!c.dirty) c.filmOnly = true;
    if (c.kind[i] !== cell.kind) this.frozen.forget(x, y);
    c.kind[i] = cell.kind;
    c.fuel[i] = cell.fuel;
    c.door[i] = cell.door;
    for (const s of SHOWN_STATES) c[s][i] = cell[s];
    c.dirty = true;
    c.version++;
    const k = packKey(Math.floor(x), Math.floor(y));
    if (cell.fire > 0) this.state.burning.add(k);
    else this.state.burning.delete(k);
  }
}

/** 0..1 from a tile key and a tick. */
function spotHash(key: number, tick: number): number {
  let h = Math.imul((key % 2147483647) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(tick, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x27d4eb2d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
