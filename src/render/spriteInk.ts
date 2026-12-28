// Colours of a sprite's materials: each region's base, the patches and the grime this one individual has, and how a painted pixel takes them (CPU and shader alike)
import type { Surface } from '../types';
import { SPRITE_LOOKS } from '../content/spriteLooks';
import { pack, rhash } from './color';
import { SHADE_ONE } from './palette';

/**
 * A palette row holds three colours per region: at `reg` its own, at `reg + INK.regions` its patches' (alpha: which of the
 * picture's patches this one has) and at `reg + 2 * INK.regions` its grime's (alpha: how thick grime must gather to show).
 * So a pack sharing one picture is dappled and muddied each its own way.
 */
export const INK = {
  regions: 21,
  /** How often the patch pattern runs through its levels, and where a level's patch starts and is full. */
  levels: 1.6,
  patch: [0.5, 0.74],
  /** How softly grime starts. */
  soft: 0.3,
  /** Light places lean warm and dark ones cool, by this per 1.0 of brightness from `mid`. */
  warm: [0.13, 0, -0.17],
  mid: 0.82,
} as const;

/** One painted pixel of a coloured region: region | brightness | patch pattern | how much grime gathers (kept over half, so it reads as solid). */
export const inkCode = (reg: number, k: number, m: number, w: number): number =>
  (reg | (Math.min(255, Math.round(k * SHADE_ONE)) << 8) | (Math.min(255, Math.max(0, Math.round(m * 255))) << 16) | ((128 + Math.min(126, Math.max(0, Math.round(w * 126)))) << 24)) >>> 0;
export const codeRegion = (c: number): number => c & 255;
export const codeShade = (c: number): number => ((c >>> 8) & 255) / SHADE_ONE;
/** The same pixel, brighter or darker. */
export const shadeCode = (c: number, k: number): number => ((c & 0xffff00ff) | (Math.min(255, Math.round(((c >>> 8) & 255) * k)) << 8)) >>> 0;

const smooth = (a: number, b: number, v: number): number => {
  const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a);
  return t * t * (3 - 2 * t);
};

/** The patch colour (alpha: its place in the pattern) of a thing of this base colour and material. */
function patchOf(base: number, surface: Surface, seed: number): number {
  const L = SPRITE_LOOKS[surface];
  const at = Math.floor(rhash(seed, 3, 611) * 255);
  const p = L.patches[Math.floor(rhash(seed, 1, 611) * L.patches.length)];
  if (!p) return ((base & 0xffffff) | (at << 24)) >>> 0;
  const k = L.pull[0] + (L.pull[1] - L.pull[0]) * rhash(seed, 2, 611);
  // Its hue, at a brightness near the thing's own: a dark coat is not patched with chalk, nor a pale one with soot.
  const lum = (r: number, g: number, b: number): number => r * 0.3 + g * 0.59 + b * 0.11 + 1;
  const [r, g, b] = [base & 255, (base >>> 8) & 255, (base >>> 16) & 255];
  const own = lum(r, g, b);
  const its = lum(p.colour[0], p.colour[1], p.colour[2]);
  const fit = Math.min(own * 1.4 + 6, Math.max(own * 0.66, its)) / its;
  const to = (v: number, c: number): number => v + (c * fit - v) * k;
  return ((pack(to(r, p.colour[0]), to(g, p.colour[1]), to(b, p.colour[2])) & 0xffffff) | (at << 24)) >>> 0;
}

/** The grime colour (alpha: what must gather before it shows, 255 = none). */
function grimeOf(surface: Surface, seed: number): number {
  const L = SPRITE_LOOKS[surface];
  const q = L.grime[Math.floor(rhash(seed, 4, 611) * L.grime.length)];
  if (!q) return 0xff000000;
  const share = q.share[0] + (q.share[1] - q.share[0]) * rhash(seed, 5, 611);
  return ((pack(q.colour[0], q.colour[1], q.colour[2]) & 0xffffff) | (Math.round((0.95 - 0.65 * share) * 255) << 24)) >>> 0;
}

/** Fills in the patches and grime of a row of base colours (entry reg = region reg's). */
export function inkRow(base: Uint32Array, surfaceOf: (reg: number) => Surface, seed: number): Uint32Array {
  const out = new Uint32Array(INK.regions * 3);
  for (let i = 1; i < Math.min(base.length, INK.regions); i++) {
    const s = surfaceOf(i);
    // One coat, one lot of mud: the regions of a thing made of the same stuff are patched and dirtied alike.
    const own = seed * 31 + s.length * 7 + s.charCodeAt(0);
    out[i] = base[i] ?? 0;
    out[i + INK.regions] = patchOf(out[i] ?? 0, s, own);
    out[i + INK.regions * 2] = grimeOf(s, own);
  }
  return out;
}

const plain = new Map<string, Uint32Array>();
/** The row of one plain colour (its entry 1): a part nobody's palette dresses, or your own hand. */
export function plainRow(color: number, surface: Surface, salt = 0): Uint32Array {
  const key = `${color},${surface},${salt}`;
  let r = plain.get(key);
  if (!r) {
    if (plain.size > 2000) plain.clear();
    plain.set(key, (r = inkRow(new Uint32Array([0, color]), () => surface, salt + 3)));
  }
  return r;
}

/** A material pixel's colour as the shader works it out: base, patch and grime of one row, brightness `k`, patterns `m` and `w` (0..1). */
export function inked(base: number, patch: number, grime: number, k: number, m: number, w: number): number {
  const at = m * INK.levels + (patch >>> 24) / 255;
  const p = smooth(INK.patch[0], INK.patch[1], 1 - Math.abs(2 * (at - Math.floor(at)) - 1));
  const thick = (grime >>> 24) / 255;
  const g = smooth(thick, thick + INK.soft, w);
  const ch = (s: number, i: number): number => {
    const b = (base >>> s) & 255;
    const c = b + (((patch >>> s) & 255) - b) * p;
    return Math.min(255, (c + (((grime >>> s) & 255) - c) * g * 0.8) * k * (1 + (INK.warm[i] ?? 0) * (k - INK.mid)));
  };
  return pack(ch(0, 0), ch(8, 1), ch(16, 2));
}

/** A coded pixel's colour from an individual's row. */
export const codeColour = (c: number, row: Uint32Array): number => {
  const reg = codeRegion(c);
  return inked(row[reg] ?? 0, row[reg + INK.regions] ?? 0, row[reg + INK.regions * 2] ?? 0, codeShade(c), ((c >>> 16) & 255) / 255, ((c >>> 24) - 128) / 126);
};

const f = (v: number): string => v.toFixed(4);
/** GLSL twin of \`inked\`: \`c\` an atlas texel, \`shade\` its brightness. */
export const INK_SHADER = `
vec3 inked(vec4 base, vec4 patch_, vec4 grime, float k, float m, float w){
  float p = smoothstep(${f(INK.patch[0])}, ${f(INK.patch[1])}, 1.0 - abs(2.0 * fract(m * ${f(INK.levels)} + patch_.a) - 1.0));
  vec3 c = mix(mix(base.rgb, patch_.rgb, p), grime.rgb, 0.8 * smoothstep(grime.a, grime.a + ${f(INK.soft)}, w));
  return min(vec3(1.0), c * k * (1.0 + vec3(${INK.warm.map(f).join(', ')}) * (k - ${f(INK.mid)})));
}`;
