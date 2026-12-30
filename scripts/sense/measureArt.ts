// The art and sound judge: judges clips from their pixels alone: contrast on every ground, movement, loose bits, cut edges, lookalikes, and how much of the view an effect fills. The pass marks are in MARKS
import { CONTENT } from '../../src/content';
import { surfaceTexture } from '../../src/render/materials';
import type { Clip } from './clips';

/** Pass marks, set by judgeSmoke: today's plainly good art passes and spoiled copies of it fail. Colour steps are CIE Lab distances (2 = just seen side by side). */
export const MARKS = {
  /** Share of the outline that must stand out (a step of `step`) from the ground it blends with most. */
  outline: 0.25, step: 14,
  /** Share of the body's pixels that must change from frame to frame, and the most of its frames that may repeat the one before. */
  walk: 0.06, move: 0.08, repeats: 0.34,
  /** The biggest change over the usual one: past this the motion jumps. */
  jerk: 5,
  /** Pieces adrift of the body, as a share of it. */
  adrift: 0.02,
  /** An effect's best frame: share of the view it changes, and how far those pixels stand out; seconds it can be seen. */
  fills: 0.0012, stands: 16, lasts: 0.2,
} as const;

type Lab = readonly [number, number, number];
const labs = new Map<number, Lab>();
export function lab(c: number): Lab {
  const key = c & 0xffffff;
  const hit = labs.get(key);
  if (hit) return hit;
  const lin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [lin((c & 255) / 255), lin(((c >>> 8) & 255) / 255), lin(((c >>> 16) & 255) / 255)];
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), f(0.2126 * r + 0.7152 * g + 0.0722 * b), f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)];
  const out: Lab = [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  labs.set(key, out);
  return out;
}
const apart = (a: Lab, b: Lab): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const median = (v: number[]): number => v.sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;

/** The mean colour of each ground a thing may stand on: every open tile's floor in the content. */
let grounds: [string, Lab][] | null = null;
function groundLabs(): [string, Lab][] {
  if (grounds) return grounds;
  const seen = new Map<string, Lab>();
  for (const t of Object.values(CONTENT.tiles)) {
    if (!t || t.solid || seen.has(t.floor) || !CONTENT.surfaces[t.floor] || !/^(grass|sand|snow|dirt|stone|flagstone|mud|cave|rock)/i.test(t.floor)) continue;
    const px = surfaceTexture(t.floor).px;
    const m = [0, 0, 0];
    for (const c of px) lab((c ?? 0) >>> 0).forEach((v, i) => (m[i] = (m[i] ?? 0) + v / px.length));
    seen.set(t.floor, m as unknown as Lab);
  }
  return (grounds = [...seen]);
}

const solid = (f: Uint32Array, i: number): boolean => (f[i] ?? 0) >>> 24 > 127;
const area = (f: Uint32Array): number => f.reduce((n, c) => n + (c >>> 24 > 127 ? 1 : 0), 0);

/** The ground it blends into most, and the share of its outline that still stands out there. */
export function outlineOn(c: Clip): { ground: string; share: number } {
  const f = c.frames[0] as Uint32Array;
  const edge: Lab[] = [];
  for (let i = 0; i < f.length; i++) {
    const x = i % c.w;
    if (solid(f, i) && (x === 0 || x === c.w - 1 || !solid(f, i - 1) || !solid(f, i + 1) || !solid(f, i - c.w) || !solid(f, i + c.w))) edge.push(lab(f[i] as number));
  }
  let worst = { ground: '', share: 1 };
  for (const [ground, g] of groundLabs()) {
    const share = edge.filter((e) => apart(e, g) > MARKS.step).length / Math.max(1, edge.length);
    if (share < worst.share) worst = { ground, share };
  }
  return worst;
}

/** Share of the body that changes at each step of the clip. */
export function changes(c: Clip): number[] {
  return c.frames.slice(1).map((f, k) => {
    const was = c.frames[k] as Uint32Array;
    let n = 0;
    for (let i = 0; i < f.length; i++) if (f[i] !== was[i] && (solid(f, i) !== solid(was, i) || (solid(f, i) && apart(lab(f[i] as number), lab(was[i] as number)) > 4))) n++;
    return n / Math.max(1, area(f));
  });
}

/** Pixels in pieces not touching the biggest one, as a share of all. */
export function adrift(c: Clip, k = 0): number {
  const f = c.frames[k] as Uint32Array;
  const seen = new Uint8Array(f.length);
  const sizes: number[] = [];
  for (let s = 0; s < f.length; s++) {
    if (seen[s] || !solid(f, s)) continue;
    const todo = [s];
    seen[s] = 1;
    let n = 0;
    for (let i = todo.pop(); i !== undefined; i = todo.pop()) {
      n++;
      const x = i % c.w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const j = i + dy * c.w + dx;
        if (x + dx < 0 || x + dx >= c.w || j < 0 || j >= f.length || seen[j] || !solid(f, j)) continue;
        seen[j] = 1;
        todo.push(j);
      }
    }
    sizes.push(n);
  }
  const all = sizes.reduce((a, b) => a + b, 0);
  return all ? 1 - Math.max(...sizes) / all : 0;
}

/** Bold pixels cut off by the picture's own edge (top and sides: feet rest on the bottom one). */
function cut(c: Clip): number {
  let n = 0;
  for (const f of c.frames) {
    let k = 0;
    for (let x = 0; x < c.w; x++) if (solid(f, x)) k++;
    for (let y = 0; y < c.h; y++) k += (solid(f, y * c.w) ? 1 : 0) + (solid(f, y * c.w + c.w - 1) ? 1 : 0);
    n = Math.max(n, k);
  }
  return n;
}

/** How unlike two pictures are, 0 the same .. 1: their shapes laid foot on foot at true size, and their colours where both are. */
export function unlike(a: Clip, b: Clip, fa = 0, fb = 0): number {
  const N = 32;
  const toScale = a.ppm > 0 && b.ppm > 0 && a.kind !== 'item';
  const tall = (c: Clip): number => (toScale ? c.h / c.ppm : 1);
  const m = Math.max(tall(a), tall(b), toScale ? a.w / a.ppm : 0, toScale ? b.w / b.ppm : 0) / N;
  const at = (c: Clip, f: Uint32Array, x: number, y: number): number => {
    const k = toScale ? c.ppm * m : c.h / N;
    const [X, Y] = [Math.floor(c.w / 2 + (x + 0.5 - N / 2) * k), Math.floor(c.h - (y + 0.5) * k)];
    return X >= 0 && Y >= 0 && X < c.w && Y < c.h ? (f[Y * c.w + X] as number) : 0;
  };
  let [both, either, far] = [0, 0, 0];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [p, q] = [at(a, a.frames[fa] as Uint32Array, x, y), at(b, b.frames[fb] as Uint32Array, x, y)];
    const [sp, sq] = [p >>> 24 > 127, q >>> 24 > 127];
    if (sp || sq) either++;
    if (sp && sq) {
      both++;
      far += Math.min(1, apart(lab(p), lab(q)) / 50);
    }
  }
  if (!both) return 1;
  return 0.6 * (1 - both / either) + 0.4 * (far / both);
}

export interface Verdict {
  numbers: string;
  /** What fails, in words; empty = passes. */
  bad: string[];
}
const pc = (v: number): string => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
export function judge(c: Clip): Verdict {
  const bad: string[] = [];
  if (c.kind === 'effect') {
    const back = c.back as Uint32Array;
    let [best, stands, seen] = [0, 0, 0];
    for (const f of c.frames) {
      const steps: number[] = [];
      for (let i = 0; i < f.length; i++) if (f[i] !== back[i]) steps.push(apart(lab(f[i] as number), lab(back[i] as number)));
      const strong = steps.filter((s) => s > MARKS.stands / 2).length / f.length;
      if (strong >= MARKS.fills / 4) seen++;
      if (strong > best) [best, stands] = [strong, median(steps)];
    }
    const secs = seen / c.fps;
    if (best < MARKS.fills) bad.push(best ? 'too small on screen' : 'draws no particles');
    else if (stands < MARKS.stands) bad.push('too faint');
    if (best && secs < MARKS.lasts) bad.push('gone too soon');
    return { numbers: `fills ${pc(best)} of the view, stands out ${stands.toFixed(0)}, seen ${secs.toFixed(1)}s`, bad };
  }
  const f = c.frames[0] as Uint32Array;
  if (c.kind === 'surface') {
    const ls = [...f].map((p) => lab(p)[0]);
    const mean = ls.reduce((a, b) => a + b, 0) / ls.length;
    return { numbers: `lightness ${mean.toFixed(0)} +-${Math.sqrt(ls.reduce((a, b) => a + (b - mean) ** 2, 0) / ls.length).toFixed(1)}`, bad };
  }
  const n = area(f);
  if (!n) return { numbers: 'empty', bad: ['draws nothing'] };
  const parts: string[] = [`${c.w}x${c.h}`];
  if (c.kind !== 'item') {
    const o = outlineOn(c);
    parts.push(`outline ${pc(o.share)} clear on ${o.ground}`);
    if (o.share < MARKS.outline) bad.push(`blends into ${o.ground}`);
  }
  if (c.frames.length > 1 && c.doing !== 'turn') {
    const d = changes(c);
    const mean = d.reduce((a, b) => a + b, 0) / d.length;
    const same = d.filter((v) => v < 0.002).length / d.length;
    const jerk = Math.max(...d) / Math.max(0.01, median([...d]));
    parts.push(`${c.frames.length} frames, ${pc(mean)} moves a frame, ${pc(same)} repeats, biggest step x${jerk.toFixed(1)}`);
    const least = c.doing.startsWith('walk') ? MARKS.walk : c.doing === 'idle' ? 0 : MARKS.move;
    if (mean < least) bad.push('hardly moves');
    if (same > MARKS.repeats) bad.push('frames repeat');
    if (c.doing.startsWith('walk') && jerk > MARKS.jerk) bad.push('jumps');
  }
  if (c.kind === 'body') {
    const loose = Math.max(...c.frames.map((_, k) => adrift(c, k)));
    parts.push(`adrift ${pc(loose)}`);
    if (loose > MARKS.adrift) bad.push('a piece floats free');
  }
  const e = cut(c);
  if (e > 2 && c.kind !== 'item') bad.push('cut off at the picture edge');
  return { numbers: parts.join(', '), bad };
}
