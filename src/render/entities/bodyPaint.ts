// Paints a body's solids into a sprite: per-pixel ray cast, surface shading and its outline.
import type { Surface } from '../../types';
import { SHADE_ONE } from '../palette';
import type { Solid } from './artGrow';
import type { Sprite } from './sprites';
import { apply } from './bodyMath';
import { pack, rhash } from '../color';
import { type CardSource, outline, stampCards } from './paintFinish';
import { intersect, toUnit, type Prepared } from './bodyHit';

// The hit maths lives in bodyHit.ts; kept exported here so existing import paths still find it.
export { intersect, toUnit, type Prepared } from './bodyHit';


export function surfaceK(surface: Surface, lit: number, ux: number, uy: number, uz: number, spec: number): number {
  const h = rhash(Math.floor(ux), Math.floor(uy) * 7 + Math.floor(uz) * 13, 5);
  switch (surface) {
    case 'glow':
      return 1.15;
    case 'fur':
      return lit * (0.84 + h * 0.3);
    case 'cloth':
      return lit * (((Math.floor(ux) + Math.floor(uy) + Math.floor(uz)) & 1) === 0 ? 0.95 : 1.03);
    case 'scales': {
      const fx = ux * 0.8 - Math.floor(ux * 0.8);
      const fy = uy * 0.8 - Math.floor(uy * 0.8);
      return lit * (fx < 0.25 || fy < 0.25 ? 0.82 : 1.02 + h * 0.08);
    }
    case 'shell':
      return lit * ((Math.floor(uy * 0.7) & 1) === 0 ? 0.92 : 1.05) + spec * 0.25;
    case 'metal':
      return lit * 0.85 + spec * 0.9;
    case 'skin':
      return lit * (0.96 + h * 0.06) + spec * 0.08;
    case 'leaves':
      return lit * (0.78 + h * 0.4);
    case 'bark': {
      // Streaks running along the piece, broken now and then.
      const sx = Math.floor(ux * 0.7 + uz * 0.7);
      const streak = rhash(sx, Math.floor(uy * 0.18), 9);
      return lit * (streak < 0.3 ? 0.78 : 0.95 + h * 0.08);
    }
    case 'stone': {
      const blot = rhash(Math.floor(ux * 0.4), Math.floor(uy * 0.4) * 5 + Math.floor(uz * 0.4) * 11, 6);
      return lit * (0.86 + blot * 0.16 + h * 0.06) + spec * 0.05;
    }
    case 'thatch':
      return lit * ((Math.floor(uy * 0.5) & 1) === 0 ? 0.9 : 1.04) * (0.94 + h * 0.1);
    case 'wood': {
      const ring = Math.sin(ux * 0.9 + uz * 0.9 + rhash(Math.floor(uy * 0.2), 0, 3) * 3);
      return lit * (0.92 + ring * 0.06 + h * 0.04);
    }
    default:
      return lit * (0.97 + h * 0.04) + spec * 0.15;
  }
}

/**
 * Ray-casts solids into a sprite seen from view angle `psi` (radians around the body; 0 = side-on
 * with its head to the viewer's right). `hand` is +1 or -1 to match the world's screen handedness.
 */
export function paintSolids(solids: readonly Solid[], ppm: number, psi: number, hand: number, radius: number, top: number, cards?: CardSource): Sprite {
  // Always even, so the foot sits on the same pixel grid however far a held item reaches (the body never shifts).
  const w = 2 * (Math.ceil(radius * ppm) + 1);
  const h = Math.max(2, Math.ceil(top * ppm) + 1);
  // View axes in the creature's [forward, up, side] space.
  const R: [number, number, number] = [Math.cos(psi), 0, Math.sin(psi)];
  const F: [number, number, number] = [-Math.sin(psi) * hand, 0, Math.cos(psi) * hand];
  // Light from above, a little left of and in front of the viewer.
  const lx = -0.45;
  const ly = 0.75;
  const lz = -0.5;
  const L: [number, number, number] = [R[0] * lx + F[0] * lz, ly, R[2] * lx + F[2] * lz];
  const ll = Math.hypot(L[0], L[1], L[2]);
  L[0] /= ll;
  L[1] /= ll;
  L[2] /= ll;
  const flat = solids.filter((s) => s.card);
  if (flat.length) solids = solids.filter((s) => !s.card);
  const prep: Prepared[] = solids.map((s) => {
    const back = 20;
    // Middle of the solid and a sphere around it (a cone's middle is halfway up its length).
    const half = s.shape === 'cone' ? s.size[1] * 0.5 : 0;
    const mx = s.c[0] + (s.a[1] ?? 0) * half;
    const my = s.c[1] + (s.a[4] ?? 0) * half;
    const mz = s.c[2] + (s.a[7] ?? 0) * half;
    const br = s.shape === 'cone' ? Math.hypot(Math.max(s.size[0], s.size[2]), half) : Math.hypot(s.size[0], s.size[1], s.size[2]);
    return {
      s,
      bx: mx * R[0] + my * R[1] + mz * R[2],
      by: my,
      br2: (br + 1 / ppm) * (br + 1 / ppm),
      o0: toUnit(s, -F[0] * back - s.c[0], -F[1] * back - s.c[1], -F[2] * back - s.c[2]),
      ox: toUnit(s, R[0], R[1], R[2]),
      oy: toUnit(s, 0, 1, 0),
      d: toUnit(s, F[0], F[1], F[2]),
    };
  });
  const px = new Uint32Array(w * h);
  const depth = new Float32Array(w * h).fill(Infinity);
  const coloured = solids.some((s) => s.region > 0);
  const regions = coloured ? new Uint8Array(w * h) : undefined;
  const shade = coloured ? new Uint8Array(w * h) : undefined;
  const n = [0, 0, 0];
  const o: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < h; j++) {
    const sy = (h - j - 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const sx = (i + 0.5 - w / 2) / ppm;
      let best = Infinity;
      let col = 0;
      let reg = 0;
      let kk = 1;
      for (let pi = 0; pi < prep.length; pi++) {
        const p = prep[pi] as Prepared;
        const ex = sx - p.bx;
        const ey = sy - p.by;
        if (ex * ex + ey * ey > p.br2) continue;
        o[0] = p.o0[0] + p.ox[0] * sx + p.oy[0] * sy;
        o[1] = p.o0[1] + p.ox[1] * sx + p.oy[1] * sy;
        o[2] = p.o0[2] + p.ox[2] * sx + p.oy[2] * sy;
        const t = intersect(p.s.shape, o, p.d, n);
        if (t < 0 || t >= best) continue;
        const s = p.s;
        // Normal back to creature space (inverse-transpose of rotation × scale).
        const nx = (n[0] ?? 0) / s.size[0];
        const ny = (n[1] ?? 0) / s.size[1];
        const nz = (n[2] ?? 0) / s.size[2];
        const wn = apply(s.a, nx, ny, nz);
        const nl = Math.hypot(wn[0], wn[1], wn[2]) || 1;
        const dot = (wn[0] * L[0] + wn[1] * L[1] + wn[2] * L[2]) / nl;
        const lit = 0.5 + 0.62 * Math.max(0, dot);
        // Highlight: light reflected toward the viewer.
        const towardViewer = -(wn[0] * F[0] + wn[1] * F[1] + wn[2] * F[2]) / nl;
        // Foliage: the edges that turn away from the viewer are full of gaps you see through.
        if (s.surface === 'leaves') {
          const edge = 1 - Math.abs(towardViewer);
          if (rhash(i, j, 31 + pi) < 0.06 + edge * edge * 0.85) continue;
        }
        best = t;
        const spec = Math.pow(Math.max(0, dot * towardViewer), 6);
        // Texture follows the part (in pixels of its own surface), so it does not swim as it moves.
        const ux3 = (o[0] + p.d[0] * t) * s.size[0] * ppm;
        const uy3 = (o[1] + p.d[1] * t) * s.size[1] * ppm;
        const uz3 = (o[2] + p.d[2] * t) * s.size[2] * ppm;
        const k = surfaceK(s.surface, lit, ux3, uy3, uz3, spec);
        kk = k * s.tone;
        // A wound's smear: blotches that run downward, ragged at the edges, in fixed colour (no recolouring).
        const st = s.stain && rhash(Math.floor(ux3 * 0.3), Math.floor(uy3 * 0.12) * 7 + Math.floor(uz3 * 0.3) * 13, 17) * 0.8 + rhash(Math.floor(ux3), Math.floor(uy3) * 7 + Math.floor(uz3) * 13, 23) * 0.2 < s.stain.share ? s.stain.color : -1;
        reg = st >= 0 ? 0 : s.region;
        const c = st >= 0 ? st : s.color;
        col = pack((c & 255) * kk, ((c >>> 8) & 255) * kk, ((c >>> 16) & 255) * kk);
      }
      if (best < Infinity) {
        px[j * w + i] = col;
        depth[j * w + i] = best;
        if (regions && shade && reg > 0) {
          regions[j * w + i] = reg;
          shade[j * w + i] = Math.min(255, Math.round(kk * SHADE_ONE));
        }
      }
    }
  }
  outline(px, depth, w, h, shade);
  if (flat.length && cards) stampCards(flat, cards, { px, depth, regions, w, h, ppm, R, F });
  return regions && shade ? { w, h, px, worldW: w / ppm, worldH: h / ppm, regions, shade } : { w, h, px, worldW: w / ppm, worldH: h / ppm };
}
