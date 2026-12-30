// How fast this machine is against the one the checks' time budgets were set on, so a slower runner (a small CI box)
// gets as much more time as it needs and a time check fails only when the game itself got slower.

/** What `work` takes on the machine the budgets were set on (ms, the middle of several runs). */
const REFERENCE_MS = 20;

/** A fixed piece of work much like a game step: numbers, maps of things, text written and read. */
function work(): number {
  const things = new Map<number, { x: number; y: number; hp: number; name: string }>();
  let sum = 0;
  for (let i = 0; i < 4000; i++) things.set(i, { x: Math.sin(i) * 100, y: Math.cos(i) * 100, hp: i % 97, name: `thing ${i}` });
  for (let pass = 0; pass < 6; pass++) {
    for (const t of things.values()) {
      t.x += Math.cos(t.y * 0.01) * 0.5;
      t.y += Math.sin(t.x * 0.01) * 0.5;
      sum += Math.hypot(t.x, t.y);
    }
  }
  const text = JSON.stringify([...things.values()]);
  sum += (JSON.parse(text) as unknown[]).length;
  // Short-lived things by the thousand, as a game step makes: on a busy machine the memory sweep's helpers wait for a
  // core, and a step slows by much more than plain sums do, so this has to feel it too.
  for (let c = 0; c < 10; c++) {
    const made: { i: number; s: number[]; k: string }[] = [];
    for (let i = 0; i < 20000; i++) made.push({ i, s: [i, i + 1], k: `k${i & 63}` });
    sum += made.length;
  }
  return sum;
}

/**
 * The machine's own clock in ms: checks that play sessions in memory move `performance.now` by hand, so it cannot time
 * anything here.
 */
const hrtime = (globalThis as unknown as { process: { hrtime: { bigint(): bigint } } }).process.hrtime;
const now = (): number => Number(hrtime.bigint()) / 1e6;

/** Node's own timer: the co-op checks run the game's timers on their test clock (coopKit). */
const realInterval = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:timers'): { setInterval(fn: () => void, ms: number): { unref(): void } } } }).process.getBuiltinModule('node:timers').setInterval;
// Both against the budgets' machine, unclamped: a machine faster than it still shows how much busier it got.
let measured: number | null = null;
/** The slowest this machine has been found since (see `inTime`): budgets that were missed get this much more. */
let busiest = 0;

/** The middle of seven runs of `work`, after one to warm up, against the budgets' machine. */
function measure(): number {
  work();
  const times: number[] = [];
  for (let i = 0; i < 7; i++) {
    const t = now();
    work();
    times.push(now() - t);
  }
  times.sort((a, b) => a - b);
  return (times[3] ?? REFERENCE_MS) / REFERENCE_MS;
}

/** How slow this machine is now against the budgets' one, unclamped. */
function speed(): number {
  if (measured === null) {
    measured = measure();
    watch();
  }
  return Math.max(measured, busiest);
}

/**
 * How many times slower than the budgets' machine this one is (1 at least, 4 at most): multiply a check's ms budget by
 * it. Measured once, the middle of seven runs, so a busy moment does not count; a later busy spell, found by `inTime`,
 * raises it.
 */
export function slowness(): number {
  return Math.min(4, Math.max(1, speed()));
}

/** Times of `work` while the check runs (one every few seconds, between its steps, never inside a timed one). */
const lately: number[] = [];
/**
 * A machine can get busy partway (other checks start, another program wakes) and quiet again before a check is made, so
 * it is measured again every few seconds through the run: the middle of the last three, at its slowest, counts.
 */
function watch(): void {
  const timer = realInterval(() => {
    const t = now();
    work();
    lately.push(now() - t);
    if (lately.length > 3) lately.shift();
    if (lately.length < 3) return;
    const mid = [...lately].sort((a, b) => a - b)[1] ?? REFERENCE_MS;
    busiest = Math.max(busiest, mid / REFERENCE_MS);
  }, 2000);
  timer.unref();
}

/** Each budget made, with how slow the machine was when it was made (`speed`). */
const madeAt = new Map<number, number>();
/** A ms budget for this machine. */
export function msBudget(ms: number): number {
  const budget = ms * slowness();
  madeAt.set(budget, speed());
  return budget;
}

/**
 * Whether `ms` keeps within `budget` (made with `msBudget`). A miss measures the machine again first: on a machine that
 * has got busier since (other checks, other programs), the budget grows with it, so a time check fails only when the
 * game itself got slower, not because the machine was busy while it ran.
 */
export function inTime(ms: number, budget: number): boolean {
  if (ms < budget) return true;
  const was = madeAt.get(budget) ?? speed();
  busiest = Math.max(busiest, measure(), measure());
  return ms < budget * Math.min(4, Math.max(1, speed() / was));
}
