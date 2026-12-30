// Your view once your weapon arm is gone: all the right hand would do, seen in a mirror, so the left does it
import type { Entity } from '../../types';
import type { Surface } from '../vfx/glow';
import type { ViewFrame } from './viewFrame';

/** A way on screen (radians) as the mirror has it. */
const turned = (a: number): number => Math.PI - a;

/** Yourself in the mirror: where you look and every blow and guard, left for right. */
export function mirrorSelf(e: Entity): Entity {
  const a = e.actor;
  if (!a) return e;
  return {
    ...e,
    angle: -e.angle,
    actor: {
      ...a,
      swing: a.swing && { ...a.swing, angle: turned(a.swing.angle) },
      charge: a.charge && { ...a.charge, angle: turned(a.charge.angle), ...(a.charge.look ? { look: { ...a.charge.look, yaw: -a.charge.look.yaw } } : {}) },
      ...(a.guardAngle != null ? { guardAngle: turned(a.guardAngle) } : {}),
    },
  };
}

const placed = (f: ViewFrame): Pick<ViewFrame, 'place'> => {
  const place = f.place;
  return place ? { place: (x, y, z) => { const s = place(x, y, z); return s && { ...s, x: -s.x }; } } : {};
};

export const mirrorFrame = (f: ViewFrame): ViewFrame => ({ ...f, ...placed(f), yaw: -f.yaw, eye: { ...f.eye, y: -f.eye.y }, wind: { x: f.wind.x, y: -f.wind.y } });

/** Turns what was painted on `s` left for right, and the pictures queued for the GPU from number `from` on. */
export function mirrorSurface(s: Surface, from: number): void {
  const { width: w, height: h, pixels } = s;
  for (let y = 0; y < h; y++) pixels.subarray(y * w, (y + 1) * w).reverse();
  for (const j of s.warped?.slice(from) ?? []) {
    j.w = { ...j.w, x: w - j.w.x, angle: -j.w.angle, across: -j.w.across, shear: -j.w.shear };
    j.box = [w - 1 - j.box[2], j.box[1], w - 1 - j.box[0], j.box[3]];
  }
}
