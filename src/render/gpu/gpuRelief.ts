// The near ground's relief: every texel's height, facing, stones and roots, painted once into a map that follows the eye
import { TILES } from '../../content/tiles';
import { SURFACE_RELIEF, SURFACES } from '../../content/surfaces';
import { surfaceTexture, TEX } from '../materials';
import { compile, loc, makeTexture } from './glUtil';
import { GPU_RELIEF, RELIEF_PAINT, RELIEF_SPAN } from './gpuReliefShader';

const G = GPU_RELIEF;
/** How far a change in one tile can show (m): a root's reach. */
const SPILL = G.roots.reach;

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

/** A box cut where the wrapping map's edge runs through it. */
export function boxesWrapped(b: Box): Box[] {
  const n = G.size / TEX;
  const cut = (lo: number, hi: number): [number, number][] => {
    const seam = (Math.floor(lo / n) + 1) * n;
    return seam < hi ? [[lo, seam], [seam, hi]] : [[lo, hi]];
  };
  return cut(b[1], b[3]).flatMap(([y0, y1]) => cut(b[0], b[2]).map(([x0, x1]): Box => [x0, y0, x1, y1]));
}

/** The next box to have painted: round the eye, inside the cells known, and no more than `grow` past what is there. */
export function boxNext(ex: number, ey: number, known: Box, had: Box | null): Box | null {
  const cx = Math.floor(ex);
  const cy = Math.floor(ey);
  const want = (r: number, k: Box): Box => [Math.max(cx - r, k[0]), Math.max(cy - r, k[1]), Math.min(cx + r, k[2]), Math.min(cy + r, k[3])];
  const near = want(G.begin, known);
  if (near[0] >= near[2] || near[1] >= near[3]) return null;
  // Far from what was painted (a jump): begin again at the eye.
  if (!had || had[0] > cx || had[1] > cy || had[2] <= cx || had[3] <= cy) return near;
  return want(G.reach, [Math.max(known[0], had[0] - G.grow), Math.max(known[1], had[1] - G.grow), Math.min(known[2], had[2] + G.grow), Math.min(known[3], had[3] + G.grow)]);
}

/** What the relief is painted from: the finest land level's tile codes. */
export interface ReliefGround {
  ox: number;
  oy: number;
  code: Uint8Array;
  codeTex: WebGLTexture;
  /** Goes up whenever a code changes. */
  codes: number;
}

const N = G.size / TEX;
const M = N - 1;

export class GpuRelief {
  private readonly tex: WebGLTexture;
  private readonly rise: WebGLTexture;
  private readonly how: WebGLTexture;
  private readonly fbo: WebGLFramebuffer;
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  /** Which tile each painted cell was painted as. */
  private readonly was = new Uint8Array(N * N);
  private codes = -1;
  private had: Box | null = null;
  /** Cells painted since the start (tests and the bench read it). */
  painted = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, RELIEF_PAINT.vs, RELIEF_PAINT.fs);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.tex = makeTexture(gl, gl.RGBA8, G.size, G.size, gl.RGBA, gl.UNSIGNED_BYTE);
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.rise = makeTexture(gl, gl.R8, 16 * TEX, 16 * TEX, gl.RED, gl.UNSIGNED_BYTE);
    this.how = makeTexture(gl, gl.RGBA8, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE);
    const { rise, how } = reliefTables();
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.rise);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16 * TEX, 16 * TEX, gl.RED, gl.UNSIGNED_BYTE, rise);
    gl.bindTexture(gl.TEXTURE_2D, this.how);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, how);
  }

  /** Paints the ground that came into reach and the ground whose tiles changed: most frames, nothing. */
  step(ex: number, ey: number, l: ReliefGround | null, cells: number): void {
    if (!l) return;
    const next = boxNext(ex, ey, [l.ox + SPILL, l.oy + SPILL, l.ox + cells - SPILL, l.oy + cells - SPILL], this.had);
    if (!next) return;
    const todo = boxesNew(next, this.had);
    const keep = this.had && todo[0] !== next ? next : null;
    const code = (x: number, y: number): number => l.code[(y - l.oy) * (cells + 1) + (x - l.ox)] as number;
    if (keep && this.codes !== l.codes) {
      const [c0, c1, c2, c3] = this.changed(keep, code);
      if (c0 < c2) todo.push([Math.max(next[0], c0 - SPILL), Math.max(next[1], c1 - SPILL), Math.min(next[2], c2 + SPILL), Math.min(next[3], c3 + SPILL)]);
    }
    this.codes = l.codes;
    this.had = next;
    if (todo.length === 0) return;
    for (const [x0, y0, x1, y1] of todo) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.was[(y & M) * N + (x & M)] = code(x, y);
    this.paint(todo, l);
  }

  /** The box round every cell of `b`, already painted, that is another tile now. */
  private changed(b: Box, code: (x: number, y: number) => number): Box {
    const had = this.had ?? b;
    const out: Box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let y = Math.max(b[1], had[1]); y < Math.min(b[3], had[3]); y++) {
      for (let x = Math.max(b[0], had[0]); x < Math.min(b[2], had[2]); x++) {
        if (this.was[(y & M) * N + (x & M)] === code(x, y)) continue;
        (out[0] = Math.min(out[0], x)), (out[1] = Math.min(out[1], y)), (out[2] = Math.max(out[2], x + 1)), (out[3] = Math.max(out[3], y + 1));
      }
    }
    return out;
  }

  private paint(boxes: Box[], l: ReliefGround): void {
    const gl = this.gl;
    const p = this.prog;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    ([['uCode', l.codeTex], ['uRise', this.rise], ['uHow', this.how]] as const).forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, p, name), i);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2i(loc(gl, p, 'uAt'), l.ox, l.oy);
    for (const b of boxes.flatMap(boxesWrapped)) {
      const [w, h] = [b[2] - b[0], b[3] - b[1]];
      if (w <= 0 || h <= 0) continue;
      this.painted += w * h;
      gl.uniform2i(loc(gl, p, 'uBox'), b[0] * TEX, b[1] * TEX);
      gl.viewport((b[0] & M) * TEX, (b[1] & M) * TEX, w * TEX, h * TEX);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** For a program that includes RELIEF_SHADER; `sun`: which way the sun or moon stands. */
  bind(p: WebGLProgram, unit: number, sun: readonly [number, number, number]): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(loc(gl, p, 'uRelief'), unit);
    const b = this.had ?? [0, 0, 0, 0];
    gl.uniform4f(loc(gl, p, 'uReliefBox'), b[0], b[1], b[2], b[3]);
    const s = Math.hypot(...sun) || 1;
    gl.uniform3f(loc(gl, p, 'uSunDir'), sun[0] / s, sun[1] / s, sun[2] / s);
  }
}

/** Per tile kind: its floor's heights (a TEX square each, 16 to a row), and spin, stones, roots showing, its own roots' reach. */
export function reliefTables(): { rise: Uint8Array; how: Uint8Array } {
  const side = 16 * TEX;
  const rise = new Uint8Array(side * side).fill(Math.round((G.down / RELIEF_SPAN) * 255));
  const how = new Uint8Array(256 * 4);
  const share = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let code = 0; code < 255; code++) {
    const t = TILES[code];
    if (!t) continue;
    const r = { ...SURFACE_RELIEF, ...SURFACES[t.floor]?.relief };
    how.set([SURFACES[t.floor]?.spin ? 255 : 0, share(r.stones), share(r.roots), share((t.roots ?? 0) / G.roots.reach)], code * 4);
    if (t.liquid) continue;
    surfaceTexture(t.floor).rise.forEach((cm, i) => {
      rise[(Math.floor(code / 16) * TEX + Math.floor(i / TEX)) * side + (code % 16) * TEX + (i % TEX)] = share((cm / 100 + G.down) / RELIEF_SPAN);
    });
  }
  return { rise, how };
}
