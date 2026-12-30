// Surface fog on the graphics card: a stable-fluid grid over the solid field round the eye, kept out of walls, drawn as a sheet on the ground.
import { CONTENT, airMoisture, sunHeight } from '../../content';
import type { ReadonlyTiles, WeatherState } from '../../types';
import { waterNear } from '../airFog';
import type { Env } from '../env';
import { MAX_STIRS, type FogStirs } from '../vfx/fogStirs';
import type { GpuClouds } from './gpuClouds';
import { fogAtGlsl } from './gpuCloudsShader';
import type { GpuLight } from './gpuLight';
import type { Ripples } from './gpuWater';
import type { GpuSolid } from './gpuSolid';
import { ADV_FS, CURL_FS, DENS_FS, DIV_FS, FOG_N, FOG_VS, GRAD_FS, MEAN_FS, MEAN_N, PACK_FS, SHEET_STEP, SIDES_FS, SOLVE_FS, VEL_FS, WALLS_FS } from './gpuSurfaceFogShader';
import { SHEET_FS, SHEET_VS } from './gpuSurfaceFogSheet';
import { compile, loc, makeTexture } from './glUtil';

const F = CONTENT.surfaceFog;
/** The fog's own small field round the eye (inside the solid field), moved in steps of this many metres. */
const SPAN = F.span;
const MOVE = 2;
/** Sheet vertices across. */
const G = Math.round(SPAN / SHEET_STEP);
/** The CPU's share of where fog lies, in coarse squares over the field. */
const AMOUNT = 2;
const AN = SPAN / AMOUNT;
/** Frames between refreshes of that share. */
const AMOUNT_EVERY = 15;
/** Seconds the sim keeps running after the last fog was wanted, so fog thins away instead of vanishing. */
const LINGER = 20;

type Tex = WebGLTexture;

export class GpuSurfaceFog {
  private readonly ok: boolean;
  private readonly walls: Tex;
  /** Where the banks' pattern has drifted (x, y m) and how far it has reshaped (z). */
  private readonly bank = new Float32Array(3);
  private readonly vel: [Tex, Tex];
  private readonly den: [Tex, Tex];
  private readonly pr: [Tex, Tex];
  /** The solve's sources and walls, four cells a texel. */
  private readonly packed: Tex;
  private readonly sides: Tex;
  private readonly aux: Tex;
  private readonly fwd: Tex;
  private readonly mean: Tex;
  private readonly amountTex: Tex;
  /** Water depth over the ground per metre of the field, so the sheet floats on water. */
  private readonly depthTex: Tex;
  private readonly depth = new Float32Array((SPAN + 1) * (SPAN + 1));
  private readonly amount = new Uint8Array(AN * AN);
  private readonly fbo: WebGLFramebuffer;
  private readonly vao: WebGLVertexArrayObject;
  private readonly sheet: WebGLVertexArrayObject;
  private readonly sheetCount: number;
  private readonly progs: Record<'walls' | 'curl' | 'vel' | 'div' | 'pack' | 'sides' | 'solve' | 'grad' | 'adv' | 'mean' | 'dens' | 'draw', WebGLProgram>;
  private readonly water = waterNear(SPAN);
  private readonly stirsLocal = new Float32Array(MAX_STIRS * 8);
  private ox = NaN;
  private oy = NaN;
  private frame = 0;
  private wanted = 0;
  private lastWant = -1e9;
  private drawn = false;
  private lastTime = 0;
  private realm = '';
  private readonly wind = { x: 0, y: 0 };
  private airLive = false;

  constructor(private readonly gl: WebGL2RenderingContext, clouds: GpuClouds) {
    this.ok = gl.getExtension('EXT_color_buffer_float') !== null;
    const mk = (internal: number, fmt: number, linear: boolean, n = FOG_N): Tex => {
      const t = makeTexture(gl, internal, n, n, fmt, internal === gl.R8 ? gl.UNSIGNED_BYTE : gl.HALF_FLOAT);
      if (linear) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      return t;
    };
    this.walls = makeTexture(gl, gl.RGBA8, FOG_N, FOG_N, gl.RGBA, gl.UNSIGNED_BYTE);
    this.vel = [mk(gl.RG16F, gl.RG, true), mk(gl.RG16F, gl.RG, true)];
    this.den = [mk(gl.RG16F, gl.RG, true), mk(gl.RG16F, gl.RG, true)];
    const four = FOG_N / 2;
    this.pr = [mk(gl.RGBA16F, gl.RGBA, false, four), mk(gl.RGBA16F, gl.RGBA, false, four)];
    this.packed = mk(gl.RGBA16F, gl.RGBA, false, four);
    this.sides = makeTexture(gl, gl.RGBA8, four, four, gl.RGBA, gl.UNSIGNED_BYTE);
    this.aux = mk(gl.RG16F, gl.RG, true);
    this.fwd = mk(gl.RG16F, gl.RG, true);
    this.mean = mk(gl.RG16F, gl.RG, true, MEAN_N);
    this.amountTex = mk(gl.R8, gl.RED, true, AN);
    this.depthTex = mk(gl.R16F, gl.RED, true, SPAN + 1);
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    const [fn, ft] = clouds.fogDims;
    this.progs = {
      walls: compile(gl, FOG_VS, WALLS_FS(fogAtGlsl(fn, ft))),
      curl: compile(gl, FOG_VS, CURL_FS),
      vel: compile(gl, FOG_VS, VEL_FS),
      div: compile(gl, FOG_VS, DIV_FS),
      pack: compile(gl, FOG_VS, PACK_FS),
      sides: compile(gl, FOG_VS, SIDES_FS),
      solve: compile(gl, FOG_VS, SOLVE_FS),
      grad: compile(gl, FOG_VS, GRAD_FS),
      adv: compile(gl, FOG_VS, ADV_FS),
      mean: compile(gl, FOG_VS, MEAN_FS),
      dens: compile(gl, FOG_VS, DENS_FS),
      draw: compile(gl, SHEET_VS, SHEET_FS),
    };
    // A 1 m grid over the field; the vertex shader lays it on the ground.
    const pts = new Float32Array((G + 1) * (G + 1) * 2);
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) pts.set([i, j], (j * (G + 1) + i) * 2);
    const idx = new Uint16Array(G * G * 6);
    let k = 0;
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const a = j * (G + 1) + i;
        idx.set([a, a + 1, a + G + 2, a, a + G + 2, a + G + 1], k);
        k += 6;
      }
    }
    this.sheetCount = idx.length;
    this.sheet = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.sheet);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  /** Where fog lies from the realm and its biomes, open water and damp land, worked out on coarse squares now and then. */
  private fillAmount(realm: string, env: Env, weather: WeatherState, eye: { x: number; y: number }, tiles: ReadonlyTiles): number {
    for (let j = 0; j <= SPAN; j++) {
      for (let i = 0; i <= SPAN; i++) {
        const x = this.ox + i;
        const y = this.oy + j;
        this.depth[j * (SPAN + 1) + i] = Math.max(0, tiles.waterLevel(x, y) - tiles.ground(x, y));
      }
    }
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.depthTex);
    this.gl.texSubImage2D(this.gl.TEXTURE_2D, 0, 0, 0, SPAN + 1, SPAN + 1, this.gl.RED, this.gl.FLOAT, this.depth);
    const base = CONTENT.realms[realm]?.surfaceFog ?? 0;
    const day = env.open ? Math.max(0, Math.min(1, sunHeight(CONTENT.rules.day, weather) * 3)) : 0;
    const k = 1 - day * F.from.day;
    if (env.open) this.water.update(eye.x, eye.y);
    let most = 0;
    for (let j = 0; j < AN; j++) {
      for (let i = 0; i < AN; i++) {
        const x = this.ox + (i + 0.5) * AMOUNT;
        const y = this.oy + (j + 0.5) * AMOUNT;
        const wet = env.open ? Math.max(this.water.at(x, y) * F.from.water, Math.max(0, (airMoisture(x, y) - 0.55) * 2.5) * F.from.damp) : 0;
        const lie = env.open ? (CONTENT.biomes[tiles.biome(x, y)]?.surfaceFog ?? 1) : 1;
        const a = Math.min(1, (base * lie + wet) * k);
        this.amount[j * AN + i] = Math.round(a * 255);
        most = Math.max(most, a);
      }
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.amountTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, AN, AN, gl.RED, gl.UNSIGNED_BYTE, this.amount);
    return most;
  }

  /** One step of the fluid (call once a frame, after the solid field is current). */
  /** For a program that includes SWAY_GROUND: the field's air (uAir) and its corner (uAirW, z 0 while it is idle). */
  bindAir(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    const on = this.ok && this.airLive && !Number.isNaN(this.ox);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.vel[0]);
    gl.uniform1i(loc(gl, p, 'uAir'), unit);
    gl.uniform4f(loc(gl, p, 'uAirW'), on ? this.ox : 0, on ? this.oy : 0, on ? 1 : 0, 0);
  }

  step(time: number, realm: string, env: Env, weather: WeatherState, eye: { x: number; y: number }, solid: GpuSolid, clouds: GpuClouds, stirs: FogStirs, tiles: ReadonlyTiles): void {
    if (!this.ok) return;
    const gl = this.gl;
    const o = { x: Math.floor((eye.x - SPAN / 2) / MOVE) * MOVE, y: Math.floor((eye.y - SPAN / 2) / MOVE) * MOVE };
    // Another realm's fog is not this one's: start afresh from where fog lies here.
    if (realm !== this.realm) this.ox = this.oy = NaN;
    this.realm = realm;
    const moved = o.x !== this.ox || o.y !== this.oy;
    const sx = Number.isNaN(this.ox) ? 1e6 : (o.x - this.ox) / F.cell;
    const sy = Number.isNaN(this.oy) ? 1e6 : (o.y - this.oy) / F.cell;
    this.ox = o.x;
    this.oy = o.y;
    if (moved || this.frame++ % AMOUNT_EVERY === 0) this.wanted = this.fillAmount(realm, env, weather, eye, tiles);
    const live = env.open && clouds.fogLive;
    // Open air keeps the field running with no fog to show: grass lies over with its air.
    if (this.wanted > 0.01 || live || env.open) this.lastWant = time;
    this.airLive = time - this.lastWant <= LINGER;
    if (!this.airLive) return;
    const dt = Math.min(time - this.lastTime, 1 / 30);
    this.lastTime = time;
    if (dt <= 0) return;
    this.wind.x = stirs.wind.x;
    this.wind.y = stirs.wind.y;
    const local = this.stirsLocal;
    for (let i = 0; i < stirs.count * 8; i++) local[i] = stirs.data[i]! - (i % 8 === 0 ? o.x : i % 8 === 1 ? o.y : 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, FOG_N, FOG_N);
    const run = (name: keyof GpuSurfaceFog['progs'], out: Tex, ins: [string, Tex][], set?: (p: WebGLProgram) => void): void => {
      const p = this.progs[name];
      gl.useProgram(p);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
      ins.forEach(([n, t], u) => {
        gl.activeTexture(gl.TEXTURE0 + u);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform1i(loc(gl, p, n), u);
      });
      gl.uniform2f(loc(gl, p, 'uShift'), sx, sy);
      set?.(p);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const stir = (p: WebGLProgram): void => {
      gl.uniform4fv(loc(gl, p, 'uStirs'), local.subarray(0, Math.max(8, stirs.count * 8)));
      gl.uniform1i(loc(gl, p, 'uStirN'), stirs.count);
      gl.uniform1f(loc(gl, p, 'uDt'), dt);
      gl.uniform2f(loc(gl, p, 'uOrg'), o.x, o.y);
    };
    // Summed here, not wind x time: a change of wind would jump the whole pattern.
    this.bank[0] = (this.bank[0] ?? 0) + stirs.wind.x * dt * F.banks.drift;
    this.bank[1] = (this.bank[1] ?? 0) + stirs.wind.y * dt * F.banks.drift;
    this.bank[2] = (this.bank[2] ?? 0) + dt * F.banks.morph;
    run('walls', this.walls, [['uAmount', this.amountTex], ['uDepth', this.depthTex]], (p) => {
      solid.bind(p, 2);
      clouds.bindFog(p, 6, env.open, weather);
      gl.uniform2f(loc(gl, p, 'uFog0'), o.x, o.y);
      gl.uniform1f(loc(gl, p, 'uLive'), F.from.live);
      gl.uniform3fv(loc(gl, p, 'uBank'), this.bank);
    });
    run('curl', this.aux, [['uVel', this.vel[0]]]);
    run('vel', this.vel[1], [['uVel', this.vel[0]], ['uCurl', this.aux], ['uWalls', this.walls]], (p) => {
      stir(p);
      gl.uniform1f(loc(gl, p, 'uSettle'), F.settle);
      gl.uniform1f(loc(gl, p, 'uSwirl'), F.swirl);
      gl.uniform2f(loc(gl, p, 'uWind'), stirs.wind.x, stirs.wind.y);
      gl.uniform2f(loc(gl, p, 'uOrg'), o.x, o.y);
      gl.uniform1f(loc(gl, p, 'uTime'), time % 1000);
    });
    run('div', this.aux, [['uVel', this.vel[1]], ['uWalls', this.walls]], stir);
    gl.viewport(0, 0, FOG_N / 2, FOG_N / 2);
    run('pack', this.packed, [['uDiv', this.aux]]);
    run('sides', this.sides, [['uWalls', this.walls]]);
    if (moved) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.pr[0], 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    for (let i = 0; i < F.solve; i++) {
      run('solve', this.pr[1], [['uP', this.pr[0]], ['uDiv', this.packed], ['uSides', this.sides]]);
      this.pr.reverse();
    }
    gl.viewport(0, 0, FOG_N, FOG_N);
    run('grad', this.vel[0], [['uVel', this.vel[1]], ['uP', this.pr[0]], ['uWalls', this.walls]]);
    run('adv', this.fwd, [['uDen', this.den[0]], ['uVel', this.vel[0]], ['uWalls', this.walls]], stir);
    gl.viewport(0, 0, MEAN_N, MEAN_N);
    run('mean', this.mean, [['uDen', this.fwd]]);
    gl.viewport(0, 0, FOG_N, FOG_N);
    run('dens', this.den[1], [['uDen', this.den[0]], ['uVel', this.vel[0]], ['uWalls', this.walls], ['uFwd', this.fwd], ['uSrc', this.aux], ['uMean', this.mean]], (p) => {
      stir(p);
      gl.uniform1f(loc(gl, p, 'uGather'), F.gather);
      gl.uniform1f(loc(gl, p, 'uThin'), F.thin);
    });
    this.den.reverse();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    this.drawn = true;
  }


  /** The sheet over the ground, blended into the bound target (depth tested, not written). `vp0` = view-projection with the eye at 0. */
  draw(vp0: Float32Array, eye: { x: number; y: number; z: number }, env: Env, time: number, solid: GpuSolid, light: GpuLight, pixel: boolean, ripples: Ripples): void {
    if (!this.ok || !this.drawn) return;
    this.drawn = false;
    const gl = this.gl;
    const p = this.progs.draw;
    gl.useProgram(p);
    solid.bind(p, 0);
    light.bindLights(p, 4);
    ripples.bind(gl, p);
    const tex: [string, Tex][] = [['uDen', this.den[0]], ['uVel', this.vel[0]], ['uDepth', this.depthTex]];
    tex.forEach(([n, t], u) => {
      gl.activeTexture(gl.TEXTURE5 + u);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, p, n), 5 + u);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp0);
    gl.uniform3f(loc(gl, p, 'uEye0'), eye.x, eye.y, eye.z);
    const c = F.colour;
    gl.uniform3f(loc(gl, p, 'uCol'), c[0] / 255, c[1] / 255, c[2] / 255);
    gl.uniform3f(loc(gl, p, 'uAmb'), env.ambR, env.ambG, env.ambB);
    gl.uniform3f(loc(gl, p, 'uSun'), env.sunR, env.sunG, env.sunB);
    gl.uniform3f(loc(gl, p, 'uSunDir'), env.lx, env.ly, env.lz);
    gl.uniform1f(loc(gl, p, 'uTime'), time); // the same clock as the water's ripples
    gl.uniform2f(loc(gl, p, 'uWind'), this.wind.x, this.wind.y);
    gl.uniform1f(loc(gl, p, 'uFade'), SPAN / 2 - MOVE);
    gl.uniform2f(loc(gl, p, 'uFog0'), this.ox, this.oy);
    gl.uniform1f(loc(gl, p, 'uPixel'), pixel ? 1 : 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -2);
    gl.bindVertexArray(this.sheet);
    gl.drawElements(gl.TRIANGLES, this.sheetCount, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
