// The runebook's moves over time: the thrust and the covers' swing, each rune's flight out of the pages and home again, links joining, the slam and its recoil
import type { RuneDrawView, RuneId } from '../../types';
import { RUNE_SHOW as S } from '../../content/runeShow';

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
/** Past its end and back: a rune arrives with a little swing. */
const backOut = (t: number): number => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;

/** One spring, stepped finely enough to stay the same at any frame rate. */
class Spring {
  v = 0;
  constructor(public x: number) {}
  step(to: number, stiff: number, damp: number, dt: number): void {
    const n = Math.max(1, Math.ceil(dt * 240));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((to - this.x) * stiff - this.v * damp) * h;
      this.x += this.v * h;
    }
  }
}

export type ShowPhase = 'down' | 'open' | 'shut';

export class RuneShow {
  phase: ShowPhase = 'down';
  /** Seconds into the phase. */
  t = 0;
  /** What was last drawn (kept while the book shuts). */
  view: RuneDrawView | null = null;
  /** Seconds since each linked rune joined, in order. */
  readonly joined: number[] = [];
  /** 1 as a rune joins, fading: everything lit beats with it. */
  pulse = 0;
  /** How far the circles have turned (rad). */
  spin = 0;
  /** Seconds since the covers met; negative until they do. */
  slammed = -1;
  private readonly arm = new Spring(0);
  private readonly hinge = new Spring(0);
  private readonly kick = new Spring(0);
  private landed = 0;

  /** How far up the book is: 0 away, 1 held, a little past it at the end of the thrust. */
  get up(): number {
    return this.arm.x;
  }
  /** How far open the covers are, 0..1 (a little past as they bounce). */
  get open(): number {
    return this.hinge.x;
  }
  /** The recoil (m, toward you and down). */
  get recoil(): number {
    return this.kick.x;
  }
  get busy(): boolean {
    return this.phase !== 'down';
  }

  /** `quick`: a spell is already being cast, so the hand is wanted. */
  step(view: RuneDrawView | null, dt: number, quick: boolean): void {
    if (view) this.follow(view);
    else if (this.phase === 'open') this.enter('shut');
    if (this.phase === 'down') return;
    const was = this.t;
    this.t += dt;
    for (let i = 0; i < this.joined.length; i++) this.joined[i] = (this.joined[i] ?? 0) + dt;
    this.pulse = Math.max(0, this.pulse - dt / S.ring.pulse);
    const links = this.view?.links.length ?? 0;
    this.spin += dt * (S.ring.spin + links * S.ring.perLink) * (this.phase === 'shut' ? 6 : 1 + this.pulse * 2);
    const gather = S.shut.gather;
    if (this.phase === 'open') {
      this.arm.step(1, S.arm.stiff, S.arm.damp, dt);
      this.hinge.step(this.t > S.open.part ? 1 : 0, S.hinge.stiff, S.hinge.damp, dt);
    } else {
      while (this.landed < links && this.t >= this.home(this.landed, links)) {
        this.kick.v += S.recoil.rune;
        this.landed++;
      }
      if (this.t < gather) this.arm.step(1, S.arm.stiff, S.arm.damp, dt);
      else {
        // The covers fall together faster and faster, and stop dead on each other.
        const from = was < gather ? this.hinge.x : null;
        if (from !== null) this.shutFrom = from;
        this.hinge.x = this.shutFrom * (1 - clamp01((this.t - gather) / S.shut.slam) ** 2);
        this.hinge.v = 0;
        if (this.slammed < 0 && this.t >= gather + S.shut.slam) {
          this.slammed = 0;
          this.kick.v += S.recoil.slam;
          this.pulse = 1;
        } else if (this.slammed >= 0) this.slammed += dt;
        const held = this.slammed >= 0 && this.slammed > (quick ? S.shut.quick : S.shut.hold);
        if (held) this.arm.step(0, S.arm.down.stiff, S.arm.down.damp, dt);
        else this.arm.step(1, S.arm.stiff, S.arm.damp, dt);
        if (held && this.arm.x < 0.03) this.enter('down');
      }
    }
    this.kick.step(0, S.recoil.stiff, S.recoil.damp, dt);
  }

  private shutFrom = 1;

  private enter(phase: ShowPhase): void {
    this.phase = phase;
    this.t = 0;
    this.landed = 0;
    this.slammed = -1;
    if (phase === 'down') {
      this.view = null;
      this.joined.length = 0;
      this.arm.x = this.arm.v = this.hinge.x = this.hinge.v = this.kick.x = this.kick.v = 0;
    }
  }

  private follow(v: RuneDrawView): void {
    if (this.phase !== 'open') {
      this.enter('open');
      this.joined.length = 0;
      this.pulse = 0;
    }
    this.view = v;
    if (v.links.length > this.joined.length) {
      this.pulse = 1;
      this.kick.v += S.recoil.link;
    }
    while (this.joined.length < v.links.length) this.joined.push(0);
    this.joined.length = v.links.length;
  }

  /** When (s into the closing) the `i`th of `n` linked runes is back in the pages: in the order drawn, the last one with the slam. */
  private home(i: number, n: number): number {
    const step = Math.min(S.shut.step, (S.shut.gather * 0.5) / Math.max(1, n));
    return S.shut.gather - (n - 1 - i) * step;
  }

  /** How far out of the pages the `i`th of `n` runes on the ring is (0 in the book, 1 in its place, a little past as it arrives) and how far it still swings round the ring (rad). */
  out(i: number, n: number, rune: RuneId): { k: number; turn: number } {
    if (this.phase === 'open') {
      const step = Math.min(S.open.step, S.open.spread / Math.max(1, n));
      const t = clamp01((this.t - S.open.out - i * step) / S.open.fly);
      return { k: t <= 0 ? 0 : backOut(t), turn: -(1 - t) * (1 - t) * S.open.swirl };
    }
    if (this.phase === 'down') return { k: 0, turn: 0 };
    const links = this.view?.links ?? [];
    const at = links.lastIndexOf(rune);
    const end = at >= 0 ? this.home(at, links.length) : S.shut.gather * (0.55 + (0.25 * i) / Math.max(1, n));
    const t = clamp01(this.t / end);
    return { k: 1 - t * t * t, turn: t * t * S.shut.swirl };
  }

  /** How far the floating circle is spread: 0 in the book, 1 round the runes. */
  get spread(): number {
    if (this.phase === 'open') return Math.max(0, backOut(clamp01((this.t - S.open.out) / (S.open.fly + 0.06))));
    if (this.phase === 'down') return 0;
    return 1 - clamp01(this.t / S.shut.gather) ** 3;
  }
}
