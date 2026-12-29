// How far the eye is carried by the body behind a hand: in and down toward a reach, tugged back by the hold, nodding at a bite (render only)
import type { HandFeelDef } from '../../types';

export const LUNGES = ['ahead', 'up', 'yaw', 'pitch', 'roll'] as const;
/** m along the look and up, rad turned right, tipped up and leaned right. */
export type Lunge = Record<(typeof LUNGES)[number], number>;
export const still = (): Lunge => ({ ahead: 0, up: 0, yaw: 0, pitch: 0, roll: 0 });

export class ViewLunge {
  readonly at = still();
  private readonly vel = still();

  /** A shove (m/s, rad/s), sprung back. */
  jolt(by: Partial<Lunge>): void {
    for (const k of LUNGES) this.vel[k] += by[k] ?? 0;
  }

  step(dt: number, to: Lunge, def: HandFeelDef['lunge']): void {
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const k of LUNGES) {
        this.vel[k] += ((to[k] - this.at[k]) * def.stiff - this.vel[k] * def.damp) * h;
        this.at[k] += this.vel[k] * h;
      }
    }
    for (const k of LUNGES) {
      const most = k === 'ahead' || k === 'up' ? def.ahead : def.turn;
      if (Math.abs(this.at[k]) <= most) continue;
      this.at[k] = Math.sign(this.at[k]) * most;
      this.vel[k] = 0;
    }
  }
}
