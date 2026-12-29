// Last touches on a painted body picture: dark outlines, and flat item pictures (held items) stamped facing the viewer
import { pack } from '../color';
import { shadeCode } from '../spriteInk';
import type { Solid } from './artGrow';

/** A flat picture to stamp: `n`×`n` pixels covering `size` metres, gripped at `grip` (pixels), pointing along `axis` (unit; y down). */
export interface CardPic {
  px: Uint32Array;
  n: number;
  size: number;
  grip: readonly [number, number];
  axis: readonly [number, number];
}
/** How far (m) a held card is drawn nearer than its grip: covers the hand and forearm, never the torso. */
const HAND_DEPTH = 0.15;

/** Finds the picture for a card part's item id, painted for a body `ppm` pixels per metre. */
export type CardSource = (id: string, ppm: number) => CardPic | undefined;

/** The picture being painted, as `paintSolids` lays it out (view axes R, F in the thing's space). */
export interface Canvas {
  px: Uint32Array;
  depth: Float32Array;
  code?: Uint32Array;
  /** Body region code per pixel (Sprite.wear), and the code of a part. */
  wear?: Uint8Array;
  wearCode?: (s: Solid) => number;
  w: number;
  h: number;
  /** Rows of the picture below the foot (looked down on). */
  base: number;
  ppm: number;
  R: readonly [number, number, number];
  F: readonly [number, number, number];
}

/**
 * Each card solid becomes its item's own bag picture, never turned in depth: gripped where the solid
 * sits and rotated in the picture plane to point where the solid's up axis points on screen, so it
 * swings with its joint. Hidden only where the body is nearer than the grip.
 */
export function stampCards(cards: readonly Solid[], source: CardSource, c: Canvas): void {
  const { w, h, base, ppm, R, F } = c;
  for (const s of cards) {
    const pic = s.card ? source(s.card, ppm) : undefined;
    if (!pic) continue;
    const gx = (s.c[0] * R[0] + s.c[1] * R[1] + s.c[2] * R[2]) * ppm + w / 2;
    const gy = h - base - s.c[1] * ppm;
    // Grip depth pulled a hand's thickness toward the viewer, so the item shows over its own fist and forearm.
    const d = s.c[0] * F[0] + s.c[1] * F[1] + s.c[2] * F[2] + 20 - HAND_DEPTH;
    // Where its up axis points on the picture (y down); straight at the viewer reads as up.
    let ax = (s.a[1] ?? 0) * R[0] + (s.a[4] ?? 0) * R[1] + (s.a[7] ?? 0) * R[2];
    let ay = -(s.a[4] ?? 0);
    const al = Math.hypot(ax, ay);
    // The item leans toward or away from the viewer as its axis does: depth runs along it from the grip, so a
    // blade pointing at you stays over the arm and one pointing away goes behind it (never one flat depth).
    const aF = (s.a[1] ?? 0) * F[0] + (s.a[4] ?? 0) * F[1] + (s.a[7] ?? 0) * F[2];
    const slope = Math.max(-3, Math.min(3, aF / Math.max(al, 0.3))) / ppm;
    // Shortened along its axis as it points toward or away from the viewer (a blade aimed at you reads short).
    const short = 1 / (0.5 + 0.5 * Math.min(1, al)) - 1;
    if (al < 1e-3) [ax, ay] = [0, -1];
    else [ax, ay] = [ax / al, ay / al];
    // The edge (picture's left of its axis) is the card's forward side: seen from the other face, the picture flips over its axis.
    const flip = (((s.a[0] ?? 0) * R[0] + (s.a[3] ?? 0) * R[1] + (s.a[6] ?? 0) * R[2]) * ay + (s.a[3] ?? 0) * ax) < 0;
    // Rotation taking the picture's own axis onto it, run backwards per target pixel.
    const cos = ax * pic.axis[0] + ay * pic.axis[1];
    const sin = pic.axis[0] * ay - pic.axis[1] * ax;
    const k = pic.n / (pic.size * ppm);
    const reach = Math.ceil((pic.size * ppm) * 1.5);
    const i0 = Math.max(0, Math.floor(gx - reach));
    const i1 = Math.min(w - 1, Math.ceil(gx + reach));
    const j0 = Math.max(0, Math.floor(gy - reach));
    const j1 = Math.min(h - 1, Math.ceil(gy + reach));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        let qx = (i + 0.5 - gx) * k;
        let qy = (j + 0.5 - gy) * k;
        const st = (qx * ax + qy * ay) * short;
        qx += st * ax;
        qy += st * ay;
        if (flip) {
          const t = 2 * (qx * ax + qy * ay);
          qx = t * ax - qx;
          qy = t * ay - qy;
        }
        const u = Math.floor(pic.grip[0] + qx * cos + qy * sin);
        const v = Math.floor(pic.grip[1] - qx * sin + qy * cos);
        if (u < 0 || v < 0 || u >= pic.n || v >= pic.n) continue;
        const col = pic.px[v * pic.n + u] ?? 0;
        if (!col) continue;
        const o = j * w + i;
        const dp = d + ((i + 0.5 - gx) * ax + (j + 0.5 - gy) * ay) * slope;
        if (c.px[o] && (c.depth[o] ?? Infinity) < dp) continue;
        c.px[o] = col;
        c.depth[o] = dp;
        if (c.code) c.code[o] = 0;
        if (c.wear && c.wearCode) c.wear[o] = c.wearCode(s);
      }
    }
  }
}

/** Drops specks of a few pixels that hang loose of a living body: the tip of a tail or beak too thin for the picture to join up. */
export function unspeck(px: Uint32Array, w: number, h: number): void {
  const piece = new Int32Array(w * h);
  const pieces: number[][] = [];
  for (let s = 0; s < w * h; s++) {
    if (px[s] === 0 || piece[s]) continue;
    const found = [s];
    piece[s] = pieces.length + 1;
    for (let at = 0; at < found.length; at++) {
      const o = found[at] ?? 0;
      const i = o % w;
      for (let dj = -w; dj <= w; dj += w) for (let di = -1; di <= 1; di++) {
        const q = o + dj + di;
        if (i + di < 0 || i + di >= w || q < 0 || q >= w * h || px[q] === 0 || piece[q]) continue;
        piece[q] = pieces.length + 1;
        found.push(q);
      }
    }
    pieces.push(found);
  }
  const most = Math.max(0, ...pieces.map((p) => p.length));
  for (const p of pieces) if (p.length < most && p.length <= Math.max(4, most * 0.035)) for (const o of p) px[o] = 0;
}

/** How much a thin part's side toward the light brightens (the darker it is, the more; a body's limbs less, or hands and pale hose turn to specks), and what is left of its far side. */
const THIN = { lit: 0.6, limb: 0.3, far: 0.68 } as const;

/** Darkens the silhouette edge and places where a near part overlaps a far one, for readability (only on parts with a middle). */
export function outline(px: Uint32Array, depth: Float32Array, w: number, h: number, code?: Uint32Array, living = false): void {
  const dark = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = j * w + i;
      if (px[o] === 0) continue;
      const d = depth[o] ?? 0;
      let edge = 0;
      const look = (ii: number, jj: number): void => {
        if (ii < 0 || jj < 0 || ii >= w || jj >= h) {
          if (jj < h) edge = Math.max(edge, 1);
          return;
        }
        const q = jj * w + ii;
        if (px[q] === 0) edge = Math.max(edge, 1);
        else if ((depth[q] ?? 0) < d - 0.12) edge = Math.max(edge, 2);
      };
      look(i - 1, j);
      look(i + 1, j);
      look(i, j - 1);
      look(i, j + 1);
      dark[o] = edge;
    }
  }
  const lit = new Uint8Array(w * h);
  const tone = (o: number, k: number): void => {
    const c = px[o] ?? 0;
    px[o] = pack(Math.min(255, (c & 255) * k), Math.min(255, ((c >>> 8) & 255) * k), Math.min(255, ((c >>> 16) & 255) * k));
    if (code?.[o]) code[o] = shadeCode(code[o] ?? 0, k);
  };
  // A part too thin to keep a lit middle (1-2 px: legs, poles, wicks) takes no rim, or it turns black.
  const inner = (q: number): boolean => px[q] !== 0 && dark[q] === 0;
  // The outer corner of a body's thick part (a shoulder) has its middle at a slant: rimmed like the rest, not lit as a thin part's side.
  const corner = (o: number, i: number): boolean => [-w, w].some((dj) => o + dj >= 0 && o + dj < w * h && ((i > 0 && inner(o + dj - 1)) || (i < w - 1 && inner(o + dj + 1))));
  for (let o = 0; o < w * h; o++) {
    const e = dark[o] ?? 0;
    if (!e) continue;
    const i = o % w;
    if (!((i > 0 && inner(o - 1)) || (i < w - 1 && inner(o + 1)) || (o >= w && inner(o - w)) || (o + w < w * h && inner(o + w)) || (living && corner(o, i)))) {
      // Instead the side toward the light catches it and the far one falls dark, so it stands out from ground of its own colour.
      if (e === 1) {
        const [left, right, up, down] = [i > 0 && px[o - 1] !== 0, i < w - 1 && px[o + 1] !== 0, o >= w && px[o - w] !== 0, o + w < w * h && px[o + w] !== 0];
        // A flat thing lying edge-on is all one lit strip: half as much, or it glares.
        lit[o] = left && right && !up && !down ? 3 : !left || !up ? 1 : 2;
      }
      continue;
    }
    tone(o, e === 1 ? 0.62 : 0.75);
  }
  for (let o = 0; o < w * h; o++) {
    if (!lit[o]) continue;
    const bright = Math.max((px[o] ?? 0) & 255, ((px[o] ?? 0) >>> 8) & 255) / 255;
    tone(o, lit[o] === 2 ? THIN.far : 1 + (living ? THIN.limb : THIN.lit) * (lit[o] === 3 ? 0.5 : 1) * (1 - bright));
  }
}
