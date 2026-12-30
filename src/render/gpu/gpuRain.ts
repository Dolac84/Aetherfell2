// GPU rain and snow: screen-space streaks slanted by the wind, or flakes drifting and swaying down, across your view (the particles themselves are gpuMotes.ts)
import type { Env } from '../lighting';
import { compile, loc } from './glUtil';

/** All numbers live here. */
export const GPU_FX = { rainLen: [4, 5, 6, 7], rainSpeed: 420, rainColour: [190, 200, 225], rainStrength: 0.25, flakeSpeed: [28, 70], flakeSize: [1.5, 3.5], flakeSway: 14, flakeColour: [235, 240, 248], flakeStrength: 0.8, flakeCount: 0.7 } as const;

const RAIN_VS = `#version 300 es
uniform vec2 uSize; uniform float uTime, uSlant, uSpeed, uCount; uniform vec4 uLens;
void main(){
  int i = gl_VertexID >> 1; int end = gl_VertexID & 1; float fi = float(i);
  if (fi >= uCount){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float hx = mod(fi * 7919.0 + floor(uTime * 37.0) * 104729.0, uSize.x * 13.0) / 13.0;
  float hy = mod(mod(fi * 15485863.0, uSize.y) + uTime * uSpeed * (1.0 + float(i % 3) * 0.3), uSize.y);
  float len = uLens[i % 4]; float k = end == 1 ? len : 0.0;
  vec2 p = vec2(hx + uSlant * k, hy + k);
  gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0);
}`;
const RAIN_FS = `#version 300 es
precision highp float; uniform vec4 uCol; out vec4 o;
void main(){ o = uCol; }`;

// Each flake falls at its own pace (near ones bigger and faster), sways side to side and is carried by the wind.
const FLAKE_VS = `#version 300 es
uniform vec2 uSize; uniform float uTime, uSlant, uCount; uniform vec2 uSpeed, uPx; uniform float uSway;
out float vA;
void main(){
  float fi = float(gl_VertexID);
  if (fi >= uCount){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float near = fract(fi * 0.6180339);
  float sp = mix(uSpeed.x, uSpeed.y, near);
  float y = mod(fract(fi * 0.7548777) * uSize.y + uTime * sp, uSize.y);
  float x = fract(fi * 0.5698403) * uSize.x + uSlant * uTime * sp + sin(uTime * (0.8 + near) + fi) * uSway * (0.5 + near);
  x = mod(x, uSize.x);
  gl_PointSize = mix(uPx.x, uPx.y, near * near);
  vA = 0.5 + 0.5 * near;
  gl_Position = vec4(x / uSize.x * 2.0 - 1.0, 1.0 - y / uSize.y * 2.0, 0.0, 1.0);
}`;
const FLAKE_FS = `#version 300 es
precision highp float; uniform vec4 uCol; in float vA; out vec4 o;
void main(){ vec2 d = gl_PointCoord - 0.5; o = vec4(uCol.rgb, uCol.a * vA * (1.0 - smoothstep(0.25, 0.5, length(d)))); }`;

export class GpuRain {
  private readonly flake: WebGLProgram;
  private readonly rain: WebGLProgram;
  private readonly rainVao: WebGLVertexArrayObject;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.rain = compile(gl, RAIN_VS, RAIN_FS);
    this.flake = compile(gl, FLAKE_VS, FLAKE_FS);
    this.rainVao = gl.createVertexArray() as WebGLVertexArrayObject;
  }

  /** Screen-space streaks slanted by the wind across your view; none under a roof (the caller sets env.rain to 0). */
  drawRain(env: Env, w: number, h: number, windSide: number, time: number): void {
    if (env.rain < 0.05) return;
    if (env.snow > 0) this.drawSnow(env, w, h, windSide, time);
    const n = Math.floor(env.rain * (1 - env.snow) * w * 0.9);
    if (n <= 0) return;
    const gl = this.gl;
    const p = this.rain;
    gl.useProgram(p);
    gl.bindVertexArray(this.rainVao);
    gl.uniform2f(loc(gl, p, 'uSize'), w, h);
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    gl.uniform1f(loc(gl, p, 'uSlant'), Math.max(-1.5, Math.min(1.5, windSide * 0.12)));
    gl.uniform1f(loc(gl, p, 'uSpeed'), GPU_FX.rainSpeed);
    gl.uniform1f(loc(gl, p, 'uCount'), n);
    gl.uniform4f(loc(gl, p, 'uLens'), GPU_FX.rainLen[0], GPU_FX.rainLen[1], GPU_FX.rainLen[2], GPU_FX.rainLen[3]);
    const light = 0.45 + env.day * 0.4;
    const c = GPU_FX.rainColour;
    gl.uniform4f(loc(gl, p, 'uCol'), (c[0] / 255) * light, (c[1] / 255) * light, (c[2] / 255) * light, GPU_FX.rainStrength);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, n * 2);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }

  private drawSnow(env: Env, w: number, h: number, windSide: number, time: number): void {
    const F = GPU_FX;
    const n = Math.floor(env.rain * env.snow * w * F.flakeCount);
    if (n <= 0) return;
    const gl = this.gl;
    const p = this.flake;
    gl.useProgram(p);
    gl.bindVertexArray(this.rainVao);
    gl.uniform2f(loc(gl, p, 'uSize'), w, h);
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    gl.uniform1f(loc(gl, p, 'uSlant'), Math.max(-2, Math.min(2, windSide * 0.2)));
    gl.uniform1f(loc(gl, p, 'uCount'), n);
    gl.uniform2f(loc(gl, p, 'uSpeed'), F.flakeSpeed[0], F.flakeSpeed[1]);
    const px = Math.max(1, h / 540);
    gl.uniform2f(loc(gl, p, 'uPx'), F.flakeSize[0] * px, F.flakeSize[1] * px);
    gl.uniform1f(loc(gl, p, 'uSway'), F.flakeSway * px);
    const light = 0.5 + env.day * 0.5;
    const c = F.flakeColour;
    gl.uniform4f(loc(gl, p, 'uCol'), (c[0] / 255) * light, (c[1] / 255) * light, (c[2] / 255) * light, F.flakeStrength);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }
}
