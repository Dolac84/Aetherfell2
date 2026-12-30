// How a tree keeps still while you walk round it: near you it is one solid set of pixels at its own spot, far off a card that melts from side to side
import type { BodyPoints } from '../entities/bodyPoints';
import type { Sprite } from '../entities/sprites';

/**
 * `near`..`far` (m): up to `near` a still thing is its solid set of pixels; by `far` only its card is left. Between, the card
 * comes in among the pixels first and they go after, so nothing shows through. `ask`: from here its pixels are worked out ahead.
 * All of that is for a thing of `ppm` pixels to a metre; one of finer pixels does it as much nearer as they are smaller (`fineness`).
 * `most`: with more of them than this before you (a thick wood; one of `full` pixels counts as one, a flower as next to nothing) both draw in, up to `crowded` times nearer and by `ease` of the way a frame.
 * `melt`: over how much of the way to the next side (0.5 = from the middle of one to the middle of the other) the card's next side melts in.
 */
export const STILL = { near: 22, far: 32, ask: 48, ppm: 8, full: 8000, melt: 0.3, most: 28, crowded: 1.75, ease: 0.01 } as const;

/** How a still thing stands this frame (kept on the thing and refilled, never made anew). */
export interface Still {
  /** Its solid set of pixels (null: far off, or not made yet) and its own forward way in the world. */
  points: BodyPoints | null;
  turn: { x: number; y: number };
  /** 1: all its solid self; 0: all card. */
  near: number;
  /** The side its card is melting to or from (null: none near enough, or not painted yet), and how much of it shows: 1 half way between the two. */
  next: Sprite | null;
  share: number;
  /** Every other side round it: the two melt by the same pixels whichever of them is the nearer. */
  odd: boolean;
  /** The side its shadow is cast by, the one the sun or moon sees (null: not painted yet), and the way (radians) it is seen along. */
  cast: Sprite | null;
  castAlong: number;
  /** Which pictures `next` and `cast` are (side × 8 + look-down view; -1: none). */
  nextShown: number;
  castShown: number;
  /** Its own right lies the other way round in the world (art of placed things is built that way). */
  mirrored: boolean;
}

export const newStill = (mirrored = false): Still => ({ points: null, turn: { x: 1, y: 0 }, near: 0, next: null, share: 0, odd: false, cast: null, castAlong: 0, nextShown: -1, castShown: -1, mirrored });

/** How many times nearer than a tree a thing of `ppm` pixels to a metre does all this. */
export const fineness = (ppm: number): number => Math.max(1, ppm / STILL.ppm);
/** How much of a still thing `d` m off (times its `fineness`) is its solid self: 1 near, easing to 0. `crowd`: how thick they stand (below). */
export const nearShare = (d: number, crowd = 1): number => Math.min(1, Math.max(0, (STILL.far - d * crowd) / (STILL.far - STILL.near)));
/** How many times nearer than usual they turn to cards when `n` of them stand before you within `far`; `was`: the last frame's (0: none yet). */
export function crowdOf(n: number, was: number): number {
  const want = Math.min(STILL.crowded, Math.max(1, Math.sqrt(n / STILL.most)));
  return was ? was + (want - was) * STILL.ease : want;
}
/** How much of its card and of its pixels shows then: the card is whole before the first pixel goes. */
export const cardShare = (near: number): number => Math.min(1, (1 - near) * 2);
export const pointShare = (near: number): number => Math.min(1, near * 2);

/** From how far round it is seen (`turned`, in sides): the side to melt to beside the nearest one, and how much of it shows. */
export function nextSide(turned: number, sides: number): { side: number; share: number } {
  const side = Math.round(turned);
  const off = turned - side;
  const to = side + (off < 0 ? -1 : 1);
  return { side: ((to % sides) + sides) % sides, share: Math.max(0, (Math.abs(off) - (0.5 - STILL.melt)) / STILL.melt) };
}
