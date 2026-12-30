// How co-op feels to a friend: a session on a real-life line (delay, jitter, loss), drawn frame by frame, and what their screen does measured
import type { Entity, InputSnapshot, SimContext, SimEvent, SimState } from '../src/types';
import { emptyInput } from '../src/types';
import { type Player, type Session, open, pass, realNow, yieldNow } from './coopKit';
import { find } from './siteKit';

/** One step of the line's clock (ms). */
const STEP = 5;
/** A drawn frame (ms). */
const FRAME = 15;
const TICK = 50;

/** A line: one way delay, how much more a message may take, and the share lost. */
export interface Line {
  delay: number;
  jitter: number;
  loss: number;
  /** The host's game stands still for `ms` every `every` ms (a busy frame), then catches up as main.ts does (at most 250 ms). */
  stall?: { every: number; ms: number };
}

export interface Pose {
  x: number;
  y: number;
  z: number;
}

/** A friend's game in a village on the host's world, on `line`. `me`: their body as the host has it. */
export class Feel {
  private t = 0;
  private lastTick = 0;
  /** Host ticks fallen due and not yet run. */
  private owed = 0;
  seq = 0;
  /** ms the friend's game spent per tick, and per drawn frame's messages. */
  readonly ms: number[] = [];
  readonly heard: { at: number; ev: SimEvent }[] = [];

  private constructor(readonly s: Session, readonly line: Line) {
    s.net.delay = Math.round(line.delay / STEP);
    s.net.jitter = Math.round(line.jitter / STEP);
    s.net.fastLoss = line.loss;
    this.seq = this.f.seq;
  }

  static async open(line: Line, seed = 4242, at: 'village' | 'wild' = 'village'): Promise<Feel> {
    const s = await open(1, seed);
    const f = new Feel(s, line);
    const sim = s.host.play.sim;
    const v = at === 'village' ? find(sim, 'village') : null;
    const bodies = [f.hostSelf, sim.state.entities.get(sim.state.players['local'] ?? -1)];
    bodies.forEach((e, i) => {
      if (!e || !v) return;
      e.pos.x = v.cx + 0.5 + i * 3;
      e.pos.y = v.cy + 0.5;
      e.z = e.prevZ = sim.tiles.ground(e.pos.x, e.pos.y) + 1;
    });
    await f.run(4000);
    return f;
  }

  get f(): Player {
    return this.s.friends[0] as Player;
  }
  get now(): number {
    return this.t;
  }
  /** The friend's own copy of the world. */
  get world(): SimState {
    return this.f.play.sim.state;
  }
  /** The host's context, to put things in its world with. */
  get hostCtx(): SimContext {
    return (this.s.host.play.sim as unknown as { ctx: SimContext }).ctx;
  }
  private body(p: Player): Entity {
    const st = p.play.sim.state;
    return st.entities.get(st.players[this.f.play.localPlayerId] ?? -1) as Entity;
  }
  get hostSelf(): Entity {
    return this.body(this.s.host);
  }
  get self(): Entity {
    return this.body(this.f);
  }

  /** Where the friend's screen has a thing now. */
  drawn(e: Entity): Pose {
    const k = Math.min(1, (this.t - this.lastTick) / TICK);
    return { x: e.prev.x + (e.pos.x - e.prev.x) * k, y: e.prev.y + (e.pos.y - e.prev.y) * k, z: e.prevZ + (e.z - e.prevZ) * k };
  }

  /** Plays `ms` of the session: `keys` for each of the friend's ticks, `each` after every drawn frame. */
  async run(ms: number, keys: (i: number) => Partial<InputSnapshot> = () => ({}), each: () => void = () => {}): Promise<void> {
    const end = this.t + ms;
    let i = 0;
    let work = 0;
    while (this.t < end) {
      this.t += STEP;
      if (this.t % TICK === 0) await yieldNow();
      pass(STEP);
      const t0 = realNow();
      this.s.net.advance();
      work += realNow() - t0;
      if (this.t % TICK === 0) this.owed++;
      const st = this.line.stall;
      if (!st || this.t % st.every >= st.ms) {
        for (this.owed = Math.min(5, this.owed); this.owed > 0; this.owed--) this.s.host.play.tick(emptyInput(++this.s.host.seq, 0));
      }
      if (this.t % TICK === 20) {
        const input = { ...emptyInput(++this.seq, 0), ...keys(i++) };
        const t1 = realNow();
        this.f.play.tick(input);
        this.ms.push(work + realNow() - t1);
        work = 0;
        this.lastTick = this.t;
      }
      if (this.t % FRAME === 0) {
        this.f.play.frame(performance.now());
        for (const ev of this.f.seen.splice(0)) this.heard.push({ at: this.t, ev });
        each();
      }
    }
  }
}

/** How unevenly something moved over drawn frames: each frame's move against the one before (cm). */
export class Kicks {
  private last: Pose | null = null;
  private step: Pose | null = null;
  readonly cm: number[] = [];
  add(p: Pose | null): void {
    const s = p && this.last ? { x: p.x - this.last.x, y: p.y - this.last.y, z: p.z - this.last.z } : null;
    if (s && this.step) this.cm.push(100 * Math.hypot(s.x - this.step.x, s.y - this.step.y));
    this.last = p;
    this.step = s;
  }
}

export function share(xs: readonly number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0;
}
