// The job pool: background jobs (jobKinds.ts) spread over worker cores, nearest first, each area kept on one core; without workers, run here a little a frame.
/**
 * Asks are keyed (asking again only updates how soon it is wanted) and can be dropped. Each core takes one job at a
 * time, the most wanted of its own lane: jobs in the same `LANE_SPAN` square go to the same core, which then already
 * holds that area's land (ways, city plans), so no work is done twice and nothing but requests and finished arrays
 * crosses between cores; a core with nothing as pressing of its own helps another lane (`HELP`). Quick jobs (`QUICK`) have no lane: the freest core takes them at once, a few at a time, beside its long job. Results are handed out in `pump` (once a frame), never in the middle of drawing.
 * Without workers (none allowed, or every one failed) the same jobs run here as generators inside `pump`'s budget.
 */
import { HELD, HELD_MOST, QUICK, type JobRequest, type JobArgs, type JobKind, type JobReply, type JobResult, startJob } from './jobKinds';

export { LANE_SPAN, laneOf } from './lanes';

/** Worker cores to start: leave one for the game itself and one for the browser's drawing. */
export function coresWanted(): number {
  const n = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, Math.min(4, n - 2));
}

interface Ask {
  kind: JobKind;
  args: unknown;
  prio: number;
  lane: number;
  done: (r: unknown) => void;
  /** Without workers: the job part done. */
  run?: Generator<void, unknown>;
}

interface Core {
  w: Worker;
  busy: boolean;
  /** Quick jobs it has been handed and not answered. */
  quick: number;
  /** The shared parts it holds, by number, longest unused first (jobKinds.ts HELD). */
  held: Map<unknown, number>;
}

/** A core leaves its own lane for a job wanted this much sooner (m of priority) than its own best: it works out that land again, but near ground never queues behind far. */
const HELP = 1500;

/** Quick jobs a core holds at once: one being done and one to go on with. */
const QUICK_EACH = 2;

export class JobPool {
  private readonly waiting = new Map<string, Ask>();
  private readonly running = new Map<number, { key: string; ask: Ask; core: Core }>();
  private readonly runningKeys = new Map<string, number>();
  private readonly cores: Core[] = [];
  private readonly inbox: { ask: Ask; result: unknown }[] = [];
  // finished but not yet handed out: asking again must not start the same job (frames are rare on a slow machine)
  private readonly readyKeys = new Set<string>();
  private nextId = 1;

  /** `make` starts one worker (null: run everything here). */
  constructor(make: (() => Worker) | null, count = coresWanted()) {
    if (!make) return;
    try {
      for (let i = 0; i < count; i++) {
        const c: Core = { w: make(), busy: false, quick: 0, held: new Map() };
        c.w.onmessage = (e: MessageEvent<JobReply>) => this.reply(c, e.data);
        c.w.onerror = (e) => (e.preventDefault(), this.lose(c));
        this.cores.push(c);
      }
    } catch {
      for (const c of this.cores.splice(0)) c.w.terminate();
    }
  }

  /** Worker cores in use (0: jobs run on the main thread). */
  get workers(): number {
    return this.cores.length;
  }

  /** Wants a job done; `prio` lower is sooner (asking again updates it), `done` gets the result in a later `pump`. */
  ask<K extends JobKind>(kind: K, key: string, args: JobArgs<K>, prio: number, lane: number, done: (r: JobResult<K>) => void): void {
    const a = this.waiting.get(key);
    if (a) a.prio = prio;
    else if (!this.runningKeys.has(key) && !this.readyKeys.has(key)) {
      this.waiting.set(key, { kind, args, prio, lane, done: done as (r: unknown) => void });
      if (QUICK.has(kind) && this.cores.length) this.feedQuick();
    }
  }

  /** Not wanted any more: forgotten if waiting, its result thrown away if running. */
  drop(key: string): void {
    this.waiting.delete(key);
    const id = this.runningKeys.get(key);
    if (id === undefined) return;
    this.runningKeys.delete(key);
    const r = this.running.get(id);
    if (r) r.ask.done = () => {};
  }

  /** Nothing asked so far is wanted any more (the view was replaced): waiting jobs go, running ones' results are thrown away. */
  forget(): void {
    this.waiting.clear();
    for (const r of this.running.values()) r.ask.done = () => {};
    this.runningKeys.clear();
    this.inbox.length = 0;
    this.readyKeys.clear();
  }

  /** Runs a job here, to its end, at once (something the view cannot do without). */
  now<K extends JobKind>(kind: K, args: JobArgs<K>): JobResult<K> {
    const g = startJob(kind, args);
    let r = g.next();
    while (!r.done) r = g.next();
    return r.value as JobResult<K>;
  }

  /** Once a frame: hands out finished results, keeps every core busy, or (no workers) works jobs for up to `ms`. */
  pump(ms: number): void {
    this.readyKeys.clear();
    for (const { ask, result } of this.inbox.splice(0)) ask.done(result);
    if (this.cores.length) {
      for (const c of this.cores) this.feed(c);
      return;
    }
    const end = performance.now() + ms;
    while (performance.now() < end) {
      const best = this.best(() => true);
      if (!best) return;
      const [key, a] = best;
      a.run ??= startJob(a.kind, a.args);
      while (performance.now() < end) {
        const r = a.run.next();
        if (!r.done) continue;
        this.waiting.delete(key);
        a.done(r.value);
        break;
      }
    }
  }

  private best(fits: (a: Ask) => boolean): [string, Ask] | null {
    let best: [string, Ask] | null = null;
    for (const e of this.waiting) if (fits(e[1]) && (!best || e[1].prio < best[1].prio)) best = e;
    return best;
  }

  /** Gives an idle core the most wanted job of its lane. */
  private feed(c: Core): void {
    this.feedQuick();
    if (c.busy) return;
    const i = this.cores.indexOf(c);
    const n = this.cores.length;
    const own = this.best((a) => !QUICK.has(a.kind) && a.lane % n === i);
    const any = this.best((a) => !QUICK.has(a.kind));
    if (!any) return;
    const best = own && own[1].prio - any[1].prio < HELP ? own : any;
    c.busy = true;
    this.hand(c, ...best);
  }

  /** Hands out the most wanted quick jobs while a core has room for one. */
  private feedQuick(): void {
    for (;;) {
      const c = this.cores.reduce((a, b) => (b.quick < a.quick || (b.quick === a.quick && a.busy && !b.busy) ? b : a), this.cores[0]!);
      if (!c || c.quick >= QUICK_EACH) return;
      const best = this.best((a) => QUICK.has(a.kind));
      if (!best) return;
      c.quick++;
      this.hand(c, ...best);
    }
  }

  private hand(c: Core, key: string, a: Ask): void {
    this.waiting.delete(key);
    const id = this.nextId++;
    this.running.set(id, { key, ask: a, core: c });
    this.runningKeys.set(key, id);
    c.w.postMessage(this.request(c, id, a));
  }

  /** The job as this core needs to hear it: shared parts it already holds go as their numbers. */
  private request(c: Core, id: number, a: Ask): JobRequest {
    const args = { ...(a.args as Record<string, unknown>) };
    const names = HELD[a.kind];
    if (!names) return { id, kind: a.kind, args };
    const held: NonNullable<JobRequest['held']> = [];
    for (const name of names) {
      const part = args[name];
      delete args[name];
      const had = c.held.get(part);
      const no = had ?? this.nextId++;
      c.held.delete(part);
      c.held.set(part, no);
      held.push(had === undefined ? [name, no, part] : [name, no]);
    }
    const drop: number[] = [];
    for (const [part, no] of c.held) {
      if (c.held.size <= HELD_MOST) break;
      c.held.delete(part);
      drop.push(no);
    }
    return { id, kind: a.kind, args, held, ...(drop.length ? { drop } : {}) };
  }

  private reply(c: Core, m: JobReply): void {
    const r = this.running.get(m.id);
    if (r && QUICK.has(r.ask.kind)) c.quick--;
    else c.busy = false;
    this.running.delete(m.id);
    if (r && this.runningKeys.get(r.key) === m.id) this.runningKeys.delete(r.key);
    if (r && m.error === undefined) {
      this.inbox.push({ ask: r.ask, result: m.result });
      this.readyKeys.add(r.key);
    }
    else if (m.error !== undefined) console.warn('background job failed:', m.error);
    this.feed(c);
  }

  /** A worker that broke: its jobs wait again (for the other cores, or for the main thread when none is left). */
  private lose(c: Core): void {
    c.w.terminate();
    this.cores.splice(this.cores.indexOf(c), 1);
    for (const [id, r] of this.running) {
      if (r.core !== c) continue;
      this.running.delete(id);
      this.runningKeys.delete(r.key);
      this.waiting.set(r.key, r.ask);
    }
  }
}
