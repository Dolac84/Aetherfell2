// The runebook's moves over time: the thrust and the covers' swing, each rune's flight out of the pages and home again, links joining, the slam and its recoil
import type { RuneDrawView, RuneId } from '../../types';
import { PAGES as P } from '../../content/spellPages';
import { BOOK_MAP_HOLD as M } from '../../content/bookMap';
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

/** `read`: held open under your eyes on the spells you cast lately; `map`: under the small map; `pour`: the full map streams out of it or back in. */
export type ShowPhase = 'down' | 'open' | 'read' | 'map' | 'pour' | 'shut';
export type Held = 'read' | 'map' | 'pour';
const HELD: ReadonlySet<ShowPhase> = new Set<ShowPhase>(['read', 'map', 'pour']);
const BLANK: RuneDrawView = { yaw: 0, pitch: 0, spots: [], radius: 0.24, pen: { x: 0, y: 0 }, links: [], over: null };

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
  private readonly near = new Spring(0);
  /** Seconds the pages have been open, and whether it is them the book now shuts on. */
  private readT = 0;
  private pages = false;
  private landed = 0;
  /** The map's way out of the page and back, 0..1. */
  private land = 0;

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
  /** How far it is brought from where you draw in it to under your eyes, 0..1. */
  get reading(): number {
    return this.near.x;
  }
  get busy(): boolean {
    return this.phase !== 'down';
  }

  /** `quick`: a spell is already being cast, so the hand is wanted. `on`: open on its pages, or under the map. */
  step(view: RuneDrawView | null, dt: number, quick: boolean, on: Held | null = null): void {
    if (view) this.follow(view);
    else if (on) {
      if (this.phase !== on) this.enter(on);
    } else if (this.phase !== 'down' && this.phase !== 'shut') this.enter('shut');
    if (this.phase === 'down') return;
    const was = this.t;
    this.t += dt;
    const paged = HELD.has(this.phase);
    if (this.phase !== 'map') this.land = Math.max(0, this.land - dt / M.open.fold);
    else if (this.t > M.open.after) {
      const low = this.land < 1;
      this.land = Math.min(1, this.land + dt / M.open.rise);
      if (low && this.land === 1) this.touch();
    }
    for (let i = 0; i < this.joined.length; i++) this.joined[i] = (this.joined[i] ?? 0) + dt;
    this.pulse = Math.max(0, this.pulse - dt / S.ring.pulse);
    const links = this.view?.links.length ?? 0;
    this.spin += dt * (S.ring.spin + links * S.ring.perLink) * (this.phase === 'shut' ? 6 : 1 + this.pulse * 2);
    const gather = S.shut.gather;
    this.near.step(this.pages ? 1 : 0, P.swing.stiff, P.swing.damp, dt);
    if (paged) {
      this.readT = this.t;
      // What was on its way out to be drawn with sinks back first.
      if (this.view?.spots.length && this.t > gather) this.view = { ...this.view, spots: [], links: [] };
    }
    if (this.phase === 'open' || paged) {
      this.arm.step(1, S.arm.stiff, S.arm.damp, dt);
      this.hinge.step(paged || this.t > S.open.part ? 1 : 0, S.hinge.stiff, S.hinge.damp, dt);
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
  /** How long it had been open to draw in, and how far the circle had spread, as it was shut or taken to be read: all goes home from there. */
  private openT = 0;
  private sunk = 0;

  /** Another spell is touched on the page: the light beats and the hand feels it. */
  touch(): void {
    this.pulse = 1;
    this.kick.v += P.pen.nudge;
  }

  private enter(phase: ShowPhase): void {
    if (this.phase === 'open') {
      this.openT = this.t;
      this.sunk = this.spread;
    }
    if (HELD.has(phase)) this.pages = true;
    if (phase === 'open') this.pages = false;
    if (this.pages && !this.view) this.view = BLANK;
    if (phase === 'shut' && this.pages) {
      this.view = { ...(this.view ?? BLANK), spots: [], links: [] };
      this.joined.length = 0;
    }
    this.phase = phase;
    this.t = 0;
    this.landed = 0;
    this.slammed = -1;
    if (phase === 'down') {
      this.view = null;
      this.joined.length = 0;
      this.arm.x = this.arm.v = this.hinge.x = this.hinge.v = this.kick.x = this.kick.v = this.near.x = this.near.v = 0;
      this.pages = false;
      this.land = 0;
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
    const step = Math.min(S.open.step, S.open.spread / Math.max(1, n));
    const o = clamp01(((this.phase === 'open' ? this.t : this.openT) - S.open.out - i * step) / S.open.fly);
    const far = o <= 0 ? 0 : backOut(o);
    if (this.phase === 'open') return { k: far, turn: -(1 - o) * (1 - o) * S.open.swirl };
    if (this.phase === 'down') return { k: 0, turn: 0 };
    const links = this.view?.links ?? [];
    const at = links.lastIndexOf(rune);
    const end = at >= 0 ? this.home(at, links.length) : S.shut.gather * (0.55 + (0.25 * i) / Math.max(1, n));
    const t = clamp01(this.t / end);
    return { k: far * (1 - t * t * t), turn: t * t * S.shut.swirl };
  }

  /** How far the floating circle is spread: 0 in the book, 1 round the runes. */
  get spread(): number {
    if (this.phase === 'open') return Math.max(0, backOut(clamp01((this.t - S.open.out) / (S.open.fly + 0.06))));
    if (this.phase === 'down') return 0;
    if (this.phase === 'shut' && this.pages) return 0;
    return this.sunk * (1 - clamp01(this.t / S.shut.gather) ** 3);
  }

  /** How far out of the spine something on the pages is (0 in the book, 1 in its place): it comes out `after` s in; `last` (0..1) is its turn to go home. */
  lifted(after: number, last: number): number {
    if (!this.pages || this.phase === 'down') return 0;
    const out = (t: number): number => {
      const k = clamp01((t - after) / P.out.fly);
      return k <= 0 ? 0 : backOut(k);
    };
    if (this.phase === 'read') return out(this.t);
    const end = S.shut.gather * (P.home.first + (P.home.last - P.home.first) * last);
    return out(this.readT) * (1 - clamp01(this.t / end) ** 3);
  }

  /** How far the land has risen out of the page: 0 in it, 1 in its place, a little past as it seats. */
  get risen(): number {
    if (this.land <= 0) return 0;
    return this.phase === 'map' ? Math.max(0, backOut(this.land)) : 1 - (1 - this.land) ** 3;
  }

  /** Blocks hurry through the pages: they turn over and over, forward as it all goes out and back as it comes home. */
  private riffled(i: number): number {
    const k = (((this.fluttered + i / P.leaves.n) % 1) + 1) % 1;
    return k * k * (3 - 2 * k);
  }
  private fluttered = 0;

  /** The stream's push on the book this moment: `flow` 0..1. */
  pour(flow: number, back: boolean, dt: number): void {
    this.fluttered += (back ? -1 : 1) * M.pour.flutter * (0.35 + 0.65 * flow) * dt;
    this.kick.v += M.pour.push * flow * S.recoil.stiff * dt;
    if (flow > 0.05) this.pulse = Math.max(this.pulse, 0.55 * flow);
  }

  /** How far over leaf `i` has turned on its way to the pages, 0..1. */
  leaf(i: number): number {
    if (!this.pages) return 0;
    if (this.phase === 'pour') return this.riffled(i);
    const k = clamp01((Math.max(this.readT, HELD.has(this.phase) ? this.t : 0) - i * P.leaves.step) / P.leaves.turn);
    return k * k * (3 - 2 * k);
  }
}
