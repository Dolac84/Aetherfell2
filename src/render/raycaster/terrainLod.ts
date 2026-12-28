// Distant land as a pyramid of cached height/colour blocks, built a row at a time in the background, with changed chunks painted on.
import { CHUNK_SIZE, type Chunk, type ReadonlyTiles, type WorldSampler, packKey } from '../../types';
import type { JobPool } from '../../jobs/jobPool';
import { laneOf } from '../../jobs/lanes';
import { key } from './lodLooks';
import { BLOCK, type ChangedChunk, type LodBlock, paintChunk } from './terrainLodPaint';
import { LEVEL_CELL } from './terrainLodBuild';

export { BLOCK, type LodBlock } from './terrainLodPaint';
export { LEVEL_CELL } from './terrainLodBuild';
/** The horizon: always built (cheap, it reads no roads or water), so finer levels can fall back to it. */
export const TOP_LEVEL = LEVEL_CELL.length - 1;

/** Levels whose cells fit inside one chunk get real tile changes painted in (burns, frozen lakes, and every matter state: soot, frost…). */
const OVERLAY_MAX_CELL = CHUNK_SIZE;
/** A wanted block nobody has asked for in this many frames is dropped half built (the eye moved on). */
const FORGET_AFTER = 90;

/** Land is wanted this far ahead of the way the eye moves (s, and at most so many of a level's cells), and `edge` cells round what is drawn now. */
const AHEAD = { secs: 4, most: 128, edge: 16, every: 4 };

/** Coarser levels wait this many metres longer than finer ones at the same distance. */
const LEVEL_WAIT = 2000;

/** A block's ground at (x, y), sloping between its corners: a coarse block standing in for finer land shows hills, not steps with cliffs. */
export function slopeIn(b: LodBlock, x: number, y: number): number {
  const fx = Math.max(0, Math.min(BLOCK, (x - b.ox) / b.cs));
  const fy = Math.max(0, Math.min(BLOCK, (y - b.oy) / b.cs));
  const i = Math.min(BLOCK - 1, Math.floor(fx));
  const j = Math.min(BLOCK - 1, Math.floor(fy));
  const k = j * (BLOCK + 1) + i;
  const u = fx - i;
  const v = fy - j;
  const [a, c, d, e] = [b.h[k] ?? 0, b.h[k + 1] ?? 0, b.h[k + BLOCK + 1] ?? 0, b.h[k + BLOCK + 2] ?? 0];
  return (a + (c - a) * u) * (1 - v) + (d + (e - d) * u) * v;
}

/**
 * Distant land as a pyramid of 64×64 height/colour blocks, coarser with distance. A missing block is wanted,
 * then built as a background job (`src/jobs`: on another core, or a row at a time here without workers), nearest
 * and finest first; until then it falls back to a coarser level. The coarsest blocks around the eye are built ahead, so the horizon is always there without a stall. Chunks that have changed since they were
 * generated (burnt, frozen, scorched) are painted over the seed's picture, so changes stay visible
 * at any distance.
 */
export class TerrainLod {
  private blocks = new Map<number, LodBlock>();
  private frame = 0;
  /** Blocks asked of the job pool, with the frame they were last wanted. */
  private jobs = new Map<number, number>();
  /** Goes up when every block is forgotten, so results for the old ground are thrown away. */
  private gen = 0;
  private eye = { x: 0, y: 0 };
  /** The eye's own speed over the land (m/s, smoothed). */
  private pace = { x: 0, y: 0, at: 0 };
  /** Changed chunks already painted into the blocks, by chunk key. */
  private changed = new Map<number, ChangedChunk>();
  private pending: Chunk[] = [];
  built = 0;
  /** Counts chunks painted over the blocks, so a drawer can refill from them once changes landed. */
  painted = 0;

  constructor(
    private readonly sampler: WorldSampler,
    private readonly tiles: ReadonlyTiles,
    private readonly pool: JobPool,
  ) {}

  /** The coarsest level drawn (the view distance setting); coarser ones are still built as the fallback horizon. */
  reach = LEVEL_CELL.indexOf(256);

  /** Paints changed chunks, wants the coarsest blocks around the eye, then builds wanted blocks until the budget is spent. */
  beginFrame(budgetMs: number, ex: number, ey: number): void {
    this.frame++;
    this.feelPace(ex, ey);
    this.eye = { x: ex, y: ey };
    if (this.blocks.size > 700) this.evict();
    if (this.frame % 6 === 0) this.findChanges();
    this.paintChanges(performance.now() + Math.min(2, budgetMs * 0.3));
    const span = (LEVEL_CELL[TOP_LEVEL] ?? 128) * BLOCK;
    const bx = Math.floor(ex / span);
    const by = Math.floor(ey / span);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const k = key(TOP_LEVEL, bx + dx, by + dy);
        if (!this.blocks.has(k)) this.want(TOP_LEVEL, bx + dx, by + dy, k);
      }
    if (this.frame % AHEAD.every === 0) this.wantAhead();
    for (const [k, asked] of this.jobs) if (this.frame - asked > FORGET_AFTER) (this.pool.drop(this.jobKey(k)), this.jobs.delete(k));
  }

  private feelPace(ex: number, ey: number): void {
    const now = performance.now();
    const dt = (now - this.pace.at) / 1000;
    if (dt < 0.001) return;
    const dx = ex - this.eye.x;
    const dy = ey - this.eye.y;
    const k = Math.min(1, dt * 4);
    // A jump (a load, a travel scroll) is no heading.
    const jump = Math.hypot(dx, dy) > 60 || dt > 1;
    this.pace = { x: jump ? 0 : this.pace.x + (dx / dt - this.pace.x) * k, y: jump ? 0 : this.pace.y + (dy / dt - this.pace.y) * k, at: now };
  }

  /** Wants what each level will show where the eye is heading, so it is there before the eye is. */
  private wantAhead(): void {
    const speed = Math.hypot(this.pace.x, this.pace.y);
    for (let L = 0; L <= this.reach && L < TOP_LEVEL; L++) {
      const cs = LEVEL_CELL[L] ?? 1;
      const half = (BLOCK + AHEAD.edge) * cs;
      const t = speed > 0 ? Math.min(AHEAD.secs, (AHEAD.most * cs) / speed) : 0;
      this.ready(L, this.eye.x - half, this.eye.y - half, this.eye.x + half, this.eye.y + half);
      if (speed * t > cs * AHEAD.edge * 0.5) this.ready(L, this.eye.x + this.pace.x * t - half, this.eye.y + this.pace.y * t - half, this.eye.x + this.pace.x * t + half, this.eye.y + this.pace.y * t + half);
    }
  }

  /** Whether a level's own blocks all stand in a box; those missing are wanted. */
  ready(level: number, x0: number, y0: number, x1: number, y1: number): boolean {
    const span = (LEVEL_CELL[level] ?? 128) * BLOCK;
    let all = true;
    for (let by = Math.floor(y0 / span); by <= Math.floor(y1 / span); by++) for (let bx = Math.floor(x0 / span); bx <= Math.floor(x1 / span); bx++) {
        const k = key(level, bx, by);
        if (this.blocks.has(k)) continue;
        all = false;
        this.want(level, bx, by, k);
      }
    return all;
  }

  /** Forget every cached block (the party went to another realm, whose far ground is different). */
  forgetAll(): void {
    this.blocks.clear();
    this.changed.clear();
    this.pending = [];
    for (const k of this.jobs.keys()) this.pool.drop(this.jobKey(k));
    this.jobs.clear();
    this.gen++;
  }

  get size(): number {
    return this.blocks.size;
  }

  /** Block covering (x, y) at `level`, or the nearest coarser one that exists (a missing one is wanted). */
  get(level: number, x: number, y: number): LodBlock {
    for (let L = level; L <= TOP_LEVEL; L++) {
      // Levels past the view distance are never drawn, so they are no fallback either (only the cheap horizon is).
      if (L > this.reach && L < TOP_LEVEL) continue;
      const span = (LEVEL_CELL[L] ?? 128) * BLOCK;
      const bx = Math.floor(x / span);
      const by = Math.floor(y / span);
      const k = key(L, bx, by);
      const b = this.blocks.get(k);
      if (b) {
        b.used = this.frame;
        return b;
      }
      // The horizon is never missing: a top block the look-ahead did not reach yet (a new world, a jump) is finished at once.
      const src = this.sampler.source?.();
      if (L === TOP_LEVEL && src) {
        this.pool.drop(this.jobKey(k));
        return this.store(k, this.pool.now('lodBlock', { src, level: L, bx, by }));
      }
      this.want(L, bx, by, k);
    }
    throw new Error('unreachable: top level is always built');
  }

  private jobKey(k: number): string {
    return `lod:${this.gen}:${k}`;
  }

  /** Asks the pool for a block (again: it stays wanted), nearest and finest first. */
  private want(level: number, bx: number, by: number, k: number): void {
    const src = this.sampler.source?.();
    if (!src) return;
    const span = (LEVEL_CELL[level] ?? 128) * BLOCK;
    const cx = (bx + 0.5) * span;
    const cy = (by + 0.5) * span;
    const gen = this.gen;
    this.jobs.set(k, this.frame);
    const prio = Math.hypot(cx - this.eye.x, cy - this.eye.y) + level * LEVEL_WAIT;
    this.pool.ask('lodBlock', this.jobKey(k), { src, level, bx, by }, prio, laneOf(cx, cy), (b) => {
      if (gen === this.gen && !this.blocks.has(k)) this.store(k, b);
    });
  }

  /** Keeps a finished block, with the changed chunks it covers painted on. */
  private store(k: number, block: LodBlock): LodBlock {
    this.jobs.delete(k);
    block.used = this.frame;
    if (block.cs <= OVERLAY_MAX_CELL) {
      const span = block.cs * BLOCK;
      for (const e of this.changed.values()) {
        const tx = e.chunk.cx * CHUNK_SIZE;
        const ty = e.chunk.cy * CHUNK_SIZE;
        if (tx >= block.ox && tx < block.ox + span && ty >= block.oy && ty < block.oy + span) paintChunk(block, e);
      }
    }
    this.blocks.set(k, block);
    this.built++;
    return block;
  }

  private evict(): void {
    const old = [...this.blocks.entries()].sort((a, b) => a[1].used - b[1].used);
    for (let i = 0; i < old.length - 500; i++) {
      const e = old[i];
      if (e) this.blocks.delete(e[0]);
    }
  }

  /** Queues chunks that changed since we last painted them. */
  private findChanges(): void {
    for (const c of this.tiles.loadedChunks()) {
      if (!c.dirty && c.version === 0) continue;
      const seen = this.changed.get(packKey(c.cx, c.cy));
      if (seen && seen.chunk === c && seen.version === c.version) continue;
      if (!this.pending.includes(c)) this.pending.push(c);
    }
  }

  private paintChanges(until: number): void {
    while (this.pending.length > 0 && performance.now() < until) {
      const c = this.pending.shift();
      if (!c) break;
      const k = packKey(c.cx, c.cy);
      const prev = this.changed.get(k);
      const natural = prev?.natural ?? this.sampler.naturalKinds(c.cx, c.cy);
      const entry: ChangedChunk = { chunk: c, version: c.version, natural };
      this.changed.set(k, entry);
      this.painted++;
      for (let L = 0; L <= TOP_LEVEL; L++) {
        const cs = LEVEL_CELL[L] ?? 128;
        if (cs > OVERLAY_MAX_CELL) break;
        const span = cs * BLOCK;
        const b = this.blocks.get(key(L, Math.floor((c.cx * CHUNK_SIZE) / span), Math.floor((c.cy * CHUNK_SIZE) / span)));
        if (b) paintChunk(b, entry);
      }
    }
  }
}
