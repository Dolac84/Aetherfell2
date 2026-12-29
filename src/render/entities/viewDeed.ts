// Your hand put to the world in first person: out to the very thing, hold of it, its work there and home, from the rows of content/handDeeds.ts
import type { HandDeedDef, HandGestureDef, HandKey, SimEvent, ViewmodelDef } from '../../types';
import { CONTENT, itemDef } from '../../content';
import { HAND_DEEDS, HAND_FEEL } from '../../content/handDeeds';
import { reachOf, workOf } from '../../content/handTime';
import type { Surface } from '../vfx/glow';
import { itemWorldSize } from './itemArt';
import { mixShape } from './handRig';
import { smooth } from './viewPose';
import { still, ViewLunge } from './viewLunge';
import { drawFree, type HandLit } from './viewThing';
import type { ViewFrame } from './viewFrame';

type Point = { x: number; y: number; z: number };
type Handled = Extract<SimEvent, { type: 'handled' }>;

interface Task {
  def: HandDeedDef;
  /** The place in the world it takes hold of; none: in front of you. */
  spot: Point | null;
  item: string | null;
  /** How much slower a heavy thing makes what follows the hold (1 = none). */
  heavy: number;
  /** Seconds until the hand sets off. */
  wait: number;
  age: number;
}

const AXES = ['x', 'y', 'z'] as const;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Between two keys: arrives and leaves at the speeds given (m/s). */
function hermite(p0: number, v0: number, p1: number, v1: number, secs: number, u: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * secs * v0 + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * secs * v1;
}

export class ViewDeeds {
  /** The eye's own spring, moved by what the hands do (viewMeal.ts and the work of a craft move it too). */
  readonly lunge = new ViewLunge();
  private readonly tasks: Task[] = [];
  private cur: Task | null = null;
  private key = 0;
  private t = 0;
  private met = false;
  private readonly from = { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 } };
  private readonly at: Point = { x: 0, y: -1, z: 0.4 };
  private readonly vel: Point = { x: 0, y: 0, z: 0 };
  private readonly shape = { curl: [0.35, 0.45, 0.52, 0.6], spread: 0.25, thumb: 0.35 };
  private readonly way = { fingers: { x: 0, y: 0, z: 1 }, back: { x: 0, y: 1, z: 0 }, shape: 'rest' as const };
  private twist = 0;
  /** The thing in the hand: its size and lean now, and how it swings. */
  private size = 0;
  private lean = 0;
  private leanV = 0;
  private pocketed: { item: string; at: Point; size: number; lean: number; t: number } | null = null;
  private readonly aim = still();
  private out = 0;
  /** Hands on a big thing carried (0..1), and how far apart they are (m). */
  private load = 0;
  private apart = 0.2;
  private readonly heart: Point = { x: 0, y: -0.2, z: 0.6 };
  private readonly spot = { x: 0, y: 0, seen: false };
  /** For the judge: whether the hand has hold and has something in it, the hand (m from the eye), and the very place it is after (screen heights off the middle). */
  seen: { met: boolean; item: boolean; hand: Point; spot: { x: number; y: number } | null } | null = null;

  /** The free hand is at something. */
  get busy(): boolean {
    return this.cur !== null || this.load > 0.02 || this.tasks.length > 0;
  }
  /** Both hands are: what the main hand holds is down out of the way (0..1). */
  get both(): number {
    return Math.max(smooth(this.load * 1.4), this.cur?.def.both ? 1 : 0);
  }
  /** How far the body leans into a reach of one hand (0..1): the other shoulder goes back. */
  get reaching(): number {
    return this.out;
  }

  /** `lag`: seconds until the hand must have hold of it (src/handLag.ts). */
  handled(e: Handled, lag: number): void {
    const def = HAND_DEEDS[e.how];
    const spot = { x: e.x, y: e.y, z: e.z };
    this.add(def, e.item ?? null, Math.max(0, lag - reachOf(def)), def.keys[0]?.spot ? spot : null, e.thing);
  }

  /** Something came to hand by a way that is no reach of yours: only shown on its way to the pack. */
  given(item: string): void {
    const t = this.tasks.at(-1) ?? this.cur;
    if (t && t.age < 0.15 && t.def.item === 'takes') t.item ??= item;
    else this.add(HAND_DEEDS.given, item, 0, null);
  }

  /** The made thing is held up instead of merely pocketed. */
  made(item: string): void {
    const i = this.tasks.findIndex((t) => t.def === HAND_DEEDS.given && t.item === item);
    if (i >= 0) this.tasks.splice(i, 1);
    this.add(HAND_DEEDS.made, item, 0, null);
  }

  drop(): void {
    this.tasks.length = 0;
    this.cur = this.pocketed = null;
  }

  private add(def: HandDeedDef, item: string | null, wait: number, spot: Point | null, thing?: number): void {
    const known = item !== null ? itemDef(CONTENT, item) : undefined;
    const weight = known?.weight ?? (thing !== undefined ? 6 : 0);
    if (this.tasks.length > 3) this.tasks.shift();
    this.tasks.push({ def, spot, item: known ? item : null, heavy: 1 + Math.min(HAND_FEEL.most, weight * HAND_FEEL.heavy), wait, age: 0 });
  }

  /** `off`: where the free hand is seen now, to set off from (null: from below the view). `hand`: 1 the left does it, -1 the right. */
  step(f: ViewFrame, dt: number, def: ViewmodelDef['hands'], off: Point | null, hand: number, wide: number): void {
    for (const t of this.tasks) {
      t.wait -= dt;
      t.age += dt;
    }
    if (this.cur) this.cur.age += dt;
    const next = this.tasks[0];
    if (next && next.wait <= 0) {
      this.tasks.shift();
      this.begin(next, off, hand, f);
    }
    this.carry(f, dt, wide);
    const c = this.cur;
    const F = HAND_FEEL;
    const want = still();
    let out = 0;
    if (c) {
      this.t += dt;
      const keys = c.def.keys;
      while (this.cur && this.t >= this.secs(c, this.key)) {
        this.t -= this.secs(c, this.key);
        this.key++;
        if (this.key === 1) this.take(c, f);
        if (this.key >= keys.length) this.cur = null;
      }
      if (this.cur) {
        const was = { ...this.at };
        const T = this.secs(c, this.key);
        const u = this.t / T;
        const p1 = this.place(c, this.key, f, hand, wide);
        const v1 = this.speed(c, this.key, f, hand, wide);
        const p0 = this.key ? this.place(c, this.key - 1, f, hand, wide) : this.from.p;
        const v0 = this.key ? this.speed(c, this.key - 1, f, hand, wide) : this.from.v;
        for (const a of AXES) {
          this.at[a] = hermite(p0[a], v0[a], p1[a], v1[a], T, u);
          this.vel[a] = (this.at[a] - was[a]) / dt;
        }
        const reach = reachOf(c.def);
        const work = workOf(c.def);
        const gone = this.key ? c.def.keys.slice(1, this.key).reduce((n, _, i) => n + this.secs(c, i + 1), 0) + this.t : 0;
        // The body goes in with the arm, and gives the weight back as the hand comes away.
        const k = this.key === 0 ? 1 : 1 - smooth(gone / Math.max(0.06, work));
        const L = c.def.lurch;
        want.ahead = L.ahead * k;
        want.up = -L.down * k * (this.key === 0 || work > 0 ? 1 : 0);
        want.roll = L.roll * hand * -k;
        want.yaw = this.aim.yaw * L.look * k;
        want.pitch = this.aim.pitch * L.look * k;
        out = this.key === 0 ? smooth(this.t / reach) : 1 - smooth(gone / Math.max(0.12, work + 0.12));
        this.hold(c, keys[this.key] as HandKey, dt, def);
      }
    }
    this.out += (out - this.out) * (1 - Math.exp(-F.brace.rate * dt));
    if (this.pocketed && (this.pocketed.t += dt / F.pocket) >= 1) this.pocketed = null;
    this.lunge.step(dt, want, F.lunge);
  }

  private secs(c: Task, key: number): number {
    return Math.max(0.02, (c.def.keys[key]?.secs ?? 0.1) * (key > 0 ? c.heavy : 1));
  }

  private begin(c: Task, off: Point | null, hand: number, f: ViewFrame): void {
    const going = this.cur !== null && this.at.y > -0.6;
    const { p, v } = this.from;
    // Still holding the last thing: it goes on into the pack while the hand is off again.
    if (this.cur?.item && this.met && this.cur.def.item === 'takes') this.pocketed = { item: this.cur.item, at: { ...this.at }, size: this.size, lean: this.lean, t: 0 };
    const last = c.def.keys.at(-1) as HandKey;
    const home = last.spot ? { x: 0.3, y: -0.7, z: 0.4 } : last;
    if (going) {
      Object.assign(p, this.at);
      for (const a of AXES) v[a] = this.vel[a] * 0.3;
    } else if (this.load > 0.4) {
      Object.assign(p, { x: this.apart, y: this.heart.y, z: this.heart.z });
      Object.assign(v, { x: 0, y: 0, z: 0 });
    } else {
      Object.assign(p, off ?? { x: home.x * (c.def.both ? 1 : hand), y: home.y, z: home.z });
      // Up first and over: the hand comes round onto the thing, never along a ruler.
      Object.assign(v, off ? { x: 0, y: 0.2, z: 0 } : { x: 0, y: 3.2, z: 0.4 });
    }
    this.cur = c;
    this.key = 0;
    this.t = Math.max(0, -c.wait);
    this.met = false;
    this.twist = 0;
    this.leanV = 0;
    const def = c.def;
    const own = c.item ? this.shown(c.item) : 0;
    this.size = own;
    this.lean = (def.lean ?? 0) * hand;
    const s = c.spot && f.place?.(c.spot.x, c.spot.y, c.spot.z);
    this.aim.yaw = s ? clamp(Math.atan2(s.x, s.focal), -0.5, 0.5) : 0;
    this.aim.pitch = s ? clamp(Math.atan2(s.y, s.focal), -0.5, 0.5) : 0;
  }

  /** Hold: the thing is in the hand as it was in the world, and the arm takes its weight. */
  private take(c: Task, f: ViewFrame): void {
    this.met = true;
    this.lunge.jolt({ ahead: -c.def.lurch.tug * (0.7 + 0.3 * c.heavy), up: c.def.lurch.tug * 0.25, pitch: c.def.lurch.tug * 0.12 });
    if (c.def.item !== 'takes' || !c.item || !c.spot) return;
    const s = f.place?.(c.spot.x, c.spot.y, c.spot.z);
    if (!s) return;
    this.size = itemWorldSize(itemDef(CONTENT, c.item)) * s.focal * (this.at.z / s.depth) / CONTENT.viewmodel.focal;
    this.lean = Math.PI / 4;
  }

  private shown(item: string): number {
    const z = HAND_FEEL.size;
    return clamp(itemWorldSize(itemDef(CONTENT, item)) * z.of, z.least, z.most);
  }

  /** Where key `i` is now: a thing in the world stays under the hand while you turn and walk. */
  private place(c: Task, i: number, f: ViewFrame, hand: number, wide: number): Point {
    const k = c.def.keys[clamp(i, 0, c.def.keys.length - 1)] as HandKey;
    const both = c.def.both;
    if (!k.spot) return { x: k.x * (both ? 1 : hand), y: k.y, z: k.z };
    const o = this.spotAt(c, f, wide);
    if (both) return { x: this.apart + k.x, y: o.y + k.y, z: o.z + k.z };
    return { x: o.x + k.x * hand, y: o.y + k.y, z: o.z + k.z };
  }

  private spotAt(c: Task, f: ViewFrame, wide: number): Point {
    const F = HAND_FEEL;
    const focal = CONTENT.viewmodel.focal;
    // Up it comes, and the hands with it.
    if (c.def.both && f.load) return { ...this.heart };
    const s = c.spot ? f.place?.(c.spot.x, c.spot.y, c.spot.z) : null;
    this.spot.seen = !!s;
    if (s) (this.spot.x = s.x), (this.spot.y = s.y);
    if (!s) return { x: (F.front.x * F.arm) / focal, y: (F.front.y * F.arm) / focal, z: F.arm };
    const z = clamp(s.depth, F.near, F.arm);
    const w = F.within;
    const x = clamp(s.x, -w.side * wide, w.side * wide);
    const y = clamp(s.y, -w.down, w.up);
    if (c.def.both) Object.assign(this.heart, { x: (x * z) / focal, y: (y * z) / focal, z });
    return { x: (x * z) / focal, y: (y * z) / focal, z };
  }

  private speed(c: Task, i: number, f: ViewFrame, hand: number, wide: number): Point {
    const keys = c.def.keys;
    if (keys[i]?.stop || i >= keys.length - 1) return { x: 0, y: 0, z: 0 };
    const a = i ? this.place(c, i - 1, f, hand, wide) : this.from.p;
    const b = this.place(c, i + 1, f, hand, wide);
    const T = this.secs(c, i) + this.secs(c, i + 1);
    return { x: (b.x - a.x) / T, y: (b.y - a.y) / T, z: (b.z - a.z) / T };
  }

  /** Fingers, wrist and what is held follow the key they are on their way to. */
  private hold(c: Task, k: HandKey, dt: number, def: ViewmodelDef['hands']): void {
    const F = HAND_FEEL;
    mixShape(this.shape, this.shape, def.shapes[k.shape], 1 - Math.exp(-F.close * dt));
    this.turnTo(def.gestures[k.way], 1 - Math.exp(-F.turn * dt));
    this.twist += ((k.turn ?? 0) - this.twist) * (1 - Math.exp(-F.turn * dt));
    if (!c.item) return;
    this.size += (this.shown(c.item) - this.size) * (1 - Math.exp(-F.take * dt));
    const s = F.swing;
    const rest = (c.def.lean ?? 0) + this.twist * 0.8;
    const drag = clamp(-this.vel.x * s.drag, -s.most, s.most);
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.leanV += ((rest + drag - this.lean) * s.stiff - this.leanV * s.damp) * h;
      this.lean += this.leanV * h;
    }
  }

  private turnTo(g: HandGestureDef, k: number): void {
    for (const a of AXES) {
      this.way.fingers[a] += (g.fingers[a] - this.way.fingers[a]) * k;
      this.way.back[a] += (g.back[a] - this.way.back[a]) * k;
    }
  }

  /** Both hands stay on a big thing for as long as it is carried. */
  private carry(f: ViewFrame, dt: number, wide: number): void {
    const F = HAND_FEEL;
    const L = f.load;
    this.load += ((L ? 1 : 0) - this.load) * (1 - Math.exp(-F.load.rate * dt));
    const focal = CONTENT.viewmodel.focal;
    if (!L) return;
    const s = f.place?.(L.x, L.y, L.z + L.height * F.load.up);
    if (!s) return;
    const z = clamp(s.depth, F.near, F.arm);
    const k = 1 - Math.exp(-F.load.rate * dt);
    this.apart += (clamp(((L.radius * s.focal) / s.depth / focal) * z, F.load.apart[0], F.load.apart[1] * wide) - this.apart) * k;
    Object.assign(this.heart, { x: (s.x * z) / focal, y: (clamp(s.y, -F.within.down, F.within.up) * z) / focal, z });
  }

  draw(vp: Surface, lit: HandLit, def: ViewmodelDef['hands'], focal: number, moved: Point, hand: number): void {
    this.seen = null;
    const g = this.pocketed;
    if (g) {
      const k = smooth(g.t);
      const at = { x: g.at.x, y: g.at.y - k * 0.55, z: g.at.z - k * 0.05 };
      drawFree(vp, { at, side: -hand, gesture: { ...this.way }, shape: this.shape, thing: { id: g.item, size: g.size, lean: g.lean } }, lit, def, focal);
    }
    const c = this.cur;
    const both = c?.def.both;
    if (c && this.key < c.def.keys.length) {
      const held = c.def.item;
      const has = c.item !== null && (held === 'keeps' || (held === 'takes' ? this.met : held === 'brings' && !this.met));
      // Walking and turning shift it like the other hand, but never off what it has hold of.
      const loose = c.def.keys[this.key]?.spot ? 0 : 1;
      const at = { x: this.at.x + moved.x * loose, y: this.at.y + moved.y * loose, z: this.at.z + moved.z * loose };
      const gesture = this.twisted();
      if (both) {
        const y = at.y;
        for (const s of [1, -1]) drawFree(vp, { at: { x: (c.def.keys[this.key]?.spot ? this.heart.x : 0) + this.at.x * s, y, z: at.z }, side: s, gesture, shape: this.shape }, lit, def, focal);
      } else drawFree(vp, { at, side: -hand, gesture, shape: this.shape, ...(has && c.item ? { thing: { id: c.item, size: this.size, lean: this.lean } } : {}) }, lit, def, focal);
      this.seen = { met: this.met, item: has, hand: at, spot: this.spot.seen ? this.spot : null };
    } else if (this.load > 0.02) {
      const k = smooth(this.load);
      mixShape(this.shape, this.shape, def.shapes.press, 0.3);
      this.turnTo(def.gestures.side, 0.3);
      for (const s of [1, -1]) drawFree(vp, { at: { x: (this.heart.x + (this.apart + 0.012 + (1 - k) * 0.12) * s), y: this.heart.y - (1 - k) * 0.4, z: this.heart.z }, side: s, gesture: { ...this.way }, shape: this.shape }, lit, def, focal);
    }
  }

  /** The hand's way with the wrist turned about the line it points along. */
  private twisted(): HandGestureDef {
    const { fingers: f, back: b, shape } = this.way;
    if (Math.abs(this.twist) < 1e-3) return { fingers: f, back: b, shape };
    const l = Math.hypot(f.x, f.y, f.z) || 1;
    const n = { x: f.x / l, y: f.y / l, z: f.z / l };
    const c = Math.cos(this.twist);
    const s = Math.sin(this.twist);
    const d = (n.x * b.x + n.y * b.y + n.z * b.z) * (1 - c);
    return { fingers: f, back: { x: b.x * c + (n.y * b.z - n.z * b.y) * s + n.x * d, y: b.y * c + (n.z * b.x - n.x * b.z) * s + n.y * d, z: b.z * c + (n.x * b.y - n.y * b.x) * s + n.z * d }, shape };
  }
}
