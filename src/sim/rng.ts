// The one seeded random stream (mulberry32): its state is plain data, so saves, hosts and seeded rolls reproduce it.
import type { Rng } from '../types';

/** Seeded mulberry32 whose state lives in SimState, so saves and hosts reproduce it. */
export function makeRng(state: { rng: number }): Rng {
  const next = (): number => {
    state.rng = (state.rng + 0x6d2b79f5) | 0;
    let t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (n) => Math.floor(next() * n),
    chance: (p) => next() < p,
    pick: <T,>(arr: readonly T[]): T => {
      const v = arr[Math.floor(next() * arr.length)];
      if (v === undefined) throw new Error('pick from empty array');
      return v;
    },
  };
}
