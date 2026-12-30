// From the title page into a world: the cover stays up until the place can be seen, and only then does the world begin to run

/** One way into a world. */
export interface Journey {
  /** Makes the world and puts us in it, or asks for it (a friend's). False: it cannot be, back to where we were. */
  begin(): boolean;
  /** Steps the world takes under the cover (the ground and the folk near are put there in the first ones). */
  steps: number;
  /** A friend's world: asked for only once we could see it, and never kept waiting for a key (our body already stands there). */
  friend?: boolean;
  /** The cover lifts. */
  opened?(): void;
}

export interface ArrivalHooks {
  /** How far the picture's shaders are. */
  graphics(): { done: number; total: number; failed: boolean };
  /** Our traveller is in the world. */
  here(): boolean;
  /** One step of the world. */
  step(): void;
  /** The place has been drawn, near land and buildings and all. */
  settled(): boolean;
  /** The mouse can be taken now (browsers allow it only shortly after a click or key). */
  mayEnter(): boolean;
  /** Asking a friend came to nothing. */
  refused(): boolean;
  /** Play begins. */
  open(): void;
  /** Nothing came of it: back to the title page or the game before. */
  back(): void;
}

/** What the cover shows. `press`: all is ready, any key goes in. */
export type Cover = { kind: 'failed' | 'press' } | { kind: 'graphics'; done: number; total: number } | { kind: 'world' | 'asking' };

/** Longest wait (ms) for the last of the near land once all else is ready: a slow machine goes in all the same. */
const SETTLE_MS = 8000;

/** Steps under the cover run for about this long (ms) a frame, so the page stays live. */
const STEP_MS = 25;

export class Arrival {
  private journey: Journey | null = null;
  private frames = 0;
  private begun = false;
  private steps = 0;
  private since: number | null = null;
  private pressed = false;

  constructor(private readonly hooks: ArrivalHooks) {}

  /** The cover is up: the world does not run and no key reaches it. */
  get covered(): boolean {
    return this.journey !== null;
  }

  /** Covered in a friend's world, which runs on without waiting for us: our side keeps in touch. */
  get waitedFor(): boolean {
    return this.journey?.friend === true && this.begun && this.hooks.here();
  }

  setOut(j: Journey): void {
    this.journey = j;
    this.frames = this.steps = 0;
    this.begun = this.pressed = false;
    this.since = null;
  }

  /** A key or click while the cover is up. */
  press(): void {
    this.pressed = this.since !== null;
  }

  /** Once a drawn frame (`now`, ms): does the next part of the way; returns what the cover shows (null: none). */
  frame(now: number): Cover | null {
    const j = this.journey;
    if (!j) return null;
    const h = this.hooks;
    const g = h.graphics();
    if (g.failed) return { kind: 'failed' };
    const seeing = g.total > 0 && g.done >= g.total;
    const waiting: Cover = seeing ? { kind: j.friend ? 'asking' : 'world' } : { kind: 'graphics', done: g.done, total: g.total };
    // Making a world holds the page for a moment: the cover is on screen first.
    if (++this.frames <= 2 || (j.friend && !seeing)) return waiting;
    if (!this.begun) {
      this.begun = true;
      if (!j.begin()) return this.leave();
      return waiting;
    }
    if (j.friend && !h.here()) return h.refused() ? this.leave() : waiting;
    if (this.steps < j.steps) {
      const end = performance.now() + STEP_MS;
      do h.step();
      while (++this.steps < j.steps && performance.now() < end);
      return waiting;
    }
    if (!seeing) return waiting;
    this.since ??= now;
    if (!h.settled() && now - this.since < SETTLE_MS) return { kind: 'world' };
    if (!j.friend && !this.pressed && !h.mayEnter()) return { kind: 'press' };
    this.journey = null;
    h.open();
    j.opened?.();
    return null;
  }

  private leave(): null {
    this.journey = null;
    this.hooks.back();
    return null;
  }
}
