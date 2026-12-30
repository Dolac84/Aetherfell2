// A thing held in the free hand: its own picture beside the palm, swinging a little behind the hand's way, the hand closed over it
import type { HandGestureDef, HandShape, ViewmodelDef } from '../../types';
import { CONTENT, itemDef } from '../../content';
import type { Surface } from '../vfx/glow';
import { heldCover } from './heldCover';
import { blitWarped, heldSprite, type HeldSprite, type WarpPoints } from './spriteWarp';
import { drawHand, type ArmLook } from './viewArm';

type Point = { x: number; y: number; z: number };

/** What is drawn of one free hand: where (m from the eye), which side it is of, how it is held and what is in it. */
export interface FreeHand {
  at: Point;
  side: number;
  gesture: HandGestureDef;
  shape: HandShape;
  /** `size` m a picture width, `lean` rad clockwise from upright. */
  thing?: { id: string; size: number; lean: number; sprite?: HeldSprite; /** m the thing's middle lies over the palm. */ over?: number };
}

export interface HandLit {
  look: ArmLook;
  r: number;
  g: number;
  b: number;
}

const pts: WarpPoints = { tip: { x: 0, y: 0 }, mid: { x: 0, y: 0 } };

/** Paints it, thing first; says where on screen the thing's middle is (px). */
export function drawFree(vp: Surface, h: FreeHand, lit: HandLit, def: ViewmodelDef['hands'], focal: number): { x: number; y: number } {
  const H = vp.height;
  const sc = (focal * H) / Math.max(0.12, h.at.z);
  const sx = vp.width / 2 + h.at.x * sc;
  const sy = H / 2 - h.at.y * sc;
  const t = h.thing;
  const { r, g, b, look } = lit;
  let [mx, my] = [sx, sy];
  if (t && t.size > 0.004) {
    const s = t.sprite ?? heldSprite(t.id, itemDef(CONTENT, t.id));
    const side = t.size * sc;
    // The grip end stays in the palm however it leans.
    const up = (t.over ?? def.size * 0.4) * sc;
    const foot = s.tipLen * 0.4 * side;
    mx = sx + Math.sin(t.lean) * up;
    my = sy - Math.cos(t.lean) * up;
    blitWarped(vp, s, { x: mx - Math.sin(t.lean) * foot, y: my + Math.cos(t.lean) * foot, side, angle: t.lean, along: 1, across: 1, shear: 0, taper: 0, r, g, b, flare: 0 }, pts);
  }
  if (sy - def.size * sc * 3 < H) drawHand(vp, { at: h.at, sx, sy, side: h.side, look, r, g, b, gesture: h.gesture, shape: h.shape });
  heldCover.on = false;
  return { x: mx, y: my };
}
