// The open runebook's pictures: a leather cover and a written leaf, each laid along its spine so spriteWarp.ts can swing it on the hinge
import { VIEW_ART, acrossOf, alongOf, type HeldSprite } from './spriteWarp';

/** A leaf's place in the picture, in picture widths: from `foot` to `head` along the spine, `wide` out from it. */
export const LEAF = { foot: 0.32, head: 0.86, wide: 0.41 } as const;
/** Its painted cells across a picture width: chunky, like the other held things. */
const CELLS = 72;
const FINER = 2;
/** The pages held under your eyes are finer still: seen that near, their cells keep the size the book had further off. */
const NEAR = 2;

type Rgb = readonly [number, number, number];
const pack = (c: Rgb, k: number): number => (0xff000000 | (Math.min(255, c[2] * k) << 16) | (Math.min(255, c[1] * k) << 8) | Math.min(255, c[0] * k)) >>> 0;
const grain = (i: number, j: number): number => {
  const h = Math.imul(i * 374761393 + j * 668265263, 1274126177);
  return ((h ^ (h >>> 15)) & 255) / 255;
};

function paint(colour: (i: number, j: number, w: number, h: number) => number, near = 1): HeldSprite {
  const side = VIEW_ART * FINER * near;
  const cells = CELLS * near;
  const px = new Uint32Array(side * side);
  const w = Math.round(LEAF.wide * cells);
  const h = Math.round((LEAF.head - LEAF.foot) * cells);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const [px0, py0] = [(x + 0.5) / (FINER * near) - 0.5, (y + 0.5) / (FINER * near) - 0.5];
    const i = Math.floor(acrossOf(px0, py0) * cells);
    const j = Math.floor((LEAF.head - alongOf(px0, py0)) * cells);
    // A cell past the spine too, so two leaves meet with no gap between them.
    if (i >= -1 && j >= 0 && i < w && j < h) px[y * side + x] = colour(Math.max(0, i), j, w, h);
  }
  return { px, tipLen: LEAF.head, hold: LEAF.foot };
}

const LEATHER: Rgb = [118, 48, 38];
const BRASS: Rgb = [214, 168, 84];
const PAPER: Rgb = [226, 206, 162];
const INK: Rgb = [92, 60, 44];

/** The cover's outside: tooled leather, brass corners, a brass circle. */
function cover(i: number, j: number, w: number, h: number): number {
  const edge = Math.min(i + 3, w - 1 - i, j, h - 1 - j);
  const corner = w - 1 - i + Math.min(j, h - 1 - j) < 7;
  const r = Math.hypot(i - w * 0.48, j - h / 2);
  const brass = corner || Math.abs(r - 7.5) < 0.6 || Math.abs(r - 3) < 0.6 || (edge === 3 && i > 3);
  const c = brass ? BRASS : LEATHER;
  return pack(c, (edge < 1 ? 0.5 : i < 2 ? 0.7 : 0.9) + grain(i, j) * (brass ? 0.25 : 0.18));
}

/** A leaf over the cover's rim: parchment, a drawn circle, lines of close writing. */
function leaf(i: number, j: number, w: number, h: number): number {
  const rim = Math.min(w - 1 - i, j, h - 1 - j);
  if (rim < 2) return pack(LEATHER, 0.55 + grain(i, j) * 0.15);
  const gutter = Math.min(1, 0.55 + i * 0.09);
  const edge = rim === 2 ? 0.8 : 1;
  const r = Math.hypot(i - w * 0.48, j - h * 0.36);
  const word = j > h * 0.66 && j < h - 5 && j % 3 === 0 && i > 3 && i < w - 5 && grain(i >> 1, j) > 0.28;
  const ink = Math.abs(r - 8) < 0.55 || Math.abs(r - 5.4) < 0.5 || word;
  return pack(ink ? INK : PAPER, gutter * edge * (0.92 + grain(i, j) * 0.1));
}

/** A page kept clear for what floats over it: worn parchment in a ruled border, a knot inked in each corner. */
function page(i: number, j: number, w: number, h: number): number {
  const rim = Math.min(w - 1 - i, j, h - 1 - j);
  if (rim < 3) return pack(LEATHER, (rim === 2 ? 0.4 : 0.55) + grain(i >> 1, j >> 1) * 0.15);
  const gutter = Math.min(1, 0.5 + i * 0.045);
  const cx = Math.min(w - 11 - i, i - 5);
  const cy = Math.min(j - 10, h - 11 - j);
  const ruled = (cx === 0 && cy >= 4) || (cy === 0 && cx >= 4) || (cx === 2 && cy >= 5) || (cy === 2 && cx >= 5);
  const knot = cx > -3 && cy > -3 && cx < 4 && cy < 4 && Math.abs(Math.hypot(cx - 0.5, cy - 0.5) - 2.6) < 0.6;
  // Old damp and thumbing: broad stains, darker toward the edges.
  const stain = 0.05 * Math.sin(i * 0.19 + Math.sin(j * 0.13) * 2) * Math.sin(j * 0.11 + 1.3) - 0.14 * Math.max(0, 1 - (rim - 3) / 7);
  return pack(ruled || knot ? INK : PAPER, gutter * (ruled || knot ? 1.25 : 0.94 + stain) * (0.95 + grain(i, j) * 0.08));
}

let made: { cover: HeldSprite; leaf: HeldSprite; page: HeldSprite } | null = null;
export function bookArt(): { cover: HeldSprite; leaf: HeldSprite; page: HeldSprite } {
  return (made ??= { cover: paint(cover), leaf: paint(leaf), page: paint(page, NEAR) });
}
