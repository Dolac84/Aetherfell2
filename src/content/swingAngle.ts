// Analog swing angles: the eight named ways of swinging around the screen, and reading any per-way data at an angle.
import type { SwingDir } from '../types';
import { SWING_DIRS } from '../types/input';

const TAU = Math.PI * 2;
const STEP = TAU / SWING_DIRS.length;

/** The angle wrapped into 0..2PI. */
export function wrapAngle(a: number): number {
  const w = a % TAU;
  return w < 0 ? w + TAU : w;
}

/** The angle of a named way of swinging (screen space: 0 = to the right, PI/2 = down, 3PI/2 = up, the thrust). */
export function dirAngle(d: SwingDir): number {
  return SWING_DIRS.indexOf(d) * STEP;
}

/** The named way nearest an angle (the body moves pick their picture by it). */
export function nearestDir(a: number): SwingDir {
  return SWING_DIRS[Math.round(wrapAngle(a) / STEP) % SWING_DIRS.length] ?? 'thrust';
}

/** The two named ways either side of an angle and how far it is from the first to the second (0..1). */
export function dirBlend(a: number): { a: SwingDir; b: SwingDir; t: number } {
  const u = wrapAngle(a) / STEP;
  const i = Math.floor(u) % SWING_DIRS.length;
  return { a: SWING_DIRS[i] ?? 'thrust', b: SWING_DIRS[(i + 1) % SWING_DIRS.length] ?? 'thrust', t: u - Math.floor(u) };
}

/** How much of the thrust is in an angle: 1 straight up, 0 from a diagonal away. */
export function thrustShare(a: number): number {
  const d = Math.abs(Math.atan2(Math.sin(a - dirAngle('thrust')), Math.cos(a - dirAngle('thrust'))));
  return Math.max(0, 1 - d / STEP);
}

/**
 * A number kept per named way (a partial table) at an analog angle. A diagonal the table leaves out is the mix of its
 * two neighbours, so data only writes what differs; anything else left out is `dflt`.
 */
export function valueAt(table: Partial<Record<SwingDir, number>> | undefined, a: number, dflt: number): number {
  const at = (d: SwingDir): number => {
    const v = table?.[d];
    if (v !== undefined) return v;
    const i = SWING_DIRS.indexOf(d);
    if (i % 2 === 0) return dflt;
    const n = SWING_DIRS.length;
    return ((table?.[SWING_DIRS[(i + n - 1) % n] ?? d] ?? dflt) + (table?.[SWING_DIRS[(i + 1) % n] ?? d] ?? dflt)) / 2;
  };
  const b = dirBlend(a);
  return at(b.a) + (at(b.b) - at(b.a)) * b.t;
}

/** Blends two values of the same shape: numbers (also inside objects and arrays) mix by `t`; anything else comes from the nearer. */
export function blendShape<T>(x: T, y: T, t: number): T {
  if (typeof x === 'number' && typeof y === 'number') return (x + (y - x) * t) as T;
  if (Array.isArray(x) && Array.isArray(y)) return x.map((v: unknown, i) => blendShape(v, y[i] as unknown, t)) as T;
  if (x && y && typeof x === 'object' && typeof y === 'object') {
    const out: Record<string, unknown> = {};
    const xo = x as Record<string, unknown>;
    const yo = y as Record<string, unknown>;
    for (const k of new Set([...Object.keys(xo), ...Object.keys(yo)])) {
      const v = k in xo && k in yo ? blendShape(xo[k], yo[k], t) : t < 0.5 ? xo[k] : yo[k];
      if (v !== undefined) out[k] = v;
    }
    return out as T;
  }
  return t < 0.5 ? x : y;
}

/** A full per-way table (every named way has a row) read at an analog angle: the two rows beside it, blended. */
export function rowAt<T>(table: Readonly<Record<SwingDir, T>>, a: number): T {
  const b = dirBlend(a);
  return blendShape(table[b.a], table[b.b], b.t);
}

/**
 * The angle a weapon can really swing at, nearest the one asked for: a way it is not made for snaps to the nearest
 * one it is, and next to one it is not made for the angle holds at the way it can do (no blending into it).
 */
export function aimAngle(want: number, ok: readonly SwingDir[] | undefined): number {
  const a = wrapAngle(want);
  if (!ok || ok.length === 0) return a;
  const d = nearestDir(a);
  if (!ok.includes(d)) {
    let best = ok[0] ?? d;
    let far = Infinity;
    for (const o of ok) {
      const g = Math.abs(Math.atan2(Math.sin(a - dirAngle(o)), Math.cos(a - dirAngle(o))));
      if (g < far - 1e-9) [best, far] = [o, g];
    }
    return dirAngle(best);
  }
  const b = dirBlend(a);
  return ok.includes(b.a) && ok.includes(b.b) ? a : dirAngle(d);
}

/**
 * How far the view has been dragged from where a blow began: `dist` = the angle between the two looks (radians) and
 * `angle` = which way the new look lies on the start view's screen (0 = right, PI/2 = down), so a blow is drawn across
 * a target like a line: start on one side, turn the view across, let go.
 */
export function lookDrag(yaw0: number, pitch0: number, yaw: number, pitch: number): { angle: number; dist: number } {
  const c0 = Math.cos(pitch0);
  const s0 = Math.sin(pitch0);
  const fx = Math.cos(pitch) * Math.cos(yaw - yaw0);
  const right = Math.cos(pitch) * Math.sin(yaw - yaw0);
  const fz = Math.sin(pitch);
  const up = fz * c0 - fx * s0;
  return { angle: wrapAngle(Math.atan2(-up, right)), dist: Math.acos(Math.max(-1, Math.min(1, fx * c0 + fz * s0))) };
}

/** The swing angle of a drag: within `radius` of the start (or dragged straight up) it is the thrust. */
export function dragAngle(d: { angle: number; dist: number }, radius: number): number {
  return d.dist < radius ? dirAngle('thrust') : d.angle;
}

/** The look `dist` radians from a start look the way `angle` (the inverse of lookDrag for small drags). */
export function dragLook(yaw0: number, pitch0: number, angle: number, dist: number): { yaw: number; pitch: number } {
  return { yaw: yaw0 + (Math.cos(angle) * dist) / Math.max(0.2, Math.cos(pitch0)), pitch: pitch0 - Math.sin(angle) * dist };
}
