// The background jobs (data): each turns plain data (a seed and a place) into plain data (typed arrays), so a worker core can run it.
/**
 * Every job is a generator: on a worker core (jobWorker.ts) it runs to its end; without workers the pool (jobPool.ts)
 * runs it a little each frame here. Only pure work belongs here (the far world, pictures): what the sim
 * changes stays on the main thread. A worker keeps its own caches of the seed's land (ways, city plans, town prints),
 * so nothing but the request and the finished arrays crosses between cores. Render never imports this file.
 */
import { CHUNK_SIZE, type Chunk, type Location, type SamplerSource, type Vec2, type WorldSampler } from '../types';
import { landOf } from '../sim/world/terrain';
import { chunkRows } from '../sim/world/chunkgen';
import { fallsOf } from '../sim/world/ports';
import { LatticeSampler } from '../sim/world/underworld';
import { farPrintsIn, rarePrints, warmPrints } from '../sim/world/farPlaces';
import { blockRows } from '../render/raycaster/terrainLodBuild';
import type { LodBlock } from '../render/raycaster/terrainLodPaint';
import { airCellOf, type AirGrid } from '../content';
import { waterSpot } from '../sim/world/water';
import type { BodyPoints } from '../render/entities/bodyPoints';
import { type PaintArgs, type Room, makePoints, paintArt } from '../render/entities/paintJob';
import type { Sprite } from '../render/entities/sprites';
import { renderSound } from '../audio/music/soundRender';
import type { Rendered, SoundAsk } from '../audio/music/soundTypes';

const lattices = new Map<number, LatticeSampler>();

/** The sampler a source names, made once per seed on whichever core asks. */
function samplerFor(s: SamplerSource): WorldSampler {
  if (s.ground === 'land') return landOf(s.seed);
  let l = lattices.get(s.seed);
  if (!l) lattices.set(s.seed, (l = new LatticeSampler(s.seed)));
  return l;
}

/** The far shapes of the towns reaching into a box, each with its place's key. */
export interface FarPrints {
  keys: number[];
  forms: Float32Array[];
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The world's function behind each sky grid, as the simulation wires them (simLoop.ts setAir*). */
function airFn(seed: number, kind: AirGrid): (x: number, y: number) => number {
  const t = landOf(seed);
  if (kind === 'moist') return (x, y) => t.moisture(x, y);
  if (kind === 'ground') return (x, y) => t.rawGround(x, y, 3);
  return (x, y) => waterSpot(t, x, y)?.edge ?? Infinity;
}

export const JOBS = {
  /** Cells (ix, iy pairs) of one of the sky's grids (`render/airGrids.ts`), as bytes. */
  airCells: function* (a: { seed: number; kind: AirGrid; cells: Int32Array }): Generator<void, Uint8Array> {
    const fn = airFn(a.seed, a.kind);
    const out = new Uint8Array(a.cells.length >> 1);
    for (let i = 0; i < out.length; i++) {
      out[i] = Math.round(Math.max(0, Math.min(1, airCellOf(a.kind, fn, a.cells[2 * i] ?? 0, a.cells[2 * i + 1] ?? 0))) * 255);
      if ((i & 15) === 15) yield;
    }
    return out;
  },
  /** One chunk of the land as the seed lays it (`groundMaker.ts`). */
  ground: function* (a: { seed: number; cx: number; cy: number }): Generator<void, Chunk> {
    const t = landOf(a.seed);
    const x = a.cx * CHUNK_SIZE;
    const y = a.cy * CHUNK_SIZE;
    while (!t.prepare(x, y, x + CHUNK_SIZE, y + CHUNK_SIZE, 1)) yield;
    return yield* chunkRows(t, a.cx, a.cy);
  },
  /** Where a place is come at from the sea (`sim/world/ports.ts`). */
  falls: function* (a: { seed: number; kind: string; pos: Vec2; radius: number; known: boolean }): Generator<void, NonNullable<Location['falls']>> {
    landOf(a.seed);
    return yield* fallsOf(a.seed, a, a.known);
  },
  /** One far-land block (`render/raycaster/terrainLodBuild.ts`). */
  lodBlock: (a: { src: SamplerSource; level: number; bx: number; by: number }): Generator<void, LodBlock> => blockRows(samplerFor(a.src), a.level, a.bx, a.by),
  /** The towns reaching into a box, printed (`sim/world/farPlaces.ts`), as copies of their far shapes; `rare`: its wonders alone. */
  farPrints: function* (a: { src: SamplerSource; box: Box; rare?: boolean }): Generator<void, FarPrints> {
    const out: FarPrints = { keys: [], forms: [] };
    if (a.src.ground !== 'land') return out;
    const t = landOf(a.src.seed);
    const { x0, y0, x1, y1 } = a.box;
    if (!a.rare) while (!warmPrints(t, x0, y0, x1, y1)) yield;
    for (const [k, f] of a.rare ? yield* rarePrints(t, x0, y0, x1, y1) : farPrintsIn(t, x0, y0, x1, y1)) (out.keys.push(k), out.forms.push(f.slice()));
    return out;
  },
  /** One picture of a body or thing (`render/entities/paintJob.ts`). */
  paint: function* (a: PaintArgs): Generator<void, { sprite: Sprite; room: Room }> {
    return paintArt(a);
  },
  /** A thing that keeps still, as its solid set of pixels (`render/entities/bodyPoints.ts`). */
  points: function* (a: Pick<PaintArgs, 'asm'>): Generator<void, BodyPoints> {
    return makePoints(a);
  },
  /** One sound of the orchestra: a drum's stroke, a plucked string, a held voice (`audio/music/soundRender.ts`). */
  sound: function* (a: SoundAsk): Generator<void, Rendered> {
    return renderSound(a);
  },
};

/** Jobs of a few ms that someone is looking at or about to hear: they go to a core at once, in between the steps of a longer job there. */
export const QUICK: ReadonlySet<JobKind> = new Set<JobKind>(['paint', 'points', 'sound']);

export type JobKind = keyof typeof JOBS;
export type JobArgs<K extends JobKind> = Parameters<(typeof JOBS)[K]>[0];
export type JobResult<K extends JobKind> = ReturnType<(typeof JOBS)[K]> extends Generator<void, infer R> ? R : never;

/** Starts a job's generator from loosely typed parts (a message off the wire). */
export function startJob(kind: JobKind, args: unknown): Generator<void, unknown> {
  return (JOBS[kind] as (a: unknown) => Generator<void, unknown>)(args);
}

/** What the main thread sends a worker, and what comes back. */
/** Parts of a job's args many asks share, whole objects never changed: a core is sent each once and told its number after that. */
export const HELD: Partial<Record<JobKind, readonly string[]>> = { paint: ['asm', 'cards'], points: ['asm'] };
/** How many such parts a core keeps (the longest unused go first). */
export const HELD_MOST = 600;

export interface JobRequest {
  id: number;
  kind: JobKind;
  args: Record<string, unknown>;
  /** Shared parts by arg name: their numbers, with the part itself the first time. */
  held?: [name: string, no: number, part?: unknown][];
  /** Numbers of parts it need keep no longer. */
  drop?: number[];
}
/** On the core: a job's args with their shared parts back in, new parts kept in `parts` and old ones let go. */
export function wholeArgs(m: JobRequest, parts: Map<number, unknown>): Record<string, unknown> {
  const args = { ...m.args };
  for (const h of m.held ?? []) {
    if (h.length > 2) parts.set(h[1], h[2]);
    args[h[0]] = parts.get(h[1]);
  }
  for (const no of m.drop ?? []) parts.delete(no);
  return args;
}

export interface JobReply {
  id: number;
  result?: unknown;
  error?: string;
}

/** Every typed array's buffer in a result (a few levels deep), to be moved to the other core rather than copied. */
export function transferables(v: unknown, out: ArrayBuffer[] = [], depth = 0): ArrayBuffer[] {
  if (ArrayBuffer.isView(v)) {
    if (v.buffer instanceof ArrayBuffer && !out.includes(v.buffer)) out.push(v.buffer);
  } else if (v && typeof v === 'object' && depth < 4) {
    for (const x of Array.isArray(v) ? v : Object.values(v)) transferables(x, out, depth + 1);
  }
  return out;
}
