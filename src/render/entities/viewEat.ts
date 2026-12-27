// Eating, drinking or picking up, in first person: the thing comes up in your other hand (to your mouth), and goes.
import type { ViewmodelDef } from '../../types';
import { heldCover } from './heldCover';
import { CONTENT, itemDef } from '../../content';
import type { Surface } from '../vfx/glow';
import { blitWarped, heldSprite } from './spriteWarp';
import type { WarpPoints } from './spriteWarp';
import { drawHand, type ArmLook } from './viewArm';
import { smooth } from './viewPose';
import { mixShape } from './handRig';

type Point = { x: number; y: number; z: number };

/**
 * The world eats or drinks a thing at once; the view plays it after: the other hand brings the thing's own picture
 * up from below to just under the eye (`eat.to`), tips it toward you, and lowers it away, over `eat.time` s. Picking a
 * thing up plays the same move lower and quicker (`take`): it is shown in the hand a moment on its way to the pack.
 */
export class ViewEat {
  private item: string | null = null;
  private how: 'eat' | 'take' = 'eat';
  private t = 1;
  private readonly shape = { curl: [0, 0, 0, 0], spread: 0, thumb: 0 };
  private readonly pts: WarpPoints = { tip: { x: 0, y: 0 }, mid: { x: 0, y: 0 } };

  start(item: string, how: 'eat' | 'take'): void {
    // A thing with no picture of its own (none should be) shows nothing rather than a blank.
    if (!itemDef(CONTENT, item)) return;
    this.item = item;
    this.how = how;
    this.t = 0;
  }

  /** True while the hand is busy with it (the other hand's usual place waits). */
  get busy(): boolean {
    return this.item !== null;
  }

  draw(vp: Surface, dt: number, def: ViewmodelDef['hands'], focal: number, r: number, g: number, b: number, moved: Point, look: ArmLook, hand = 1): void {
    const id = this.item;
    if (id === null) return;
    const e = def[this.how];
    this.t += dt / Math.max(0.1, e.time);
    if (this.t >= 1) {
      this.item = null;
      return;
    }
    // Up, a moment at the mouth (tipping toward you), then down and away.
    const u = this.t;
    const up = u < e.rise ? smooth(u / e.rise) : u > 1 - e.fall ? 1 - smooth((u - (1 - e.fall)) / e.fall) : 1;
    const tip = u < e.rise ? 0 : Math.min(1, (u - e.rise) / Math.max(0.05, 1 - e.rise - e.fall));
    const p = { x: (e.from.x + (e.to.x - e.from.x) * up) * hand + moved.x, y: e.from.y + (e.to.y - e.from.y) * up + moved.y, z: e.from.z + (e.to.z - e.from.z) * up + moved.z };
    const H = vp.height;
    const sc = (focal * H) / Math.max(0.15, p.z);
    const x = vp.width / 2 + p.x * sc;
    const y = H / 2 - p.y * sc;
    const a = (e.lean + tip * e.tip) * hand;
    const def0 = itemDef(CONTENT, id);
    if (y - e.size * sc > H) return;
    blitWarped(vp, heldSprite(id, def0), { x, y, side: e.size * sc, angle: a, along: 1, across: 1, shear: 0, taper: 0, r, g, b, flare: 0 }, this.pts, heldCover);
    // The thing stands upright through the hand at its depth: fingers nearer close over it, the palm lies behind.
    heldCover.z0 = Math.max(CONTENT.viewmodel.hands.arm.near, p.z);
    heldCover.zx = 0;
    heldCover.zy = 0;
    heldCover.on = true;
    // The hand round the thing's middle: reaching open for something picked up and closing on it as it rises.
    const m = this.pts.mid;
    const hx = m.x * 0.6 + x * 0.4;
    const hy = m.y * 0.6 + y * 0.4 + def.size * sc * 0.3;
    const shape = this.how === 'take' ? (mixShape(this.shape, def.shapes.open, def.shapes.cup, smooth(Math.min(1, u / e.rise))), this.shape) : def.shapes.grip;
    drawHand(vp, { at: { x: (hx - vp.width / 2) / sc, y: (H / 2 - hy) / sc, z: p.z }, sx: hx, sy: hy, side: -hand, look, r, g, b, grip: { axis: { x: Math.sin(a), y: Math.cos(a), z: 0 }, def: def.grips.default }, shape, scale: 0.85, cover: heldCover });
    heldCover.on = false;
  }
}
