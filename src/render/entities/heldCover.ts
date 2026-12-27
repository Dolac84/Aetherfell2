// Where the held item was painted this frame and how deep it lies there, so the hand drawn after it closes round it
/** The item's painted pixels in a box, and its depth there as a plane: z = z0 + zx * x + zy * y (m, screen px). */
export interface HeldCover {
  on: boolean;
  x0: number;
  y0: number;
  w: number;
  h: number;
  mask: Uint8Array;
  z0: number;
  zx: number;
  zy: number;
  /** Set when the item is not one flat plane (a bow bent in depth, viewCells.ts): its depth cell by cell, used instead of the box and plane. */
  grid?: DepthGrid | null;
}

/** Depths (m) over the whole view in cells `g` px square, `w` x `h` of them. */
export interface DepthGrid {
  g: number;
  w: number;
  h: number;
  z: Float32Array;
}

export const heldCover: HeldCover = { on: false, x0: 0, y0: 0, w: 0, h: 0, mask: new Uint8Array(0), z0: 0, zx: 0, zy: 0 };

/** Starts recording over a box (inclusive screen px), the mask cleared. */
export function coverBox(c: HeldCover, x0: number, y0: number, x1: number, y1: number): void {
  c.x0 = x0;
  c.y0 = y0;
  c.w = Math.max(0, x1 - x0 + 1);
  c.h = Math.max(0, y1 - y0 + 1);
  const n = c.w * c.h;
  if (c.mask.length < n) c.mask = new Uint8Array(n * 2);
  c.mask.fill(0, 0, n);
}
