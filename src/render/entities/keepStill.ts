// Keeps a thing still as you walk round it: which of its solid pixels, far picture and shadow show this frame (raycaster/stillness.ts), for tiles and placed things alike
import { type Still, STILL, fineness, nearShare, nextSide } from '../raycaster/stillness';
import { type ArtBank, NOT_YET } from './assembler';
import type { Sprite } from './sprites';

/** How a still thing is seen this frame. */
export interface Seen {
  /** Which way it was set down (radians). */
  yaw: number;
  /** The side seen, in sides and not rounded, and the one its picture shows. */
  turned: number;
  side: number;
  /** The look-down view, and how far off it is (m). */
  band: number;
  d: number;
  /** How thick such things stand before you (`crowdOf`), and at most how much of it may be its solid self. */
  crowd: number;
  most: number;
  /** The way (x, y) light comes from and the side of it that sees. */
  light: { readonly x: number; readonly y: number };
  lit: number;
  /** Its picture is its own, not one standing in for it. */
  own: boolean;
}

/** Which side (in sides, not rounded) of a thing set down at `yaw` is seen looking along (vx, vy); `turn`: which way the screen's right lies. */
export function turnedBy(yaw: number, vx: number, vy: number, turn: number, sides: number): number {
  const ox = turn > 0 ? -vy : vy;
  const oy = turn > 0 ? vx : -vx;
  const ca = Math.cos(yaw);
  const sa = Math.sin(yaw);
  return (Math.atan2(-ox * sa + oy * ca, ox * ca + oy * sa) / (Math.PI * 2)) * sides;
}

/** Fills `s`: the thing's solid pixels near, the side its card melts to far off, and the side its shadow is cast by. */
export function keepStill(s: Still, bank: ArtBank, at: Seen): void {
  const off = at.d * fineness(bank.asm.ppm);
  s.near = Math.min(at.most, nearShare(off, at.crowd));
  s.turn.x = Math.cos(at.yaw);
  s.turn.y = Math.sin(at.yaw);
  // As it changes (the year thins it, a lid opens) the last ones stay until the new are made.
  if (off < STILL.ask) s.points = bank.points() ?? s.points;
  /** Its picture from there, or null while that is still being painted. */
  const ask = (a: number): Sprite | null => {
    const p = bank.sprite('idle', 0, a, 0, at.band);
    return bank.stoodIn || p === NOT_YET ? null : p;
  };
  const next = nextSide(at.turned, bank.nviews);
  s.odd = at.side % 2 === 1;
  // A stand-in from another side melts into nothing: it is whole until its own picture comes.
  s.share = s.near < 1 && at.own ? next.share : 0;
  if (s.share <= 0) s.next = null;
  else if (next.side * 8 + at.band !== s.nextShown || !s.next) (s.next = ask(next.side)), (s.nextShown = next.side * 8 + at.band);
  // Its shadow keeps still too: it is the shadow of the side the light sees, wherever you stand.
  const lit = ((Math.round(at.lit) % bank.nviews) + bank.nviews) % bank.nviews;
  if (lit * 8 + at.band !== s.castShown || !s.cast) {
    const cast = ask(lit);
    if (cast) (s.cast = cast), (s.castShown = lit * 8 + at.band), (s.castAlong = Math.atan2(-at.light.y, -at.light.x));
  }
}
