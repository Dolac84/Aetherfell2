// GPU clouds, rain, lightning, mist and smoke: marched from the cloud maps, blended over frames, laid over the scene.
/**
 * The cloud maps (gpuSkyMap.ts) hold every layer's column round the eye; the march (gpuCloudsShader.ts) walks them per
 * pixel (at half size on big screens), with an offset that turns every frame, and the resolve blends each frame into the last ones
 * (reprojected for the camera and the wind), so steps average into smooth gradients without grain. The composite lays
 * the result over the full-size scene, each pixel taking the cloud texels drawn against the same depth. Lightning
 * (`thunder` events) is drawn as bolts and lights the cloud round it. Smoke and fog are their own live boxes in the walk.
 */
import { CONTENT } from '../../content';
import type { ReadonlyTiles, ReadonlyVolume, WeatherState } from '../../types';
import { smokeFeed } from '../airSmoke';
import { fogFeed } from '../airFog';
import { GpuLiveAir } from './gpuLiveAir';
import type { Env } from '../lighting';
import { GpuSkyMap } from './gpuSkyMap';
import { compile, loc, makeTexture } from './glUtil';
import type { CamBasis } from './glUtil';
import { CLOUD_COMP_FS, CLOUD_VS, RESOLVE_FS, STRIKES, cloudFs } from './gpuCloudsShader';

/** Share of the last frames kept each frame (more: smoother, slower to follow). */
const KEEP = 0.88;
/** How long a bolt shows (seconds). */
const BOLT = 0.7;

export class GpuClouds {
  /** The cloud maps; the light pass reads cloud shadows from them. */
  readonly map: GpuSkyMap;
  private readonly smokeAir: GpuLiveAir;
  private readonly fogAir: GpuLiveAir;
  private fogFeed: ReturnType<typeof fogFeed> | null = null;
  private get smoke(): GpuLiveAir['live'] {
    return this.smokeAir.live;
  }
  private get fog(): GpuLiveAir['live'] {
    return this.fogAir.live;
  }
  private lastTime = 0;
  private readonly prog: WebGLProgram;
  private readonly resolve: WebGLProgram;
  private readonly comp: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private readonly float: boolean;
  /** This frame's march (colour, depth) and the blended history (two, swapped each frame). */
  private cur: WebGLTexture[] = [];
  private hist: WebGLTexture[] = [];
  private flip = 0;
  private w = 0;
  private h = 0;
  private frame = 0;
  private fresh = true;
  private drawn = false;
  private prev: { cam: CamBasis; eye: { x: number; y: number; z: number }; drift: [number, number] } | null = null;
  /** Lightning bolts: where, when (render time), how bright. */
  private readonly strikes: { x: number; y: number; at: number; power: number }[] = [];

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.map = new GpuSkyMap(gl);
    this.smokeAir = new GpuLiveAir(gl, CONTENT.sky.smoke, false);
    this.fogAir = new GpuLiveAir(gl, CONTENT.sky.fog, true);
    this.float = gl.getExtension('EXT_color_buffer_float') !== null;
    this.prog = compile(gl, CLOUD_VS, cloudFs(this.map.glsl + this.map.blockGlsl, this.map.nl, this.smoke.n, this.smoke.tall, this.fog.n, this.fog.tall));
    this.resolve = compile(gl, CLOUD_VS, RESOLVE_FS);
    this.comp = compile(gl, CLOUD_VS, CLOUD_COMP_FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
  }

  /** The clouds drawn this frame (half size, premultiplied colour, alpha = how much they hide), or null when none were. */
  get cover(): WebGLTexture | null {
    return this.drawn ? (this.hist[this.flip] ?? null) : null;
  }

  /** A lightning strike at (x, y): drawn as a bolt from its cloud's base for a moment. */
  strike(x: number, y: number, time: number): void {
    this.strikes.push({ x, y, at: time, power: 1 });
    if (this.strikes.length > STRIKES) this.strikes.shift();
  }

  /** Before the light pass: moves the smoke and fog on and keeps the cloud maps current (not under the land). */
  prepare(eye: { x: number; y: number; z: number }, env: Env, weather: WeatherState, time: number, src: { tiles: ReadonlyTiles; burning: ReadonlySet<number>; volume: ReadonlyVolume }): void {
    const dt = Math.max(0, Math.min(0.5, time - this.lastTime));
    this.lastTime = time;
    this.drawn = false;
    this.smoke.update(dt, weather, eye.x, eye.y, eye.z, smokeFeed(src.tiles, src.burning, src.volume));
    this.fogFeed ??= fogFeed(src.tiles);
    const fogFed = this.fogFeed;
    this.fog.update(dt, weather, eye.x, eye.y, eye.z, env.open ? fogFed : () => false);
    if (env.open) this.map.update(weather, env, eye, true);
    this.smokeAir.upload();
    this.fogAir.upload();
  }

  get fogLive(): boolean {
    return this.fog.active;
  }

  /** Size of the low fog level's window in cells (across, tall), for `fogAtGlsl`. */
  get fogDims(): [number, number] {
    return [this.fog.n, this.fog.tall];
  }

  /** Binds the low fog level for another pass using `fogAtGlsl` (and `uFDrift`); off under a roof of rock. */
  bindFog(p: WebGLProgram, unit: number, open: boolean, weather: WeatherState): void {
    const gl = this.gl;
    const fo = this.fog;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_3D, this.fogAir.tex);
    gl.uniform1i(loc(gl, p, 'uFogTex'), unit);
    gl.uniform4f(loc(gl, p, 'uFW'), fo.ox, fo.oy, fo.oz, fo.active && open ? 1 : 0);
    gl.uniform1f(loc(gl, p, 'uFCell'), fo.cell);
    gl.uniform2f(loc(gl, p, 'uFDrift'), weather.drift?.x ?? 0, weather.drift?.y ?? 0);
  }

  private target(w: number, h: number): void {
    const gl = this.gl;
    for (const t of [...this.cur, ...this.hist]) gl.deleteTexture(t);
    const fmt = this.float ? gl.RGBA16F : gl.RGBA8;
    const type = this.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const mk = (): WebGLTexture => {
      const t = makeTexture(gl, fmt, w, h, gl.RGBA, type);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    this.cur = [mk(), mk()];
    this.hist = [mk(), mk()];
    this.fresh = true;
  }

  draw(cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, weather: WeatherState, fw: number, fh: number, depth: WebGLTexture, litFbo: WebGLFramebuffer, sceneFbo: WebGLFramebuffer, near: number, far: number, time: number): void {
    if (!env.open) {
      this.fresh = true;
      return;
    }
    const gl = this.gl;
    // Marched at the scene's own size when that is small (the pixel look), at half size on big screens.
    const sc = fw > 720 ? 2 : 1;
    const w = Math.max(1, Math.ceil(fw / sc));
    const h = Math.max(1, Math.ceil(fh / sc));
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.target(w, h);
    }
    const S = CONTENT.sky;
    const drift: [number, number] = [weather.drift?.x ?? 0, weather.drift?.y ?? 0];
    // 1. The march, into this frame's colour and depth.
    const p = this.prog;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.cur[0] ?? null, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.cur[1] ?? null, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.uniform1i(loc(gl, p, 'uDepth'), 1);
    this.map.bind(p, 2);
    this.map.bindBlocks(p, 6);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_3D, this.smokeAir.tex);
    gl.uniform1i(loc(gl, p, 'uSmokeTex'), 4);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_3D, this.fogAir.tex);
    gl.uniform1i(loc(gl, p, 'uFogTex'), 5);
    gl.activeTexture(gl.TEXTURE0);
    const v3 = (pr: WebGLProgram, nm: string, a: ArrayLike<number>, k = 1): void => gl.uniform3f(loc(gl, pr, nm), (a[0] ?? 0) * k, (a[1] ?? 0) * k, (a[2] ?? 0) * k);
    v3(p, 'uFwd', cam.fwd); v3(p, 'uRight', cam.right); v3(p, 'uUp', cam.up); v3(p, 'uEye', [eye.x, eye.y, eye.z]);
    v3(p, 'uHaze', env.horizon, 1 / 255);
    v3(p, 'uSky', env.zenith, 1 / 255);
    v3(p, 'uLit', env.cloudLit);
    v3(p, 'uSunCol', [env.sunR, env.sunG, env.sunB]);
    v3(p, 'uSunDir', [env.lx, env.ly, env.lz]);
    v3(p, 'uSmoke', S.smoke.colour, 1 / 255);
    v3(p, 'uFog', S.fog.colour, 1 / 255);
    gl.uniform2f(loc(gl, p, 'uTan'), cam.tanY * cam.aspect, cam.tanY);
    gl.uniform2f(loc(gl, p, 'uSize'), w, h);
    gl.uniform2f(loc(gl, p, 'uFull'), fw, fh);
    gl.uniform1f(loc(gl, p, 'uRange'), S.cloudRange);
    gl.uniform1f(loc(gl, p, 'uExt'), S.look.ext);
    gl.uniform1f(loc(gl, p, 'uSelf'), S.look.self);
    gl.uniform1f(loc(gl, p, 'uFine'), S.look.fine);
    gl.uniform1f(loc(gl, p, 'uFray'), S.look.fray);
    gl.uniform1f(loc(gl, p, 'uVeil'), S.rain.veil);
    gl.uniform1f(loc(gl, p, 'uVeilLite'), S.rain.lite);
    gl.uniform1f(loc(gl, p, 'uFall'), S.rain.fall);
    gl.uniform1f(loc(gl, p, 'uVeilFar'), S.rain.far);
    gl.uniform1f(loc(gl, p, 'uFrom'), S.rain.from);
    gl.uniform1f(loc(gl, p, 'uSec'), time % 10000);
    // The step offset turns by the golden ratio every frame, so frames fill in each other's gaps.
    gl.uniform1f(loc(gl, p, 'uJit'), (this.frame++ * 0.618034) % 1);
    const sm = this.smoke;
    const fo = this.fog;
    const [sl, sh] = this.smokeAir.span();
    const [fl, fh2] = this.fogAir.span();
    // Every layer's band, down to the ground under rain clouds.
    const lo = Math.min(-30, sl, fl);
    const hi = Math.max(this.map.top, sh, fh2);
    gl.uniform1f(loc(gl, p, 'uLo'), lo);
    gl.uniform1f(loc(gl, p, 'uHi'), hi);
    gl.uniform1f(loc(gl, p, 'uHazeDist'), env.fogDist * S.haze);
    gl.uniform1f(loc(gl, p, 'uNear'), near);
    gl.uniform1f(loc(gl, p, 'uFar'), far);
    gl.uniform4f(loc(gl, p, 'uSW'), sm.ox, sm.oy, sm.oz, sm.active ? 1 : 0);
    gl.uniform1f(loc(gl, p, 'uSCell'), sm.cell);
    gl.uniform1f(loc(gl, p, 'uSExt'), S.smoke.ext);
    gl.uniform4f(loc(gl, p, 'uFW'), fo.ox, fo.oy, fo.oz, fo.active && env.open ? 1 : 0);
    gl.uniform1f(loc(gl, p, 'uFCell'), fo.cell);
    gl.uniform1f(loc(gl, p, 'uFExt'), S.fog.ext);
    const st: number[] = [];
    const base = S.layers.find((l) => l.rain)?.height ?? 600;
    for (let i = 0; i < STRIKES; i++) {
      const s = this.strikes[i];
      const age = s ? time - s.at : 1e9;
      // A bolt flickers two or three times as it fades.
      const k = s && age >= 0 && age < BOLT ? s.power * Math.exp(-age * 4) * (0.55 + 0.45 * Math.cos(age * 47)) : 0;
      st.push(s?.x ?? 0, s?.y ?? 0, base, k);
    }
    gl.uniform4fv(loc(gl, p, 'uStrike'), st);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, null, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    // 2. Blend with the history (reprojected for the camera's and the wind's movement since last frame).
    const out = this.hist[1 - this.flip] ?? null;
    const r = this.resolve;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
    gl.useProgram(r);
    const units = [this.cur[0], this.cur[1], this.hist[this.flip]];
    ['uCur', 'uCurD', 'uHist'].forEach((nm, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, units[i] ?? null);
      gl.uniform1i(loc(gl, r, nm), i);
    });
    const pv = this.prev ?? { cam, eye, drift };
    v3(r, 'uFwd', cam.fwd); v3(r, 'uRight', cam.right); v3(r, 'uUp', cam.up); v3(r, 'uEye', [eye.x, eye.y, eye.z]);
    v3(r, 'uPFwd', pv.cam.fwd); v3(r, 'uPRight', pv.cam.right); v3(r, 'uPUp', pv.cam.up); v3(r, 'uPEye', [pv.eye.x, pv.eye.y, pv.eye.z]);
    v3(r, 'uMove', [drift[0] - pv.drift[0], drift[1] - pv.drift[1], 0]);
    gl.uniform2f(loc(gl, r, 'uTan'), cam.tanY * cam.aspect, cam.tanY);
    gl.uniform2f(loc(gl, r, 'uPTan'), pv.cam.tanY * pv.cam.aspect, pv.cam.tanY);
    gl.uniform2f(loc(gl, r, 'uSize'), w, h);
    gl.uniform1f(loc(gl, r, 'uKeep'), this.fresh ? 0 : KEEP);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.flip = 1 - this.flip;
    this.fresh = false;
    this.prev = { cam: { ...cam, fwd: [...cam.fwd], right: [...cam.right], up: [...cam.up] }, eye: { ...eye }, drift };
    this.drawn = true;
    // 3. Lay them over the scene (premultiplied), under the hand and the near motes: through the scene's colour-only
    // target, since the composite reads the scene's depth.
    const c = this.comp;
    gl.bindFramebuffer(gl.FRAMEBUFFER, litFbo);
    gl.viewport(0, 0, fw, fh);
    gl.useProgram(c);
    const cu = [this.hist[this.flip], this.cur[1], depth];
    ['uCl', 'uClD', 'uDepth'].forEach((nm, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, cu[i] ?? null);
      gl.uniform1i(loc(gl, c, nm), i);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(loc(gl, c, 'uHalf'), w, h);
    gl.uniform1f(loc(gl, c, 'uScale'), sc);
    gl.uniform1f(loc(gl, c, 'uNear'), near);
    gl.uniform1f(loc(gl, c, 'uFar'), far);
    gl.uniform1f(loc(gl, c, 'uRange'), S.cloudRange);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
  }
}
