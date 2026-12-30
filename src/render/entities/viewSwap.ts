// Changing what is in your hands, in first person: the old thing (or your fists) goes down to the hip and the new comes up.
import type { HandPose, SimEvent, ViewmodelDef } from '../../types';
import { smooth } from './viewPose';

/**
 * Any change that puts a thing in your hands (drawing with R, taking one from the pack, swapping one for another) and
 * putting one away with R lowers what was shown first, fists included, then raises the new. A thing that just leaves
 * the hand (broken, let go to the pack) vanishes, and the empty hand rises from the hip; a thrown thing is first
 * flung out ahead for a moment, where the world's own thrown thing takes over.
 */
export class ViewSwap {
  /** What was shown before the change (null: bare hands), while it is still going down. */
  private old: { item: string | null } | null = null;
  private t = 1;
  /** A thing just thrown from the hand: it is shown flung forward for a moment before it is gone (0..1 of the fling). */
  private flung: { item: string; t: number } | null = null;
  private let: string | null = null;

  onEquip(e: Extract<SimEvent, { type: 'equip' }>, last: string | null | undefined): void {
    this.let = null;
    if (e.sheathe || e.item) {
      this.old = { item: last ?? null };
      this.t = 0;
    } else {
      this.old = null;
      this.t = 0.5;
      this.let = last ?? null;
    }
  }

  /** `last` goes down to the hip, whatever is shown next comes up. */
  change(last: string | null | undefined): void {
    this.let = null;
    this.old = { item: last ?? null };
    this.t = 0;
  }

  /** The hands come back (getting up, the glider closed): what is held rises in from the hip. */
  raise(): void {
    this.old = this.flung = this.let = null;
    this.t = 0.5;
  }

  /** The thing that just left your hand was thrown (not dropped or broken): fling it out before it goes. */
  onThrown(): void {
    if (this.let) this.flung = { item: this.let, t: 0 };
    this.let = null;
  }

  /** Moves the hand along the fling (forward, up, tipped ahead), out in `time` s. */
  fling(pose: HandPose, def: ViewmodelDef['fling']): void {
    const f = this.flung;
    if (!f) return;
    const u = smooth(f.t);
    pose.x += def.x * u;
    pose.y += def.y * u;
    pose.z += def.z * u;
    pose.pitch += def.pitch * u;
  }

  /** Advances the move (`time` s for the whole down-and-up, `fling` s for a throw). */
  step(dt: number, time: number, fling: number): void {
    // A let-go with no throw after it in the same world step was a drop or a break.
    this.let = null;
    if (this.flung) {
      this.flung.t += dt / Math.max(0.02, fling);
      if (this.flung.t < 1) return;
      this.flung = null;
    }
    this.t = Math.min(1, this.t + dt / Math.max(0.05, time));
    if (this.t >= 0.5) this.old = null;
  }

  /** What the hand shows now, given what it really holds. */
  shown(holding: string | null): string | null {
    return this.flung ? this.flung.item : this.old ? this.old.item : holding;
  }

  /** How far down toward the hip the hand is (0 up .. 1 at the hip). */
  get dip(): number {
    if (this.flung) return 0;
    return this.t < 1 ? smooth(1 - Math.abs(this.t * 2 - 1)) : 0;
  }
}
