// Held-item motion: poses as a hand position + blade direction, and the blends between them.
import type { HandPose } from '../../types';

/** A pose in 3D: hand position (m from the eye), the way the blade points (unit), the twist of its flat, its size. */
export interface Pose3 {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  roll: number;
  reach: number;
}

/** How far in the view's side edges stand against a 16:9 view's (1 = as far, or farther), for what rests by them. */
export const sideOf = (w: number, h: number): number => Math.min(1, w / h / (16 / 9));

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * A HandPose's `lean` is the blade's angle ON SCREEN, as the eye sees it from where the hand is (perspective). A blade
 * pointing straight ahead from a hand below the eye leans up toward the middle of the view, so a level sweep turns
 * the picture through "up", never through "down" (reading only the blade's own sideways and up parts flipped it
 * round halfway through every left/right swing).
 */
export function fromHand(p: HandPose): Pose3 {
  const c = Math.cos(p.pitch);
  const dz = Math.sin(p.pitch);
  const hz = Math.max(0.15, p.z);
  // Find the blade's sideways/up parts (length c) whose screen direction (d·hz − h·dz) points along the lean.
  const s = Math.sin(p.lean);
  const co = Math.cos(p.lean);
  const a = p.x * dz;
  const b = p.y * dz;
  const q = a * s + b * co;
  const t = -q + Math.sqrt(Math.max(0, q * q - (a * a + b * b - c * c * hz * hz)));
  let dx = (a + t * s) / hz;
  let dy = (b + t * co) / hz;
  const l = Math.hypot(dx, dy);
  if (l > 1e-6) {
    dx *= c / l;
    dy *= c / l;
  }
  return { x: p.x, y: p.y, z: p.z, dx, dy, dz, roll: p.roll, reach: p.reach };
}

/** Back to the flat picture's terms: lean on screen (seen from the eye), pitch away from you. */
export function toHand(p: Pose3): HandPose {
  const hz = Math.max(0.15, p.z);
  return { x: p.x, y: p.y, z: p.z, lean: Math.atan2(p.dx * hz - p.x * p.dz, p.dy * hz - p.y * p.dz), pitch: Math.atan2(p.dz, Math.hypot(p.dx, p.dy)), roll: p.roll, reach: p.reach };
}

function norm(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Turns from unit `a` toward unit `b` by share `t` of the angle between them (t may go below 0 or past 1). */
function slerp(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  const a0 = a[0] ?? 0, a1 = a[1] ?? 0, a2 = a[2] ?? 0;
  const b0 = b[0] ?? 0, b1 = b[1] ?? 0, b2 = b[2] ?? 0;
  const dot = Math.max(-1, Math.min(1, a0 * b0 + a1 * b1 + a2 * b2));
  const om = Math.acos(dot);
  if (om < 1e-4) return norm([lerp(a0, b0, t), lerp(a1, b1, t), lerp(a2, b2, t)]);
  const s = Math.sin(om);
  const ka = Math.sin((1 - t) * om) / s;
  const kb = Math.sin(t * om) / s;
  return norm([a0 * ka + b0 * kb, a1 * ka + b1 * kb, a2 * ka + b2 * kb]);
}

/** a + (b - a) * t, the blade turned the short way. */
export function mix(a: Pose3, b: Pose3, t: number, out: Pose3 = { ...a }): Pose3 {
  const d = slerp([a.dx, a.dy, a.dz], [b.dx, b.dy, b.dz], t);
  out.x = lerp(a.x, b.x, t);
  out.y = lerp(a.y, b.y, t);
  out.z = lerp(a.z, b.z, t);
  out.dx = d[0];
  out.dy = d[1];
  out.dz = d[2];
  out.roll = lerp(a.roll, b.roll, t);
  out.reach = lerp(a.reach, b.reach, t);
  return out;
}
