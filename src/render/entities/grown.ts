// The grain of a sprite's materials, grown fixed to its parts: relief, tone, patches and where grime gathers (rows: content/spriteLooks.ts)
import type { SpriteGrain, SpriteLook } from '../../types/spriteLooks';
import { SPRITE_LOOKS } from '../../content/spriteLooks';
import type { Solid } from './artGrow';

const h2 = (x: number, y: number, s: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
/** Smooth noise -1..1 over a plane. */
function noise2(x: number, y: number, s: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy, s);
  const c = h2(ix, iy + 1, s);
  const top = a + (h2(ix + 1, iy, s) - a) * u;
  return top + (c + (h2(ix + 1, iy + 1, s) - c) * u - top) * v;
}
/** Smooth noise -1..1 through space. */
function noise3(x: number, y: number, z: number, s: number): number {
  const iz = Math.floor(z);
  const fz = z - iz;
  const a = noise2(x, y, s + iz * 57);
  return a + (noise2(x, y, s + (iz + 1) * 57) - a) * fz * fz * (3 - 2 * fz);
}

const FORMS: Record<SpriteGrain['form'], number> = { grain: 0, strand: 1, crack: 2, cells: 3, boards: 4 };
/** Finest pattern drawn (pixels across): below it a grain would only sparkle as the thing moves. */
const FINEST = 1.5;
/** ...and a plank this many: its seam takes one. */
const PLANK = 4;
/** Patches run this many metres; grime reaches this high off the ground; an edge is worn this wide; a face turned from the eye by over 1 / `aslant` loses its fine grain. */
const SPAN = { patch: 0.34, low: 0.42, share: 0.28, edge: 0.03, aslant: 1.5 };

interface Layer {
  form: number;
  /** Per metre across and along. */
  u: number;
  v: number;
  rise: number;
  tone: number;
  hang: boolean;
  /** Pixels across one cell or plank. */
  px: number;
}
/** A solid's material, ready to be asked pixel by pixel. */
export interface Grown {
  look: SpriteLook;
  layers: Layer[];
  ppm: number;
  salt: number;
  /** Where it stood when it was built (its pose never moves the pattern). */
  c: readonly number[];
  a: readonly number[];
  size: readonly number[];
  /** Part axes: the longest, and for a box each face's two (the longer second). */
  long: number;
  low: number;
  patch: number;
  box: boolean;
}

/** `top`: how tall the whole thing is (mud splashes a share of the way up it). */
export function growOn(s: Solid, ppm: number, top: number): Grown {
  const look = SPRITE_LOOKS[s.surface];
  const rest = s.rest ?? { c: s.c, a: s.a, salt: 0 };
  // Seen close (items in the bag, your own hands) its pattern draws finer, as more of it can be told apart.
  const close = Math.min(1, (24 / ppm) ** 0.65);
  const across = (m: number, least = FINEST): number => Math.max(m * close, least / ppm);
  const [x, y, z] = s.size;
  return {
    look,
    ppm,
    salt: rest.salt,
    c: rest.c,
    a: rest.a,
    size: s.size,
    long: s.shape === 'cone' || s.shape === 'drum' || (y >= x && y >= z) ? 1 : x >= z ? 0 : 2,
    low: 1 / Math.min(SPAN.low, Math.max(0.12, top * SPAN.share)),
    box: s.shape === 'box',
    patch: 1 / (SPAN.patch * close),
    layers: look.grain.map((g) => ({ form: FORMS[g.form], u: 1 / across(g.size[0], g.form === 'boards' ? PLANK : FINEST), v: 1 / across(g.size[1]), rise: g.rise, tone: g.tone, hang: !!g.hang, px: across(g.size[0]) * ppm })),
  };
}

/** What the last `grain` call found: height (pixels), brightness (1 = as is), patch pattern and gathered grime (0..1). */
export const spot = { rise: 0, tone: 1, patch: 0, grime: 0 };

/**
 * The material of `g` at a point of its part (metres in the part's own axes) whose surface faces `n` (part axes, unit)
 * and the eye by `toward` (0 edge on, 1 square on): seen aslant a pixel spans several strands, so they flatten out.
 */
export function grain(g: Grown, l0: number, l1: number, l2: number, n0: number, n1: number, n2: number, toward = 1): void {
  const L = g.look;
  if (L.glows) {
    spot.rise = spot.patch = spot.grime = 0;
    spot.tone = 1;
    return;
  }
  const a = g.a;
  const x = (g.c[0] as number) + (a[0] as number) * l0 + (a[1] as number) * l1 + (a[2] as number) * l2 + g.salt * 1.37;
  const y = (g.c[1] as number) + (a[3] as number) * l0 + (a[4] as number) * l1 + (a[5] as number) * l2;
  const z = (g.c[2] as number) + (a[6] as number) * l0 + (a[7] as number) * l1 + (a[8] as number) * l2;
  // Where on the part: `v` along it, `u` across (round a limb, or over a box's face).
  const [s0, s1, s2] = g.size as [number, number, number];
  let hu = 0;
  let hv = 0;
  let lu = 0;
  let lv = 0;
  let rim = 9;
  let face = 0;
  // How far the part goes across.
  let over = 0;
  if (g.box) {
    const q0 = Math.abs(n0);
    const q1 = Math.abs(n1);
    const q2 = Math.abs(n2);
    if (q0 >= q1 && q0 >= q2) (hu = l2), (hv = l1), (face = 1), (rim = Math.min(s2 - Math.abs(l2), s1 - Math.abs(l1)));
    else if (q1 >= q2) (hu = l0), (hv = l2), (face = 2), (rim = Math.min(s0 - Math.abs(l0), s2 - Math.abs(l2)));
    else (hu = l0), (hv = l1), (face = 3), (rim = Math.min(s0 - Math.abs(l0), s1 - Math.abs(l1)));
    const flip = face === 1 ? s2 > s1 : face === 2 ? s0 > s2 : s0 > s1;
    lu = flip ? hv : hu;
    lv = flip ? hu : hv;
    over = 2 * (face === 1 ? Math.min(s2, s1) : face === 2 ? Math.min(s0, s2) : Math.min(s0, s1));
    face += (n0 + n1 + n2 < 0 ? 3 : 0);
  } else {
    hv = l1;
    hu = Math.atan2(l2 / s2, l0 / s0) * (s0 + s2) * 0.5;
    over = Math.PI * (g.long === 0 ? s1 + s2 : g.long === 1 ? s0 + s2 : s0 + s1);
    if (g.long === 1) {
      // The cut end of a post or barrel: rings about its middle.
      if (Math.abs(n1) > 0.9) (lu = Math.hypot(l0, l2)), (lv = hu), (face = n1 > 0 ? 1 : 2), (over = 0);
      else (lu = hu), (lv = hv);
      if (g.look.edge && s1 < 9) rim = s1 - Math.abs(l1);
    } else if (g.long === 0) (lv = l0), (lu = Math.atan2(l2 / s2, l1 / s1) * (s1 + s2) * 0.5);
    else (lv = l2), (lu = Math.atan2(l0 / s0, l1 / s1) * (s0 + s1) * 0.5);
  }
  const salt = g.salt * 13 + face * 5;
  let rise = 0;
  let tone = 0;
  let hollow = 0;
  let board = 0;
  for (let i = 0; i < g.layers.length; i++) {
    const q = g.layers[i] as Layer;
    const u = q.hang ? hu : lu;
    const v = q.hang ? hv : lv;
    let k = 0;
    if (q.form === 0) k = noise3(x * q.u, y * q.v, z * q.u, 11 + i);
    else if (q.form === 1) {
      const bend = noise2(v * q.v * 0.7, u * q.u * 0.25, salt + 3 + i) * 0.7;
      k = noise2(u * q.u + bend, v * q.v, salt + 17 + i) * 1.25;
    } else if (q.form === 2) {
      const d = Math.abs(noise3(x * q.u, y * q.v, z * q.u, 71 + i));
      const w = 0.55 * q.u / g.ppm;
      // Only here and there: whole nets of lines read as mesh.
      k = d < w && noise3(x * q.u * 0.6, y * q.v * 0.6, z * q.u * 0.6, 91 + i) > -0.05 ? -1 + d / w * 0.4 : 0.04;
    } else if (q.form === 3) {
      const row = Math.floor(v * q.v);
      const fv = v * q.v - row;
      const cu = u * q.u + (row & 1) * 0.5;
      const cell = Math.floor(cu);
      const fu = (cu - cell) * 2 - 1;
      // Each laps over the one below it: high at its lower lip, round at the sides.
      k = 1 - fu * fu * 0.9 - fv * 1.3 + h2(cell, row, salt + 5) * 0.35;
    } else {
      // Whole planks, staves or courses fitted over the part; one too narrow for two is a single piece.
      const n = Math.round(over * q.u);
      // Seen so aslant that a plank is under a couple of pixels, its seams would only speckle.
      const seen = Math.min(1, (over * g.ppm * toward) / n / PLANK * 2 - 1);
      if (n < 2 || seen <= 0) continue;
      const cu = (u / over + 0.5) * n;
      const cell = Math.floor(cu);
      const edge = (Math.min(cu - cell, 1 - cu + cell) * over * g.ppm) / n;
      const own = h2(cell, i, salt + 7);
      k = (edge < 0.5 ? -1 : own * 0.7) * seen;
      board = own * 0.2 * seen;
    }
    rise += k * q.rise;
    tone += k * q.tone;
    if (k < 0) hollow -= k * q.tone;
  }
  const flat = Math.min(1, Math.max(0, toward * SPAN.aslant));
  rise *= flat;
  tone *= 0.25 + 0.75 * flat;
  const up = (a[3] as number) * n0 + (a[4] as number) * n1 + (a[5] as number) * n2;
  const drift = noise3(x * g.patch * 2.4, y * g.patch * 2.4, z * g.patch * 2.4, 131);
  if (L.edge && rim < 9) {
    const wide = Math.max(SPAN.edge, 0.9 / g.ppm);
    if (rim < wide && (g.box ? over * 0.5 : Math.min(s0, s1, s2)) * g.ppm > 1.6) tone += L.edge * (0.55 + drift * 0.9);
  }
  spot.rise = rise;
  spot.tone = Math.max(0.35, 1 + tone);
  const at = g.patch;
  spot.patch = 0.5 + 0.5 * (noise3(x * at, y * at, z * at, 151) * 0.8 + drift * 0.2) + board;
  const G = L.gather;
  spot.grime = Math.min(1, Math.max(0, 0.18 + board + drift * 0.42 + G.low * Math.max(0, 1 - y * g.low) + G.up * Math.max(0, up) + G.hollow * hollow * 3));
}
