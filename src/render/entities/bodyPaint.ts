// Paints a body's solids into a sprite: per-pixel ray cast (hits: bodyHit.ts), surface shading and outline
import type { ArtDef } from '../../types';
import { blockers, intersect, lightAt, toUnit, type Prepared } from './bodyHit';
import { INK, inkCode, inked, plainRow } from '../spriteInk';
import type { Solid } from './artGrow';
import { type Grown, grain, growOn, spot } from './grown';
import type { Sprite } from './sprites';
import { apply } from './bodyMath';
import { rhash } from '../color';
import { type CardSource, outline, stampCards, unspeck } from './paintFinish';
import { facingBytes, shapeOf } from './paintShape';

/**
 * The painted key light. The light pass lights every sprite again, so this only gives form: its fill keeps a
 * picture's mean near a building face of the same colour in the same light (was 0.44: creatures read ~30% darker).
 */
const BAKED = { fill: 0.56, shadow: 0.12, key: 0.7 };
/**
 * A picture for the world (`scene`): the light pass lights it from its painted facing, from wherever the sun and lamps
 * really are, and shades it where its own parts stand between it and a light. So only form toward the viewer is painted
 * (`face`), no key light: painted light under the scene's light made the far side twice as dark.
 */
export const SCENE_BAKED = { fill: 0.68, face: 0.2 };

/**
 * How far a still, flat-topped thing is viewed from above at the least (radians), and the slab that earns it.
 * `bands`: the leans a still thing standing in the world is painted at, picked by how steeply the eye looks down on it
 * (`viewBand`); `stick` holds a band until the view is clearly past the middle to the next one.
 */
export const LOW_VIEW = { lean: 0.22, area: 0.4, rise: 0.4, bands: [0, 0.22, 0.45, 0.7], stick: 0.04 } as const;

/** How far down a slab in the picture is seen from at lean band `band`. */
export const lowLean = (band: number): number => Math.max(LOW_VIEW.lean, LOW_VIEW.bands[band] ?? 0);

/** The lean band for an eye looking down on a thing at `elev` radians, keeping band `cur` near the line between two. */
export function viewBand(elev: number, cur: number): number {
  const b = LOW_VIEW.bands;
  let best = 0;
  for (let i = 1; i < b.length; i++) if (Math.abs(elev - (b[i] ?? 0)) < Math.abs(elev - (b[best] ?? 0))) best = i;
  if (cur < 0 || cur === best) return best;
  const edge = ((b[cur] ?? 0) + (b[best] ?? 0)) / 2;
  return Math.abs(elev - edge) > LOW_VIEW.stick ? best : cur;
}

/**
 * How far to look down on a thing when painting it, from its own shape: a still thing built around a wide level slab
 * high off its foot (a table, bed, chest, altar) only reads as that slab if its top face is in the picture, and a
 * level view never sees a face pointing straight up. Creatures and anything upright keep 0.
 */
export function lowViewLean(def: ArtDef, solids: readonly Solid[]): number {
  if (def.gait) return 0;
  let foot = Infinity;
  for (const s of solids) foot = Math.min(foot, s.c[1] - Math.abs(s.a[4] ?? 0) * s.size[1]);
  for (const s of solids) {
    const up = Math.abs(s.a[4] ?? 0);
    if (s.shape !== 'box' || up < 0.9) continue;
    const across = Math.hypot((s.a[0] ?? 0) * s.size[0], (s.a[6] ?? 0) * s.size[2]);
    const along = Math.hypot((s.a[2] ?? 0) * s.size[0], (s.a[8] ?? 0) * s.size[2]);
    if (4 * across * along >= LOW_VIEW.area && s.c[1] + up * s.size[1] - foot >= LOW_VIEW.rise) return LOW_VIEW.lean;
  }
  return 0;
}

/** What the rays found, pixel by pixel, until the relief is laid: the part (1.., below 0 where smeared; 0 none), its height, brightness and patterns. One picture is painted at a time. */
interface Found { owner: Int32Array; rise: Float32Array; k: Float32Array; patch: Float32Array; grime: Float32Array }
let scratch: Found | null = null;
function found(n: number): Found {
  if (!scratch || scratch.owner.length < n) scratch = { owner: new Int32Array(n), rise: new Float32Array(n), k: new Float32Array(n), patch: new Float32Array(n), grime: new Float32Array(n) };
  return scratch;
}

const stainAt = (x: number, y: number, z: number): number =>
  rhash(Math.floor(x * 0.3), Math.floor(y * 0.12) * 7 + Math.floor(z * 0.3) * 13, 17) * 0.8 + rhash(Math.floor(x), Math.floor(y) * 7 + Math.floor(z) * 13, 23) * 0.2;

/** A facing (bytes, as `facingBytes`) leaned by the relief's slope across and up the picture. */
function tilted(fx: number, fy: number, gx: number, gy: number): [number, number] {
  if (gx === 0 && gy === 0) return [fx, fy];
  const x = (fx - 1) / 127 - 1;
  const y = (fy - 1) / 127 - 1;
  const z = Math.sqrt(Math.max(0.04, 1 - x * x - y * y));
  const l = Math.hypot(x - gx, y - gy, z);
  return facingBytes((x - gx) / l, (y - gy) / l);
}

/**
 * Ray-casts solids into a sprite seen from view angle `psi` (radians around the body; 0 = side-on
 * with its head to the viewer's right). `hand` is +1 or -1 to match the world's screen handedness.
 * `lean` dips the view below level (and tilts the picture's up axis back with it, so the projection stays rigid):
 * rows are still heights over the foot, so size, anchor and footprint are unchanged; only which faces show changes.
 */
/** Thinnest a long part is drawn (pixels from its axis): a leg, antler or haft finer than a pixel would only show where it crosses pixel centres, flickering in and out as it moves. A cone tapers, so its base gets twice that. */
const THIN_PX = 0.5;
/** Pixels across that share one list of the solids that can reach them (painting). */
const SPAN = 8;
/** Surfaces this near each other (m) count as flush. */
const FLUSH = 0.003;

/** The solid as painted: long parts thinner than a pixel widened to one (light and shadows keep the true size). */
function drawnSize(s: Solid, ppm: number): Solid {
  const [a, b, c] = s.size;
  const lineal = s.shape === 'cone' || s.shape === 'drum' ? b : Math.max(a, b, c);
  if (lineal * ppm < 1.5) return s;
  const least = (s.shape === 'cone' ? 2 : 1) * THIN_PX / ppm;
  const grow = (v: number, axis: number): number => (s.shape === 'cone' || s.shape === 'drum') && axis === 1 ? v : Math.max(v, least);
  const size: Solid['size'] = [grow(a, 0), grow(b, 1), grow(c, 2)];
  return size[0] === a && size[1] === b && size[2] === c ? s : { ...s, size };
}

export function paintSolids(solids: readonly Solid[], ppm: number, psi: number, hand: number, radius: number, top: number, cards?: CardSource, lean = 0, scene = false, living = false): Sprite {
  const ca = Math.cos(lean);
  const sa = Math.sin(lean);
  // Always even, so the foot sits on the same pixel grid however far a held item reaches (the body never shifts).
  const w = 2 * (Math.ceil(radius * ppm) + 1);
  // Looked down on, the near edge of the footprint drops below the foot and the far top rises: the picture
  // reaches `base` rows under the foot so nothing is cropped (it was: tables and beds lost their front legs).
  const base = Math.ceil(radius * sa * ppm);
  const h = Math.max(2, Math.ceil((top * ca + radius * sa) * ppm) + 1 + base);
  // View axes in the creature's [forward, up, side] space.
  const R: [number, number, number] = [Math.cos(psi), 0, Math.sin(psi)];
  const F: [number, number, number] = [-Math.sin(psi) * hand, 0, Math.cos(psi) * hand];
  // The picture's up axis and the ray direction, both dipped by `lean` (at 0: straight up, and F).
  const U: [number, number, number] = [F[0] * sa, ca, F[2] * sa];
  const D: [number, number, number] = [F[0] * ca, -sa, F[2] * ca];
  // Light from above, a little left of and in front of the viewer.
  const lx = -0.7;
  const ly = 0.75;
  const lz = -0.35;
  const L: [number, number, number] = [R[0] * lx + F[0] * lz, ly, R[2] * lx + F[2] * lz];
  const ll = Math.hypot(L[0], L[1], L[2]);
  L[0] /= ll;
  L[1] /= ll;
  L[2] /= ll;
  const flat = solids.filter((s) => s.card);
  if (flat.length) solids = solids.filter((s) => !s.card);
  const back = 20;
  const bs = scene ? [] : blockers(solids, L);
  // Things darken toward where they meet the ground (light can't reach under and between).
  const aoH = Math.min(0.3, Math.max(0.06, top * 0.18));
  const prep: Prepared[] = solids.map((s0) => {
    const s = drawnSize(s0, ppm);
    // Middle of the solid and a sphere around it (a cone's middle is halfway up its length).
    const half = s.shape === 'cone' ? s.size[1] * 0.5 : 0;
    const mx = s.c[0] + (s.a[1] ?? 0) * half;
    const my = s.c[1] + (s.a[4] ?? 0) * half;
    const mz = s.c[2] + (s.a[7] ?? 0) * half;
    const br = s.shape === 'cone' ? Math.hypot(Math.max(s.size[0], s.size[2]), half) : Math.hypot(s.size[0] * (s.curve?.most ?? 1), s.size[1], s.size[2] * (s.curve?.most ?? 1));
    return {
      s,
      bx: mx * R[0] + my * R[1] + mz * R[2],
      by: mx * U[0] + my * U[1] + mz * U[2],
      br2: (br + 1 / ppm) * (br + 1 / ppm),
      o0: toUnit(s, -D[0] * back - s.c[0], -D[1] * back - s.c[1], -D[2] * back - s.c[2]),
      ox: toUnit(s, R[0], R[1], R[2]),
      oy: toUnit(s, U[0], U[1], U[2]),
      d: toUnit(s, D[0], D[1], D[2]),
    };
  });
  const px = new Uint32Array(w * h);
  const depth = new Float32Array(w * h).fill(Infinity);
  const grown = solids.map((s) => growOn(s, ppm, top));
  const rows4 = solids.map((s) => plainRow(s.color, s.surface, s.rest?.salt));
  const code = solids.some((s) => s.region > 0) ? new Uint32Array(w * h) : undefined;
  const F4 = found(w * h);
  const wearIds: string[] = [];
  const wearCode = (s: Solid): number => {
    if (!s.wear) return 0;
    let i = wearIds.indexOf(s.wear);
    if (i < 0) i = wearIds.push(s.wear) - 1;
    return i + 1;
  };
  const facing = scene ? new Uint8Array(w * h * 2) : null;
  const wear = solids.some((s) => s.wear) || flat.some((s) => s.wear) ? new Uint8Array(w * h) : undefined;
  const n = [0, 0, 0];
  /** The normal at the nearest hit so far (intersect reuses `n`). */
  const nb = [0, 0, 0];
  const o: [number, number, number] = [0, 0, 0];
  // Per row only the solids whose circle reaches it, and only the nearest hit of a pixel is lit (shadow rays are the
  // costly part): a tree's crown of overlapping leaf balls was lit once per ball it passed through, and every pixel
  // tested every ball. Same picture, several times faster.
  // Each row's solids and where across it each one's circle reaches (x0..x1), then per run of SPAN pixels only those reaching it.
  const rowSolids = new Int32Array(prep.length);
  const spanSolids = new Int32Array(prep.length);
  const x0 = new Float64Array(prep.length);
  const x1 = new Float64Array(prep.length);
  for (let j = 0; j < h; j++) {
    const sy = (h - base - j - 0.5) / ppm;
    let rows = 0;
    for (let pi = 0; pi < prep.length; pi++) {
      const p = prep[pi] as Prepared;
      const ey = sy - p.by;
      const reach = p.br2 - ey * ey;
      if (reach < 0) continue;
      const hw = Math.sqrt(reach);
      x0[pi] = p.bx - hw;
      x1[pi] = p.bx + hw;
      rowSolids[rows++] = pi;
    }
    let spans = 0;
    for (let i = 0; i < w; i++) {
      const sx = (i + 0.5 - w / 2) / ppm;
      if (i % SPAN === 0) {
        const lo = sx;
        const hi = sx + (SPAN - 1) / ppm;
        spans = 0;
        for (let r = 0; r < rows; r++) {
          const pi = rowSolids[r] as number;
          if ((x1[pi] as number) >= lo && (x0[pi] as number) <= hi) spanSolids[spans++] = pi;
        }
      }
      let best = Infinity;
      let win = -1;
      for (let r = 0; r < spans; r++) {
        const pi = spanSolids[r] as number;
        if (sx < (x0[pi] as number) || sx > (x1[pi] as number)) continue;
        const p = prep[pi] as Prepared;
        o[0] = p.o0[0] + p.ox[0] * sx + p.oy[0] * sy;
        o[1] = p.o0[1] + p.ox[1] * sx + p.oy[1] * sy;
        o[2] = p.o0[2] + p.ox[2] * sx + p.oy[2] * sy;
        const t = intersect(p.s.shape, o, p.d, n, p.s.curve);
        // Two parts flush with each other: the later one covers, or rounding would mix their pixels.
        if (t < 0 || t >= best + FLUSH) continue;
        // Foliage: the edges that turn away from the viewer are full of gaps you see through.
        if (p.s.surface === 'leaves') {
          if (p.s.keep !== undefined && rhash(i, j, 57 + pi) > p.s.keep) continue;
          // The normal turned back to the thing's space, as `apply` does, without making an array per hit.
          const a = p.s.a;
          const nx = (n[0] ?? 0) / p.s.size[0];
          const ny = (n[1] ?? 0) / p.s.size[1];
          const nz = (n[2] ?? 0) / p.s.size[2];
          const w0 = (a[0] ?? 0) * nx + (a[1] ?? 0) * ny + (a[2] ?? 0) * nz;
          const w1 = (a[3] ?? 0) * nx + (a[4] ?? 0) * ny + (a[5] ?? 0) * nz;
          const w2 = (a[6] ?? 0) * nx + (a[7] ?? 0) * ny + (a[8] ?? 0) * nz;
          const edge = 1 - Math.abs((w0 * D[0] + w1 * D[1] + w2 * D[2]) / (Math.sqrt(w0 * w0 + w1 * w1 + w2 * w2) || 1));
          if (rhash(i, j, 31 + pi) < 0.06 + edge * edge * 0.85) continue;
        }
        best = t;
        win = pi;
        nb[0] = n[0] ?? 0;
        nb[1] = n[1] ?? 0;
        nb[2] = n[2] ?? 0;
      }
      if (win >= 0) {
        const pi = win;
        const p = prep[pi] as Prepared;
        const t = best;
        o[0] = p.o0[0] + p.ox[0] * sx + p.oy[0] * sy;
        o[1] = p.o0[1] + p.ox[1] * sx + p.oy[1] * sy;
        o[2] = p.o0[2] + p.ox[2] * sx + p.oy[2] * sy;
        const s = p.s;
        // Normal back to creature space (inverse-transpose of rotation × scale).
        const wn = apply(s.a, (nb[0] ?? 0) / s.size[0], (nb[1] ?? 0) / s.size[1], (nb[2] ?? 0) / s.size[2]);
        const nl = Math.sqrt(wn[0] * wn[0] + wn[1] * wn[1] + wn[2] * wn[2]) || 1;
        const dot = (wn[0] * L[0] + wn[1] * L[1] + wn[2] * L[2]) / nl;
        // Highlight: light reflected toward the viewer.
        const towardViewer = -(wn[0] * D[0] + wn[1] * D[1] + wn[2] * D[2]) / nl;
        const wx = R[0] * sx + U[0] * sy + D[0] * (t - back);
        const wy = R[1] * sx + U[1] * sy + D[1] * (t - back);
        const wz = R[2] * sx + U[2] * sy + D[2] * (t - back);
        const off = 0.7 / ppm / nl;
        const sun = dot > 0 && !scene ? lightAt(bs, pi, [wx + wn[0] * off, wy + wn[1] * off, wz + wn[2] * off], L, rhash(i, j, 41)) : 1;
        const ground = Math.min(1, 0.7 + (0.3 * Math.max(0, wy)) / aoH);
        const lit = scene ? (SCENE_BAKED.fill + SCENE_BAKED.face * Math.max(0, towardViewer)) * ground : (BAKED.fill - (1 - sun) * BAKED.shadow + BAKED.key * Math.max(0, dot) * sun) * ground;
        if (facing) {
          const f = facingBytes((wn[0] * R[0] + wn[1] * R[1] + wn[2] * R[2]) / nl, (wn[0] * U[0] + wn[1] * U[1] + wn[2] * U[2]) / nl);
          facing[(j * w + i) * 2] = f[0];
          facing[(j * w + i) * 2 + 1] = f[1];
        }
        const spec = Math.pow(Math.max(0, dot * towardViewer), 6) * sun;
        // The material follows the part (metres of its own axes), so it does not swim as it moves.
        const l0 = (o[0] + p.d[0] * t) * s.size[0];
        const l1 = (o[1] + p.d[1] * t) * s.size[1];
        const l2 = (o[2] + p.d[2] * t) * s.size[2];
        const g = grown[pi] as Grown;
        grain(g, l0, l1, l2, (nb[0] ?? 0) / s.size[0] / nl, (nb[1] ?? 0) / s.size[1] / nl, (nb[2] ?? 0) / s.size[2] / nl, towardViewer);
        const at = j * w + i;
        // A wound's smear: blotches that run downward, ragged at the edges, in fixed colour (no recolouring).
        const sm = s.stain ? stainAt(l0 * ppm, l1 * ppm, l2 * ppm) < s.stain.share : false;
        F4.owner[at] = sm ? -pi - 1 : pi + 1;
        F4.rise[at] = spot.rise;
        F4.k[at] = (g.look.glows ? 1.15 : lit * spot.tone * (1 - 0.25 * g.look.shine) + spec * g.look.shine) * s.tone;
        F4.patch[at] = spot.patch;
        F4.grime[at] = spot.grime;
        depth[at] = best;
        if (wear) wear[at] = wearCode(s);
      }
    }
  }
  // The relief: how a pixel's height falls away from its neighbours' on the same part tilts what the lights see of it.
  for (let at = 0; at < w * h; at++) {
    const own = F4.owner[at] as number;
    if (!own) continue;
    const pi = Math.abs(own) - 1;
    const s = (prep[pi] as Prepared).s;
    const rise = F4.rise[at] as number;
    const beside = (q: number): number => (q >= 0 && q < w * h && Math.abs(F4.owner[q] as number) === pi + 1 ? (F4.rise[q] as number) : rise);
    const gx = (beside(at + 1) - beside(at - 1)) * 0.5;
    const gy = (beside(at - w) - beside(at + w)) * 0.5;
    let k = F4.k[at] as number;
    if (facing) {
      const f = tilted(facing[at * 2] as number, facing[at * 2 + 1] as number, gx, gy);
      facing[at * 2] = f[0];
      facing[at * 2 + 1] = f[1];
      // The sky's light is from above, wherever the sun is: folds and hollows show in the shade too.
      k *= 1 - Math.max(-0.2, Math.min(0.2, gy * 0.2));
    } else k *= 1 + Math.max(-0.3, Math.min(0.3, (gx - gy) * 0.3));
    const m = F4.patch[at] as number;
    const g = F4.grime[at] as number;
    const row = rows4[pi] as Uint32Array;
    px[at] = own < 0 ? inked(s.stain?.color ?? 0, 0, 0xff000000, k, 0, 0) : inked(row[1] ?? 0, row[1 + INK.regions] ?? 0, row[1 + INK.regions * 2] ?? 0, k, m, g);
    if (code && own > 0 && s.region > 0) code[at] = inkCode(s.region, k, m, g);
    F4.owner[at] = 0;
  }
  if (living) unspeck(px, w, h);
  outline(px, depth, w, h, code, living);
  // Card pixels (held items) are flat: they keep no facing where they cover a solid.
  const under = facing && flat.length && cards ? depth.slice() : null;
  if (flat.length && cards) stampCards(flat, cards, { px, depth, code, wear, wearCode, w, h, base, ppm, R, F });
  const out: Sprite = { w, h, px, worldW: w / ppm, worldH: h / ppm, ...(code ? { code } : {}) };
  if (under && facing) for (let o = 0; o < w * h; o++) if (depth[o] !== under[o]) facing[o * 2] = facing[o * 2 + 1] = 0;
  out.shape = shapeOf(px, depth, facing, w, h, ppm, back);
  if (base) out.foot = base / ppm;
  if (lean) out.lean = lean;
  if (wear) {
    out.wear = wear;
    out.wearIds = wearIds;
  }
  return out;
}
