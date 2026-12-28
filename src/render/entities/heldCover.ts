// The held item painted this frame, so the hand drawn after it closes round it
import type { HeldSprite, Warp } from './spriteWarp';

export interface HeldCover {
  on: boolean;
  /** The item's picture and how it was laid: it runs through the point held along the grip. */
  item: { s: HeldSprite; w: Warp } | null;
  /** Set when the item is not one flat plane (a bow bent in depth, viewCells.ts): its depth cell by cell, used instead. */
  grid?: DepthGrid | null;
  /** Unread: only the old runebook (viewRunes.ts) still sets them; they go with it. */
  z0?: number;
  zx?: number;
  zy?: number;
}

/** Depths (m) over the whole view in cells `g` px square, `w` x `h` of them. */
export interface DepthGrid {
  g: number;
  w: number;
  h: number;
  z: Float32Array;
}

export const heldCover: HeldCover = { on: false, item: null };
