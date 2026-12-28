// A body whose weapon arm is gone is drawn as the mirror image of one that lost the other: same moves and grip, in the arm it has left
import type { Entity, SwingDir } from '../../types';
import { CONTENT, handsOf, holder, holdingArm, otherSide } from '../../content';
import type { Sprite } from './sprites';

/** Whether `e` is drawn mirrored, so the arm it has left does the work in hand: the weapon arm's, or the other's while it shapes a spell. */
export function isMirrored(e: Entity): boolean {
  if (!e.severed || handsOf(CONTENT, e) !== 1) return false;
  const sheet = e.actor?.sheet;
  return (holdingArm(CONTENT, e) === holder(CONTENT)?.limb) === !!(sheet?.channel || sheet?.drawing);
}

/** Limbs by number (lost ones), or a value for each limb, as the mirror image has them. */
export const mirrorLost = (cut: Readonly<Record<string, readonly number[]>>): Record<string, number[]> =>
  Object.fromEntries(Object.entries(cut).map(([r, l]) => [r, l.map((k) => ((CONTENT.gear.regions[r]?.at.length ?? 1) > 1 ? otherSide(k) : k))]));
export const mirrorEach = (by: Readonly<Record<string, readonly number[]>>): Record<string, number[]> =>
  Object.fromEntries(Object.entries(by).map(([r, l]) => [r, l.length > 1 ? l.map((_n, k) => l[otherSide(k)] ?? 0) : [...l]]));

/** The side of the picture (of `n`) whose mirror image shows side `dir`. */
export const mirrorSide = (dir: number, n: number): number => (((n / 2 - dir) % n) + n) % n;

const OTHER: Partial<Record<SwingDir, SwingDir>> = { left: 'right', right: 'left', upLeft: 'upRight', upRight: 'upLeft', downLeft: 'downRight', downRight: 'downLeft' };
export const mirrorDir = (d: SwingDir): SwingDir => OTHER[d] ?? d;

const done = new WeakMap<Sprite, Sprite>();

/** The picture turned left for right, with everything known of its pixels. */
export function mirrorSprite(s: Sprite): Sprite {
  const had = done.get(s);
  if (had) return had;
  const { w, h } = s;
  const turn = <T extends Uint8Array | Uint32Array>(from: T, to: T, n: number): T => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < n; c++) to[(y * w + x) * n + c] = from[(y * w + w - 1 - x) * n + c] ?? 0;
    return to;
  };
  const bytes = (b: Uint8Array): Uint8Array => turn(b, new Uint8Array(b.length), b.length / (w * h));
  const o: Sprite = { ...s, px: turn(s.px, new Uint32Array(s.px.length), 1) };
  if (s.regions) o.regions = bytes(s.regions);
  if (s.shade) o.shade = bytes(s.shade);
  if (s.wear) o.wear = bytes(s.wear);
  if (s.shape) {
    o.shape = bytes(s.shape);
    // Which way each pixel faces across the picture (paintShape.ts: 1..255, 0 = nothing known).
    for (let i = 1; i < o.shape.length; i += 4) if (o.shape[i]) o.shape[i] = 256 - (o.shape[i] ?? 0);
  }
  done.set(s, o);
  return o;
}
