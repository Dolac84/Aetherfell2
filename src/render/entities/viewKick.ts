// Jolts of the held item: one spring rung by blows you land and by blows caught on your guard (from the strike's own data).
import type { HandPose, SimEvent, SwingDir } from '../../types';
import { SWING_DIRS } from '../../types/input';
import { CONTENT, dirAngle, valueAt } from '../../content';

type Hit = Extract<SimEvent, { type: 'hit' }>;

/**
 * The held item on a spring. A blow you land kicks it back along its axis and twists it; a blow you
 * catch throws it the way that strike travelled: its way of swinging, how wound up and how hard it
 * was, and its shove turned into the view. Numbers in content/viewmodel.ts (`kick`, `block`).
 */
export class ViewKick {
  private readonly p = { x: 0, y: 0, z: 0, r: 0 };
  private readonly v = { x: 0, y: 0, z: 0, r: 0 };
  /** Seconds left of the flash where the blow met the item, and how hard it was. */
  flash = 0;
  flashPower = 0;

  /** A blow you land rings through the weapon: back along its axis and twisting. */
  landed(power: number): void {
    this.knock(power);
    this.lit(CONTENT.viewmodel.impact.flash * (0.6 + power * 0.6), power);
  }

  /** A knock with no flash (a stroke of work on the bench). */
  knock(power: number): void {
    const vm = CONTENT.viewmodel;
    this.v.z -= vm.kick.push * (0.5 + power) * 14;
    this.v.r += (Math.random() < 0.5 ? -1 : 1) * vm.kick.twist * (0.5 + power) * 8;
  }

  /** A piece set in place: the hand thrusts out and down with it, then springs back. */
  setDown(): void {
    const p = CONTENT.viewmodel.place;
    this.v.z += p.push * 14;
    this.v.y -= p.dip * 14;
  }

  /** A blow caught on your guard (or parried), seen from `yaw`: thrown the way it came. */
  caught(h: Hit, yaw: number): void {
    const b = CONTENT.viewmodel.block;
    // The jolt at the blow's analog angle (a diagonal the data leaves out mixes its neighbours).
    const ang = h.angle ?? dirAngle(h.dir ?? 'thrust');
    const at = (k: 'x' | 'y' | 'z' | 'roll'): number => {
      const tab: Partial<Record<SwingDir, number>> = {};
      for (const d of SWING_DIRS) {
        const v = b.dirs[d]?.[k];
        if (v !== undefined) tab[d] = v;
      }
      return valueAt(tab, ang, 0);
    };
    const j = { x: at('x'), y: at('y'), z: at('z'), roll: at('roll') };
    const s = (b.base + (h.power ?? 0) * b.charge + Math.min(b.cap, h.damage / b.damage)) * (h.parried ? b.parry : 1);
    // The blow's shove (world, along the ground) as screen sideways and depth.
    const kx = h.knock?.x ?? 0;
    const ky = h.knock?.y ?? 0;
    const side = -kx * Math.sin(yaw) + ky * Math.cos(yaw);
    const ahead = kx * Math.cos(yaw) + ky * Math.sin(yaw);
    this.v.x += (j.x + side * b.shove) * s;
    this.v.y += j.y * s;
    this.v.z += (j.z + ahead * b.shove) * s;
    this.v.r += j.roll * s;
    this.lit(CONTENT.viewmodel.impact.flash * (h.parried ? b.parryFlash : b.flash) * (0.6 + s * 0.4), s);
  }

  /** Advances the spring and adds its swing to the pose. */
  apply(pose: HandPose, dt: number): void {
    const k = CONTENT.viewmodel.kick;
    const p = this.p;
    const v = this.v;
    // Small steps: one whole frame's step made the stiff spring ring longer, or blow up, at low frame rates.
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const a of ['x', 'y', 'z', 'r'] as const) {
        v[a] += (-k.stiff * p[a] - k.damp * v[a]) * h;
        p[a] += v[a] * h;
      }
    }
    pose.x += p.x;
    pose.y += p.y;
    pose.z += p.z;
    pose.pitch += p.z * 3 - p.y * 2;
    pose.roll += p.r - p.x * 2;
  }

  private lit(flash: number, power: number): void {
    this.flash = Math.max(this.flash, flash);
    this.flashPower = power;
  }
}
