// Your bag in first person: held open low on the left by one hand, what is in it sliding and settling, and the other hand that points, takes, carries and throws
import type { BagPlace, BagView, HandGestureDef, HandShape, SimEvent, ViewmodelDef } from '../../types';
import { CONTENT, itemDef } from '../../content';
import { HELD_BAG as S } from '../../content/heldBag';
import { gestureFrame, mixShape } from './handRig';
import { itemWorldSize } from './itemArt';
import type { ArmLook, HandHold } from './viewArm';
import type { ViewFrame } from './viewFrame';
import { smooth } from './viewPose';

type P2 = { x: number; y: number };
type P3 = P2 & { z: number };
type Rgb = { r: number; g: number; b: number };

/** A thing's picture as it lies, hangs or flies: its middle and size (view heights), rad turned, how bright. */
export interface BagThing extends P2 {
  id: string;
  size: number;
  lean: number;
  k: number;
}

/** All there is to paint of it (vfx/bagSheet.ts). */
export interface BagLayout {
  /** The mouth's middle; `open` 0..1 how far, about its near lip; `scale` of the whole, `bulge` of its body. */
  bag: P2 & { lean: number; open: number; scale: number; bulge: number };
  things: BagThing[];
  /** In front of the near lip: flying in, or in the fingers. */
  over: BagThing[];
  hands: Omit<HandHold, 'sx' | 'sy'>[];
  light: Rgb;
}

/** What the rest of you leaves for it: which hands there are, and whether the one that points is at something else. */
export interface BagArms {
  hold: boolean;
  /** 1 the right hand points, -1 the left, 0 none. */
  point: number;
  busy: boolean;
}

interface Spring {
  p: number;
  v: number;
}
const spring = (p = 0): Spring => ({ p, v: 0 });
const pull = (s: Spring, to: number, stiff: number, damp: number, dt: number): void => {
  for (let left = dt; left > 1e-6; left -= 1 / 240) {
    const h = Math.min(left, 1 / 240);
    s.v += ((to - s.p) * stiff - s.v * damp) * h;
    s.p += s.v * h;
  }
};
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const near = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** Its own fixed chance (0..1) for the `n`th of a thing. */
function own(id: string, n: number): number {
  let h = n * 7919 + 17;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 13)) & 1023) / 1023;
}
const kilos = (id: string): number => itemDef(CONTENT, id)?.weight ?? 0.5;

interface Toss extends P2 {
  id: string;
  size: number;
  t: number;
}

export class ViewBag {
  layout: BagLayout | null = null;
  place: BagPlace | null = null;
  private view: BagView | null = null;
  private readonly up = spring();
  private readonly mouth = spring();
  private readonly jolt = spring();
  private readonly lean = spring();
  private readonly slideX = spring();
  private readonly slideY = spring();
  private was: P2 | null = null;
  private readonly lifts = new Map<string, number>();
  private tosses: Toss[] = [];
  /** Where the last thing taken by a click was seen. */
  private taken: { id: string; x: number; y: number; z: number } | null = null;
  private got: string[] = [];
  private hand = 0;
  private clear = 0;
  private penWas: P2 | null = null;
  private readonly penV: P2 = { x: 0, y: 0 };
  private readonly shape = { curl: [0.06, 0.8, 0.9, 0.95], spread: 0, thumb: 0.8 };
  private readonly way = { fingers: { x: -0.35, y: 0.5, z: 0.8 }, back: { x: 0.35, y: 0.75, z: -0.55 }, shape: 'point' as const };
  /** 0 the fingertip is on the pointer, 1 the palm. */
  private palm = 0;
  private z: number = S.hand.z;
  private carried: { id: string; size: number } | null = null;
  private readonly tip = spring();
  private threw = -1;
  private flung = 9;
  private gone = 0;

  /** It is out (or on its way): the left hand is taken. */
  get busy(): boolean {
    return this.view !== null || this.up.p > 0.03;
  }
  /** How far what the pointing hand held is down out of its way (0..1): over a window too, where the hand itself is gone. */
  get cleared(): number {
    return this.clear > 0.02 ? this.clear : 0;
  }
  /** How far the hand that points is up (0..1). */
  get hand01(): number {
    return this.hand > 0.02 ? this.hand : 0;
  }

  /** True when the bag shows this itself, and no other hand need reach for it. */
  onEvent(e: SimEvent, localId: number): boolean {
    if (!this.view) return false;
    if (e.type === 'handled' && e.entity === localId) {
      if (e.how === 'take' && e.item) this.taken = { id: e.item, x: e.x, y: e.y, z: e.z };
      return e.how === 'take' || e.how === 'toss';
    }
    if (e.type === 'pickup' && e.player === localId) {
      if (this.view.taking !== e.item) this.got.push(e.item);
      return true;
    }
    if (e.type === 'equip' && e.entity === localId) this.gone = S.swap;
    return false;
  }

  /** `aspect`: the view's width over its height; `moved`: the walk's bob and the turn's drag on the hands (m). */
  step(f: ViewFrame, aspect: number, arms: BagArms, moved: P3, light: Rgb, look: ArmLook, def: ViewmodelDef['hands'], focal: number): void {
    const dt = f.dt;
    const v = f.bag ?? null;
    if (v) this.view = v;
    const open = v !== null;
    if (!open && this.up.p < 0.02 && this.mouth.p < S.open.gone) {
      this.rest();
      return;
    }
    const view = this.view;
    if (!view) return;
    const load = clamp(view.load, 0, 1.3);
    const dim = (n: number): number => Math.max(S.dim, n);
    const lit = { r: dim(light.r), g: dim(light.g), b: dim(light.b) };
    // Up it swings and falls open; pulled shut first, then it drops away.
    const going = !open && this.mouth.p < S.open.gone;
    if (open || !going) pull(this.up, 1, S.arm.stiff * (1 - S.load.slow * Math.min(1, load) * 0.6), S.arm.damp, dt);
    else pull(this.up, 0, S.arm.away.stiff, S.arm.away.damp, dt);
    if (open) pull(this.mouth, this.up.p > S.open.at ? 1 : S.open.shut, S.open.stiff, S.open.damp, dt);
    else {
      this.mouth.v = 0;
      this.mouth.p += (S.open.shut - this.mouth.p) * near(S.open.close, dt);
    }
    pull(this.jolt, 0, 260, 17, dt);

    const scale = Math.min(1, aspect / S.at.narrow);
    const out = 1 - this.up.p;
    const at = {
      x: Math.min(S.at.right * scale, -aspect / 2 + S.at.in * scale) - out * 0.12 + (moved.x * focal) / S.holder.z,
      y: 0.5 - (0.5 - S.at.y) * scale + S.load.sag * load + out * S.arm.low + this.jolt.p - (moved.y * focal) / S.holder.z,
    };
    const was = this.was ?? at;
    const speed = { x: clamp((at.x - was.x) / dt, -3, 3), y: clamp((at.y - was.y) / dt, -3, 3) };
    this.was = { ...at };
    const sw = S.swing;
    pull(this.lean, clamp(-speed.x * sw.by, -sw.most, sw.most) + out * 0.35, sw.stiff * (1 - S.load.slow * Math.min(1, load)), sw.damp, dt);
    const sl = S.slide;
    pull(this.slideX, clamp(-speed.x * sl.by, -sl.most, sl.most), sl.stiff, sl.damp, dt);
    pull(this.slideY, clamp(-speed.y * sl.by, -sl.most, sl.most), sl.stiff, sl.damp, dt);

    const wide = clamp(this.mouth.p, 0, 1.12);
    const [s, c] = [Math.sin(this.lean.p), Math.cos(this.lean.p)];
    /** From the mouth's middle, through how far it is open, to the view. */
    const on = (x: number, y: number): P2 => {
      const lip = S.mouth.h / 2;
      const [lx, ly] = [x * scale, (lip + (y - lip) * wide) * scale];
      return { x: at.x + lx * c - ly * s, y: at.y + lx * s + ly * c };
    };
    const spot = (x: number, y: number): P2 => ({ x: (x - 0.5) * (S.area.w - S.thing.size), y: (y - 0.5) * (S.area.h - S.thing.size) });

    const coming = (id: string): number => this.tosses.filter((t) => t.id === id).length;
    this.fly(f, dt, open);
    const things: BagThing[] = [];
    const T = S.thing;
    for (const t of view.things) {
      const lift = (this.lifts.get(t.id) ?? 0) + ((t.lit && open ? 1 : 0) - (this.lifts.get(t.id) ?? 0)) * near(20, dt);
      this.lifts.set(t.id, lift);
      const p = spot(t.x, t.y);
      const n = Math.min(T.pile, t.count - coming(t.id));
      for (let i = n - 1; i >= 0; i--) {
        const top = i === 0;
        // The undermost barely move; what lies on top slides with the bag.
        const loose = 1 - i * 0.22;
        const spread = i ? T.size * T.spread : 0;
        const q = on(p.x + (own(t.id, i * 2) * 2 - 1) * spread + this.slideX.p * loose, p.y + (own(t.id, i * 2 + 1) * 1.6 - 0.8) * spread + this.slideY.p * loose - (top ? lift * T.lift : 0));
        const k = (1 - 0.13 * i) * (0.92 + 0.16 * (1 - t.y)) * (top ? 1 + (T.bright - 1) * lift : 1);
        things.push({ id: t.id, ...q, size: T.size * scale * (top ? 1 + (T.grow - 1) * lift : 1) * Math.min(1, 0.35 + 0.65 * wide), lean: this.lean.p + (own(t.id, i + 9) - 0.5) * (i ? 0.9 : 0.16) + this.slideX.p * 5 * loose, k });
      }
    }
    if (view.things.length < this.lifts.size) for (const id of this.lifts.keys()) if (!view.things.some((t) => t.id === id)) this.lifts.delete(id);

    const over: BagThing[] = this.tosses.map((t) => {
      const lies = view.things.find((o) => o.id === t.id);
      const to = lies ? spot(lies.x, lies.y) : { x: 0, y: 0 };
      const q = on(to.x, to.y);
      const u = clamp(t.t, 0, 1);
      return { id: t.id, x: t.x + (q.x - t.x) * u, y: t.y + (q.y - t.y) * u - Math.sin(Math.PI * u) * S.toss.up, size: t.size + (T.size * scale - t.size) * u, lean: (1 - u) * S.toss.turn, k: 1 };
    });
    const hands: BagLayout['hands'] = [];
    if (arms.hold) {
      const h = S.holder;
      const p = on(h.u * (S.mouth.w / 2 + S.mouth.lip / 2), h.v * (S.mouth.h / 2 + S.mouth.lip / 2));
      hands.push({ at: { x: (p.x * h.z) / focal, y: (-p.y * h.z) / focal, z: h.z }, side: -1, look, ...lit, grip: { axis: h.axis, def: def.grips.default }, shape: def.shapes.grip, scale: scale * S.hand.scale });
    }
    this.point(view, open, arms, lit, look, def, focal, dt, hands, over);
    this.layout = { bag: { ...at, lean: this.lean.p, open: wide, scale, bulge: 1 + S.load.bulge * Math.min(1, load) }, things, over, hands, light: lit };
    const mid = on(0, 0);
    this.place = open && this.up.p > 0.5 ? { x: mid.x - (S.area.w * scale) / 2, y: mid.y - (S.area.h * scale) / 2, w: S.area.w * scale, h: S.area.h * scale, size: T.size * scale, hand: arms.point !== 0 } : null;
  }

  /** What was taken by a click or came to you flies in over the lip and lands with its weight. */
  private fly(f: ViewFrame, dt: number, open: boolean): void {
    for (const id of this.got.splice(0)) {
      const k = this.taken?.id === id ? this.taken : null;
      const s = k && f.place?.(k.x, k.y, k.z);
      this.taken = null;
      const size = itemWorldSize(itemDef(CONTENT, id));
      this.tosses.push(s ? { id, x: s.x, y: -s.y, size: clamp((size * s.focal) / s.depth, 0.02, 0.3), t: 0 } : { id, x: (this.was?.x ?? 0) + 0.1, y: 0.7, size: S.carry.size, t: 0 });
    }
    for (const t of this.tosses) {
      t.t += dt / S.toss.secs;
      if (t.t >= 1) this.land(t.id);
    }
    this.tosses = open ? this.tosses.filter((t) => t.t < 1) : [];
  }

  /** A thing's weight comes down in the bag. */
  private land(id: string): void {
    this.jolt.v += clamp(kilos(id) * S.land.kilo, S.land.least, S.land.most);
  }

  private point(view: BagView, open: boolean, arms: BagArms, light: Rgb, look: ArmLook, def: ViewmodelDef['hands'], focal: number, dt: number, hands: BagLayout['hands'], over: BagThing[]): void {
    const H = S.hand;
    this.gone = Math.max(0, this.gone - dt);
    const clear = open && arms.point !== 0 && !arms.busy && this.gone <= 0;
    this.clear += ((clear ? 1 : 0) - this.clear) * near(clear ? H.in : H.out, dt);
    const there = clear && !view.away;
    this.hand += ((there ? 1 : 0) - this.hand) * near(there ? H.in : H.out, dt);
    const pen = view.pen;
    const kv = near(16, dt);
    const seen = this.penWas ?? pen;
    this.penV.x += ((pen.x - seen.x) / dt - this.penV.x) * kv;
    this.penV.y += ((pen.y - seen.y) / dt - this.penV.y) * kv;
    this.penWas = { ...pen };
    if (this.threw >= 0 && view.threw !== this.threw) this.flung = 0;
    this.threw = view.threw;
    this.flung += dt;
    const f = clamp(this.flung / S.throw.secs, 0, 1);
    const flying = f < 1 && !view.carry;

    const had = this.carried;
    const c = view.carry;
    if (c) {
      if (had?.id !== c.id) this.carried = { id: c.id, size: c.from || S.thing.size };
      const now = this.carried as { id: string; size: number };
      now.size += (S.carry.size - now.size) * near(S.carry.rate, dt);
      if (!had) this.jolt.v -= S.land.least;
    } else {
      if (had && view.things.some((t) => t.id === had.id) && !flying) this.land(had.id);
      this.carried = null;
    }
    const C = S.carry;
    pull(this.tip, 0.15 - C.tip * view.power + clamp(this.penV.x * C.drag, -C.most, C.most), C.stiff, C.damp, dt);

    const [shape, way, palm]: [HandShape, HandGestureDef, number] = flying
      ? [def.shapes.open, def.gestures.reach, 1]
      : c || view.taking
        ? [def.shapes.grip, def.gestures.hold, 1]
        : view.touch || view.things.some((t) => t.lit)
          ? [def.shapes.pinch, def.gestures.draw, 0.45]
          : [def.shapes.point, def.gestures.draw, 0];
    mixShape(this.shape, this.shape, shape, near(H.close, dt));
    const kt = near(H.turn, dt);
    for (const a of ['x', 'y', 'z'] as const) {
      this.way.fingers[a] += (way.fingers[a] - this.way.fingers[a]) * kt;
      this.way.back[a] += (way.back[a] - this.way.back[a]) * kt;
    }
    this.palm += (palm - this.palm) * kt;
    const go = flying ? Math.sin(Math.PI * Math.sqrt(f)) : 0;
    const zTo = H.z - (c ? H.back * view.power : 0) + (view.touch || (view.taking && !c) ? H.reach : 0);
    this.z += (zTo - this.z) * near(18, dt);
    const u = this.hand01;
    if (!u || arms.point === 0) return;

    const side = arms.point;
    const z = this.z + go * S.throw.out;
    const drag = (n: number): number => clamp(n * H.drag, -H.most, H.most);
    const fingers = { x: this.way.fingers.x + drag(this.penV.x) * side, y: this.way.fingers.y - drag(this.penV.y), z: this.way.fingers.z };
    const fr = gestureFrame(fingers, this.way.back, side);
    // The index finger stands off to one side of the knuckles' middle.
    const off = 0.62 * def.size * H.scale * (1 - this.palm) * side;
    const low = 1 - smooth(u);
    const spot = { x: pen.x + side * 0.22 * low, y: pen.y + 0.55 * low - go * S.throw.up };
    const grab = c ? C.size * C.low : 0;
    const at = { x: (spot.x * z) / focal - fr.x.x * off, y: (-(spot.y + grab) * z) / focal - fr.x.y * off, z: z - fr.x.z * off };
    if (this.carried) over.push({ id: this.carried.id, x: spot.x, y: spot.y, size: (this.carried.size * H.z) / z, lean: this.tip.p * side, k: 1 });
    hands.push({ at, side, look, ...light, gesture: { ...this.way, fingers }, hook: { y: -2 + this.palm, z: 0 }, shape: this.shape, scale: H.scale });
  }

  private rest(): void {
    this.layout = this.place = this.view = this.was = this.penWas = this.carried = this.taken = null;
    for (const s of [this.up, this.mouth, this.jolt, this.lean, this.slideX, this.slideY, this.tip]) s.p = s.v = 0;
    this.lifts.clear();
    this.tosses = [];
    this.got = [];
    this.hand = this.clear = 0;
    this.threw = -1;
    this.flung = 9;
  }
}
