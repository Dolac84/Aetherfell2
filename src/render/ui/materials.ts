// Paints interface materials (iron, brass, leather, parchment, cloth, wood, stone) from their traits into tiles and rims.
import type { UiMaterialDef } from '../../types';
import { pack, rhash } from '../color';

const RUST: readonly [number, number, number] = [118, 56, 24];
/** Face tiles are this many texels square and shown at 2 screen px per texel (chunky, like the world). */
export const TILE = 64;

/** Wrap noise and hashes to the tile (seamless repeat) or not (a whole painted piece never repeats). */
let WRAP = true;
const m64 = (v: number): number => (WRAP ? v & (TILE - 1) : v);

/** Value noise that wraps every `TILE / scale` cells when WRAP, so a tile repeats without a seam. */
function tn(px: number, py: number, scale: number, s: number): number {
  const p = WRAP ? Math.max(1, Math.round(TILE / scale)) : 1 << 20;
  const x = px / scale;
  const y = py / scale;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const w = (v: number): number => ((v % p) + p) % p;
  const a = rhash(w(ix), w(iy), s);
  const b = rhash(w(ix + 1), w(iy), s);
  const c = rhash(w(ix), w(iy + 1), s);
  const d = rhash(w(ix + 1), w(iy + 1), s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Light of the grain alone at a texel, around 1. */
function grain(m: UiMaterialDef, x: number, y: number): number {
  const broad = WRAP ? 0 : (tn(x, y, 48, 40) - 0.5) * m.rough * 0.7;
  return grainAt(m, x, y) + broad;
}

function grainAt(m: UiMaterialDef, x: number, y: number): number {
  const r = m.rough;
  const h = (rhash(m64(x), m64(y), 7) - 0.5) * r * 0.35;
  switch (m.grain) {
    case 'brushed':
      return 1 + (tn(x, y, 32, 1) - 0.5) * r + (tn(x * 4, y, 16, 2) - 0.5) * r * 0.5 + h * 0.6;
    case 'hide': {
      const wr = Math.abs(tn(x, y, 8, 3) - 0.5) < 0.04 ? -0.18 : 0;
      const pore = rhash(m64(x), m64(y), 4) > 0.94 ? -0.2 : 0;
      return 1 + (tn(x, y, 16, 5) - 0.5) * r + wr + pore + h;
    }
    case 'weave': {
      const over = (x + y) & 1 ? 0.12 : -0.08;
      const row = (rhash(0, m64(y), 6) - 0.5) * 0.25 + (rhash(m64(x), 0, 6) - 0.5) * 0.25;
      return 1 + over + row * r + (tn(x, y, 16, 8) - 0.5) * r * 0.6;
    }
    case 'planks': {
      const row = Math.floor(y / 16);
      const seam = y % 16 === 0 ? -0.45 : y % 16 === 1 ? 0.15 : 0;
      const ring = Math.sin(y * 1.1 + tn(x, y + row * 16, 16, 9) * 9 + row * 3) * 0.12;
      const knot = tn(x, y, 32, 10 + row) > 0.82 ? -0.15 : 0;
      return 1 + ring * r * 2 + seam + knot + (rhash(row, 0, 11) - 0.5) * 0.2 + h;
    }
    case 'blocks': {
      const row = Math.floor(y / 16);
      const bx = m64(x + (row & 1) * 16);
      const mortar = y % 16 === 0 || bx % 32 === 0 ? -0.3 : y % 16 === 1 || bx % 32 === 1 ? 0.08 : 0;
      const block = rhash(Math.floor(bx / 32), row & 3, 12) - 0.5;
      return 1 + mortar + block * 0.25 + (tn(x, y, 8, 13) - 0.5) * r + h;
    }
    case 'fibre':
    default: {
      const fib = Math.abs(tn(x * 2, y, 16, 14) - 0.5) < 0.015 ? -0.05 : 0;
      return 1 + (tn(x, y, 32, 15) - 0.5) * r * 0.8 + (tn(x, y, 8, 16) - 0.5) * r * 0.4 + fib + h * 0.5;
    }
  }
}

/** One texel of the material: rgb and alpha. `calm` (0..1) tones the grain down where text sits. */
export function texel(m: UiMaterialDef, x: number, y: number, out: number[], calm = 0): void {
  let k = 1 + (grain(m, x, y) - 1) * (1 - calm);
  let [r, g, b] = m.base;
  const wear = m.wear ?? 0;
  if (wear > 0) {
    k -= Math.max(0, tn(x, y, 16, 20) - 1 + wear * 0.6) * 0.8;
    if (rhash(m64(x), m64(y * 3), 21) > 1 - wear * 0.02) k += 0.35;
  }
  const rust = m.rust ?? 0;
  if (rust > 0) {
    const bloom = tn(x, y, 8, 22) * 0.6 + tn(x, y, 4, 23) * 0.4;
    const t = Math.min(1, Math.max(0, (bloom - (1 - rust * 0.55)) * 5));
    r += (RUST[0] - r) * t;
    g += (RUST[1] - g) * t;
    b += (RUST[2] - b) * t;
    if (t > 0.3 && rhash(m64(x), m64(y), 24) > 0.8) k -= 0.3;
  }
  const fox = m.grain === 'fibre' ? Math.max(0, tn(x, y, 16, 25) - 0.85) * 3 : 0;
  if (fox > 0) {
    // Foxing: soft brown age stains.
    r -= 30 * fox;
    g -= 42 * fox;
    b -= 50 * fox;
  }
  let a = 255;
  const tears = m.tears ?? 0;
  if (tears > 0 && tn(x, y, 4, 26) > 1 - tears * 0.08) {
    // A small rip: dark hole, singed edge.
    k *= 0.25;
    a = 200;
  }
  out[0] = r * k;
  out[1] = g * k;
  out[2] = b * k;
  out[3] = a;
}

export function canvasUrl(w: number, h: number, paint: (px: Uint32Array) => void): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return '';
  const img = g.createImageData(w, h);
  paint(new Uint32Array(img.data.buffer));
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

export function put(px: Uint32Array, i: number, t: readonly number[]): void {
  px[i] = ((pack(t[0] ?? 0, t[1] ?? 0, t[2] ?? 0) & 0xffffff) | ((t[3] ?? 255) << 24)) >>> 0;
}

/** A seamless tile of the material's surface, TILE texels square. */
export function faceUrl(m: UiMaterialDef): string {
  WRAP = true;
  const t = [0, 0, 0, 255];
  return canvasUrl(TILE, TILE, (px) => {
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      texel(m, x, y, t);
      put(px, y * TILE + x, t);
    }
  });
}

/**
 * A rim for CSS border-image: a band `b` texels thick around a square 4b across, so the slice is b on every side
 * and the middle repeats. Bevelled, darkened at both edges, with rivets, a stitched seam or a frayed edge from its traits.
 */
export function rimUrl(m: UiMaterialDef, b: number): string {
  WRAP = true;
  const n = b * 4;
  const t = [0, 0, 0, 255];
  const sheen = m.sheen ?? 0.3;
  // Rivet centres: the corners and the middle of each side.
  const c0 = (b - 1) / 2;
  const mids = [c0, n / 2 - 0.5, n - 1 - c0];
  return canvasUrl(n, n, (px) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const d = Math.min(x, y, n - 1 - x, n - 1 - y);
      const i = y * n + x;
      if (d >= b) {
        px[i] = 0;
        continue;
      }
      texel(m, x * 3 + 5, y * 3 + 11, t);
      let k = 1;
      // Bevel: light from the top left on the outer half, shade on the inner half.
      const topLeft = x <= y ? (x < n - 1 - y ? 1 : -1) : y < n - 1 - x ? 1 : -1;
      if (d < b / 2) k += topLeft * sheen * 0.25;
      else k -= sheen * 0.15;
      if (d === 0 || d === b - 1) k *= 0.45;
      if (m.stitch && b >= 4 && d === Math.floor(b * 0.6) && (x + y) % 3 !== 0) k = 1.55;
      if (m.tears && d === 0 && rhash(x, y, 30) < m.tears * 0.5) t[3] = 0;
      if (m.rivets && b >= 3) {
        for (const ry of mids) for (const rx of mids) {
          if (rx !== c0 && rx !== n - 1 - c0 && ry !== c0 && ry !== n - 1 - c0) continue;
          const dx = x - rx;
          const dy = y - ry;
          const rr = dx * dx + dy * dy;
          const rad = b * 0.3;
          if (rr <= rad * rad + 0.5) k = 1.25 - (dx + dy) * 0.25;
          else if (rr <= (rad + 1) * (rad + 1)) k *= 0.55;
        }
      }
      put(px, i, [t[0]! * k, t[1]! * k, t[2]! * k, t[3]!]);
    }
  });
}

/** Paint whole pieces (not tiles) from here on: no repeat anywhere. */
export function paintWhole(on: boolean): void {
  WRAP = !on;
}
