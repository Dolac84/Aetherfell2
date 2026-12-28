// Ground made on worker cores: the world asks for the chunks it will need, and takes them in once they are back.
import { CHUNK_SIZE, type Chunk, type GroundMaker, type Location, packKey } from '../types';
import type { JobPool } from './jobPool';
import { laneOf } from './lanes';

/** Chunks back and not taken in yet that are kept, and the steps one goes on being made after it was last wanted. */
const KEPT = 256;
const FORGET = 40;
/** Nobody waits for how a far place is come at by sea: any ground goes first (m, as priorities are). */
const FALLS_WAIT = 4000;

export function groundMaker(pool: JobPool, seed: number): GroundMaker {
  const back = new Map<number, Chunk>();
  const wanted = new Map<number, number>();
  const falls = new Map<string, NonNullable<Location['falls']>>();
  let step = 0;
  const name = (k: number): string => `ground:${seed}:${k}`;
  return {
    turn() {
      step++;
      for (const [k, at] of wanted) if (step - at > FORGET) (wanted.delete(k), pool.drop(name(k)));
    },
    want(cx, cy, far) {
      const k = packKey(cx, cy);
      if (back.has(k)) return;
      wanted.set(k, step);
      pool.ask('ground', name(k), { seed, cx, cy }, far, laneOf((cx + 0.5) * CHUNK_SIZE, (cy + 0.5) * CHUNK_SIZE), (c) => {
        wanted.delete(k);
        back.set(k, c);
        const oldest = back.keys().next().value;
        if (back.size > KEPT && oldest !== undefined) back.delete(oldest);
      });
    },
    take(cx, cy) {
      const k = packKey(cx, cy);
      const c = back.get(k);
      back.delete(k);
      return c;
    },
    falls({ kind, pos, radius }, known) {
      const k = `falls:${seed}:${kind}:${pos.x},${pos.y}:${known}`;
      const f = falls.get(k);
      if (f) falls.delete(k);
      else pool.ask('falls', k, { seed, kind, pos: { ...pos }, radius, known }, FALLS_WAIT, laneOf(pos.x, pos.y), (r) => falls.set(k, r));
      return f;
    },
  };
}
