// Paints shaped pieces (panels, pages, plates, bands…) whole at their size: cut or bracketed corners, scrolls, torn edges, no repeats.
import type { UiLookDef, UiMaterialDef, UiPieceDef, UiPieceId } from '../../types';
import { rhash, vnoise } from '../color';
import { canvasUrl, paintWhole, put, texel } from './materials';
import { FORMS } from './skinForms';

const RIVET_GAP = 14;

/** The outline as a distance inside it, in texels (2 screen px each); below 0 is outside. */
function outline(p: UiPieceDef, W: number, H: number): (x: number, y: number) => number {
  const sh = p.shape;
  const c = (sh?.corner ?? 0) / 2;
  const e = (sh?.endSize ?? 0) / 2;
  const R = Math.min(e, H / 6);
  return (x, y) => {
    const fx = x + 0.5;
    const fy = y + 0.5;
    let d = Math.min(fx, fy, W - fx, H - fy);
    if (sh?.ends === 'points') {
      const k = Math.abs(fy - H / 2) / (H / 2);
      d = Math.min(d, (fx - e * k) * 0.8, (W - fx - e * k) * 0.8);
    } else if (sh?.ends === 'arch') {
      const u = (fx - W / 2) / (W / 2);
      d = Math.min(d, fy - e * (1 - Math.sqrt(Math.max(0, 1 - u * u))));
    } else if (sh?.ends === 'scroll' && fy > 2 * R && fy < H - 2 * R) {
      d = Math.min(d, fx - R * 0.6, W - fx - R * 0.6);
    }
    const cx = Math.min(fx, W - fx);
    const cy = Math.min(fy, H - fy);
    if (sh?.corners === 'cut') d = Math.min(d, (cx + cy - c) / 1.414);
    else if (sh?.corners === 'round' && cx < c && cy < c) d = Math.min(d, c - Math.hypot(c - cx, c - cy));
    return d;
  };
}

/** Paints one piece `w`×`h` screen px. */
export function skinUrl(look: UiLookDef, id: UiPieceId, p: UiPieceDef, w: number, h: number): string {
  const W = Math.max(4, Math.ceil(w / 2));
  const H = Math.max(4, Math.ceil(h / 2));
  const face = look.materials[p.face];
  if (!face) return '';
  const rim = p.rim ? look.materials[p.rim] : undefined;
  const brk = p.shape?.brackets ? look.materials[p.shape.brackets] : undefined;
  const b = rim ? Math.max(2, Math.ceil((p.rimWidth ?? 6) / 2)) : 0;
  const sh = p.shape;
  const calm = sh?.calm ?? 0;
  const base = outline(p, W, H);
  const seed = id.length * 31 + (p.face.charCodeAt(0) ?? 0);
  const rough = sh?.edge === 'torn' ? (x: number, y: number) => vnoise(x / 2.2, y / 2.2, seed) * 1.8 + rhash(x, y, seed) * 0.6
    : sh?.edge === 'chipped' ? (x: number, y: number) => Math.max(0, vnoise(x / 3.5, y / 3.5, seed) - 0.55) * 7
    : () => 0;
  const dist = (x: number, y: number): number => base(x, y) - rough(x, y);
  const R = Math.min((sh?.endSize ?? 0) / 2, H / 6);
  const scroll = sh?.ends === 'scroll' && R >= 2;
  const L = Math.round(((sh?.corner ?? 0) / 2) * 1.6);
  const bw = b + 3;
  /** Round knobs at the ends of a bracket's arms. */
  const knob = (cx: number, cy: number): boolean => Math.hypot(cx + 0.5 - L, cy + 0.5 - bw / 2) < bw * 0.75 || Math.hypot(cx + 0.5 - bw / 2, cy + 0.5 - L) < bw * 0.75;
  const inB = (cx: number, cy: number): boolean => cx >= 0 && cy >= 0 && ((cx < L && cy < bw) || (cy < L && cx < bw) || knob(cx, cy));
  const t = [0, 0, 0, 255];
  paintWhole(true);
  const form = sh?.form ? FORMS[sh.form] : undefined;
  if (form) {
    const f = { W, H, face, rim: rim ?? face, calm, depth: Math.round((sh?.endSize ?? 0) / 2) };
    const out = canvasUrl(W, H, (px) => {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (form(f, x, y, t)) put(px, y * W + x, t);
        else px[y * W + x] = 0;
      }
    });
    paintWhole(false);
    return out;
  }
  const url = canvasUrl(W, H, (px) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const d = dist(x, y);
      if (d < 0) {
        px[i] = 0;
        continue;
      }
      // Which way the surface faces the light (top-left lit): along the outline's slope.
      const lit = d - dist(x - 1, y) + (d - dist(x, y - 1)) > 0 ? 1 : -1;
      const cx = Math.min(x, W - 1 - x);
      const cy = Math.min(y, H - 1 - y);
      let k = 1;
      if (brk && inB(cx, cy)) {
        // A riveted iron bracket over the corner.
        texel(brk, x * 2 + 3, y * 2 + 7, t);
        const rimmed = !inB(cx + 1, cy) || !inB(cx - 1, cy) || !inB(cx, cy + 1) || !inB(cx, cy - 1);
        k = (rimmed ? 0.5 : 1) + lit * 0.15;
        for (const [rx, ry] of [[bw / 2, bw / 2], [L - 3, bw / 2], [bw / 2, L - 3]] as const) {
          const rr = Math.hypot(cx + 0.5 - rx, cy + 0.5 - ry);
          if (rr < 1.3) k = 1.3 - (cx - rx + cy - ry) * 0.2;
          else if (rr < 2) k *= 0.55;
        }
      } else if (scroll && (y < 2 * R || y >= H - 2 * R)) {
        // A rolled end: the same sheet wound round, shaded as a cylinder.
        const yc = y < 2 * R ? R : H - R;
        const u = (y + 0.5 - yc) / R;
        texel(face, x, y * 3, t, calm);
        k = Math.abs(u) > 0.92 ? 0.35 : 0.55 + 0.55 * Math.cos(u * 1.4) - (y < 2 * R ? u : -u) * 0.12;
        if ((x + Math.floor(u * 3)) % 9 === 0) k *= 0.9;
      } else if (rim && d < b) {
        texel(rim, x * 2 + 5, y * 2 + 11, t);
        const s = rim.sheen ?? 0.3;
        k = d < b / 2 ? 1 + lit * s * 0.3 : 1 - s * 0.15;
        if (d < 0.8 || d > b - 0.8) k *= 0.45;
        if (rim.rivets && !sh?.ends && (cx > L + 2 || cy > L + 2)) {
          const horiz = cy < cx;
          const along = horiz ? x : y;
          const a0 = Math.round(along / RIVET_GAP) * RIVET_GAP;
          const across = horiz ? cy : cx;
          const rr = Math.hypot(along + 0.5 - a0, across + 0.5 - b / 2);
          if (rr < b * 0.32 + 0.3) k = 1.3 - (along - a0 + across - b / 2) * 0.25;
          else if (rr < b * 0.32 + 1.1) k *= 0.6;
        }
      } else {
        texel(face, x, y, t, calm);
        const inside = d - b;
        if (rim && inside < 3) k = 0.55 + 0.15 * inside;
        else if (!rim) k = p.sunk ? Math.min(1, 0.45 + inside * (lit > 0 ? 0.08 : 0.16)) : Math.min(1, 0.62 + inside * 0.13);
        if (face.stitch && rim && Math.round(inside) === 4 && (x + y) % 4 < 2) k = 1.45;
        if (sh?.edge === 'torn' && d < 1.2) k *= 0.7;
      }
      put(px, i, [t[0]! * k, t[1]! * k, t[2]! * k, 255]);
    }
  });
  paintWhole(false);
  return url;
}

/** Is a material's colour light (dark ink on it) or dark (light lettering)? */
export function lightMaterial(m: UiMaterialDef): boolean {
  return m.base[0] * 0.3 + m.base[1] * 0.59 + m.base[2] * 0.11 > 120;
}
