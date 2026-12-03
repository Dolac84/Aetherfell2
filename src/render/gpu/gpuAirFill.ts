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
import { CONTENT, GROUND_MAX, MOIST_CELL, MOIST_SHIFT, cloudPattern, groundCell, layerCover, layerEdge, moistCell, waterCell } from '../../content';
import type { WeatherState } from '../../types';
import { AirLevels, type AirLevel } from '../airLevels';
import { WrapGrid } from '../airGrids';
import { compile, loc } from './glUtil';

/** Cells of the coarse moisture grid along a side (600 m each: wider than the cloud range). */
const MOIST_N = 160;
/** A flat sheet is kept as a slab this tall (skyField's FLAT). */
const FLAT = 30;

/** GLSL for a drawer of the air (`uW[k]` = window corner and 1 + the texture row the level sits in): `airAt(p, k, c)` = the cell holding p (drifting frame) at level k, or at the first coarser
 * level that holds it (density, brightness, shadow share; zero outside them all); `c` = that cell's size. Uniforms set by `bind`. */
export const airLookup = (nl: number, n: number, tall: number): string => `
uniform highp sampler2DArray uAir; uniform vec4 uW[${nl}]; uniform float uCell, uCapZ;
vec4 airAt(vec3 p, int k, out vec3 c){
  for (; k < ${nl}; k++){
    float w = uCell * exp2(float(k)); c = vec3(w, w, min(w, uCapZ));
    vec4 W = uW[k]; if (W.w < 0.5) continue;
    ivec3 r = ivec3(floor(p / c)) - ivec3(W.xyz);
    if (r.x < 0 || r.y < 0 || r.z < 0 || r.x >= ${n} || r.y >= ${n} || r.z >= ${tall}) continue;
    return texelFetch(uAir, ivec3(r.x, (int(W.w) - 1) * ${n} + r.y, r.z), 0);
  }
  float w = uCell * exp2(float(${nl - 1})); c = vec3(w, w, min(w, uCapZ)); return vec4(0.0, 1.0, 0.0, 0.0);
}
// The same, read smoothly between cell centres (the texture filters across; heights mixed by hand), so clump edges are
// soft curves rather than cell blocks. Twice the reads of airAt.
vec4 airSoft(vec3 p, int k, out vec3 c){
  const float N = ${n}.0; const float T = ${tall}.0;
  for (; k < ${nl}; k++){
    float w = uCell * exp2(float(k)); c = vec3(w, w, min(w, uCapZ));
    vec4 W = uW[k]; if (W.w < 0.5) continue;
    vec3 f = p / c - W.xyz;
    if (f.x < 0.0 || f.y < 0.0 || f.z < 0.0 || f.x >= N || f.y >= N || f.z >= T) continue;
    vec2 uv = vec2(clamp(f.x, 0.5, N - 0.5) / N, ((W.w - 1.0) * N + clamp(f.y, 0.5, N - 0.5)) / (N * ${nl + 1}.0));
    float z = clamp(f.z - 0.5, 0.0, T - 1.0); float z0 = floor(z);
    return mix(texture(uAir, vec3(uv, z0)), texture(uAir, vec3(uv, min(z0 + 1.0, T - 1.0))), z - z0);
  }
  float w = uCell * exp2(float(${nl - 1})); c = vec3(w, w, min(w, uCapZ)); return vec4(0.0, 1.0, 0.0, 0.0);
}`;

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const fs = (nl: number): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2DArray uPat; uniform sampler2D uMoist, uWater, uGround;
uniform vec4 uA[${nl}], uB[${nl}], uC[${nl}], uD[${nl}], uV[${nl}]; uniform int uSeed[${nl}];
uniform vec3 uWin; uniform vec2 uCellSz, uDrift, uEye, uGrid; uniform float uZ, uRow, uWaterSpan;
uniform vec4 uRainF; // rain: where a cloud starts to rain (this air's wetness), veil density, veil brightness, strength (0: dry air)
out vec4 o;
float pat(float u, float v, int l){ return texture(uPat, vec3((u + 0.5) / 256.0, (v + 0.5) / 256.0, float(l))).r; }
float mixed(float u, float v, int l){ return pat(u, v, l) * 0.62 + pat(u * 0.577 + 17.3, v * 0.577 + 5.1, l) * 0.38; }
float colDens(int l, float t, vec2 pd){
  vec4 A = uA[l]; float k = (mixed(pd.x / (A.z * A.w) * 64.0, pd.y / A.z * 64.0, l) - t) / uB[l].x;
  return k <= 0.0 ? 0.0 : k >= 1.0 ? 1.0 : k * k * (3.0 - 2.0 * k);
}
// Round lumps in 3D, the same size up as across (skyField lumps; hash3 matches skyField's bit for bit).
float hash3(ivec3 p, int seed){
  uint h = (uint(p.x) * 0x8da6b343u) ^ (uint(p.y) * 0xd8163841u) ^ (uint(p.z) * 0xcb1ab31fu) ^ (uint(seed) * 0x165667b1u);
  h = (h ^ (h >> 13u)) * 0x5bd1e995u; h ^= h >> 15u; return float(h >> 8u) / 16777216.0;
}
float noise3(vec3 q, int seed){
  vec3 i = floor(q), f = q - i; f = f * f * (3.0 - 2.0 * f); ivec3 n = ivec3(i);
  return mix(mix(mix(hash3(n, seed), hash3(n + ivec3(1, 0, 0), seed), f.x), mix(hash3(n + ivec3(0, 1, 0), seed), hash3(n + ivec3(1, 1, 0), seed), f.x), f.y),
             mix(mix(hash3(n + ivec3(0, 0, 1), seed), hash3(n + ivec3(1, 0, 1), seed), f.x), mix(hash3(n + ivec3(0, 1, 1), seed), hash3(n + ivec3(1, 1, 1), seed), f.x), f.y), f.z);
}
float lumps(int l, vec2 pd, float z){
  vec4 A = uA[l]; vec3 q = vec3(pd.x / (A.z * A.w), pd.y / A.z, z / A.z); int s = uSeed[l];
  return noise3(q * 6.0, s) * 0.65 + noise3(q * 14.0 + vec3(17.5, 3.25, 0.0), s + 1) * 0.35;
}
// A heap: flat base, a rounded top rising toward the thick middle (skyField shape), round lumps, tops leaning a little with height.
float shape(int l, float t, vec2 pd, float hf, float z){
  vec4 A = uA[l]; vec4 B = uB[l]; vec2 sp = pd + vec2(hf * A.z * 0.05, 0.0);
  float m = mixed(sp.x / (A.z * A.w) * 64.0, sp.y / A.z * 64.0, l);
  float k = (m - t) / B.x; if (k <= 0.0) return 0.0;
  float d = k >= 1.0 ? 1.0 : k * k * (3.0 - 2.0 * k);
  float r = min(1.0, (m - t) / (B.x + 0.25));
  float e = (1.0 - B.y + B.y * r * (2.0 - r) - hf) / 0.22 + (lumps(l, pd, z) - 0.5) * B.z; if (e <= 0.0) return 0.0;
  return min(1.0, d * 1.15) * (e >= 1.0 ? 1.0 : e * e * (3.0 - 2.0 * e)) * min(1.0, hf / 0.05);
}
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec3 g = uWin + vec3(float(px.x), float(px.y) - uRow, uZ);
  float cell = uCellSz.x, cz = uCellSz.y; float z0 = g.z * cz, z1 = z0 + cz;
  vec2 c = (g.xy + 0.5) * cell;
  float dens = 0.0, lite = 0.0, shad = 0.0;
  for (int l = 0; l < ${nl}; l++){
    vec4 A = uA[l]; vec4 B = uB[l]; vec4 C = uC[l]; vec4 D = uD[l]; vec4 V = uV[l];
    // The lowest base and highest top any cloud of the layer reaches (the land's lift: dry, ground, grow).
    float LO = A.x - V.x, HI = A.x + V.x + V.y * ${GROUND_MAX}.0 + A.y * (1.0 + V.z);
    // A rain layer also reaches the cells below its base (the rain falling from it).
    bool rains = D.w > 0.5 && uRainF.w > 0.0 && z0 < A.x + V.x + V.y * ${GROUND_MAX}.0;
    if (C.x > 1e8 || HI <= z0 || (LO >= z1 && !rains)) continue;
    // A cell wider than a quarter of the shapes averages 2 x 2 spots, so far clouds thin out instead of flickering.
    int sub = cell * 4.0 > A.z ? 2 : 1; float fsub = float(sub);
    for (int sy = 0; sy < sub; sy++) for (int sx = 0; sx < sub; sx++){
      vec2 pd = c + ((vec2(float(sx), float(sy)) + 0.5) / fsub - 0.5) * cell; vec2 wp = pd + uDrift;
      float wat = C.z > 0.0 ? texture(uWater, wp / uWaterSpan).r * (1.0 - smoothstep(0.35, 0.45, length(wp - uEye) / uWaterSpan)) : 0.0;
      float mo = texture(uMoist, wp / uGrid.x).r, gr = texture(uGround, wp / uGrid.x).r * ${GROUND_MAX}.0;
      float t = C.x - C.y * (mo - 0.5) - C.z * wat - V.w * gr / 1000.0;
      // This cloud's own base and thickness, as the land under it sets them (skyField slab): dry land lifts the base, hills raise it and feed it.
      float lo = A.x + V.x * (0.5 - mo) * 2.0 + V.y * gr, th = A.y * (1.0 + V.z * clamp((mo - 0.5) * 2.0 + gr / 600.0, -1.0, 1.0));
      float a = max(lo, z0), b = min(lo + th, z1); float share = max(0.0, b - a) / cz;
      // A tall cell averages its height through the layer (up to 4 heights), so far levels' flat cells keep the heaps' shape on average.
      int nh = b <= a ? 0 : D.z > 0.5 ? 1 : clamp(int(ceil((b - a) / (th * 0.12))), 1, 4); float fh = float(nh);
      for (int h = 0; h < nh; h++){
        float hf = (a + (b - a) * (float(h) + 0.5) / fh - lo) / th;
        float d = (D.z > 0.5 ? colDens(l, t, pd) : shape(l, t, pd, hf, lo + hf * th)) * B.w * share / (fsub * fsub * fh);
        dens += d; lite += d * C.w * (1.0 - D.x * (1.0 - hf)); shad += d * D.y;
      }
      // Rain from a cloud wet enough (skyField rainFrom): a grey veil from its base down, casting no shadow.
      if (rains && z0 < lo){
        float r = clamp((colDens(l, t, pd) - uRainF.x) / (1.0 - uRainF.x), 0.0, 1.0) * uRainF.w;
        float v = uRainF.y * r * (min(lo, z1) - z0) / cz / (fsub * fsub);
        dens += v; lite += v * uRainF.z;
      }
    }
  }
  o = vec4(min(dens, 1.0), dens > 0.0 ? min(1.0, lite / dens) : 1.0, min(shad, 1.0), 1.0);
}`;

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
