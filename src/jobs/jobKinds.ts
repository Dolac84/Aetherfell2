// The background jobs (data): each turns plain data (a seed and a place) into plain data (typed arrays), so a worker core can run it.
/**
 * Every job is a generator: on a worker core (jobWorker.ts) it runs to its end; without workers the pool (jobPool.ts)
 * runs it a little each frame here. Only pure work of the seed and a place belongs here (the far world): what the sim
 * changes stays on the main thread. A worker keeps its own caches of the seed's land (ways, city plans, town prints),
 * so nothing but the request and the finished arrays crosses between cores. Render never imports this file.
 */
import type { SamplerSource, WorldSampler } from '../types';
import { landOf } from '../sim/world/terrain';
import { LatticeSampler } from '../sim/world/underworld';
import { farPrintsIn, warmPrints } from '../sim/world/farPlaces';
import { blockRows } from '../render/raycaster/terrainLodBuild';
import type { LodBlock } from '../render/raycaster/terrainLodPaint';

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

export const JOBS = {
  /** One far-land block (`render/raycaster/terrainLodBuild.ts`). */
  lodBlock: (a: { src: SamplerSource; level: number; bx: number; by: number }): Generator<void, LodBlock> => blockRows(samplerFor(a.src), a.level, a.bx, a.by),
  /** The towns reaching into a box, printed (`sim/world/farPlaces.ts`), as copies of their far shapes. */
  farPrints: function* (a: { src: SamplerSource; box: Box }): Generator<void, FarPrints> {
    const out: FarPrints = { keys: [], forms: [] };
    if (a.src.ground !== 'land') return out;
    const t = landOf(a.src.seed);
    const { x0, y0, x1, y1 } = a.box;
    while (!warmPrints(t, x0, y0, x1, y1)) yield;
    for (const [k, f] of farPrintsIn(t, x0, y0, x1, y1)) (out.keys.push(k), out.forms.push(f.slice()));
    return out;
  },
};

export type JobKind = keyof typeof JOBS;
export type JobArgs<K extends JobKind> = Parameters<(typeof JOBS)[K]>[0];
export type JobResult<K extends JobKind> = ReturnType<(typeof JOBS)[K]> extends Generator<void, infer R> ? R : never;

/** Starts a job's generator from loosely typed parts (a message off the wire). */
export function startJob(kind: JobKind, args: unknown): Generator<void, unknown> {
  return (JOBS[kind] as (a: unknown) => Generator<void, unknown>)(args);
}

/** What the main thread sends a worker, and what comes back. */
export interface JobRequest {
  id: number;
  kind: JobKind;
  args: unknown;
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
