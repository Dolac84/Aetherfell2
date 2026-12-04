// How long since something was last heard from. One tracker for every heartbeat and every "has this link gone
// quiet?" question, so a host watching a friend and a guest watching its host measure silence the same way.

/**
 * A timestamp with a limit attached. Touch it whenever the watched thing arrives; ask it whether the gap has grown
 * past the limit. Nothing else stores `now - last` by hand, so no two links can disagree about what "quiet" means.
 *
 * Never touched counts as fresh, not stale: a tracker starts with no gap to measure. Give it its first touch when
 * the thing it watches first looks alive (a link opening, a peer joining).
 */
export class Staleness {
  private at = Number.NEGATIVE_INFINITY;

  /** `limitMs` is how long a gap may grow before this counts as stale. */
  constructor(private readonly limitMs: number) {}

  /** Record that the watched thing was seen at `at`. Any clock works as long as every call uses the same one.
   *  A time in the future gives a newly created peer extra grace before its silence counts. */
  touch(at: number): void {
    this.at = at;
  }

  /** When it was last seen. Returns -Infinity before the first touch. */
  get last(): number {
    return this.at;
  }

  /** How long since it was last seen (ms); negative while a future grace touch is still running out. */
  age(now: number): number {
    return now - this.at;
  }

  /** True when it has been quiet for longer than the limit. False before the first touch. */
  stale(now: number): boolean {
    return this.at !== Number.NEGATIVE_INFINITY && now - this.at > this.limitMs;
  }

  /** True when it is within the limit, or has never been touched. */
  fresh(now: number): boolean {
    return !this.stale(now);
  }

  /** Forget the last touch: fresh again until the next one. */
  reset(): void {
    this.at = Number.NEGATIVE_INFINITY;
  }
}
