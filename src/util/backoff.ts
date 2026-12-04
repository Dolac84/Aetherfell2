// Exponential backoff with jitter: how long to wait before the next try, so a retry budget outlasts a bad minute
// instead of burning every try inside it, and two callers retrying the same thing never fire in lockstep.

/**
 * How a wait grows. Defaults are the ones co-op uses: 1 s, doubling, capped at 16 s, ±25% wobble.
 * Anywhere else that retries something over a network (a lobby, a matchmaker, a third peer) can pass its own.
 */
export interface BackoffOptions {
  /** Wait before the first retry (ms). Doubles each retry after that. */
  baseMs?: number;
  /** The longest any one wait may be (ms). */
  capMs?: number;
  /** Wobble either side of a wait, as a fraction (0.25 = ±25%). 0 makes the waits exact — useful in a test. */
  jitter?: number;
  /** Where the wobble comes from, in [0, 1). A fixed source makes a test's waits predictable. */
  random?: () => number;
}

const BASE_MS = 1000;
const CAP_MS = 16000;
const JITTER = 0.25;

/** The wait before retry number `tries` (0 for the first retry). Jittered around the growing interval. */
export function backoffDelay(tries: number, opts: BackoffOptions = {}): number {
  const base = opts.baseMs ?? BASE_MS;
  const cap = opts.capMs ?? CAP_MS;
  const spread = opts.jitter ?? JITTER;
  const random = opts.random ?? Math.random;
  const plain = Math.min(cap, base * 2 ** Math.max(0, tries));
  return Math.round(plain * (1 - spread + random() * spread * 2));
}

/**
 * A retry budget: a number of attempts, handed out one at a time together with the wait before each.
 * Spending the budget is the only way to get a wait, so a caller cannot retry forever by forgetting to count.
 */
export class Backoff {
  private left: number;
  /** Retries handed out so far; the first one waits `baseMs`. */
  private used = 0;

  constructor(attempts: number, private readonly opts: BackoffOptions = {}) {
    this.left = Math.max(0, Math.floor(attempts));
  }

  /** Retries still allowed. */
  get remaining(): number {
    return this.left;
  }

  /** Take one retry from the budget and return the wait before it, or null when the budget is spent. */
  next(): number | null {
    if (this.left <= 0) return null;
    this.left--;
    return backoffDelay(this.used++, this.opts);
  }

  /** Refill the budget for a new round (a fresh join, or a fresh host) and start the waits from the base again. */
  reset(attempts: number): void {
    this.left = Math.max(0, Math.floor(attempts));
    this.used = 0;
  }
}
