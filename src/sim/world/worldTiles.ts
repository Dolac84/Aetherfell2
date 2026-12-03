import type { Chunk, SimState, TileAccess, TileCellData, TileInfo, TileKind } from '../../types';
import { CHUNK_SIZE, TICK_RATE, Tile, packKey } from '../../types';
import { TILES } from '../../content/tiles';
import { CONTENT } from '../../content';
import { chunkRows, emptyChunk } from './chunkgen';
import { buildSpansChunk } from './crossings';
import { generateLatticeChunk, roofLatticeChunk } from './underworld';
import type { Terrain } from './terrain';

const CS = CHUNK_SIZE;
const HW = CHUNK_SIZE + 1;

/**
 * The tile world: lazily generated chunks held in SimState, with change tracking.
 * Every write marks the chunk dirty (so it is saved) and records the tile (so it is synced).
 */
export class WorldTiles implements TileAccess {
  private lastKey = Number.NaN;
  private last: Chunk | null = null;
  /** Chunks being built a few rows a step (grow), by key, with the realm they belong to. */
  private growing = new Map<number, { realm: string; rows: Generator<void, Chunk> }>();
  /** While a step runs, reading ground not made yet never makes it (a stall; the world system makes ground, a few rows a
   * step): it reads as a stand-in, walled off at its rough height. Writes still make it. */
  peek = false;
  private standIns = new Map<number, Chunk>();

  constructor(
    private readonly state: SimState,
    readonly terrain: Terrain,
  ) {}

  chunk(cx: number, cy: number): Chunk {
    const key = packKey(cx, cy);
    if (key === this.lastKey && this.last) return this.last;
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
    this.lastKey = key;
    this.last = c;
    return c;
  }

  /** Builds up to `rows` more rows of chunk (cx, cy) and returns the rows left over (it is in memory once done).
   * The halls below are built whole, each costing a chunk's rows (the land's costly pieces they follow are readied first). */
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
    // Bridges and piers over water stand in the 3D layer.
    buildSpansChunk(this.state.volume, this.terrain, c.cx, c.cy);
    return c;
  }

  loaded(x: number, y: number): boolean {
    return this.state.chunks.has(packKey(Math.floor(Math.floor(x) / CS), Math.floor(Math.floor(y) / CS)));
  }

  peekChunk(cx: number, cy: number): Chunk | undefined {
    return this.state.chunks.get(packKey(cx, cy));
  }

  loadedChunks(): Iterable<Chunk> {
    return this.state.chunks.values();
  }

  /** Forget the one-chunk lookup cache (after chunks are unloaded). */
  resetCache(): void {
    this.lastKey = Number.NaN;
    this.last = null;
  }

  private read(cx: number, cy: number): Chunk {
    const key = packKey(cx, cy);
    if (!this.peek || key === this.lastKey || this.state.chunks.has(key) || CONTENT.realms[this.state.realm]?.ground === 'lattice') return this.chunk(cx, cy);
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

  kind(x: number, y: number): TileKind {
    const { c, i } = this.at(x, y);
    return (c.kind[i] ?? 0) as TileKind;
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
    return {
      kind: (c.kind[i] ?? 0) as TileKind,
      wet: c.wet[i] ?? 0,
      fire: c.fire[i] ?? 0,
      fuel: c.fuel[i] ?? 0,
      oil: c.oil[i] ?? 0,
      soot: c.soot[i] ?? 0,
      frost: c.frost[i] ?? 0,
      door: c.door[i] ?? 0,
    };
  }

  private touch(c: Chunk, x: number, y: number): void {
    c.dirty = true;
    c.version++;
    this.state.tileChanges.add(packKey(Math.floor(x), Math.floor(y)));
  }

  private write(field: 'wet' | 'fire' | 'oil' | 'soot' | 'frost' | 'door', x: number, y: number, v: number): void {
    const { c, i } = this.at(x, y, true);
    const nv = Math.max(0, Math.min(255, Math.round(v)));
    if (c[field][i] === nv) return;
    c[field][i] = nv;
    this.touch(c, x, y);
  }

  setKind(x: number, y: number, kind: TileKind): void {
    const { c, i } = this.at(x, y, true);
    if (c.kind[i] === kind) return;
    c.kind[i] = kind;
    c.fuel[i] = TILES[kind].fuel;
    this.touch(c, x, y);
    // Tiles that change by themselves get their moment now (picked from the spot and the hour, so
    // every replay of the same world agrees).
    const key = packKey(Math.floor(x), Math.floor(y));
    const later = TILES[kind]?.later;
    if (later) {
      const [lo, hi] = later.minutes;
      const r = spotHash(key, this.state.tick);
      this.state.later.set(key, this.state.tick + Math.round((lo + (hi - lo) * r) * 60 * TICK_RATE));
    } else this.state.later.delete(key);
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
    c.fuel[i] = Math.max(0, Math.min(65535, Math.round(v)));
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
  setDoor(x: number, y: number, v: number): void {
    this.write('door', x, y, v);
  }
  setCell(x: number, y: number, cell: TileCellData): void {
    const { c, i } = this.at(x, y, true);
    c.kind[i] = cell.kind;
    c.wet[i] = cell.wet;
    c.fire[i] = cell.fire;
    c.fuel[i] = cell.fuel;
    c.oil[i] = cell.oil;
    c.soot[i] = cell.soot;
    c.frost[i] = cell.frost;
    c.door[i] = cell.door;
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
