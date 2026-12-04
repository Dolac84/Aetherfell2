// A small generic object pool: take one out, hand it back, take it out again next frame. The pool holds
// `T` and the two callbacks it is given. It never knows what a light, a billboard or a spot is.
//
// Using it (three lines, then read the conventions below):
//   const pool = new Pool<Thing>({ prewarm: 32, capacity: 256, create: () => ({ x: 0, y: 0 }), reset: (t) => { t.x = 0; } });
//   const t = pool.acquire();          // null at capacity — the caller decides what to drop
//   pool.release(t);                   // or pool.releaseAll(list) when a whole list is finished
//
// Conventions, because a pool is a promise about the object's state:
//  1. Reset on release, not on acquire. An object sitting in the pool is already fit to use, so a caller
//     that forgets a field cannot inherit last frame's value. If every field is written on acquire
//     anyway, leave `reset` out; it exists for the field someone will forget.
//  2. The cap is visible. `acquire()` returns null at capacity and never quietly makes one more, so the
//     worst case is a number you can read off the constructor rather than a memory curve you find later.
//  3. Do not pool what the collector handles cheaply. A number, a string, a two-field record used once:
//     plain `new` is faster and leaves nothing to reset wrongly.
//  4. Adopt on evidence. Pool a path because it shows in a frame budget, not because pooling sounds tidy.
//  5. The pool trusts its caller. Handing back an object twice, or one it did not make, is a caller bug;
//     the only case it refuses is a release when nothing at all is out (see `release`).
//
// A new pooled type goes in its own small file beside the system that uses it, one named export:
//   // src/render/lightPool.ts
//   export const lightPool = new Pool<PointLight>({ prewarm: 64, capacity: 512, create: makeLight });
// and the system calls acquire/release itself; nothing else needs to know the pool exists.

/** What a pool needs to know: how many to make up front, its ceiling, how to make one, and how to reset one. */
export interface PoolOptions<T> {
  /** Objects made up front, so the first busy frame does not pay for them. Clamped to `capacity`. */
  prewarm?: number;
  /** Hard ceiling. `acquire()` returns null past this and the pool never grows to meet demand. */
  capacity: number;
  /** Makes a fresh object. Only ever called `capacity` times at most. */
  create: () => T;
  /** Puts one object back in a fit-to-use state. Called on release, never on acquire. */
  reset?: (obj: T) => void;
}

/** A pool of reusable objects of one type, with a fixed ceiling. */
export class Pool<T> {
  private readonly free: T[] = [];
  private readonly capacity: number;
  private readonly create: () => T;
  private readonly reset: ((obj: T) => void) | undefined;
  /** Objects made so far, live or free. Never above `capacity`. */
  private made = 0;
  /** Objects currently out of the pool. */
  private live = 0;

  constructor(opts: PoolOptions<T>) {
    this.capacity = Math.max(0, Math.floor(opts.capacity));
    this.create = opts.create;
    this.reset = opts.reset;
    const warm = Math.min(Math.max(0, Math.floor(opts.prewarm ?? 0)), this.capacity);
    for (let i = 0; i < warm; i++) {
      this.free.push(this.create());
      this.made++;
    }
  }

  /**
   * Takes one object out, or null when every one of `capacity` is already out. The caller decides what a
   * null means: skip the effect, drop the farthest, whatever the system can afford.
   */
  acquire(): T | null {
    const obj = this.free.pop();
    if (obj !== undefined) {
      this.live++;
      return obj;
    }
    if (this.made >= this.capacity) return null;
    this.made++;
    this.live++;
    return this.create();
  }

  /**
   * Hands one back. It is reset first, so whatever takes it next gets a clean object. A release when
   * nothing is out means the same object came back twice; that one is ignored rather than filling the
   * pool with a duplicate.
   */
  release(obj: T): void {
    if (this.live <= 0) return;
    this.live--;
    this.reset?.(obj);
    this.free.push(obj);
  }

  /** Hands back a whole list, in order. The list itself is the caller's to empty or refill. */
  releaseAll(list: readonly T[]): void {
    for (const obj of list) this.release(obj);
  }

  /** How many are out right now. */
  get activeCount(): number {
    return this.live;
  }

  /** How many have been made so far (live plus free); never above `capacity`. */
  get size(): number {
    return this.made;
  }
}
