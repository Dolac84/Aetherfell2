// Your bare hands in first person: fists that punch along the swing paths, the other hand at rest, guarding, or opened to cast.
import type { Entity, SimEvent, SpellId, ViewmodelDef } from '../../types';
import { CONTENT } from '../../content';
import type { Surface } from '../vfx/glow';
import { drawHand, type ArmLook, type HandHold } from './viewArm';
import { mixShape } from './handRig';
import { smooth, type Pose3 } from './viewPose';
import { ViewCast } from './viewCast';
import { ViewDeeds } from './viewDeed';
import { ViewMeal } from './viewMeal';
import type { ViewFrame } from './viewFrame';
import { drawFree } from './viewThing';
import type { WorkPiece } from './viewWork';
import type { ViewMotes } from './viewFx';

type Point = { x: number; y: number; z: number };
/** A chain climbed runs straight up through both fists. */
const UP = { x: 0, y: 1, z: 0 };

/** What the hands show this frame. `right`, `left`: the bare fists, the knuckles facing along each pose's line (null = not there). */
export interface HandsFrame {
  right: Pose3 | null;
  left: Pose3 | null;
  guard: boolean;
  /** Working a recipe (0..1): the off hand holds the piece. */
  work: number;
  /** What the off hand holds to be worked. */
  piece?: WorkPiece | null;
  /** Holding on to a chain, and the eye's height (m): both fists grip it, hand over hand as you climb. */
  climbing: boolean;
  eyeZ: number;
  /** The runebook is up in the other hand (render/entities/viewRunes.ts draws it and that hand). */
  book: boolean;
  /** The left hand has a bow in it: the right does the other hand's work. */
  swapped?: boolean;
  /** One arm left: the right does everything (render/entities/viewMirror.ts turns it into the left). */
  lone?: boolean;
  /** A spell being gathered (the caster's sheet). */
  channel: { spell: SpellId; t: number } | null;
  /** Where the spell's motes go, painted over the hands. */
  motes: ViewMotes;
  /** The walk's bob, the turn's drag and the item's weight on the main hand (m), shared by the other. */
  moved: Point;
  /** Your arms' colours and gear. */
  look: ArmLook;
  /** Light on the hands (multipliers). */
  r: number;
  g: number;
  b: number;
  dt: number;
  time: number;
}

/**
 * Empty-handed, the fists follow the swing paths (viewFists.ts), knuckles first and the forearm straight behind them. A spell is worked by the left hand, armed or not, its own way for each form (viewCast.ts). The left hand eases between places and slips below the view when nothing calls for it.
 */
export class ViewHands {
  private off: Point | null = null;
  private readonly offV = { x: 0, y: 0, z: 0 };
  /** True while the other hand is eating, reaching, taking or casting. */
  get busy(): boolean {
    return this.deeds.busy || this.meal.busy || this.cast.loosing || this.cast.fizzled > 0;
  }

  /** How far into holding a chain (0..1), and metres climbed (for the hand-over-hand). */
  climb = 0;
  private climbed = 0;
  private lastZ: number | null = null;
  private readonly cast = new ViewCast();
  readonly deeds = new ViewDeeds();
  readonly meal = new ViewMeal();
  /** The other hand's way (knuckles, back of the hand) and shape, eased toward what it is doing. */
  private readonly offWay = { fingers: { x: 0, y: 0, z: 1 }, back: { x: 0, y: 1, z: 0 }, shape: 'rest' as const };
  private readonly offShape = { curl: [0.35, 0.45, 0.52, 0.6], spread: 0.25, thumb: 0.35 };
  private readonly mixed = { curl: [0, 0, 0, 0], spread: 0, thumb: 0 };
  private wayReady = false;
  /** -1 while the right hand does the other hand's work. */
  private side = 1;

  onEvent(e: SimEvent, localId: number, def: ViewmodelDef['hands']): void {
    this.meal.onEvent(e, localId);
    if (e.type === 'pickup' && e.player === localId && !this.meal.busy) this.deeds.given(e.item);
    this.cast.onEvent(e, localId, def.cast);
  }

  /** What the free hand is at in the world moves on, before anything is drawn: the main hand and the eye follow it (viewModel.ts). */
  step(e: Entity, f: ViewFrame, dt: number, def: ViewmodelDef['hands'], swapped: boolean, wide: number): void {
    if (f.runes) this.deeds.drop();
    if (!this.deeds.busy && !this.meal.busy && (this.off?.y ?? -1) < -0.45) this.side = swapped ? -1 : 1;
    const off = this.off && this.off.y > -0.45 ? { x: this.off.x * this.side, y: this.off.y, z: this.off.z } : null;
    this.deeds.step(f, dt, def, off, this.side, wide);
    this.meal.step(e, f, dt, this.deeds.lunge);
  }

  draw(vp: Surface, f: HandsFrame, def: ViewmodelDef['hands'], focal: number): void {
    const W = vp.width;
    const H = vp.height;
    const cast = this.cast.step(f.channel, f.dt, f.time);
    this.climb += ((f.climbing ? 1 : 0) - this.climb) * (1 - Math.exp(-def.follow * f.dt));
    if (f.climbing && this.lastZ !== null) this.climbed += Math.min(0.5, Math.abs(f.eyeZ - this.lastZ));
    this.lastZ = f.eyeZ;
    const fizzled = this.cast.fizzled;
    const judder = (fizzled / def.cast.fizzle) * def.cast.judder;
    const want = f.climbing || this.deeds.busy || this.meal.busy || f.book ? def.away : (cast ?? (fizzled > 0 ? def.work : f.work > 0.5 && !f.lone ? def.work : def.away));
    const rate = cast ? def.cast.follow : def.follow;
    const off = this.off ?? (this.off = { ...def.away });
    // Eating or drinking takes the other hand at once (it comes back up from below after).
    if (this.deeds.busy || this.meal.busy || f.book) {
      Object.assign(off, def.away);
      this.offV.x = this.offV.y = this.offV.z = 0;
    }
    // On a spring, so it sets off and arrives gently.
    for (let left = f.dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const a of ['x', 'y', 'z'] as const) {
        this.offV[a] += ((want[a] - off[a]) * rate - 2 * this.offV[a]) * rate * h;
        off[a] += this.offV[a] * h;
      }
    }
    const at = (p: Point): { x: number; y: number; s: number; p: Point } => {
      const sc = (focal * H) / Math.max(0.15, p.z);
      return { x: W / 2 + p.x * sc, y: H / 2 - p.y * sc, s: def.size * sc, p };
    };
    const paint = (h: { x: number; y: number; s: number; p: Point }, side: number, how: Pick<HandHold, 'grip' | 'gesture' | 'shape'>): void => drawHand(vp, { at: h.p, sx: h.x, sy: h.y, side, look: f.look, r: f.r, g: f.g, b: f.b, ...how });
    // The other hand's gesture: the spell's own, clenched on a fizzle, or what it is at.
    const gest = def.gestures;
    const g = cast ?? (fizzled > 0 ? gest.fizzle : f.guard ? gest.guard : f.work > 0.5 ? gest.work : gest.rest);
    let shapeTo = def.shapes['shape' in g ? g.shape : 'rest'];
    if (cast) {
      mixShape(this.mixed, def.shapes[cast.from], def.shapes[cast.to], cast.mix);
      // Restless elements keep the fingers working, one after another.
      for (let i = 0; i < 4; i++) this.mixed.curl[i] = Math.max(0, Math.min(1, (this.mixed.curl[i] ?? 0) + Math.sin(f.time * cast.play.hz * 6.3 + i * 0.9) * cast.play.curl));
      shapeTo = this.mixed;
    }
    const ks = this.wayReady ? 1 - Math.exp(-(cast ? def.cast.shape : def.shapeRate) * f.dt) : 1;
    this.wayReady = true;
    mixShape(this.offShape, this.offShape, shapeTo, ks);
    for (const [w, to] of [[this.offWay.fingers, g.fingers], [this.offWay.back, g.back]] as const) {
      w.x += (to.x - w.x) * ks;
      w.y += (to.y - w.y) * ks;
      w.z += (to.z - w.z) * ks;
    }
    // It changes sides only out of view.
    if (!this.deeds.busy && !this.meal.busy && (off.y < -0.45 || !this.wayReady)) this.side = f.swapped ? -1 : 1;
    const m = this.side;
    const left = at({ x: off.x * m + f.moved.x + Math.sin(f.time * 47) * judder, y: off.y + f.moved.y + Math.cos(f.time * 39) * judder, z: off.z + f.moved.z });
    const pc = f.piece;
    if (pc && f.work > 0.5 && !cast && fizzled <= 0 && !this.busy && !f.book && left.y - left.s * 2.5 < H) {
      const d = CONTENT.viewmodel.work.piece;
      drawFree(vp, { at: { ...left.p, y: left.p.y - pc.down }, side: -m, gesture: this.offWay, shape: this.offShape, thing: { id: pc.id, size: d.size, over: d.size * 0.24, lean: pc.lean * m } }, f, def, focal);
    } else if (left.y - left.s * 2.5 < H) paint(left, -m, { gesture: this.offWay, shape: this.offShape });
    const turned = (v: Point): Point => ({ x: -v.x * m, y: v.y, z: v.z });
    this.cast.paint(vp, left.p, turned(this.offWay.fingers), turned(this.offWay.back), cast?.to === 'point', def.size, at, f.motes, def.cast, f.dt, f.time);
    if (this.climb > 0.01) {
      // Each hand reaches up the chain in turn as the other pulls down; both slide up into view as you take hold.
      const c = def.climb;
      const ph = (this.climbed / c.grip) * Math.PI;
      const rise = (1 - this.climb) * -0.5;
      for (const side of f.lone ? [1] : [1, -1]) {
        const reach = Math.cos(ph + (side > 0 ? 0 : Math.PI)) * c.reach;
        const h = at({ x: c.x * side + f.moved.x * 0.3, y: c.y + reach + rise, z: c.z - Math.abs(reach) * 0.3 });
        if (h.y - h.s < H) paint(h, side, { grip: { axis: UP, def: def.grips.default }, shape: def.shapes.grip });
      }
    }
    const pd = CONTENT.viewmodel.punch;
    for (const side of [1, -1] as const) {
      const p = side > 0 ? f.right : f.left;
      if (!p || this.deeds.both > 0.3 || (side < 0 && (this.busy || cast || f.book))) continue;
      const h = at(p);
      if (h.y - h.s * 2.5 > H) continue;
      // Knuckles coming up turn the back of the hand away from you (an uppercut's palm faces its thrower).
      const up = Math.max(0, p.dy) ** 2;
      const back = { x: pd.up[0] + pd.roll[0] * up, y: pd.up[1] + pd.roll[1] * up, z: pd.up[2] + pd.roll[2] * up };
      // Driven straight behind the knuckles while they go across the view; pointing ahead, or once past, the elbow hangs from the shoulder.
      const past = Math.max(-p.x * side / 0.35, (-0.14 - p.y) / 0.2);
      const drive = pd.behind * smooth((0.92 - p.dz) / 0.3) * (1 - smooth(past));
      drawHand(vp, { at: p, sx: h.x, sy: h.y, side, look: f.look, r: f.r, g: f.g, b: f.b, gesture: { fingers: { x: p.dx * side, y: p.dy, z: p.dz }, back, shape: 'fist' }, shape: def.shapes.fist, fore: { x: -p.dx, y: -p.dy, z: -p.dz, k: drive } });
    }
    this.deeds.draw(vp, f, def, focal, f.moved, m);
    this.meal.draw(vp, f, def, focal, f.moved, m, f.motes);
  }
}
