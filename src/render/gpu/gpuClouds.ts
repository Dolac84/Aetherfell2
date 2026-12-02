// GPU clouds, mist and smoke: the air cells walked nearest first per pixel, each clump one solid shape, cut at the scene depth.
/**
 * The air cells (gpuAirFill.ts: levels of cubic cells round the eye, each twice as wide) are walked cell by cell per
 * pixel, nearest first, cut at the nearest surface. Each level blends smoothly into the next over the last 70% of
 * each doubling, and nothing a cloud looks like depends on the cells' size (how much it hides follows the cells'
 * average density; its light follows the cloud's surface and a sun walk of blended reach), so no line marks a switch.
 * Each clump is one solid shape: its look is set where the ray enters and holds through it, so no inside faces.
 * Clouds are lit like the overcast sky (`Env.cloudLit`) and fade into the horizon colour over the fog distance ×
 * `sky.haze`. Smoke and fog are their own live boxes of cells in the same walk.
 */
import { CONTENT, layerCover } from '../../content';
import type { ReadonlyTiles, ReadonlyVolume, WeatherState } from '../../types';
import { smokeFeed } from '../airSmoke';
import { fogFeed } from '../airFog';
import { GpuLiveAir } from './gpuLiveAir';
import type { Env } from '../lighting';
import { GpuAirFill } from './gpuAirFill';
import { GpuCloudShade } from './gpuCloudShade';
import { compile, loc, makeTexture } from './glUtil';
import type { CamBasis } from './glUtil';
import { CLOUD_COMP_FS, CLOUD_VS, cloudFs } from './gpuCloudsShader';

export class GpuClouds {
  private readonly fill: GpuAirFill;
  /** Cloud shadows on the land, for the light pass. */
  readonly shade: GpuCloudShade;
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
  /** The march compiled per cloud look: smooth (soft clump edges, twice the reads) or blocky (whole cells). */
  private readonly progs = new Map<boolean, WebGLProgram>();
  /** Video setting `cloudShape`: read the air smoothly between cells. */
  smooth = true;
  private readonly comp: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private tex: WebGLTexture;
  private w = 0;
  private h = 0;
  private cloudy = false;
  private drawn = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.fill = new GpuAirFill(gl);
    this.shade = new GpuCloudShade(gl, this.fill);
    this.smokeAir = new GpuLiveAir(gl, CONTENT.sky.smoke, false);
    this.fogAir = new GpuLiveAir(gl, CONTENT.sky.fog, true);
    this.march(true);
    this.comp = compile(gl, CLOUD_VS, CLOUD_COMP_FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.tex = makeTexture(gl, gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE);
  }

  /** The clouds drawn this frame (premultiplied colour, alpha = how much they hide), or null when none were. */
  get cover(): WebGLTexture | null {
    return this.drawn ? this.tex : null;
  }

  /**
   * Before the light pass: moves the smoke on (fires keep smoking under a roof), rebuilds the air levels that are due
   * and the cloud shadows. Nothing is built under a roof or when the sky holds no cloud.
   */
  prepare(eye: { x: number; y: number; z: number }, env: Env, weather: WeatherState, time: number, src: { tiles: ReadonlyTiles; burning: ReadonlySet<number>; volume: ReadonlyVolume }): void {
    const dt = Math.max(0, Math.min(0.5, time - this.lastTime));
    this.lastTime = time;
    this.drawn = false;
    this.smoke.update(dt, weather, eye.x, eye.y, eye.z, smokeFeed(src.tiles, src.burning, src.volume));
    this.fogFeed ??= fogFeed(src.tiles);
    const fogFed = this.fogFeed;
    this.fog.update(dt, weather, eye.x, eye.y, eye.z, env.open ? fogFed : () => false);
    this.cloudy = env.open && CONTENT.sky.layers.some((l) => layerCover(l, weather) > 0);
    if (this.cloudy) this.fill.update(weather, eye.x, eye.y, eye.z, time);
    this.shade.update(env, weather, eye, this.cloudy);
    this.smokeAir.upload();
    this.fogAir.upload();
  }

  /** Draws the clouds, mist and smoke over the scene in `sceneFbo`, which `depth` belongs to. */
  private march(smooth: boolean): WebGLProgram {
    let p = this.progs.get(smooth);
    if (!p) {
      p = compile(this.gl, CLOUD_VS, cloudFs(this.fill.glsl, this.fill.levels.levels.length, this.smoke.n, this.smoke.tall, this.fog.n, this.fog.tall, smooth));
      this.progs.set(smooth, p);
    }
    return p;
  }

  draw(cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, weather: WeatherState, w: number, h: number, depth: WebGLTexture, sceneFbo: WebGLFramebuffer, near: number, far: number): void {
    if (!env.open || (!this.cloudy && !this.smoke.active && !this.fog.active)) return;
    const gl = this.gl;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      gl.deleteTexture(this.tex);
      this.tex = makeTexture(gl, gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    }
    const p = this.march(this.smooth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.uniform1i(loc(gl, p, 'uDepth'), 1);
    this.fill.bind(p, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_3D, this.smokeAir.tex);
    gl.uniform1i(loc(gl, p, 'uSmokeTex'), 3);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_3D, this.fogAir.tex);
    gl.uniform1i(loc(gl, p, 'uFogTex'), 4);
    gl.activeTexture(gl.TEXTURE0);
    const v3 = (nm: string, a: ArrayLike<number>, k = 1): void => gl.uniform3f(loc(gl, p, nm), (a[0] ?? 0) * k, (a[1] ?? 0) * k, (a[2] ?? 0) * k);
    v3('uFwd', cam.fwd); v3('uRight', cam.right); v3('uUp', cam.up); v3('uEye', [eye.x, eye.y, eye.z]);
    v3('uHaze', env.horizon, 1 / 255);
    v3('uSky', env.zenith, 1 / 255);
    v3('uLit', env.cloudLit);
    v3('uSunCol', [env.sunR, env.sunG, env.sunB]);
    v3('uSunDir', [env.lx, env.ly, env.lz]);
    const S = CONTENT.sky;
    v3('uSmoke', S.smoke.colour, 1 / 255);
    v3('uFog', S.fog.colour, 1 / 255);
    gl.uniform2f(loc(gl, p, 'uTan'), cam.tanY * cam.aspect, cam.tanY);
    gl.uniform2f(loc(gl, p, 'uSize'), w, h);
    gl.uniform2f(loc(gl, p, 'uDrift'), weather.drift?.x ?? 0, weather.drift?.y ?? 0);
    gl.uniform1f(loc(gl, p, 'uRange'), S.cloudRange);
    gl.uniform1f(loc(gl, p, 'uLod'), S.air.lod);
    gl.uniform1f(loc(gl, p, 'uExt'), S.air.ext);
    gl.uniform1f(loc(gl, p, 'uSelf'), S.air.self);
    const sm = this.smoke;
    const L = this.fill.levels;
    const fo = this.fog;
    const [sl, sh] = this.smokeAir.span();
    const [fl, fh] = this.fogAir.span();
    gl.uniform1f(loc(gl, p, 'uLo'), Math.min(L.lo, sl, fl));
    gl.uniform1f(loc(gl, p, 'uHi'), Math.max(L.hi, sh, fh));
    gl.uniform1f(loc(gl, p, 'uHazeDist'), env.fogDist * S.haze);
    gl.uniform1f(loc(gl, p, 'uNear'), near);
    gl.uniform1f(loc(gl, p, 'uFar'), far);
    gl.uniform1f(loc(gl, p, 'uRain'), env.rain);
    gl.uniform1f(loc(gl, p, 'uFlash'), env.flash * 0.45);
    gl.uniform4f(loc(gl, p, 'uSW'), sm.ox, sm.oy, sm.oz, sm.active ? 1 : 0);
    gl.uniform1f(loc(gl, p, 'uSCell'), sm.cell);
    gl.uniform1f(loc(gl, p, 'uSExt'), S.smoke.ext);
    gl.uniform4f(loc(gl, p, 'uFW'), fo.ox, fo.oy, fo.oz, fo.active ? 1 : 0);
    gl.uniform1f(loc(gl, p, 'uFCell'), fo.cell);
    gl.uniform1f(loc(gl, p, 'uFExt'), S.fog.ext);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.drawn = true;
    // Lay them over the scene (premultiplied), under the hand and the near motes.
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.useProgram(this.comp);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(loc(gl, this.comp, 'uCl'), 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }
}
