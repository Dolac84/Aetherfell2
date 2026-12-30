/**
 * The one light of the GPU renderer: every pixel on screen, land, walls, buildings and sprites alike, is lit here per pixel.
 * Solid passes write what each primary ray hit (`SURFACE_OUT`: albedo, normal) and only their glow + fog. This full-screen
 * pass rebuilds the hit point from the depth and adds: sky light (a short ray up and four ambient-occlusion rays), the
 * sun/moon (a shadow ray through the near solid field, sprites included, then over the land far away, and cloud shade),
 * and the nearest `count` point lights whose radius reaches it, each with a shadow ray. Fixed cost per pixel at any distance.
 * Every part is a Video setting (`LightQuality`); at half or quarter resolution the light is worked out for fewer pixels
 * and spread over the rest by `gpuLightSpread.ts`, which only borrows from samples on the same surface.
 * Lights are `LightMap.lights` (shared data); blockers are `gpuSolid.ts`, `gpuCasters.ts`, `gpuFarShade.ts`.
 */
import type { PointLight } from '../lighting';
import type { Env } from '../lighting';
import type { CamBasis } from './glUtil';
import { compile, loc, makeTexture } from './glUtil';
import { programReady } from './gpuPrograms';
import type { GpuSolid } from './gpuSolid';
import type { GpuCasters } from './gpuCasters';
import type { GpuFarShade } from './gpuFarShade';
import { GpuLightSpread } from './gpuLightSpread';
import { boltShare } from '../flashLight';
import { BINS, GPU_LIGHT, K, LIGHT_VS, lightFs, type LightQuality } from './gpuLightShader';
export { GPU_LIGHT, LIGHT_DEFAULT, LIGHT_LIST, type LightQuality } from './gpuLightShader';

export class GpuLight {
  /** What is drawn with: the chosen settings' program once it is built, the one before until then. */
  private using: { prog: WebGLProgram; q: LightQuality } | null = null;
  private readonly spread: GpuLightSpread;
  private readonly vao: WebGLVertexArrayObject;
  private readonly tex: WebGLTexture;
  private readonly data = new Float32Array(K * 2 * BINS * BINS * 4);
  private readonly dist = new Float32Array(K * BINS * BINS);
  private readonly used = new Uint8Array(BINS * BINS);
  private ox = 0;
  private oy = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.spread = new GpuLightSpread(gl);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.tex = makeTexture(gl, gl.RGBA32F, K * 2, BINS * BINS, gl.RGBA, gl.FLOAT);
  }

  /** Sorts the frame's lights into squares around the eye: each square keeps the `perBin` lights nearest its middle that reach it. */
  upload(lights: readonly PointLight[], eyeX: number, eyeY: number): void {
    const B = GPU_LIGHT.bin;
    this.ox = Math.floor(eyeX / B) * B - GPU_LIGHT.span / 2;
    this.oy = Math.floor(eyeY / B) * B - GPU_LIGHT.span / 2;
    const { data, dist, used } = this;
    data.fill(0);
    used.fill(0);
    for (const l of lights) {
      if (l.radius <= 0 || l.r + l.g + l.b <= 0.01) continue;
      const i0 = Math.max(0, Math.floor((l.x - l.radius - this.ox) / B));
      const i1 = Math.min(BINS - 1, Math.floor((l.x + l.radius - this.ox) / B));
      const j0 = Math.max(0, Math.floor((l.y - l.radius - this.oy) / B));
      const j1 = Math.min(BINS - 1, Math.floor((l.y + l.radius - this.oy) / B));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const dx = l.x - (this.ox + (i + 0.5) * B);
          const dy = l.y - (this.oy + (j + 0.5) * B);
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d > l.radius + B * 0.71) continue;
          const row = j * BINS + i;
          let n = used[row] ?? 0;
          if (n >= K && d >= (dist[row * K + K - 1] ?? 0)) continue;
          if (n < K) used[row] = n + 1;
          else n = K - 1;
          // Insertion keeps each square's list nearest first.
          while (n > 0 && (dist[row * K + n - 1] ?? 0) > d) {
            dist[row * K + n] = dist[row * K + n - 1] ?? 0;
            data.copyWithin((row * K * 2 + n * 2) * 4, (row * K * 2 + (n - 1) * 2) * 4, (row * K * 2 + n * 2) * 4);
            n--;
          }
          dist[row * K + n] = d;
          data.set([l.x, l.y, l.z, l.radius, l.r, l.g, l.b, 0], (row * K * 2 + n * 2) * 4);
        }
      }
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, K * 2, BINS * BINS, gl.RGBA, gl.FLOAT, data);
  }

  /** The program for these settings, built when first chosen (the renderer asks ahead for the chosen one). */
  program(quality: LightQuality): { prog: WebGLProgram; q: LightQuality } {
    const q = { ...quality, scale: [1, 2, 4].includes(quality.scale) ? quality.scale : 1, sun: Math.max(0, Math.min(2, quality.sun)), ao: Math.max(0, Math.min(8, Math.round(quality.ao))) };
    const u = this.using;
    if (u && u.q.scale === q.scale && u.q.sun === q.sun && u.q.sky === q.sky && u.q.ao === q.ao && u.q.lampShadows === q.lampShadows) return u;
    const prog = compile(this.gl, LIGHT_VS, lightFs(q));
    if (u && !programReady(this.gl, prog)) return u;
    return (this.using = { prog, q });
  }

  /** Adds every pixel's light to the scene colour in `target` (a colour target without depth). */
  draw(cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, quality: LightQuality, alb: WebGLTexture, nrm: WebGLTexture, depth: WebGLTexture, target: WebGLFramebuffer, solid: GpuSolid, casters: GpuCasters, farShade: GpuFarShade, w: number, h: number, near: number, far: number, time: number): void {
    const gl = this.gl;
    const { prog: p, q } = this.program(quality);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const lw = Math.ceil(w / q.scale);
    const lh = Math.ceil(h / q.scale);
    if (q.scale === 1) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.spread.lowTarget(lw, lh));
      gl.viewport(0, 0, lw, lh);
      gl.disable(gl.BLEND);
    }
    const texs: [string, WebGLTexture][] = [['uAlb', alb], ['uNrm', nrm], ['uDepth', depth], ['uLights', this.tex]];
    texs.forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, p, name), i);
    });
    solid.bind(p, texs.length);
    const fl = Math.hypot(cam.fwd[0], cam.fwd[1]) || 1;
    casters.bind(p, texs.length + 4, [cam.fwd[0] / fl || 1, cam.fwd[1] / fl]);
    farShade.bind(p, texs.length + 7);
    solid.bindFrames(p, texs.length + 11);
    const v3 = (n: string, v: readonly number[]): void => gl.uniform3f(loc(gl, p, n), v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
    v3('uFwd', cam.fwd);
    v3('uRight', cam.right);
    v3('uUp', cam.up);
    v3('uEye', [eye.x, eye.y, eye.z]);
    v3('uSunDir', [env.lx, env.ly, env.lz]);
    // Under rock the only sun is what a skylight lets in (env.ts `through`); with none near, the sun part is skipped.
    const T = env.through;
    const sealed = !env.open;
    v3('uSun', sealed ? T : [env.sunR, env.sunG, env.sunB]);
    gl.uniform1f(loc(gl, p, 'uSealed'), sealed ? (T[0] + T[1] + T[2] > 0.002 ? 1 : 2) : 0);
    gl.uniform1f(loc(gl, p, 'uSkyZ'), sealed ? env.skyZ : -1e9);
    v3('uAmb', [env.ambR, env.ambG, env.ambB]);
    gl.uniform2f(loc(gl, p, 'uTan'), cam.tanY * cam.aspect, cam.tanY);
    gl.uniform2f(loc(gl, p, 'uSize'), w, h);
    gl.uniform2f(loc(gl, p, 'uBin0'), this.ox, this.oy);
    gl.uniform1f(loc(gl, p, 'uNear'), near);
    gl.uniform1f(loc(gl, p, 'uFar'), far);
    gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
    gl.uniform1f(loc(gl, p, 'uBolt'), env.open ? boltShare(env.flash) : 0);
    gl.uniform1f(loc(gl, p, 'uCTime'), time % 3600);
    gl.uniform1i(loc(gl, p, 'uCount'), Math.max(1, Math.min(GPU_LIGHT.maxPerPixel, quality.lights)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (q.scale > 1) {
      gl.viewport(0, 0, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.spread.draw(cam, env, q.scale, lw, lh, alb, nrm, depth, w, h, near, far);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  bindLights(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(loc(gl, p, 'uLights'), unit);
    gl.uniform2f(loc(gl, p, 'uBin0'), this.ox, this.oy);
  }
}
