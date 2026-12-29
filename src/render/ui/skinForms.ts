// Whole-object forms for painted pieces: an open book, a belt with a buckle, a wall shelf. Two materials each.
import type { UiMaterialDef } from '../../types';
import { texel } from './materials';

/** What a form painter is given: size and depth in texels, its two materials, how calm under text. */
export interface FormCtx {
  W: number;
  H: number;
  face: UiMaterialDef;
  /** The second material: book cover, belt buckle, shelf bracket. */
  rim: UiMaterialDef;
  calm: number;
  /** Texels: page sag (book), bracket depth (shelf). */
  depth: number;
}

/** Paints one texel into `t` (rgb, alpha); false = clear. */
export type FormPainter = (f: FormCtx, x: number, y: number, t: number[]) => boolean;

function shade(t: number[], k: number): void {
  t[0] = (t[0] ?? 0) * k;
  t[1] = (t[1] ?? 0) * k;
  t[2] = (t[2] ?? 0) * k;
}

/** Distance inside a rounded rectangle (texels); negative outside. */
function inRound(x: number, y: number, x0: number, y0: number, x1: number, y1: number, r: number): number {
  const fx = x + 0.5;
  const fy = y + 0.5;
  const dx = Math.max(x0 + r - fx, fx - (x1 - r), 0);
  const dy = Math.max(y0 + r - fy, fy - (y1 - r), 0);
  const corner = dx > 0 && dy > 0 ? r - Math.hypot(dx, dy) : Math.min(fx - x0, x1 - fx, fy - y0, y1 - fy);
  return Math.min(corner, fx - x0, x1 - fx, fy - y0, y1 - fy);
}

/** An open book seen from above: leather cover, two pages bowing into the spine, page edges, a ribbon. */
const book: FormPainter = (f, x, y, t) => {
  const { W, H } = f;
  const cover = inRound(x, y, 0, 0, W, H, 5);
  if (cover < 0) return false;
  const m = 5;
  const u = (x + 0.5 - W / 2) / (W / 2);
  const bow = Math.pow(1 - Math.abs(u), 2.2);
  const top = m + f.depth * bow;
  const bot = H - m - f.depth * 0.6 * bow;
  const spine = Math.abs(x + 0.5 - W / 2);
  if (spine < 3 && y > bot - 1 && y < H - 2 - (spine < 1.5 ? 0 : 2)) {
    // The bookmark ribbon hangs out of the gutter.
    [t[0], t[1], t[2], t[3]] = [128, 26, 22, 255];
    shade(t, 0.8 + (x % 2) * 0.2);
    return true;
  }
  if (x >= m && x < W - m && y >= top && y < bot) {
    texel(f.face, x, y, t, f.calm);
    const edge = Math.min(x - m, W - m - 1 - x);
    if (edge < 3) shade(t, edge % 2 ? 0.8 : 0.95);
    else {
      const g = Math.min(1, spine / (W * 0.07));
      shade(t, (0.5 + 0.5 * Math.pow(g, 0.7)) * (spine < 0.8 ? 0.5 : 1) * (y - top < 1.5 || bot - y < 1.5 ? 0.82 : 1));
    }
    t[3] = 255;
    return true;
  }
  texel(f.rim, x * 2, y * 2, t);
  const k = cover < 1 ? 0.45 : cover < 2.5 && (x + y) % 4 < 2 ? 1.4 : 1 - Math.max(0, 3 - Math.min(Math.abs(y + 0.5 - top), Math.abs(y + 0.5 - bot))) * 0.12;
  shade(t, k);
  t[3] = 255;
  return true;
};

/** A leather belt: brass buckle at the left, stitched edges, a pointed tail with holes at the right. */
const belt: FormPainter = (f, x, y, t) => {
  const { W, H } = f;
  const mid = H / 2;
  const tail = W - mid;
  const fx = x + 0.5;
  const fy = y + 0.5;
  if (fx > tail && Math.abs(fy - mid) > (W - fx) + 0.5) return false;
  const bw = Math.round(H * 0.6);
  if (x < bw) {
    // The buckle: a rounded brass frame with the strap running through and the prong across.
    const fr = inRound(x, y, 0, 0, bw, H, bw / 2.2);
    if (fr < 0) return false;
    if (fr < 2 || (Math.abs(fy - mid) < 0.8 && x < bw - 2)) {
      texel(f.rim, x * 3, y * 3, t);
      shade(t, fr < 2 ? 1.15 - fr * 0.25 : 1.2);
    } else {
      texel(f.face, x, y, t);
      shade(t, 0.55);
    }
    t[3] = 255;
    return true;
  }
  texel(f.face, x, y, t, f.calm);
  const edge = Math.min(fy, H - fy);
  let k = edge < 1 ? 0.5 : (Math.round(edge) === 2 && x % 3 !== 0) ? 1.35 : 1;
  for (let h = 0; h < 3; h++) if (Math.hypot(fx - (tail - 6 - h * 7), fy - mid) < 1.4) k = 0.25;
  shade(t, k);
  t[3] = 255;
  return true;
};

/** A thin wall shelf: an oak plank on two iron brackets, open above so what stands on it is all you see. */
const shelf: FormPainter = (f, x, y, t) => {
  const { W, H } = f;
  const plank = 4;
  const p0 = H - f.depth - plank;
  if (y >= p0 && y < p0 + plank && x >= 1 && x < W - 1) {
    texel(f.face, x * 2, y * 4, t);
    shade(t, y === p0 ? 1.3 : y === p0 + plank - 1 ? 0.55 : 1);
    t[3] = 255;
    return true;
  }
  const below = y - (p0 + plank);
  if (below >= 0) {
    for (const bx of [W * 0.16, W * 0.84]) {
      const dx = Math.abs(x + 0.5 - bx);
      const arm = f.depth - below;
      if (dx < 1 || (dx < arm * 0.9 && dx > arm * 0.9 - 1.2 && x + 0.5 > bx === bx > W / 2)) {
        texel(f.rim, x * 2, y * 2, t);
        shade(t, dx < 0.5 ? 1.15 : 0.85);
        t[3] = 255;
        return true;
      }
    }
  }
  return false;
};

export const FORMS: Readonly<Record<'book' | 'belt' | 'shelf', FormPainter>> = { book, belt, shelf };
