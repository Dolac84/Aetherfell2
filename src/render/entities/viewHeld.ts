// The held item's picture placed for its pose, and the hand closed round it: the grip through the fist, fingers in front, palm behind
import type { HandPose, HeldLightDef, ItemDef, ViewmodelDef } from '../../types';
import { CONTENT, parseGear } from '../../content';
import type { Env } from '../lighting';
import type { Surface } from '../vfx/glow';
import { blitWarped, type HeldSprite, type Warp, type WarpPoints } from './spriteWarp';
import { heldCover } from './heldCover';
import { drawHand, type ArmLook } from './viewArm';
import type { ViewGrip } from './viewGrip';
import { itemForm } from './itemLook';
import { fromHand } from './viewPose';

/**
 * The flat picture tilted and foreshortened for `pose` so it reads as 3D, lit by the place and its own light.
 */
export function heldWarp(vm: ViewmodelDef, W: number, H: number, pose: HandPose, size: number, env: Env, light: Float32Array, held: HeldLightDef | undefined, glow: number, time: number): Warp {
  const wv = vm.warp;
  const z = Math.max(0.15, pose.z);
  const sc = (vm.focal * H) / z;
  const flick = held ? 1 - held.flicker * 0.5 + Math.sin(time * 17) * held.flicker * 0.25 + Math.sin(time * 29) * held.flicker * 0.25 : 1;
  const lit = (amb: number, sun: number, l: number, own: number): number => Math.min(1.5, Math.max(0.22, amb * 0.8 + l * 0.55) + sun * 0.3 + own * flick * 0.35);
  return {
    x: W / 2 + pose.x * sc,
    y: H / 2 - pose.y * sc,
    side: wv.side * pose.reach * sc * size ** wv.long,
    angle: pose.lean,
    along: Math.cos(pose.pitch),
    across: 1,
    shear: 0,
    taper: Math.sin(pose.pitch) * wv.taper,
    r: lit(env.ambR, env.sunR, light[0] ?? 0, held?.r ?? 0),
    g: lit(env.ambG, env.sunG, light[1] ?? 0, held?.g ?? 0),
    b: lit(env.ambB, env.sunB, light[2] ?? 0, held?.b ?? 0),
    flare: glow,
  };
}

/**
 * Lays the picture along the item's true line in view: grip and tip projected from where they are, so the far end
 * shrinks as it points away (perspective, not a guess from the pitch), at the item's true length. Its flat is as wide as
 * the way its true edge (the picture's left) faces shows it, so it turns over in the hand as a solid thing does.
 */
export function projectWarp(w: Warp, s: HeldSprite, pose: HandPose, vm: ViewmodelDef, H: number, metres: number, grip: ViewGrip): void {
  const F = vm.focal * H;
  const zg = Math.max(0.15, pose.z);
  const d = fromHand(pose);
  // Its length on the picture's own scale (one picture width is `warp.side` x metres^`long`), so nothing is stretched.
  const L = s.tipLen * vm.warp.side * metres ** vm.warp.long * pose.reach;
  const tz = Math.max(0.05, pose.z + d.dz * L);
  const sx = F * ((pose.x + d.dx * L) / tz - pose.x / zg);
  const sy = -F * ((pose.y + d.dy * L) / tz - pose.y / zg);
  w.taper = tz / zg - 1;
  w.angle = Math.atan2(sx, -sy);
  w.along = Math.hypot(sx, sy) / Math.max(1e-6, (s.tipLen * w.side) / (1 + w.taper));
  const E = grip.facing({ x: d.dx, y: d.dy, z: d.dz });
  const ex = E.x - (pose.x / zg) * E.z;
  const ey = -(E.y - (pose.y / zg) * E.z);
  const c = -(Math.cos(w.angle) * ex + Math.sin(w.angle) * ey);
  w.across = Math.sign(c) * Math.max(Math.abs(c), vm.warp.flat * Math.min(1, Math.abs(c) / 0.025));
}

/**
 * Paints the item and the hand round it. The hand's grip runs the way the picture landed on screen (its depth from the pose),
 * and the item's depth is that line's, so whatever of the hand lies nearer covers it and the rest lies behind it.
 */
export function drawHeld(vp: Surface, sprite: HeldSprite, warp: Warp, pts: WarpPoints, pose: HandPose, item: ItemDef | null, shown: string, look: ArmLook, vm: ViewmodelDef, held: ViewGrip, dt: number): void {
  blitWarped(vp, sprite, warp, pts, heldCover);
  const h = pts.hand ?? pts.mid;
  const p3 = fromHand(pose);
  const grips = vm.hands.grips;
  const gd = (item && (grips[itemForm(item)] ?? grips[parseGear(CONTENT.gear, shown)?.form ?? ''])) || grips.default;
  const z = Math.max(vm.hands.arm.near, pose.z);
  const s = (vm.focal * vp.height) / z;
  const ax = pose.x / z;
  const ay = pose.y / z;
  let axis = { x: p3.dx, y: p3.dy, z: p3.dz };
  // Screen px per metre along the grip, and its way on screen.
  let k = s * Math.hypot(axis.x - ax * axis.z, axis.y - ay * axis.z);
  let ux = pts.tip.x - h.x;
  let uy = pts.tip.y - h.y;
  const ul = Math.hypot(ux, uy);
  if (ul > 1) {
    ux /= ul;
    uy /= ul;
    // The 3D way whose picture runs along the drawn item, keeping the pose's lean toward or away from you.
    const dz = Math.max(-0.97, Math.min(0.97, p3.dz));
    const b = 2 * dz * (ux * ax - uy * ay);
    const c = dz * dz * (ax * ax + ay * ay) - (1 - dz * dz);
    const m = (-b + Math.sqrt(Math.max(0, b * b - 4 * c))) / 2;
    if (m > 1e-3) {
      axis = { x: m * ux + ax * dz, y: -m * uy + ay * dz, z: dz };
      k = s * m;
    }
  } else {
    ux = axis.x - ax * axis.z;
    uy = -(axis.y - ay * axis.z);
    const l = Math.hypot(ux, uy) || 1;
    ux /= l;
    uy /= l;
  }
  const q = axis.z / Math.max(1e-3, k);
  heldCover.z0 = z - (h.x * ux + h.y * uy) * q;
  heldCover.zx = ux * q;
  heldCover.zy = uy * q;
  heldCover.on = true;
  drawHand(vp, { at: pose, sx: h.x, sy: h.y, side: 1, look, r: warp.r, g: warp.g, b: warp.b, fade: vm.hands.arm.held, grip: { axis, def: gd, held, dt }, shape: vm.hands.shapes[gd.shape], cover: heldCover });
  heldCover.on = false;
}
