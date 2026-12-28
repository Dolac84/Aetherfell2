// Your bare hands in first person: fists that punch along the swing paths, the other hand at rest, guarding, or opened to cast.
import type { MoteLook, SimEvent, SpellId, ViewmodelDef } from '../../types';
import { CONTENT, spellFor } from '../../content';
import { glowDisc } from '../vfx/glow';
import type { Surface } from '../vfx/glow';
import { drawHand, type ArmLook, type HandHold } from './viewArm';
import { mixShape } from './handRig';
import { smooth, type Pose3 } from './viewPose';
import { ViewEat } from './viewEat';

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
 * Empty-handed, the fists follow the swing paths (viewFists.ts), knuckles first and the forearm straight behind them. Gathering a spell raises the left hand, armed or not, its glow swelling as the
 * spell readies. The left hand eases between places and slips below the view when nothing calls for it.
 */
export class ViewHands {
  private off: Point | null = null;
  private readonly offV = { x: 0, y: 0, z: 0 };
  /** True while the other hand is eating, taking or casting. */
  get busy(): boolean {
    return this.eat.busy || this.freed !== null || this.fizzled > 0;
  }

  /** How far into holding a chain (0..1), and metres climbed (for the hand-over-hand). */
  climb = 0;
  private climbed = 0;
  private lastZ: number | null = null;
  /** A spell just let go (its look, seconds since), or one that fizzled (seconds of shudder left). */
  private freed: { look: MoteLook; t: number } | null = null;
  private fizzled = 0;
  private readonly eat = new ViewEat();
  /** The other hand's way (knuckles, back of the hand) and shape, eased toward what it is doing. */
  private readonly offWay = { fingers: { x: 0, y: 0, z: 1 }, back: { x: 0, y: 1, z: 0 }, shape: 'rest' as const };
  private readonly offShape = { curl: [0.35, 0.45, 0.52, 0.6], spread: 0.25, thumb: 0.35 };
  private readonly mixed = { curl: [0, 0, 0, 0], spread: 0, thumb: 0 };
  private wayReady = false;
  /** -1 while the right hand does the other hand's work. */
  private side = 1;

  onEvent(e: SimEvent, localId: number, def: ViewmodelDef['hands']): void {
    if (e.type === 'consumed' && e.entity === localId) this.eat.start(e.item, 'eat');
    else if (e.type === 'pickup' && e.player === localId && !this.eat.busy) this.eat.start(e.item, 'take');
    else if (e.type === 'spellCast' && e.entity === localId) {
      const sp = spellFor(CONTENT, e.spell);
      if (sp) this.freed = { look: sp.look.motes, t: 0 };
    } else if (e.type === 'fizzle' && e.entity === localId) this.fizzled = def.release.time;
  }

  draw(vp: Surface, f: HandsFrame, def: ViewmodelDef['hands'], focal: number): void {
    const W = vp.width;
    const H = vp.height;
    const sp = f.channel ? spellFor(CONTENT, f.channel.spell) : undefined;
    const cast: { look: MoteLook; frac: number } | null = sp && f.channel ? { look: sp.look.motes, frac: Math.min(1, f.channel.t / Math.max(1, sp.channel)) } : null;
    this.climb += ((f.climbing ? 1 : 0) - this.climb) * (1 - Math.exp(-def.follow * f.dt));
    if (f.climbing && this.lastZ !== null) this.climbed += Math.min(0.5, Math.abs(f.eyeZ - this.lastZ));
    this.lastZ = f.eyeZ;
    // Letting a spell go shoves the hand out toward the aim and flares its glow; a fizzle shudders it.
    const rel = def.release;
    let out = 0;
    if (this.freed) {
      const u = (this.freed.t += f.dt) / rel.time;
      if (u >= 1) this.freed = null;
      else out = u < rel.snap ? smooth(u / rel.snap) : 1 - smooth((u - rel.snap) / (1 - rel.snap));
    }
    this.fizzled = Math.max(0, this.fizzled - f.dt);
    const judder = (this.fizzled / rel.time) * rel.judder;
    const want = f.climbing || this.eat.busy || f.book ? def.away : cast || this.freed || this.fizzled > 0 ? def.cast : f.work > 0.5 && !f.lone ? def.work : def.away;
    const off = this.off ?? (this.off = { ...def.away });
    // Eating or drinking takes the other hand at once (it comes back up from below after).
    if (this.eat.busy || f.book) {
      Object.assign(off, def.away);
      this.offV.x = this.offV.y = this.offV.z = 0;
    }
    // On a spring, so it sets off and arrives gently.
    for (let left = f.dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const a of ['x', 'y', 'z'] as const) {
        this.offV[a] += ((want[a] - off[a]) * def.follow - 2 * this.offV[a]) * def.follow * h;
        off[a] += this.offV[a] * h;
      }
    }
    const at = (p: Point): { x: number; y: number; s: number; p: Point } => {
      const sc = (focal * H) / Math.max(0.15, p.z);
      return { x: W / 2 + p.x * sc, y: H / 2 - p.y * sc, s: def.size * sc, p };
    };
    const paint = (h: { x: number; y: number; s: number; p: Point }, side: number, how: Pick<HandHold, 'grip' | 'gesture' | 'shape' | 'fade'>): void => drawHand(vp, { at: h.p, sx: h.x, sy: h.y, side, look: f.look, r: f.r, g: f.g, b: f.b, ...how });
    // The other hand's gesture: open and reaching for a spell (curling as it gathers), flung open to let it go, clenched on a fizzle.
    const gest = def.gestures;
    const g = cast ? gest.cast : this.freed ? gest.release : this.fizzled > 0 ? gest.fizzle : f.guard ? gest.guard : f.work > 0.5 ? gest.work : gest.rest;
    const shapeTo = cast ? (mixShape(this.mixed, def.shapes.open, def.shapes.claw, cast.frac * 0.7), this.mixed) : def.shapes[g.shape];
    const ks = this.wayReady ? 1 - Math.exp(-def.shapeRate * f.dt) : 1;
    this.wayReady = true;
    mixShape(this.offShape, this.offShape, shapeTo, ks);
    for (const [w, to] of [[this.offWay.fingers, g.fingers], [this.offWay.back, g.back]] as const) {
      w.x += (to.x - w.x) * ks;
      w.y += (to.y - w.y) * ks;
      w.z += (to.z - w.z) * ks;
    }
    // A gathering spell trembles the hand a little as it nears its full strength.
    const shiver = cast ? cast.frac * def.shiver : 0;
    const shake = shiver + judder;
    // It changes sides only out of view.
    if (off.y < -0.45 || !this.wayReady) this.side = f.swapped ? -1 : 1;
    const m = this.side;
    const left = at({ x: off.x * m + f.moved.x + rel.push.x * m * out + Math.sin(f.time * 47) * shake, y: off.y + f.moved.y + rel.push.y * out + Math.cos(f.time * 39) * shake, z: off.z + f.moved.z + rel.push.z * out });
    if (left.y - left.s * 2.5 < H) {
      paint(left, -m, { gesture: this.offWay, shape: this.offShape });
      if (this.freed) {
        const fade = 1 - this.freed.t / rel.time;
        const c = this.freed.look.core;
        const e = this.freed.look.edge;
        const r = left.s * def.glow * rel.flare * (0.6 + 0.4 * fade);
        glowDisc(vp, left.x, left.y - left.s * 1.1, r * 1.8, e.r, e.g, e.b, 0.4 * fade);
        glowDisc(vp, left.x, left.y - left.s * 1.1, r, c.r, c.g, c.b, 0.8 * fade);
      }
      if (cast) {
        const c = cast.look.core;
        const e = cast.look.edge;
        const pulse = 1 + Math.sin(f.time * 9) * 0.12;
        const r = left.s * (def.glow + cast.frac * def.glow * 1.5) * pulse;
        glowDisc(vp, left.x, left.y - left.s * 1.1, r * 1.8, e.r, e.g, e.b, 0.2 + cast.frac * 0.25);
        glowDisc(vp, left.x, left.y - left.s * 1.1, r, c.r, c.g, c.b, 0.45 + cast.frac * 0.4);
      }
    }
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
      if (!p || (side < 0 && (this.busy || cast || f.book))) continue;
      const h = at(p);
      if (h.y - h.s * 2.5 > H) continue;
      // Knuckles coming up turn the back of the hand away from you (an uppercut's palm faces its thrower).
      const up = Math.max(0, p.dy) ** 2;
      const back = { x: pd.up[0] + pd.roll[0] * up, y: pd.up[1] + pd.roll[1] * up, z: pd.up[2] + pd.roll[2] * up };
      // Driven straight behind the knuckles while they go across the view; pointing ahead, or once past, the elbow hangs from the shoulder.
      const past = Math.max(-p.x * side / 0.35, (-0.14 - p.y) / 0.2);
      const drive = pd.behind * smooth((0.92 - p.dz) / 0.3) * (1 - smooth(past));
      drawHand(vp, { at: p, sx: h.x, sy: h.y, side, look: f.look, r: f.r, g: f.g, b: f.b, gesture: { fingers: { x: p.dx * side, y: p.dy, z: p.dz }, back, shape: 'fist' }, shape: def.shapes.fist, fade: def.arm.held, fore: { x: -p.dx, y: -p.dy, z: -p.dz, k: drive } });
    }
    this.eat.draw(vp, f.dt, def, focal, f.r, f.g, f.b, f.moved, f.look, m);
  }
}
