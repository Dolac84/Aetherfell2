/**
 * GPU sky: a full-screen pass drawn first. Gradient from horizon to zenith, sun glow and disc, moon, and the night's
 * lights (gpuNightSkyShader.ts; the belt and nebulae are painted once into a cube, a face a frame). The clouds are their own pass (gpuClouds.ts). All numbers come from the sky data and Env.
 */
import { CONTENT, sunAngle } from '../../content';
import type { Env } from '../lighting';
import { compile, loc } from './glUtil';
import type { CamBasis } from './glUtil';
import { FALLING_MAX, type FallingStar } from '../fallingStars';
import { nightCubeFs, nightReadGlsl } from './gpuNightSkyShader';

const VS = `#version 300 es
out vec2 vNdc;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vNdc = p * 2.0 - 1.0; gl_Position = vec4(vNdc, 1.0, 1.0); }`;
const CUBE = 512;
/** Each cube face: its middle and the ways its s and t run (the GL cube map layout). */
const FACES = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]] as const;
const fs = (): string => `#version 300 es
precision highp float; precision highp int;
in vec2 vNdc; out vec4 o;
uniform float uAurora, uCubeOn;
uniform vec3 uFwd, uRight, uUp, uEye, uZenith, uHorizon, uSunDir, uMoonDir, uSunGlow, uSunDisc, uMoonCol, uFog;
uniform vec3 uCool, uMoonHalo; uniform float uWarm, uSpin;
uniform vec2 uTan; uniform float uOpen, uSunSize, uMoonSize, uDusk, uNight, uTime;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
${nightReadGlsl()}
vec3 spun(vec3 v){ float c = cos(uSpin), s = sin(uSpin); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
void main(){
  vec3 d = normalize(uFwd + uRight * vNdc.x * uTan.x + uUp * vNdc.y * uTan.y);
  float px = max(length(dFdx(d)), length(dFdy(d)));
  float hl = max(1e-4, length(d.xy)); float e = d.z / hl;
  if (uOpen < 0.5){ o = vec4(uHorizon, 1.0); return; }
  float t = e <= 0.0 ? 0.0 : pow(min(1.0, e * 1.7), 0.6);
  vec3 c = mix(uHorizon, uZenith, t);
  // Twilight: the low sky warms toward the sun and cools away from it; the horizon line itself stays the fog colour.
  if (e > 0.0 && uDusk > 0.0){
    float toward = dot(d.xy, uSunDir.xy) / (hl * max(1e-4, length(uSunDir.xy)));
    float band = smoothstep(0.0, 0.05, e) * (1.0 - t) * uDusk;
    c = c * (1.0 - max(0.0, -toward) * band * uCool) + uSunGlow * (toward * max(0.0, toward) * band * uWarm);
  }
  // Below the horizon the sky stays the horizon colour: it is what the fog fades the land into.
  float sd = dot(d, uSunDir); float sa = acos(clamp(sd, -1.0, 1.0));
  c += uSunGlow * pow(max(0.0, sd), 8.0) * (0.4 + uDusk) * max(0.0, 1.0 - abs(d.z - uSunDir.z) * 1.5);
  if (sa < uSunSize) c += uSunDisc * (1.0 - sa / uSunSize);
  float ma = acos(clamp(dot(d, uMoonDir), -1.0, 1.0));
  if (uNight > 0.01 && d.z > 0.0){
    // Stars are fixed to the sky, which wheels round with the sun (uSpin), so they rise and set through the night; the moon drowns the faint ones near it.
    float dark = uNight * uNight, glare = 1.0 - 0.75 * exp(-ma * 4.5) * step(-0.05, uMoonDir.z);
    if (uCubeOn > 0.5) c += nightLight(d, spun(d), spun(uRight), spun(uUp), px, dark, glare);
    if (uAurora > 0.0) c += auroraLight(d) * uAurora * (1.0 - 0.45 * clamp(c, 0.0, 1.0));
    c += fallingLight(d, px) * dark * smoothstep(0.0, 0.1, d.z);
  }
  if (uMoonDir.z > -0.05){
    // Always opposite the sun, so always full: a soft halo, dark seas on its face and a dimmer rim.
    c += uMoonHalo * pow(max(0.0, 1.0 - ma / (uMoonSize * 6.0)), 3.0) * uNight;
    if (ma < uMoonSize){
      vec3 mr = normalize(cross(uMoonDir, vec3(0.0, 0.0, 1.0))); vec3 mu = cross(mr, uMoonDir);
      vec2 mp = vec2(dot(d, mr), dot(d, mu)) / uMoonSize; float r = ma / uMoonSize;
      float seas = smoothstep(0.5, 0.72, vn(mp * 2.2 + 7.0) * 0.65 + vn(mp * 5.5 + 3.0) * 0.35);
      c = uMoonCol * (1.0 - 0.26 * seas) * (0.78 + 0.22 * sqrt(max(0.0, 1.0 - r * r)));
    }
  }
  // Seen from under rock (uOpen 2) the sky shows only up a skylight's shaft: lower in the dome it is the dark of the deep.
  if (uOpen > 1.5) c = mix(uFog, c, smoothstep(0.6, 1.2, e));
  o = vec4(c, 1.0);
}`;

export class GpuSky {
  private readonly prog: WebGLProgram;
  private readonly painter: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private readonly cube: WebGLTexture;
  private painted = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, fs());
    this.painter = compile(gl, VS, nightCubeFs());
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.cube = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.cube);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.RGBA8, CUBE, CUBE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  }

  /** Paints the next face of the belt and nebulae until all six are done. Call with no pass open: it draws into its own target. */
  paint(): void {
    const face = FACES[this.painted];
    if (!face) return;
    const gl = this.gl;
    const p = this.painter;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + this.painted, this.cube, 0);
    gl.viewport(0, 0, CUBE, CUBE);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    (['uFace', 'uFaceU', 'uFaceV'] as const).forEach((n, i) => gl.uniform3f(loc(gl, p, n), ...(face[i] as readonly [number, number, number])));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.painted++;
  }

  draw(cam: CamBasis, eye: { x: number; y: number; z: number }, under: Env, time: number, falling: readonly FallingStar[]): void {
    const gl = this.gl;
    // Under rock near a skylight: the sky of the land above (env.ts `above`), for the view up its shaft.
    const env = under.open ? under : under.above ?? under;
    const p = this.prog;
    const SKY = CONTENT.sky;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    const u3 = (n: string, v: ArrayLike<number>, k = 1 / 255): void => gl.uniform3f(loc(gl, p, n), (v[0] ?? 0) * k, (v[1] ?? 0) * k, (v[2] ?? 0) * k);
    u3('uFwd', cam.fwd, 1); u3('uRight', cam.right, 1); u3('uUp', cam.up, 1); u3('uEye', [eye.x, eye.y, eye.z], 1);
    u3('uZenith', env.zenith); u3('uHorizon', env.horizon);
    u3('uSunDir', env.sunDir, 1);
    u3('uMoonDir', env.moonDir, 1);
    u3('uCool', SKY.sun.twilight.cool, 1);
    gl.uniform1f(loc(gl, p, 'uWarm'), SKY.sun.twilight.warm);
    u3('uSunGlow', SKY.sun.glow); u3('uSunDisc', SKY.sun.disc); u3('uMoonCol', SKY.moon.colour); u3('uMoonHalo', SKY.moon.halo);
    gl.uniform2f(loc(gl, p, 'uTan'), cam.tanY * cam.aspect, cam.tanY);
    gl.uniform1f(loc(gl, p, 'uOpen'), under.open ? 1 : under.above ? 2 : 0);
    u3('uFog', under.fog);
    gl.uniform1f(loc(gl, p, 'uSunSize'), SKY.sun.size);
    gl.uniform1f(loc(gl, p, 'uMoonSize'), SKY.moon.size);
    gl.uniform1f(loc(gl, p, 'uDusk'), env.dusk);
    gl.uniform1f(loc(gl, p, 'uNight'), env.night);
    gl.uniform1f(loc(gl, p, 'uSpin'), sunAngle(CONTENT.rules.day, env.time));
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    gl.uniform1f(loc(gl, p, 'uAurora'), env.aurora);
    gl.uniform1f(loc(gl, p, 'uCubeOn'), this.painted < FACES.length ? 0 : 1);
    for (let i = 0; i < FALLING_MAX; i++) {
      const s = falling[i];
      gl.uniform4f(loc(gl, p, `uFallWay[${i}]`), s?.way[0] ?? 0, s?.way[1] ?? 0, s?.way[2] ?? 0, s ? 0.15 + 0.85 * s.bright : 0);
      if (!s) continue;
      gl.uniform4f(loc(gl, p, `uFallFrom[${i}]`), s.from[0], s.from[1], s.from[2], 0);
      gl.uniform4f(loc(gl, p, `uFallHow[${i}]`), (time - s.at) / s.secs, s.reach, Math.max(0, time - s.at - s.secs), 0);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.cube);
    gl.uniform1i(loc(gl, p, 'uCube'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
  }
}
