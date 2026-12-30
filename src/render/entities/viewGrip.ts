// How the hand is turned round what it holds, first person: hand and true edge roll as one stiff piece, never faster than an arm can, and the forearm follows within what a wrist can do
import type { ViewmodelDef } from '../../types';
import { cross, dot, type HandFrame } from './handRig';

type Pt = { x: number; y: number; z: number };
const unit = (v: Pt): Pt => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
const square = (v: Pt, to: Pt): Pt => {
  const k = dot(v, to);
  return { x: v.x - to.x * k, y: v.y - to.y * k, z: v.z - to.z * k };
};
/** `v` (square to unit `u`) turned `an` rad about it. */
const about = (v: Pt, u: Pt, an: number): Pt => {
  const w = cross(u, v);
  return { x: v.x * Math.cos(an) + w.x * Math.sin(an), y: v.y * Math.cos(an) + w.y * Math.sin(an), z: v.z * Math.cos(an) + w.z * Math.sin(an) };
};

export class ViewGrip {
  /** The way the true edge and the knuckles face, square to the blade. */
  readonly edge: Pt = { x: 0, y: 0, z: 1 };
  /** Rad more it is rolled (a blow ringing through it, a guard turned aside). */
  roll = 0;
  /** Forearm, rad off straight in the hand's own frame: toward thumb or little finger, and toward back or palm. */
  private tip = 0;
  private bend = 0;
  private set = false;

  reset(): void {
    this.set = false;
  }

  /** Rolls the edge toward `want` (view space) for a blade along `axis` (unit). */
  turn(axis: Pt, want: readonly [number, number, number], vm: ViewmodelDef, dt: number): void {
    const to = square({ x: want[0], y: want[1], z: want[2] }, axis);
    const room = Math.hypot(to.x, to.y, to.z);
    const from = square(this.edge, axis);
    if (!this.set || Math.hypot(from.x, from.y, from.z) < 1e-3) {
      Object.assign(this.edge, unit(room > 1e-3 ? to : square({ x: 0.3, y: 0.5, z: 0.8 }, axis)));
      return;
    }
    const e = unit(from);
    // A blade pointing nearly the way its edge should face gives no way to turn: it keeps what it has.
    const t = unit(to);
    const an = room < 0.1 ? 0 : Math.atan2(dot(cross(e, t), axis), dot(e, t));
    const most = vm.motion.turn * dt;
    Object.assign(this.edge, unit(about(e, axis, Math.max(-most, Math.min(most, an * (1 - Math.exp(-40 * dt)))))));
  }

  /** The way the edge faces for a blade along `axis`, its roll on top. */
  facing(axis: Pt): Pt {
    return about(unit(square(this.edge, axis)), axis, this.roll);
  }

  /** The hand closed round `axis` with its knuckles along the edge, crossing the palm at most `slant` rad off square, the forearm wanting to run toward `fore`. */
  frame(axis: Pt, fore: Pt, slant: number): HandFrame {
    const e = this.facing(axis);
    const p = { x: -e.x, y: -e.y, z: -e.z };
    // Only the forearm's angle to the blade within the plane the edge swings in tilts the grip across the palm.
    const sg = Math.max(-0.3, Math.min(slant, Math.atan2(-dot(fore, axis), Math.max(0.05, dot(fore, p)))));
    const c = Math.cos(sg);
    const s = Math.sin(sg);
    const y = unit({ x: p.x * c - axis.x * s, y: p.y * c - axis.y * s, z: p.z * c - axis.z * s });
    const x = unit({ x: axis.x * c + p.x * s, y: axis.y * c + p.y * s, z: axis.z * c + p.z * s });
    return { x, y, z: cross(y, x) };
  }

  /** The forearm's way for a hand in frame `f`: toward `fore` as far as the wrist goes, easing there. */
  wrist(f: HandFrame, fore: Pt, most: number, vm: ViewmodelDef, dt: number): Pt {
    const a = vm.hands.arm.held;
    // Asked for from beyond the wrist's reach, it stays at the side it is on rather than flipping round.
    let round = Math.atan2(dot(fore, f.x), dot(fore, f.y));
    if (Math.abs(round) > 2.2 && round * this.tip < 0) round = -round;
    const tip = Math.max(-a.ulnar, Math.min(a.radial, round));
    const bend = Math.max(-most, Math.min(most, Math.asin(Math.max(-1, Math.min(1, dot(fore, f.z))))));
    const k = this.set ? 1 - Math.exp(-vm.motion.wrist * dt) : 1;
    this.set = true;
    this.tip += (tip - this.tip) * k;
    this.bend += (bend - this.bend) * k;
    const [cy, cx, cz] = [Math.cos(this.tip) * Math.cos(this.bend), Math.sin(this.tip) * Math.cos(this.bend), Math.sin(this.bend)];
    const F = { x: f.y.x * cy + f.x.x * cx + f.z.x * cz, y: f.y.y * cy + f.x.y * cx + f.z.y * cz, z: f.y.z * cy + f.x.z * cx + f.z.z * cz };
    return unit({ x: F.x, y: Math.min(F.y, -a.level), z: F.z });
  }
}
