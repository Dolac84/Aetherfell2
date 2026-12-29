// ROOF SHADE: a roof without holes throws a shadow without holes, however its courses of sloped cells meet
import { CONTENT } from '../src/content';
import { PIECE_FLOATS, SHAPE_COUNT, SHAPE_PIECES, SHAPE_START, insideShape } from '../src/content/shapes';
import { SHAPE_TOUCH } from '../src/render/gpu/gpuSolidTouch';
import { buildStructure } from '../src/sim/structures/builder';
import { VolumeStore } from '../src/sim/world/volume';
import { check, failures, makeRng } from './smokeKit';

type V3 = readonly [number, number, number];

/** `shapeBlocks` of gpuSolid.ts, in numbers. */
function blocks(byte: number, o: V3, d: V3, len: number, touch: typeof SHAPE_TOUCH): boolean {
  const P = SHAPE_PIECES;
  for (let k = 0, s = (SHAPE_START[byte] ?? 0) * PIECE_FLOATS; k < (SHAPE_COUNT[byte] ?? 0); k++, s += PIECE_FLOATS) {
    let t0 = -1e9, t1 = 1e9, miss = false;
    const cut = (den: number, num: number): void => {
      if (Math.abs(den) < 1e-9) miss ||= num < 0;
      else if (den < 0) t0 = Math.max(t0, num / den);
      else t1 = Math.min(t1, num / den);
    };
    for (let a = 0; a < 3; a++) {
      cut(-d[a]!, o[a]! - P[s + a]!);
      cut(d[a]!, P[s + 3 + a]! - o[a]!);
    }
    for (let c = 0, b = s + 7; c < P[s + 6]!; c++, b += 4) cut(P[b]! * d[0] + P[b + 1]! * d[1] + P[b + 2]! * d[2], P[b + 3]! - P[b]! * o[0] - P[b + 1]! * o[1] - P[b + 2]! * o[2]);
    if (!miss && t0 <= t1 && Math.min(t1, len) - Math.max(t0, 0) > (t0 > touch.near ? touch.far : touch.hair)) return true;
  }
  return false;
}

/** The walk of `rayHit` through the cells. */
function shaded(v: VolumeStore, o: V3, d: V3, touch: typeof SHAPE_TOUCH): boolean {
  const c = o.map(Math.floor) as [number, number, number];
  const next = d.map((n, a) => (n > 0 ? c[a]! + 1 - o[a]! : c[a]! - o[a]!) / (n || 1e-9));
  for (let i = 0, t = 0; i < 48; i++) {
    const a = next[0]! <= next[1]! && next[0]! <= next[2]! ? 0 : next[1]! <= next[2]! ? 1 : 2;
    const tn = next[a]!;
    const sh = v.shapeAt(c[0], c[1], c[2]);
    if ((sh & 63) === 1 ? i > 0 && tn > t : sh > 0 && blocks(sh, [o[0] - c[0], o[1] - c[1], o[2] - c[2]], d, tn, touch)) return true;
    c[a]! += Math.sign(d[a]!);
    next[a]! += 1 / Math.abs(d[a]!);
    t = tn;
  }
  return false;
}

/** Is there truly matter on the ray's way (looked for hair by hair)? The notched rim of a roof lets real light by. */
function crosses(v: VolumeStore, o: V3, d: V3): boolean {
  for (let t = 0.03; t < 22; t += 2e-4) {
    const [x, y, z] = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const sh = v.shapeAt(i, j, k);
    if (sh && insideShape(sh, x - i, y - j, z - k)) return true;
  }
  return false;
}

const STEP = 0.004;
/** Lit slits narrower than a hand where matter is in the light's way, in the shadow a house throws on the ground under suns from many sides; `dark` counts shaded looks. */
function slits(v: VolumeStore, touch: typeof SHAPE_TOUCH): { slits: number; dark: number } {
  const out = { slits: 0, dark: 0 };
  for (let sun = 0; sun < 10; sun++) {
    const az = 0.23 + sun * 0.628, el = 0.6 + (sun % 3) * 0.25;
    const d: V3 = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];
    for (let row = 0; row < 12; row++) {
      let lit = 1e9;
      for (let x = -14; x < 26; x += STEP) {
        const y = -9 + row * 2.37 + x * 0.31;
        if (v.shapeAt(Math.floor(x + 0.003), Math.floor(y), 0) || v.shapeAt(Math.floor(x), Math.floor(y), 0) || shaded(v, [x + 0.0007, y, 0.08], d, touch)) {
          if (lit > 0 && lit * STEP < 0.08) {
            const mid = x - (STEP * (lit + 1)) / 2;
            if (crosses(v, [mid + 0.0007, -9 + row * 2.37 + mid * 0.31, 0.08], d)) out.slits++;
          }
          lit = 0;
          out.dark++;
        } else lit++;
      }
    }
  }
  return out;
}

let houses = 0;
for (const roof of ['gable', 'hip'] as const) {
  const def = Object.values(CONTENT.structures).find((s) => JSON.stringify(s).includes(`"${roof}"`) && !s.decay);
  if (!def) continue;
  houses++;
  const v = new VolumeStore();
  buildStructure(def, v, { x: 0, y: 0, z: 0, rot: 0, size: [9, 11], ground: () => 0 }, makeRng(5));
  const now = slits(v, SHAPE_TOUCH);
  check(`the shadow of a ${roof} roof is whole: no thin lines of light where its courses meet`, now.dark > 1e4 && now.slits === 0, `${now.slits} slits in ${now.dark} shaded looks (${slits(v, { near: 1e9, hair: 0.03, far: 0 }).slits} if every sliver were let through)`);
}
check('both kinds of roof were looked at', houses === 2);

// A surface still never shades itself: from just over a slope, along it and away from it, the sky is open.
const lone = new VolumeStore();
const ramp = [...SHAPE_COUNT].findIndex((_, b) => b === 4);
for (let i = 0; i < 6; i++) lone.set(i, 0, i, ramp, 1);
let self = 0;
for (let i = 0; i < 2000; i++) {
  const u = 0.2 + (i % 100) * 0.05, g = Math.floor(i / 100) * 0.07;
  const o: V3 = [u - 0.0566, 0.5, u + 0.0566];
  if (o[2] < 5.5 && shaded(lone, o, [Math.cos(0.7855 + g), 0, Math.sin(0.7855 + g)], SHAPE_TOUCH)) self++;
}
check('a slope never shades itself', self === 0, `${self} of 2000`);

if (failures()) throw new Error(`${failures()} roof shade check(s) failed`);
