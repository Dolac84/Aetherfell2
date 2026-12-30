// Whole co-op sessions for the checks: games over MemoryNet run by the game's own co-op code, a shared test clock, players' keys, distances
import { CONTENT } from '../src/content';
import { CoopPlay } from '../src/mainCoop';
import { NetSession } from '../src/net';
import { Simulation, createState } from '../src/sim';
import type { InputSnapshot, SimEvent } from '../src/types';
import { emptyInput } from '../src/types';
import { MemoryNet } from './netKit';

export function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
}

// The game's clock, moved by `tick`: 50 ms a tick, so timing is the same however fast this machine is.
let clock = 0;
/** This machine's own clock, for measuring costs. */
export const realNow = performance.now.bind(performance);
/** This machine's own timer (Node's own, which nothing here replaces). */
const realTimeout = (globalThis as unknown as { process: { getBuiltinModule(id: 'node:timers'): { setTimeout(fn: () => void, ms: number): unknown } } }).process.getBuiltinModule('node:timers').setTimeout;
performance.now = () => clock;

// The game's timers (rejoin waits, pings, hand-over waits) run on the same clock: on the machine's own they would fire
// after more or fewer ticks the busier the machine, and a check would test the machine, not the game.
interface Timer {
  at: number;
  every: number;
  fn: () => void;
}
const timers = new Map<number, Timer>();
let timerId = 0;
function addTimer(fn: unknown, ms: unknown, every: boolean, args: unknown[]): number {
  const wait = Math.max(every ? 1 : 0, Number(ms) || 0);
  const id = ++timerId;
  if (typeof fn === 'function') timers.set(id, { at: clock + wait, every: every ? wait : 0, fn: () => (fn as (...a: unknown[]) => void)(...args) });
  return id;
}
const dropTimer = (id: unknown): void => void timers.delete(Number(id));
const g = globalThis as unknown as Record<string, unknown>;
g['setTimeout'] = (fn: unknown, ms?: unknown, ...args: unknown[]) => addTimer(fn, ms, false, args);
g['setInterval'] = (fn: unknown, ms?: unknown, ...args: unknown[]) => addTimer(fn, ms, true, args);
g['clearTimeout'] = dropTimer;
g['clearInterval'] = dropTimer;
/** Every timer due by now, earliest first (one set while these run waits for its own time, as in a browser). */
function runTimers(): void {
  const due = [...timers].filter(([, t]) => t.at <= clock).sort((a, b) => a[1].at - b[1].at || a[0] - b[0]);
  for (const [id, t] of due) {
    if (timers.get(id) !== t) continue;
    if (t.every) t.at += t.every;
    else timers.delete(id);
    t.fn();
  }
}
export const exit = (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit;

export interface Player {
  name: string;
  play: CoopPlay;
  joined: boolean;
  seen: SimEvent[];
  seq: number;
  yaw: number;
  forward: number;
  /** ms each of this game's ticks took (only while it hosts or runs a realm). */
  ms: number[];
}

/** A game on `net`; `id`: its lasting co-op id (a browser keeps one; here each game is told its own). */
export function player(net: MemoryNet, name: string, id = ''): Player {
  const session = new NetSession(net.meeting);
  session.coop = CONTENT.rules.coop;
  session.myId = id;
  const p: Player = { name, play: undefined as unknown as CoopPlay, joined: false, seen: [], seq: 0, yaw: 0, forward: 0, ms: [] };
  p.play = new CoopPlay(new Simulation(createState(1)), session, {
    replaced: () => {},
    react: (events) => {
      if (p.seen.length < 50_000) p.seen.push(...events);
    },
    guestCheat: () => {},
    joined: () => {
      p.joined = true;
    },
  });
  return p;
}

export function keys(p: Player): InputSnapshot {
  const i = emptyInput(++p.seq, p.yaw);
  i.forward = p.forward;
  return i;
}

export interface Session {
  net: MemoryNet;
  host: Player;
  friends: Player[];
}

/** Moves the test clock on `ms`, running the game's timers that fall due. */
export function pass(ms: number): void {
  clock += ms;
  runTimers();
}

/** Lets work the game does off its main thread (squeezing copies) finish, as it would between frames. */
export const yieldNow = (): Promise<void> => new Promise((r) => realTimeout(r, 0));

/** One tick for every game: the network moves, then each plays its keys and draws a frame. */
export async function tick(s: Session, n = 1): Promise<void> {
  for (let k = 0; k < n; k++) {
    await yieldNow();
    pass(50);
    s.net.advance();
    for (const p of [s.host, ...s.friends]) {
      if (p !== s.host && !p.joined) continue;
      const hosting = !p.play.guest;
      const t0 = realNow();
      p.play.tick(keys(p));
      if (hosting) p.ms.push(realNow() - t0);
      p.play.frame(clock);
    }
  }
}

/** A host (world from `seed`) and `friends` friends who join it by its code (`ids`: their lasting ids). */
export async function open(friends: number, seed: number, setup: (net: MemoryNet) => void = () => {}, ids: string[] = []): Promise<Session> {
  const net = new MemoryNet();
  net.delay = 2;
  setup(net);
  const host = player(net, 'Host', 'host');
  host.play.sim = new Simulation(createState(seed));
  host.play.play('Host', undefined, true);
  host.joined = true;
  const s: Session = { net, host, friends: [] };
  await tick(s, 4);
  for (let i = 0; i < friends; i++) {
    const f = player(net, `Friend${i + 1}`, ids[i] ?? '');
    f.play.join(codeOf(s), f.name);
    s.friends.push(f);
  }
  await waitJoined(s);
  return s;
}

export function codeOf(s: Session): string {
  return s.host.play.net.status.code ?? '';
}

/** Ticks until every friend plays (at most `max`). */
export async function waitJoined(s: Session, max = 60): Promise<void> {
  for (let i = 0; i < max && !s.friends.every((f) => f.joined); i++) await tick(s);
}

export type At = { x: number; y: number } | null;

export function bodyOf(play: CoopPlay, playerId: string): At {
  const id = play.sim.state.players[playerId];
  const e = id !== undefined ? play.sim.state.entities.get(id) : undefined;
  return e ? { x: e.pos.x, y: e.pos.y } : null;
}

export const gap = (a: At, b: At): number => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity);

/** How far `guests`' worlds are from `world`'s: their own bodies, and every other player there as they see them. */
export function drift(world: CoopPlay, guests: readonly Player[]): { own: number; others: number } {
  let own = 0;
  let others = 0;
  for (const f of guests) {
    for (const id of Object.keys(world.sim.state.players)) {
      const d = gap(bodyOf(f.play, id), bodyOf(world, id));
      if (id === f.play.localPlayerId) own = Math.max(own, d);
      else others = Math.max(others, d);
    }
  }
  return { own, others };
}

export const average = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
