// Fills the air cells on the graphics card: every sky layer into one stack of 3D cell levels, by the skyField rule.
/**
 * The levels (render/airLevels.ts) live in one texture array of n-row bands, one array layer per cell height, plus one
 * spare band. An empty level is built whole at once; a rebuild is drawn into the spare band `air.slices` layers a frame
 * and swapped in whole when done (the old band becomes the spare), so nothing is ever seen half built, no frame pays
 * for a whole level, and nothing is read back. The shader is content/skyField.ts `airColumn` in GLSL: the same layer patterns (uploaded once), the same
 * cloud edge per layer (`layerEdge`, set each frame from the weather), the land's moisture and open water close by
 * (render/airGrids.ts, read from the same cached cells), so the sky drawn matches the rain and the in-cloud fog. Each
 * cell keeps density, brightness and how much of it casts a shadow (by each layer's `shadow`).
 */
import { CONTENT, MOIST_CELL, MOIST_SHIFT, cloudPattern, groundCell, layerCover, layerEdge, moistCell, waterCell } from '../../content';
import type { WeatherState } from '../../types';
import { AirLevels, type AirLevel } from '../airLevels';
import { WrapGrid } from '../airGrids';
import { compile, loc } from './glUtil';
import { FLAT, VS, airLookup, fs } from './gpuAirShader';

// The GLSL lives in gpuAirShader.ts; `airLookup` is kept exported here for the passes that include it.
export { airLookup } from './gpuAirShader';

/** Cells of the coarse moisture grid along a side (600 m each: wider than the cloud range). */
const MOIST_N = 160;

export class GpuAirFill {
  readonly levels = new AirLevels();
  /** RGBA8 array: density, brightness, shadow share; n-row bands (one per level and a spare), one layer per cell height. */
  readonly tex: WebGLTexture;
  /** Each level's window corner in whole cells (x, y, z) and 1 + its band once built (0 before). */
  readonly win: Float32Array;
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private readonly pat: WebGLTexture;
  private readonly moist = new WrapGrid(MOIST_N, MOIST_CELL, moistCell);
  private readonly ground = new WrapGrid(MOIST_N, MOIST_CELL, groundCell);
  private readonly groundTex: WebGLTexture;
  private readonly water = new WrapGrid(CONTENT.sky.damp.count, CONTENT.sky.damp.cell, waterCell);
  private readonly moistTex: WebGLTexture;
  private readonly waterTex: WebGLTexture;
  private readonly sent = [-1, -1, -1];
  /** The band free for the next rebuild, and the rebuilds being drawn (oldest first; layers drawn so far). */
  private spare: number;
  private readonly jobs: { lv: AirLevel; ox: number; oy: number; oz: number; dx: number; dy: number; z: number }[] = [];

  constructor(private readonly gl: WebGL2RenderingContext) {
    const L = this.levels;
    const nl = L.levels.length;
    const layers = CONTENT.sky.layers;
    this.prog = compile(gl, VS, fs(layers.length));
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.win = new Float32Array(nl * 4);
    this.spare = nl;
    // Half floats where the GPU can draw into them: 8-bit density cut faint cloud into steps of 1/255, and the cloud's edge
    // followed those steps (rings and terraces). LINEAR only for airSoft; airAt fetches whole cells.
    const fine = gl.getExtension('EXT_color_buffer_float') !== null;
    this.tex = this.array(fine ? gl.RGBA16F : gl.RGBA8, L.n, L.n * (nl + 1), L.tall, gl.RGBA, fine ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null, gl.LINEAR, gl.CLAMP_TO_EDGE);
    const N = 256;
    const pats = new Float32Array(N * N * layers.length);
    layers.forEach((l, i) => pats.set(cloudPattern(l), i * N * N));
    this.pat = this.array(gl.R16F, N, N, layers.length, gl.RED, gl.FLOAT, pats, gl.LINEAR, gl.REPEAT);
    this.moistTex = this.grid(MOIST_N);
    this.waterTex = this.grid(CONTENT.sky.damp.count);
    this.groundTex = this.grid(MOIST_N);
  }

  private array(internal: number, w: number, h: number, d: number, fmt: number, type: number, data: ArrayBufferView | null, filter: number, wrap: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, filter);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, wrap);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, internal, w, h, d, 0, fmt, type, data);
    return t;
  }

  /** A wrapped (repeating), smoothly read byte grid. */
  private grid(n: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    return t;
  }

  /** The GLSL of `airLookup` for these levels. */
  get glsl(): string {
    return airLookup(this.levels.levels.length, this.levels.n, this.levels.tall);
  }

  /** Binds the air for a program that includes `glsl`. */
  bind(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    const L = this.levels;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.uniform1i(loc(gl, p, 'uAir'), unit);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4fv(loc(gl, p, 'uW'), this.win);
    gl.uniform1f(loc(gl, p, 'uCell'), CONTENT.sky.air.cell);
    gl.uniform1f(loc(gl, p, 'uCapZ'), L.levels[L.levels.length - 1]?.cellZ ?? 1);
  }

  /** Fills the moisture, water and ground grids a little, then rebuilds the levels that are due (whole, this frame). */
  update(w: WeatherState, ex: number, ey: number, ez: number, time: number): void {
    const gl = this.gl;
    this.moist.update(ex, ey, 0.6);
    this.water.update(ex, ey, 0.8);
    this.ground.update(ex, ey, 0.4);
    [this.moist, this.water, this.ground].forEach((g, i) => {
      if (g.version === this.sent[i]) return;
      this.sent[i] = g.version;
      gl.bindTexture(gl.TEXTURE_2D, [this.moistTex, this.waterTex, this.groundTex][i] ?? null);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, g.n, g.n, gl.RED, gl.UNSIGNED_BYTE, g.data);
    });
    // Empty levels are built whole at once (only at the start); rebuilds queue and are drawn a few layers a frame.
    const due = this.levels.plan(w, ex, ey, ez, time, this.jobs.length > 0);
    for (const lv of due) if (this.win[lv.k * 4 + 3]) this.jobs.push({ lv, ox: lv.ox, oy: lv.oy, oz: lv.oz, dx: lv.dx, dy: lv.dy, z: 0 });
    const whole = due.filter((lv) => !this.win[lv.k * 4 + 3]);
    if (!whole.length && !this.jobs.length) return;
    const p = this.prog;
    const S = CONTENT.sky;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    const units: [number, string, number, WebGLTexture][] = [[gl.TEXTURE_2D_ARRAY, 'uPat', 4, this.pat], [gl.TEXTURE_2D, 'uMoist', 5, this.moistTex], [gl.TEXTURE_2D, 'uWater', 6, this.waterTex], [gl.TEXTURE_2D, 'uGround', 7, this.groundTex]];
    for (const [kind, nm, u, t] of units) {
      gl.activeTexture(gl.TEXTURE0 + u);
      gl.bindTexture(kind, t);
      gl.uniform1i(loc(gl, p, nm), u);
    }
    gl.activeTexture(gl.TEXTURE0);
    const A: number[] = [], B: number[] = [], C: number[] = [], D: number[] = [], V: number[] = [];
    for (const l of S.layers) {
      const cover = layerCover(l, w);
      const flat = (l.thickness ?? 0) <= 0;
      A.push(l.height, flat ? FLAT : l.thickness ?? 0, l.scale, l.stretch ?? 1);
      B.push(Math.max(0.01, l.softness), l.tower ?? 0, l.billow ?? 0.6, l.opacity);
      C.push(cover > 0 ? layerEdge(l, cover) : 1e9, (l.wet ?? 0) * MOIST_SHIFT, (l.water ?? 0) * S.damp.shift, (l.tint[0] + l.tint[1] + l.tint[2]) / 765);
      D.push(l.belly * (0.55 + 0.45 * w.rain), l.shadow, flat ? 1 : 0, l.rain ? 1 : 0);
      V.push(l.land?.dry ?? 0, l.land?.ground ?? 0, l.land?.grow ?? 0, l.land?.hills ?? 0);
    }
    gl.uniform4fv(loc(gl, p, 'uA'), A);
    gl.uniform4fv(loc(gl, p, 'uB'), B);
    gl.uniform4fv(loc(gl, p, 'uC'), C);
    gl.uniform4fv(loc(gl, p, 'uD'), D);
    gl.uniform4fv(loc(gl, p, 'uV'), V);
    gl.uniform1iv(loc(gl, p, 'uSeed'), S.layers.map((l) => l.seed));
    const wr = w.rain > 0.01 ? w.rain : 0;
    gl.uniform4f(loc(gl, p, 'uRainF'), S.rain.from * (1 - 0.4 * wr), S.rain.veil, S.rain.lite, wr > 0 ? 0.4 + 0.6 * wr : 0);
    gl.uniform2f(loc(gl, p, 'uEye'), ex, ey);
    gl.uniform2f(loc(gl, p, 'uGrid'), MOIST_N * MOIST_CELL, 0);
    gl.uniform1f(loc(gl, p, 'uWaterSpan'), S.damp.count * S.damp.cell);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    for (const lv of whole) {
      this.draw(lv, lv.k, 0, this.levels.tall);
      this.win.set([lv.ox, lv.oy, lv.oz, lv.k + 1], lv.k * 4);
    }
    const job = this.jobs[0];
    if (job) {
      const z1 = Math.min(this.levels.tall, job.z + S.air.slices);
      this.draw(job, this.spare, job.z, z1);
      job.z = z1;
      if (z1 >= this.levels.tall) {
        const k = job.lv.k;
        const old = (this.win[k * 4 + 3] as number) - 1;
        this.win.set([job.ox, job.oy, job.oz, this.spare + 1], k * 4);
        this.spare = old;
        this.jobs.shift();
      }
    }
    gl.enable(gl.DEPTH_TEST);
  }

  /** Draws cell layers z0..z1 of a level's window into texture band `row`. */
  private draw(c: { lv: AirLevel; ox: number; oy: number; oz: number; dx: number; dy: number } | AirLevel, row: number, z0: number, z1: number): void {
    const gl = this.gl;
    const p = this.prog;
    const lv = 'lv' in c ? c.lv : c;
    const n = this.levels.n;
    gl.uniform3f(loc(gl, p, 'uWin'), c.ox, c.oy, c.oz);
    gl.uniform2f(loc(gl, p, 'uCellSz'), lv.cell, lv.cellZ);
    gl.uniform2f(loc(gl, p, 'uDrift'), c.dx, c.dy);
    gl.uniform1f(loc(gl, p, 'uRow'), row * n);
    gl.viewport(0, row * n, n, n);
    for (let z = z0; z < z1; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tex, 0, z);
      gl.uniform1f(loc(gl, p, 'uZ'), z);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
}
