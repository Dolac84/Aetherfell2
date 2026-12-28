// The ground laid out over the world: every texel's colour, height, facing, stones and roots, painted once into maps that follow the eye
import { TEX } from '../materials';
import { compile, loc, makeTexture } from './glUtil';
import { GROUND_PAINT } from './gpuGroundPaint';
import { RECIPE, recipes } from './gpuGroundRecipe';
import { bindNoise } from './gpuNoise';
import { GPU_RELIEF } from './gpuReliefShader';
import { GROUND_LODS } from './gpuTerrainPicture';

const G = GPU_RELIEF;
/** How far a change in one tile can show (m): a root's reach. */
const SPILL = G.roots.reach;

/** One of the maps' numbers (GPU_RELIEF.maps). */
export type MapRules = { readonly [K in keyof typeof G.maps.near]: number };

/** World cells [x0, y0, x1, y1). */
export type Box = [number, number, number, number];

/** The parts of `to` outside `had` (at most four), so ground already painted is left alone. */
export function boxesNew(to: Box, had: Box | null): Box[] {
  if (!had) return [to];
  const [x0, y0, x1, y1] = to;
  const [a0, b0, a1, b1] = [Math.max(x0, had[0]), Math.max(y0, had[1]), Math.min(x1, had[2]), Math.min(y1, had[3])];
  if (a0 >= a1 || b0 >= b1) return [to];
  return ([[x0, y0, x1, b0], [x0, b1, x1, y1], [x0, b0, a0, b1], [a1, b0, x1, b1]] as Box[]).filter((b) => b[0] < b[2] && b[1] < b[3]);
}

/** A box cut where the edge of a map `n` cells round runs through it. */
export function boxesWrapped(b: Box, n: number): Box[] {
  const cut = (lo: number, hi: number): [number, number][] => {
    const seam = (Math.floor(lo / n) + 1) * n;
    return seam < hi ? [[lo, seam], [seam, hi]] : [[lo, hi]];
  };
  return cut(b[1], b[3]).flatMap(([y0, y1]) => cut(b[0], b[2]).map(([x0, x1]): Box => [x0, y0, x1, y1]));
}

/** The next box to have painted: round the eye, inside the cells known, and no more than `grow` past what is there. */
export function boxNext(ex: number, ey: number, known: Box, had: Box | null, m: MapRules): Box | null {
  const cx = Math.round(ex / m.stride) * m.stride;
  const cy = Math.round(ey / m.stride) * m.stride;
  const want = (r: number, k: Box): Box => [Math.max(cx - r, k[0]), Math.max(cy - r, k[1]), Math.min(cx + r, k[2]), Math.min(cy + r, k[3])];
  const near = want(m.begin, known);
  if (near[0] >= near[2] || near[1] >= near[3]) return null;
  // Far from what was painted (a jump): begin again at the eye.
  if (!had || had[0] > cx || had[1] > cy || had[2] < cx || had[3] < cy) return near;
  return want(m.reach, [Math.max(known[0], had[0] - m.grow), Math.max(known[1], had[1] - m.grow), Math.min(known[2], had[2] + m.grow), Math.min(known[3], had[3] + m.grow)]);
}

/** What the ground is painted from: the finest land level's tile codes. */
export interface ReliefGround {
  ox: number;
  oy: number;
  code: Uint8Array;
  codeTex: WebGLTexture;
  /** Goes up whenever a code changes. */
  codes: number;
}

/** One map: colours (every halving of detail kept), and for the near one heights and facings. */
class GroundMap {
  readonly tex: WebGLTexture;
  private readonly rise: WebGLTexture | null = null;
  readonly relief: WebGLTexture | null = null;
  private readonly fbo: WebGLFramebuffer;
  private readonly leanFbo: WebGLFramebuffer | null = null;
  /** Cells round. */
  private readonly n: number;
  /** Which tile each painted cell was painted as. */
  private readonly was: Uint8Array;
  private codes = -1;
  had: Box | null = null;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly m: MapRules) {
    this.n = (G.size * m.step) / TEX;
    this.was = new Uint8Array(this.n * this.n);
    this.tex = makeTexture(gl, gl.RGBA8, G.size, G.size, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, GROUND_LODS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    if (m.step === 1) {
      this.rise = makeTexture(gl, gl.RG8, G.size, G.size, gl.RG, gl.UNSIGNED_BYTE);
      this.relief = makeTexture(gl, gl.RGBA8, G.size, G.size, gl.RGBA, gl.UNSIGNED_BYTE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.rise, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      this.leanFbo = gl.createFramebuffer() as WebGLFramebuffer;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.leanFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.relief, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** What came into reach or changed since last time; most frames, nothing. */
  todo(ex: number, ey: number, l: ReliefGround, cells: number): Box[] {
    const next = boxNext(ex, ey, [l.ox + SPILL, l.oy + SPILL, l.ox + cells - SPILL, l.oy + cells - SPILL], this.had, this.m);
    if (!next) return [];
    const todo = boxesNew(next, this.had);
    const keep = this.had && todo[0] !== next ? next : null;
    const code = (x: number, y: number): number => l.code[(y - l.oy) * (cells + 1) + (x - l.ox)] as number;
    if (keep && this.codes !== l.codes) {
      const [c0, c1, c2, c3] = this.changed(keep, code);
      if (c0 < c2) todo.push([Math.max(next[0], c0 - SPILL), Math.max(next[1], c1 - SPILL), Math.min(next[2], c2 + SPILL), Math.min(next[3], c3 + SPILL)]);
    }
    this.codes = l.codes;
    this.had = next;
    const M = this.n - 1;
    for (const [x0, y0, x1, y1] of todo) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.was[(y & M) * this.n + (x & M)] = code(x, y);
    return todo;
  }

  /** The box round every cell of `b`, already painted, that is another tile now. */
  private changed(b: Box, code: (x: number, y: number) => number): Box {
    const had = this.had ?? b;
    const M = this.n - 1;
    const out: Box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let y = Math.max(b[1], had[1]); y < Math.min(b[3], had[3]); y++) {
      for (let x = Math.max(b[0], had[0]); x < Math.min(b[2], had[2]); x++) {
        if (this.was[(y & M) * this.n + (x & M)] === code(x, y)) continue;
        (out[0] = Math.min(out[0], x)), (out[1] = Math.min(out[1], y)), (out[2] = Math.max(out[2], x + 1)), (out[3] = Math.max(out[3], y + 1));
      }
    }
    return out;
  }

  /** Draws the boxes with the painter bound in `p`, then the facings (one texel wider: a new neighbour changes them) with `lean`. */
  paint(boxes: Box[], p: WebGLProgram, lean: WebGLProgram): number {
    const gl = this.gl;
    const per = TEX / this.m.step;
    const M = this.n - 1;
    const cut = boxes.flatMap((b) => boxesWrapped(b, this.n)).filter((b) => b[2] > b[0] && b[3] > b[1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.uniform1i(loc(gl, p, 'uStep'), this.m.step);
    let painted = 0;
    for (const [x0, y0, x1, y1] of cut) {
      painted += (x1 - x0) * (y1 - y0);
      gl.uniform2i(loc(gl, p, 'uBox'), x0 * per, y0 * per);
      gl.viewport((x0 & M) * per, (y0 & M) * per, (x1 - x0) * per, (y1 - y0) * per);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (this.leanFbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.leanFbo);
      gl.useProgram(lean);
      gl.bindTexture(gl.TEXTURE_2D, this.rise);
      gl.uniform1i(loc(gl, lean, 'uRise'), 0);
      gl.enable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, G.size, G.size);
      for (const [x0, y0, x1, y1] of boxes.flatMap((b) => boxesWrapped([b[0] * TEX - 1, b[1] * TEX - 1, b[2] * TEX + 1, b[3] * TEX + 1], G.size))) {
        gl.scissor(x0 & (G.size - 1), y0 & (G.size - 1), x1 - x0, y1 - y0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.SCISSOR_TEST);
    }
    return painted;
  }
}

/** The near and the wide map of the ground round the eye. */
export class GpuGround {
  private readonly near: GroundMap;
  private readonly wide: GroundMap;
  private readonly recipe: WebGLTexture;
  private readonly prog: WebGLProgram;
  private readonly lean: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  /** Cells painted since the start, near and wide (tests and the bench read it). */
  painted: [number, number] = [0, 0];

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, GROUND_PAINT.vs, GROUND_PAINT.fs);
    this.lean = compile(gl, GROUND_PAINT.vs, GROUND_PAINT.lean);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.near = new GroundMap(gl, G.maps.near);
    this.wide = new GroundMap(gl, G.maps.wide);
    this.recipe = makeTexture(gl, gl.RGBA32F, 256, RECIPE.rows, gl.RGBA, gl.FLOAT);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, RECIPE.rows, gl.RGBA, gl.FLOAT, recipes(G.roots.reach));
  }

  /** Paints the ground that came into reach and the ground whose tiles changed: most frames nothing, and never both maps at once but at the start. */
  step(ex: number, ey: number, l: ReliefGround | null, cells: number): void {
    if (!l) return;
    const first = !this.wide.had;
    const near = this.near.todo(ex, ey, l, cells);
    if (near.length) this.paint(0, this.near, near, l);
    if (near.length && !first) return;
    const wide = this.wide.todo(ex, ey, l, cells);
    if (wide.length) this.paint(1, this.wide, wide, l);
  }

  private paint(which: 0 | 1, map: GroundMap, boxes: Box[], l: ReliefGround): void {
    const gl = this.gl;
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    ([['uCode', l.codeTex], ['uRecipe', this.recipe]] as const).forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, p, name), i);
    });
    bindNoise(gl, p, 2);
    gl.uniform2i(loc(gl, p, 'uAt'), l.ox, l.oy);
    this.painted[which] += map.paint(boxes, p, this.lean);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** The colours alone (GROUND_COLOUR), on two units from `unit`. */
  bindColours(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    ([['uSheet', 'uReliefBox', this.near], ['uWide', 'uWideBox', this.wide]] as const).forEach(([name, box, m], i) => {
      gl.activeTexture(gl.TEXTURE0 + unit + i);
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.uniform1i(loc(gl, p, name), unit + i);
      const b = m.had;
      gl.uniform4f(loc(gl, p, box), b?.[0] ?? 0, b?.[1] ?? 0, b?.[2] ?? 0, b?.[3] ?? 0);
    });
  }

  /** For the land's program (RELIEF_SHADER, TERRAIN_PICTURE), on four units from `unit`; `sun`: which way the sun or moon stands. */
  bind(p: WebGLProgram, unit: number, sun: readonly [number, number, number]): void {
    const gl = this.gl;
    ([['uRelief', this.near.relief], ['uRecipe', this.recipe]] as const).forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + unit + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, p, name), unit + i);
    });
    this.bindColours(p, unit + 2);
    const s = Math.hypot(...sun) || 1;
    gl.uniform3f(loc(gl, p, 'uSunDir'), sun[0] / s, sun[1] / s, sun[2] / s);
  }
}
