// Cloud maps on the graphics card: every sky layer's column over the land, in wrapped 2D maps round the eye (no 3D cells).
/**
 * One texture array holds, for each map size (`SkyDef.look.map`, fine near the eye, coarse to the horizon) and each
 * layer, the layer's column over each texel of the wind's drifting frame (gpuSkyMapShader MAP_FS = skyField `column`).
 * A texel's slot is its cell index mod the map size, so as the eye moves only the strips that come into reach are drawn;
 * a band of `look.rows` rows a frame is redrawn too, so the slowly changing air mass and the land's moisture are always
 * current without any whole rebuild (nothing pops). The cloud march, the sun's rays and the light pass all read these
 * maps (SKY_READ), so what you see, the shadows on the land and the rain the sim feels come from one rule.
 */
import { CONTENT, LUMP_SEED, LUMP_WRAP, MOIST_CELL, MOIST_SHIFT, cloudPattern, groundCell, hash3, layerSpan, levelTable, lumpShift, moistCell, seasonWet, waterCell, type AirGrid } from '../../content';
import type { WeatherState } from '../../types';
import type { Env } from '../lighting';
import { WrapGrid } from '../airGrids';
import type { JobPool } from '../../jobs/jobPool';
import { laneOf } from '../../jobs/lanes';
import { compile, loc } from './glUtil';
import { GpuSkyBlocks, blocksGlsl } from './gpuSkyBlocks';
import { LUMP_N, MAP_FS, MAP_VS, SKY_READ } from './gpuSkyMapShader';

/** Cells of the coarse moisture grid along a side (600 m each: wider than the cloud range). */
const MOIST_N = 160;

interface Ring { cell: number; ox: number; oy: number; built: boolean }

export class GpuSkyMap {
  readonly nl = CONTENT.sky.layers.length;
  readonly nr = CONTENT.sky.look.map.length;
  private readonly n = CONTENT.sky.look.size;
  private readonly tex: WebGLTexture;
  private readonly lump: WebGLTexture;
  private readonly pat: WebGLTexture;
  private readonly levels: WebGLTexture;
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private readonly blocks: GpuSkyBlocks;
  private eye = { x: 0, y: 0 };
  private readonly moist = new WrapGrid(MOIST_N, MOIST_CELL, moistCell);
  private readonly ground = new WrapGrid(MOIST_N, MOIST_CELL, groundCell);
  private readonly water = new WrapGrid(CONTENT.sky.damp.count, CONTENT.sky.damp.cell, waterCell);
  private readonly gridTex: WebGLTexture[];
  private readonly sent = [-1, -1, -1];
  private readonly rings: Ring[];
  private row = 0;
  private drift = [0, 0];
  private slant = [0, 0, 0];
  /** Each layer's span and look, as SKY_READ and MAP_FS take them. */
  private readonly LA: number[] = [];
  private readonly LB: number[] = [];
  private readonly LC: number[] = [];
  private readonly LE: number[] = [];

  constructor(private readonly gl: WebGL2RenderingContext) {
    const S = CONTENT.sky;
    const n = this.n;
    this.prog = compile(gl, MAP_VS, MAP_FS(this.nl));
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.blocks = new GpuSkyBlocks(gl, n, this.nl, this.nr);
    // Half floats where the GPU can draw into them (8-bit edges terrace faint cloud).
    const fine = gl.getExtension('EXT_color_buffer_float') !== null;
    this.tex = this.array(fine ? gl.RGBA16F : gl.RGBA8, n, n, this.nr * this.nl, gl.RGBA, fine ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null, gl.REPEAT);
    const P = 256;
    const pats = new Float32Array(P * P * this.nl);
    S.layers.forEach((l, i) => pats.set(cloudPattern(l), i * P * P));
    this.pat = this.array(gl.R16F, P, P, this.nl, gl.RED, gl.FLOAT, pats, gl.REPEAT);
    const lv = new Float32Array(101 * this.nl);
    S.layers.forEach((l, i) => lv.set(levelTable(l), i * 101));
    this.levels = this.tex2(gl.R16F, 101, this.nl, gl.RED, gl.FLOAT, lv, gl.CLAMP_TO_EDGE);
    // The repeating lump noise, the same hashes as skyField noise3 with LUMP_WRAP.
    const L = LUMP_N;
    if (L !== LUMP_WRAP) throw new Error('lump size');
    const lumps = new Float32Array(L * L * L);
    for (let k = 0; k < L; k++) for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) lumps[(k * L + j) * L + i] = hash3(i, j, k, LUMP_SEED);
    this.lump = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_3D, this.lump);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.REPEAT);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, L, L, L, 0, gl.RED, gl.FLOAT, lumps);
    this.gridTex = [MOIST_N, S.damp.count, MOIST_N].map((g) => this.tex2(gl.R8, g, g, gl.RED, gl.UNSIGNED_BYTE, null, gl.REPEAT));
    this.rings = S.look.map.map((cell) => ({ cell, ox: 0, oy: 0, built: false }));
    for (const l of S.layers) {
      const [lo, hi] = layerSpan(l);
      const flat = (l.thickness ?? 0) <= 0;
      const th = (flat ? 30 : l.thickness ?? 0) * (1 + (l.land?.grow ?? 0));
      this.LA.push(lo, hi - lo, th, l.scale);
      this.LB.push(Math.max(0.01, l.softness), flat ? -1 : l.tower ?? 0, l.billow ?? 0.6, l.opacity);
      this.LC.push((l.tint[0] + l.tint[1] + l.tint[2]) / 765, l.belly, l.shadow, l.rain ? 1 : 0);
      this.LE.push(...lumpShift(l), l.stretch ?? 1);
    }
  }

  private array(internal: number, w: number, h: number, d: number, fmt: number, type: number, data: ArrayBufferView | null, wrap: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, wrap);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, internal, w, h, d, 0, fmt, type, data);
    return t;
  }

  private tex2(internal: number, w: number, h: number, fmt: number, type: number, data: ArrayBufferView | null, wrap: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, wrap);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, fmt, type, data);
    return t;
  }

  /** Highest top any layer reaches (metres). */
  get top(): number {
    let t = 0;
    for (let i = 0; i < this.nl; i++) t = Math.max(t, (this.LA[i * 4] ?? 0) + (this.LA[i * 4 + 1] ?? 0));
    return t;
  }

  /** The GLSL of SKY_READ for these maps. */
  get glsl(): string {
    return SKY_READ(this.nl, this.nr);
  }

  /** The GLSL that tells clear air from cloudy a block at a time (after `glsl`). */
  get blockGlsl(): string {
    return blocksGlsl(this.nl, this.nr, this.n);
  }

  bindBlocks(p: WebGLProgram, unit: number): void {
    this.blocks.bind(p, unit);
  }

  /** Fills the grids on the worker cores from now on (the world's seed names the land; null: keep filling here). */
  useJobs(pool: JobPool, seed: () => number | null): void {
    const grids: [WrapGrid, AirGrid][] = [[this.moist, 'moist'], [this.ground, 'ground'], [this.water, 'water']];
    let asked = 0;
    for (const [g, kind] of grids) {
      g.filler = (cells, done) => {
        const s = seed();
        if (s === null) return;
        pool.ask('airCells', `air:${kind}:${asked++}`, { seed: s, kind, cells }, 0, laneOf(this.eye.x, this.eye.y), done);
      };
    }
  }

  /** Keeps the maps current round the eye: strips that came into reach, then one band of rows. `on`: shadows cast (open sky). */
  update(w: WeatherState, env: Env, eye: { x: number; y: number }, on: boolean): void {
    const gl = this.gl;
    const S = CONTENT.sky;
    const ll = Math.hypot(env.lx, env.ly, env.lz) || 1;
    const lz = Math.max(0.12, env.lz / ll);
    this.slant = [env.lx / ll / lz, env.ly / ll / lz, on ? 1 : 0];
    this.eye = eye;
    this.moist.update(eye.x, eye.y, 0.6);
    this.water.update(eye.x, eye.y, 0.8);
    this.ground.update(eye.x, eye.y, 0.4);
    [this.moist, this.water, this.ground].forEach((g, i) => {
      if (g.version === this.sent[i]) return;
      this.sent[i] = g.version;
      gl.bindTexture(gl.TEXTURE_2D, this.gridTex[i] ?? null);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, g.n, g.n, gl.RED, gl.UNSIGNED_BYTE, g.data);
    });
    const dx = w.drift?.x ?? 0;
    const dy = w.drift?.y ?? 0;
    this.drift = [dx, dy];
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    const units: [number, string, WebGLTexture][] = [[gl.TEXTURE_2D_ARRAY, 'uPat', this.pat], [gl.TEXTURE_2D, 'uMoist', this.gridTex[0] as WebGLTexture], [gl.TEXTURE_2D, 'uWater', this.gridTex[1] as WebGLTexture], [gl.TEXTURE_2D, 'uGround', this.gridTex[2] as WebGLTexture], [gl.TEXTURE_2D, 'uLevels', this.levels]];
    units.forEach(([kind, nm, t], i) => {
      gl.activeTexture(gl.TEXTURE4 + i);
      gl.bindTexture(kind, t);
      gl.uniform1i(loc(gl, p, nm), 4 + i);
    });
    gl.activeTexture(gl.TEXTURE0);
    const M = S.mass;
    gl.uniform4f(loc(gl, p, 'uMass'), M.scale, M.change, M.contrast, M.bias + seasonWet(w));
    gl.uniform2f(loc(gl, p, 'uMassS'), M.storm, M.seed);
    gl.uniform1f(loc(gl, p, 'uHold'), w.hold ?? -1);
    gl.uniform1f(loc(gl, p, 'uTime'), w.day + w.time);
    gl.uniform2f(loc(gl, p, 'uDrift'), dx, dy);
    gl.uniform2f(loc(gl, p, 'uEye'), eye.x, eye.y);
    gl.uniform1i(loc(gl, p, 'uN'), this.n);
    gl.uniform1f(loc(gl, p, 'uMoistSpan'), MOIST_N * MOIST_CELL);
    gl.uniform1f(loc(gl, p, 'uWaterSpan'), S.damp.count * S.damp.cell);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.enable(gl.SCISSOR_TEST);
    const n = this.n;
    const rows = S.look.rows;
    const redrawn: [number, number, number, number][][] = [];
    gl.viewport(0, 0, n, n);
    this.rings.forEach((R, r) => {
      const ox = Math.floor((eye.x - dx) / R.cell) - n / 2;
      const oy = Math.floor((eye.y - dy) / R.cell) - n / 2;
      const rects: [number, number, number, number][] = [];
      if (!R.built || Math.abs(ox - R.ox) > n / 4 || Math.abs(oy - R.oy) > n / 4) rects.push([0, 0, n, n]);
      else {
        // Columns and rows that came into reach (cell ranges of the new window), drawn into their wrapped slots.
        if (ox !== R.ox) this.span(ox > R.ox ? R.ox + n : ox, ox > R.ox ? ox + n : R.ox, (a, len) => rects.push([a, 0, len, n]));
        if (oy !== R.oy) this.span(oy > R.oy ? R.oy + n : oy, oy > R.oy ? oy + n : R.oy, (a, len) => rects.push([0, a, n, len]));
        rects.push([0, this.row, n, Math.min(rows, n - this.row)]);
      }
      redrawn.push(rects);
      R.ox = ox;
      R.oy = oy;
      R.built = true;
      gl.uniform2i(loc(gl, p, 'uO'), ox, oy);
      gl.uniform2i(loc(gl, p, 'uOm'), ((ox % n) + n) % n, ((oy % n) + n) % n);
      gl.uniform1f(loc(gl, p, 'uCell'), R.cell);
      S.layers.forEach((l, li) => {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tex, 0, r * this.nl + li);
        const flat = (l.thickness ?? 0) <= 0;
        gl.uniform1i(loc(gl, p, 'uL'), li);
        gl.uniform4f(loc(gl, p, 'uP0'), l.height, flat ? 30 : l.thickness ?? 0, l.scale, l.stretch ?? 1);
        gl.uniform4f(loc(gl, p, 'uP1'), Math.max(0.01, l.softness), (l.wet ?? 0) * MOIST_SHIFT, (l.water ?? 0) * S.damp.shift, l.land?.hills ?? 0);
        gl.uniform4f(loc(gl, p, 'uP2'), l.land?.dry ?? 0, l.land?.ground ?? 0, l.land?.grow ?? 0, flat ? 1 : 0);
        gl.uniform4f(loc(gl, p, 'uCov'), l.cover.base, l.cover.perCloud, l.cover.perRain, 0);
        gl.uniform3f(loc(gl, p, 'uSpan'), this.LA[li * 4] ?? 0, this.LA[li * 4 + 1] ?? 1, this.LA[li * 4 + 2] ?? 1);
        for (const [x, y, rw, rh] of rects) {
          if (rw <= 0 || rh <= 0) continue;
          gl.scissor(x, y, rw, rh);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
      });
    });
    redrawn.forEach((rects, r) => this.blocks.update(this.tex, this.LA, r, rects));
    this.row = (this.row + rows) % n;
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.DEPTH_TEST);
  }

  /** Calls `fn(slot, count)` for the wrapped slots of cells i0..i1 (at most two runs). */
  private span(i0: number, i1: number, fn: (a: number, len: number) => void): void {
    const n = this.n;
    const len = Math.min(n, i1 - i0);
    const a = ((i0 % n) + n) % n;
    if (a + len <= n) fn(a, len);
    else {
      fn(a, n - a);
      fn(0, a + len - n);
    }
  }

  /** Binds the maps (units `unit` and `unit + 1`) and their uniforms for a program that includes `glsl`. */
  bind(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    const S = CONTENT.sky;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.uniform1i(loc(gl, p, 'uMap'), unit);
    gl.activeTexture(gl.TEXTURE0 + unit + 1);
    gl.bindTexture(gl.TEXTURE_3D, this.lump);
    gl.uniform1i(loc(gl, p, 'uLump'), unit + 1);
    gl.activeTexture(gl.TEXTURE0);
    const n = this.n;
    gl.uniform4fv(loc(gl, p, 'uRing'), this.rings.flatMap((R) => [(R.ox + n / 2) * R.cell, (R.oy + n / 2) * R.cell, R.built ? (n / 2 - 2) * R.cell : 0, R.cell * n]));
    gl.uniform4fv(loc(gl, p, 'uLA'), this.LA);
    gl.uniform4fv(loc(gl, p, 'uLB'), this.LB);
    gl.uniform4fv(loc(gl, p, 'uLC'), this.LC);
    gl.uniform4fv(loc(gl, p, 'uLE'), this.LE);
    gl.uniform2f(loc(gl, p, 'uDrift'), this.drift[0] ?? 0, this.drift[1] ?? 0);
    gl.uniform4f(loc(gl, p, 'uShadeS'), this.slant[0] ?? 0, this.slant[1] ?? 0, this.slant[2] ?? 0, S.shade.ext);
    gl.uniform1f(loc(gl, p, 'uShadeFloor'), S.shade.floor);
  }
}
