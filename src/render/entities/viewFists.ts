// Bare fists in first person: which one throws a blow (the left those going right, so knuckles always lead), and where the other waits
import type { ArcKey, ViewmodelDef } from '../../types';
import { PoseMover } from './viewCut';
import type { Pose3 } from './viewPose';

export const poseOf = (k: ArcKey): Pose3 => {
  const l = Math.hypot(...k.d) || 1;
  return { x: k.at[0], y: k.at[1], z: k.at[2], dx: k.d[0] / l, dy: k.d[1] / l, dz: k.d[2] / l, roll: 0, reach: 1 };
};
/** The same pose on the other side: the left fist moves as the right one's mirror image. */
export const mirrored = (p: Pose3): Pose3 => ({ ...p, x: -p.x, dx: -p.dx });

export class ViewFists {
  /** The left fist is the one throwing. */
  left = false;
  private readonly right = new PoseMover();
  private readonly other = new PoseMover();

  /** The fist that is throwing (or, idle, the right). */
  get mover(): PoseMover {
    return this.left ? this.other : this.right;
  }

  /** Picks the fist for a blow along `angle` (null = no blow), and gives the way it goes for a right one; true when it changed hands. */
  pick(angle: number | null, def: ViewmodelDef['punch']): boolean {
    const mx = angle === null ? 0 : Math.cos(angle);
    const left = angle !== null && mx > (this.left ? def.back : def.over);
    const changed = left !== this.left;
    this.left = left;
    return changed;
  }

  /** `angle` as the throwing fist's own mirror image has it. */
  own(angle: number): number {
    return this.left ? Math.PI - angle : angle;
  }

  /** The fist not throwing goes to wait: the right at `rest`, the left out of view. */
  wait(def: ViewmodelDef['punch'], rest: Pose3, vm: ViewmodelDef, dt: number): void {
    if (this.left) this.right.pull(rest, vm.motion.rest, 1, dt);
    else this.other.pull(poseOf(def.low), vm.motion.home, 1, dt);
  }

  /** Where the fist not throwing is (m from the eye). */
  get idle(): Pose3 | null {
    const p = this.left ? this.right.cur : this.other.cur;
    return p && !this.left ? mirrored(p) : p;
  }
}
