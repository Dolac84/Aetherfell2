// The held item's weight: it lags when you start, stop, jump, land or sidestep, then springs back to your hand's pose.
import type { HandPose, ViewmodelDef } from '../../types';

/**
 * The item is heavy: when your eye changes speed (starting to walk, stopping, a jump, a landing, a sidestep), it
 * keeps going a moment in the world, so in the view it swings the other way and springs back. Steady walking moves it
 * not at all. Driven by your eye's place each frame without the walk's bob (the hand has its own bob).
 */
export class ViewInertia {
  private last: { x: number; y: number; z: number } | null = null;
  private vel: { x: number; y: number; z: number } | null = null;
  /** Offset in view space (m): to the right, up, ahead; and its speed. */
  private readonly o = { r: 0, u: 0, f: 0 };
  private readonly v = { r: 0, u: 0, f: 0 };

  apply(pose: HandPose, eye: { x: number; y: number; z: number }, yaw: number, dt: number, def: ViewmodelDef['inertia']): void {
    const last = this.last;
    this.last = { x: eye.x, y: eye.y, z: eye.z };
    if (!last || dt <= 0) return;
    const d = { x: eye.x - last.x, y: eye.y - last.y, z: eye.z - last.z };
    if (Math.hypot(d.x, d.y, d.z) > def.reset) {
      // Moved elsewhere at once (a door, waking): no swing from that.
      this.vel = null;
      this.o.r = this.o.u = this.o.f = this.v.r = this.v.u = this.v.f = 0;
      return;
    }
    const vel = { x: d.x / dt, y: d.y / dt, z: d.z / dt };
    if (this.vel) {
      // The eye's change of speed, turned into the view: the item is left behind by it.
      const ax = vel.x - this.vel.x;
      const ay = vel.y - this.vel.y;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      this.v.r -= (-ax * s + ay * c) * def.side;
      this.v.f -= (ax * c + ay * s) * def.ahead;
      this.v.u -= (vel.z - this.vel.z) * def.up;
    }
    this.vel = vel;
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const k of ['r', 'u', 'f'] as const) {
        this.v[k] += (-def.stiff * this.o[k] - def.damp * this.v[k]) * h;
        this.o[k] += this.v[k] * h;
        this.o[k] = Math.max(-def.most, Math.min(def.most, this.o[k]));
      }
    }
    pose.x += this.o.r;
    pose.y += this.o.u;
    pose.z += this.o.f;
    // Left behind to one side, the tip trails a little that way.
    pose.roll -= this.o.r * def.tilt;
  }
}
