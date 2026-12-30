// A drum turned as on a lathe: its radius along its length (calves, waists, skirts, beards), how a ray meets it, and what is worn over it
import type { ArtPart, Vec3 } from '../../types';

/** Radius squared at height y (-1 foot .. 1 top) = k0 + k1 y + k2 y^2, so a ray still meets it by one square root; `most` = its widest radius. */
export interface Curve {
  k: Vec3;
  most: number;
}

/** The curve through radii `c` at the foot, middle and top. */
export function curveOf(c: Vec3): Curve {
  const [f, m, t] = [c[0] * c[0], c[1] * c[1], c[2] * c[2]];
  const k: Vec3 = [m, (t - f) / 2, (t + f) / 2 - m];
  const peak = k[2] < 0 ? Math.max(-1, Math.min(1, -k[1] / (2 * k[2]))) : 0;
  return { k, most: Math.max(c[0], c[2], curveAt(k, peak)) };
}

const curveAt = (k: Vec3, y: number): number => Math.sqrt(Math.max(0, k[0] + y * (k[1] + y * k[2])));

/** Its radius at height y; beyond its ends, as it ends. */
export const radiusAt = (c: Vec3, y: number): number => curveAt(curveOf(c).k, Math.max(-1, Math.min(1, y)));

/** Where a ray meets the turned drum in its unit space (-1: nowhere), its facing in `n`. */
export function hitCurve({ k }: Curve, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, n: number[]): number {
  let best = -1;
  // Its side: the nearer meeting that lies between its ends and comes from outside.
  const A = dx * dx + dz * dz - k[2] * dy * dy;
  const B = 2 * (ox * dx + oz * dz - k[2] * oy * dy) - k[1] * dy;
  const C = ox * ox + oz * oz - (k[0] + oy * (k[1] + oy * k[2]));
  const side = (t: number): void => {
    const y = oy + dy * t;
    if (t < 0 || y < -1 || y > 1 || (best >= 0 && t >= best)) return;
    best = t;
    n[0] = ox + dx * t;
    n[1] = -(k[1] / 2 + k[2] * y);
    n[2] = oz + dz * t;
  };
  if (Math.abs(A) > 1e-9) {
    const disc = B * B - 4 * A * C;
    if (disc >= 0) {
      const r = Math.sqrt(disc);
      side((-B - r) / (2 * A));
      side((-B + r) / (2 * A));
    }
  } else if (Math.abs(B) > 1e-9) side(-C / B);
  if (Math.abs(dy) > 1e-9) for (let cap = -1; cap <= 1; cap += 2) {
    const t = (cap - oy) / dy;
    if (t < 0 || (best >= 0 && t >= best)) continue;
    const x = ox + dx * t;
    const z = oz + dz * t;
    if (x * x + z * z > k[0] + cap * k[1] + k[2]) continue;
    best = t;
    n[0] = 0;
    n[1] = cap;
    n[2] = 0;
  }
  return best;
}

/**
 * Detail `q` of a worn piece (in its shell's own units) fitted to a shell of curve `c`: drawn in to where the shell's side
 * really is at that height, and one that goes right round it takes the shell's own curve there.
 */
export function onCurve(c: Vec3, q: ArtPart, at: Vec3, size: Vec3): { shape: ArtPart['shape']; at: Vec3; size: Vec3; curve?: Vec3 } {
  const r = radiusAt(c, at[1]);
  const round = size[0] >= 1 && size[2] >= 1 && q.shape !== 'ball';
  const [lo, hi] = [radiusAt(c, at[1] - size[1]) / r, radiusAt(c, at[1] + size[1]) / r];
  return { shape: round ? 'drum' : q.shape, at: [at[0] * r, at[1], at[2] * r], size: [size[0] * r, size[1], size[2] * r], ...(round ? { curve: [lo, 1, hi] as const } : q.curve ? { curve: q.curve } : {}) };
}
