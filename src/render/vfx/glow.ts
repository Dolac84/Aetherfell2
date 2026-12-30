/** Light painted straight over the frame: glows, lines, specks. Shared by the held item and its sparks. */
import type { WarpJob } from '../entities/spriteWarp';

/** Anything with pixels to draw into (the viewport, or a plain buffer in tests). */
export interface Surface {
  width: number;
  height: number;
  pixels: Uint32Array;
  /** True for an overlay buffer whose untouched pixels are clear (alpha 0) and stay see-through where only light is added. */
  clear?: boolean;
  /** When present, warped pictures are queued here for the GPU instead of painted (drawn under this buffer's own paint). */
  warped?: WarpJob[];
}

const clamp255 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** Adds light to one pixel (r, g, b in 0..255 at strength k). The pixel keeps its own alpha: light added to a clear pixel of an overlay buffer stays light (alpha 0), it never turns into a dark cover. */
export function addPixel(s: Surface, x: number, y: number, r: number, g: number, b: number, k: number): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= s.width || yi >= s.height) return;
  const i = yi * s.width + xi;
  const c = s.pixels[i] ?? 0;
  const R = clamp255((c & 255) + r * k);
  const G = clamp255(((c >>> 8) & 255) + g * k);
  const B = clamp255(((c >>> 16) & 255) + b * k);
  s.pixels[i] = ((c & 0xff000000) | (B << 16) | (G << 8) | R) >>> 0;
}

/** Mixes a colour over one pixel (an opaque-ish speck: blood, dust). Over a clear overlay pixel it becomes a speck of that colour with alpha k. */
export function blendPixel(s: Surface, x: number, y: number, r: number, g: number, b: number, k: number): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= s.width || yi >= s.height) return;
  const i = yi * s.width + xi;
  const c = s.pixels[i] ?? 0;
  if (c >>> 24 === 0 && s.clear) {
    s.pixels[i] = ((clamp255(k * 255) << 24) | (clamp255(b) << 16) | (clamp255(g) << 8) | clamp255(r)) >>> 0;
    return;
  }
  const R = clamp255((c & 255) * (1 - k) + r * k);
  const G = clamp255(((c >>> 8) & 255) * (1 - k) + g * k);
  const B = clamp255(((c >>> 16) & 255) * (1 - k) + b * k);
  s.pixels[i] = (0xff000000 | (B << 16) | (G << 8) | R) >>> 0;
}

/** A soft round glow (additive). `hard` 0 = smooth falloff, 1 = a flat disc. */
export function glowDisc(s: Surface, cx: number, cy: number, radius: number, r: number, g: number, b: number, k: number, hard = 0): void {
  const R = Math.ceil(radius);
  if (!(R > 0)) return;
  const xc = Math.round(cx);
  const yc = Math.round(cy);
  const W = s.width;
  const px = s.pixels;
  const inv2 = 1 / (radius * radius);
  for (let j = Math.max(-R, -yc); j <= R && yc + j < s.height; j++) {
    const row = (yc + j) * W;
    for (let i = Math.max(-R, -xc); i <= R && xc + i < W; i++) {
      const d2 = (i * i + j * j) * inv2;
      if (d2 > 1) continue;
      const d = Math.sqrt(d2);
      const f = hard > 0 ? (d < hard ? 1 : 1 - (d - hard) / (1 - hard)) : (1 - d) * (1 - d);
      const kk = k * f;
      const o = row + xc + i;
      const c = px[o] as number;
      const RR = (c & 255) + r * kk;
      const GG = ((c >>> 8) & 255) + g * kk;
      const BB = ((c >>> 16) & 255) + b * kk;
      px[o] = ((c & 0xff000000) | ((BB > 255 ? 255 : BB < 0 ? 0 : BB | 0) << 16) | ((GG > 255 ? 255 : GG < 0 ? 0 : GG | 0) << 8) | (RR > 255 ? 255 : RR < 0 ? 0 : RR | 0)) >>> 0;
    }
  }
}

/** A thin bright line (additive), fading from `k0` at the start to `k1` at the end. */
export function glowLine(s: Surface, x0: number, y0: number, x1: number, y1: number, r: number, g: number, b: number, k0: number, k1: number): void {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    addPixel(s, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, g, b, k0 + (k1 - k0) * t);
  }
}

function triangle(s: Surface, x0: number, y0: number, k0: number, x1: number, y1: number, k1: number, x2: number, y2: number, k2: number, r: number, g: number, b: number, cover: boolean): void {
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 0.01) return;
  const W = s.width;
  const px = s.pixels;
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(s.height - 1, Math.ceil(Math.max(y0, y1, y2)));
  const inv = 1 / area;
  // Each corner's weight is a straight function of x along a row (w = a x + c): the row's span is where all three are >= 0,
  // so long thin slivers (a swing's trail) cost their own pixels, not their whole bounding box.
  const a0 = -(y2 - y1) * inv;
  const a1 = -(y0 - y2) * inv;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    const c0 = ((x1 * (y2 - py) - x2 * (y1 - py)) * inv) ;
    const c1 = ((x2 * (y0 - py) - x0 * (y2 - py)) * inv);
    let lo = 0;
    let hi = W - 1;
    let ok = true;
    const clip = (a: number, c: number): void => {
      // a * (x + 0.5) + c >= 0
      if (Math.abs(a) < 1e-12) {
        if (c < 0) ok = false;
        return;
      }
      const t = -c / a - 0.5;
      if (a > 0) lo = Math.max(lo, Math.ceil(t));
      else hi = Math.min(hi, Math.floor(t));
    };
    clip(a0, c0);
    clip(a1, c1);
    clip(-a0 - a1, 1 - c0 - c1);
    if (!ok || lo > hi) continue;
    const row = y * W;
    for (let x = lo; x <= hi; x++) {
      const fx = x + 0.5;
      const w0 = a0 * fx + c0;
      const w1 = a1 * fx + c1;
      const k = w0 * k0 + w1 * k1 + (1 - w0 - w1) * k2;
      if (k <= 0) continue;
      const i = row + x;
      const c = px[i] as number;
      if (cover) {
        const m = k > 1 ? 1 : k;
        if (c >>> 24 === 0 && s.clear) px[i] = (((m * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
        else px[i] = (0xff000000 | (((((c >>> 16) & 255) * (1 - m) + b * m) | 0) << 16) | (((((c >>> 8) & 255) * (1 - m) + g * m) | 0) << 8) | (((c & 255) * (1 - m) + r * m) | 0)) >>> 0;
        continue;
      }
      const R = (c & 255) + r * k;
      const G = ((c >>> 8) & 255) + g * k;
      const B = ((c >>> 16) & 255) + b * k;
      px[i] = ((c & 0xff000000) | ((B > 255 ? 255 : B | 0) << 16) | ((G > 255 ? 255 : G | 0) << 8) | (R > 255 ? 255 : R | 0)) >>> 0;
    }
  }
}

/** Fills a triangle with additive light whose strength at each corner is given (smoothly shared between them). */
export function glowTriangle(s: Surface, x0: number, y0: number, k0: number, x1: number, y1: number, k1: number, x2: number, y2: number, k2: number, r: number, g: number, b: number): void {
  triangle(s, x0, y0, k0, x1, y1, k1, x2, y2, k2, r, g, b, false);
}

/** The same triangle mixed over what is behind instead of lit onto it (a smear of blood or mud), `k` its cover at each corner; r, g, b whole 0..255. */
export function smearTriangle(s: Surface, x0: number, y0: number, k0: number, x1: number, y1: number, k1: number, x2: number, y2: number, k2: number, r: number, g: number, b: number): void {
  triangle(s, x0, y0, k0, x1, y1, k1, x2, y2, k2, r | 0, g | 0, b | 0, true);
}
