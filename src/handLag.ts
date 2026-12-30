// What a hand brings about is seen and heard when the hand gets there: how long each happening waits for the reach that caused it (content/handDeeds.ts)
import type { SimEvent } from './types';
import { HAND_DEEDS } from './content/handDeeds';
import { reachOf, workOf } from './content/handTime';

const WAITS: ReadonlySet<SimEvent['type']> = new Set(['pickup', 'containerOpened', 'storeOpened', 'doorToggled', 'doorJammed', 'switched', 'latch', 'unlocked', 'locked', 'rung', 'stoked', 'laid', 'tileBroken', 'call']);
/** How near the hand's hold a happening must be to be its doing (m), how long after it still counts, and how long a deed may wait for the one before (s). */
const NEAR = 1.6;
const KEPT = 0.12;
const MOST = 0.4;

interface Reach {
  by: number;
  x: number;
  y: number;
  at: number;
  /** When the hand has hold, and when it is free for the next thing. */
  meets: number;
  free: number;
}

export class HandLag {
  private reaches: Reach[] = [];

  /** Seconds from `now` until `e` should be seen and heard (0: at once). A deed begun while the hand is still at the last one follows it. */
  of(e: SimEvent, now: number): number {
    if (e.type === 'handled') {
      const d = HAND_DEEDS[e.how];
      this.reaches = this.reaches.filter((r) => now < r.free || now < r.at + KEPT);
      const before = this.reaches.filter((r) => r.by === e.entity).at(-1);
      const meets = Math.max(now, Math.min(now + MOST, before?.free ?? now)) + reachOf(d);
      this.reaches.push({ by: e.entity, x: e.x, y: e.y, at: now, meets, free: meets + workOf(d) });
      return meets - now;
    }
    if (!WAITS.has(e.type)) return 0;
    const at = 'x' in e ? e : null;
    const r = this.reaches.filter((q) => now < q.at + KEPT && (('player' in e && e.player === q.by) || (!!at && Math.hypot(at.x - q.x, at.y - q.y) < NEAR))).at(-1);
    return r ? Math.max(0, r.meets - now) : 0;
  }
}

/** Happenings put off until their hand is there. */
export class Later<T> {
  private readonly list: { at: number; what: T }[] = [];

  add(at: number, what: T): void {
    this.list.push({ at, what });
  }

  /** Those whose time has come, in the order they were put off. */
  due(now: number): T[] {
    if (!this.list.some((q) => q.at <= now)) return [];
    const out = this.list.filter((q) => q.at <= now).map((q) => q.what);
    this.list.splice(0, this.list.length, ...this.list.filter((q) => q.at > now));
    return out;
  }
}
