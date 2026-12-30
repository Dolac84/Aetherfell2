// Where your eye rides over your body: its height, the bob of each footfall, a dip on landing and stairs eased.
import type { ViewFeelDef } from '../types';

/** What the body did this frame, drawn where it is between two world steps. */
export interface EyeBody {
  x: number;
  y: number;
  /** Feet height (m). */
  z: number;
  onGround: boolean;
  /** Its own fall speed (m/s, down < 0). */
  vz: number;
  /** How fast it walks by itself (m/s; standing on a moving deck is not walking). */
  speed: number;
  /** Standing on (or fixed to) a craft that may climb on its own. */
  carried: boolean;
  downed: boolean;
  /** Afloat in deep water: the eye rides the swim (treading water, a slow rise with each stroke), not footfalls. */
  swim: boolean;
  /** Share of the standing eye height it is at (crouching sinks it; 1 standing). */
  low: number;
}

/** The eye this frame: its height (m), how far it sways to the right (m), the bob's phase and strength (0 still, 1 walking). */
export interface EyePlace {
  z: number;
  side: number;
  phase: number;
  amp: number;
  /** The eye's height without the walk's bob. */
  steady: number;
  /** How far the view lies over on its side (rad; knocked down). */
  roll: number;
}

const wrapHalfTurn = (a: number): number => a - Math.PI * Math.round(a / Math.PI);

/**
 * The eye follows how far the body really moved (pushing against a wall does not bob), bobs lowest at each
 * footfall in step with the footstep sounds, eases the bob in and out (never frozen mid-dip when you stop), dips on
 * a landing and springs back, and glides up stairs instead of popping up each step. Numbers: content/viewFeel.ts `eye`.
 */
export class CameraEye {
  private phase = 0;
  private amp = 0;
  private height: number | null = null;
  private stepOff = 0;
  private dip = 0;
  private dipVel = 0;
  private last: { x: number; y: number; z: number } | null = null;
  private airVz = 0;
  private wasGround = true;
  private swimPhase = 0;
  private swimMix = 0;
  private swimming = false;
  private roll = 0;
  private readonly out: EyePlace = { z: 0, side: 0, phase: 0, amp: 0, steady: 0, roll: 0 };

  /** A footstep of yours sounded: the bob leans halfway to its lowest point, so the dip and the sound stay together. */
  footstep(): void {
    if (this.swimming) return;
    this.phase -= wrapHalfTurn(this.phase) * 0.5;
  }

  /** `bob` 0 stills the bob and sway (the head bob setting off); the rest stays. */
  step(b: EyeBody, dt: number, def: ViewFeelDef['eye'], bob = 1): EyePlace {
    const want = b.downed ? def.downed : def.height * b.low;
    const ease = 1 - Math.exp(-def.settle * dt);
    this.height = this.height === null ? want : this.height + (want - this.height) * ease;
    this.roll += ((b.downed ? def.downedRoll : 0) - this.roll) * ease;
    const last = this.last;
    const moved = last ? Math.hypot(b.x - last.x, b.y - last.y) : 0;
    const dz = last ? b.z - last.z : 0;
    if (!last || Math.abs(dz) > def.step.reset || moved > def.step.reset) {
      // A jump to elsewhere (waking, a door to another realm): start afresh there.
      this.stepOff = 0;
      this.dip = this.dipVel = 0;
    } else if (b.onGround && this.wasGround && !b.carried && dz > def.step.rise * dt) {
      this.stepOff = Math.max(-def.step.deepest, this.stepOff - (dz - def.step.rise * dt));
    } else {
      // Eased away between steps, never faster than `most` m/s (or a flight of stairs races up at its end).
      const back = Math.min(-this.stepOff * (1 - Math.exp(-def.step.rate * dt)), def.step.most * dt);
      this.stepOff = Math.min(0, this.stepOff + back);
    }
    this.last = { x: b.x, y: b.y, z: b.z };

    // Landing: the knees take it.
    if (!b.onGround) this.airVz = b.vz;
    else if (!this.wasGround && -this.airVz > def.land.from) {
      const depth = Math.min(def.land.cap, def.land.base + (-this.airVz - def.land.from) * def.land.per);
      this.dipVel -= depth * landKick(def.land.stiff, def.land.damp);
    }
    this.wasGround = b.onGround;
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.dipVel += (-def.land.stiff * this.dip - def.land.damp * this.dipVel) * h;
      this.dip += this.dipVel * h;
    }

    // The bob: its strength follows how fast you really go on your feet, eased in and out.
    const walked = Math.min(moved, b.speed * dt);
    const speed = dt > 0 ? walked / dt : 0;
    const strength = b.onGround && !b.downed && !b.swim ? Math.min(def.most, speed / def.ref) : 0;
    this.amp += (strength - this.amp) * (1 - Math.exp(-def.ease * dt));
    if (b.onGround) this.phase += (walked / def.stride) * Math.PI;
    // Afloat: treading water rises and sinks slowly; swimming quickens it into strokes that roll you side to side.
    const sw = def.swim;
    this.swimming = b.swim;
    this.swimMix += ((b.swim ? 1 : 0) - this.swimMix) * (1 - Math.exp(-def.ease * dt));
    const pull = Math.min(1, speed / def.ref);
    if (this.swimMix > 1e-3) this.swimPhase += dt * Math.PI * 2 * (sw.still + (sw.rate - sw.still) * pull);
    const float = bob * this.swimMix * (sw.tread + sw.stroke * pull) * Math.sin(this.swimPhase);
    const o = this.out;
    o.phase = this.phase;
    o.roll = this.roll;
    o.amp = this.amp;
    o.steady = b.z + this.height + this.stepOff + this.dip;
    o.z = o.steady - bob * def.bob * this.amp * (0.5 + 0.5 * Math.cos(2 * this.phase)) + float;
    o.side = bob * (def.side * this.amp * Math.sin(this.phase) + this.swimMix * sw.side * pull * Math.sin(this.swimPhase * 0.5));
    return o;
  }
}

/** The kick (1/s) that makes a spring of this stiffness and damping dip 1 m at its deepest. */
function landKick(stiff: number, damp: number): number {
  const w = Math.sqrt(stiff);
  const z = Math.min(0.99, damp / (2 * w));
  const wd = w * Math.sqrt(1 - z * z);
  const tPeak = Math.atan2(wd, z * w) / wd;
  return wd / (Math.exp(-z * w * tPeak) * Math.sin(wd * tPeak));
}
