// The held bag's two pictures: its inside with the far lip and the flap folded back, and the near lip with the body under it (things lie between them)
import { HELD_BAG as S } from '../../content/heldBag';

/** A picture's size and its mouth's middle, in view heights. */
export const BAG_PIC = { w: 0.8, h: 0.62, x: 0.4, y: 0.25 } as const;

export interface BagPic {
  px: Uint32Array;
  w: number;
  h: number;
}

type Rgb = readonly [number, number, number];
const LEATHER: Rgb = [134, 88, 50];
const LINING: Rgb = [122, 98, 76];
const THREAD: Rgb = [198, 170, 118];
const BRASS: Rgb = [206, 160, 78];

const pack = (c: Rgb, k: number): number => (0xff000000 | (Math.min(255, c[2] * k) << 16) | (Math.min(255, c[1] * k) << 8) | Math.min(255, c[0] * k)) >>> 0;
const hash = (i: number, j: number): number => {
  const h = Math.imul(Math.imul(i, 374761393) + Math.imul(j, 668265263), 1274126177);
  return ((h ^ (h >>> 15)) & 255) / 255;
};
/** Smooth noise, 0..1. */
function noise(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t)) as [number, number];
  const a = hash(i, j) * (1 - u) + hash(i + 1, j) * u;
  return a * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
/** Worn hide: broad patches, creases and grain. */
const hide = (i: number, j: number): number => 0.72 + 0.26 * noise(i / 19, j / 15) + 0.12 * noise(i / 4, j / 5) + 0.1 * hash(i, j) - (noise(i / 11 + 40, j / 3.4) > 0.8 ? 0.13 : 0);

function paint(at: (x: number, y: number, i: number, j: number) => number): BagPic {
  const w = Math.round(BAG_PIC.w * S.cells);
  const h = Math.round(BAG_PIC.h * S.cells);
  const px = new Uint32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px[j * w + i] = at((i + 0.5) / S.cells - BAG_PIC.x, (j + 0.5) / S.cells - BAG_PIC.y, i, j);
  return { px, w, h };
}

const { mouth: M } = S;
/** 1 on the mouth's edge, less inside it. */
const round = (x: number, y: number, by = 0): number => (Math.abs(x / (M.w / 2 + by)) ** M.square + Math.abs(y / (M.h / 2 + by)) ** M.square) ** (1 / M.square);
/** How far out across the rolled lip (0..1), or -1 off it. */
function lipAt(x: number, y: number): number {
  if (round(x, y) < 1 || round(x, y, M.lip) > 1) return -1;
  for (let k = 1; k <= 8; k++) if (round(x, y, (M.lip * k) / 8) <= 1) return (k - 0.5) / 8;
  return 1;
}
function lip(t: number, x: number, y: number, i: number, j: number): number {
  const along = Math.atan2(y / M.h, x / M.w) * 60;
  if (t > 0.68 && t < 0.88 && ((along % 1.6) + 1.6) % 1.6 < 0.95) return pack(THREAD, 0.85 + 0.2 * hash(i, j));
  return pack(LEATHER, (0.62 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.05))) * hide(i, j) * (y < 0 ? 0.88 : 1.12));
}

function inside(x: number, y: number, i: number, j: number): number {
  const r = round(x, y);
  if (r < 1) {
    // The far wall catches the light just under its lip, the near one lies in its own shade.
    const far = Math.max(0, 1 - (y + M.h / 2) / 0.09);
    const weave = 0.9 + 0.12 * ((i + (j >> 1)) & 1) + 0.12 * hash(i, j);
    const sag = 0.1 * noise(i / 26, j / 17);
    return pack(LINING, weave * (0.5 + sag + 0.36 * far * far - 0.3 * r ** 5 - 0.16 * Math.max(0, y / (M.h / 2)) ** 2));
  }
  const t = lipAt(x, y);
  if (t >= 0) return lip(t, x, y, i, j);
  // The flap, thrown back behind the mouth, its edge stitched.
  const fw = M.w * 0.37;
  const top = -M.h / 2 - 0.052 + 0.02 * Math.abs(x / fw) ** 4;
  if (y < 0 && Math.abs(x) < fw && y > top) {
    const edge = Math.min(y - top, fw - Math.abs(x)) * S.cells;
    if (edge > 3 && edge < 4.2 && (i + j) % 5 < 3) return pack(THREAD, 0.7);
    return pack(LEATHER, hide(i, j) * (edge < 1.2 ? 0.45 : 0.62));
  }
  return 0;
}

function front(x: number, y: number, i: number, j: number): number {
  const t = lipAt(x, y);
  // It meets the inside's own lip at the corners of the mouth.
  if (y < 0.012 * (1 - 2 * hash(i, 7))) return 0;
  if (t >= 0) return lip(t, x, y, i, j);
  if (round(x, y) < 1) return 0;
  const half = M.w / 2 + M.lip + 0.03 * Math.sin(Math.min(1, y / 0.3) * Math.PI * 0.6) - Math.max(0, 0.05 - y) ** 2 * 6;
  const side = half - Math.abs(x);
  if (side < 0) return 0;
  const cell = side * S.cells;
  if (cell < 1.2) return pack(LEATHER, 0.3);
  const below = round(x, y, M.lip) - 1;
  // Pulled into folds under the lip, smoother as it fills out.
  const fold = 0.13 * Math.sin(x * 74 + 3 * noise(i / 9, 3)) * Math.max(0, 1 - below * 4.5);
  const strap = Math.abs(x - 0.02);
  if (strap < 0.026) {
    const from = y - M.h / 2 - M.lip;
    const buckle = from > 0.012 && from < 0.052;
    if (buckle && (strap > 0.02 || from < 0.018 || from > 0.046 || Math.abs(x - 0.02) < 0.003)) return pack(BRASS, 0.8 + 0.5 * noise(i / 3, j / 3) - (from > 0.046 ? 0.25 : 0));
    return pack(LEATHER, hide(i + 60, j) * (strap > 0.0225 ? 0.42 : 0.78));
  }
  return pack(LEATHER, hide(i, j) * (0.86 + fold - 0.35 * Math.min(1, Math.max(0, 1 - below / 0.07)) - 0.4 * Math.max(0, 1 - side / 0.06) ** 2));
}

let made: { inside: BagPic; front: BagPic } | null = null;
export const bagArt = (): { inside: BagPic; front: BagPic } => (made ??= { inside: paint(inside), front: paint(front) });
