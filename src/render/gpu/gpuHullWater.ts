// The water a holed boat has shipped, seen inside her: a level sheet in her hull that rises as she fills, slops about and is cut off by her own planks as she leans
import { tileCode } from '../../content/tiles';
import type { Env } from '../lighting';
import { farColours } from '../raycaster/lodLooks';
import { compile, loc } from './glUtil';
import { LIQUID_SHINE, SURFACE_OUT } from './gpuSurfaces';
import { GPU_WATER, WATER_SHADER, type Ripples } from './gpuWater';

const f = (x: number): string => x.toFixed(4);
/** Metres past her ends the sheet is laid (what is outside her is cut away), how deep it must be to hide her floor, and the wave it slops in. */
const POOL = { past: 0.6, hides: 0.35, slop: 0.05 } as const;

const VS = `#version 300 es
uniform mat4 uVP; uniform float uWet; uniform vec4 uAt, uBox; out vec3 vPos;
void main(){
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0, q = uBox.xy + c * uBox.zw;
  vPos = vec3(uAt.x + q.x * uAt.z - q.y * uAt.w, uAt.y + q.x * uAt.w + q.y * uAt.z, uWet);
  gl_Position = uVP * vec4(vPos, 1.0);
}`;

const FS = `#version 300 es
precision highp float; precision highp int;
uniform vec3 uEye, uFog, uTone; uniform float uFogDist; uniform int uI;
in vec3 vPos; layout(location = 0) out vec4 o;
${SURFACE_OUT}
${WATER_SHADER}
void main(){
  vec3 l = (vPos - uHull[uI].xyz) * uHullT[uI];
  if (!within(uI, l)) discard;
  float px = length(fwidth(vPos.xy)), deep = l.z - uHullC[uI].z;
  // Shallow, her floorboards show through it.
  vec2 cell = floor(vPos.xy * 16.0);
  if (deep < ${f(POOL.hides)} * wHash(cell)) discard;
  vec2 q = vPos.xy, g = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float t = float(i), an = t * 1.9 + 0.3, k = 3.0 + t * 1.7; vec2 d = vec2(cos(an), sin(an));
    g += d * k * cos(dot(q, d) * k - uTime * (2.2 + t * 0.7)) * ${f(POOL.slop)} / (1.0 + t);
  }
  float n = wNoise(q * 5.0 + vec2(uTime * 0.7, -uTime * 0.5)) * 0.6 + wNoise(q * 12.0 - uTime * 0.8) * 0.4;
  float foam = smoothstep(0.66, 0.74, n + 0.12 * (1.0 - smoothstep(0.0, 0.5, deep)));
  vec3 base = mix(uTone * (1.15 - 0.4 * min(1.0, deep)), vec3(${GPU_WATER.foam.join(', ')}), foam * 0.8);
  surfaceOut(base, normalize(vec3(-g, 1.0)), 1.0, ${f(LIQUID_SHINE)} * (1.0 - foam));
  float d = length(vPos - uEye), fo = min(0.97, 1.0 - exp(-d / uFogDist));
  o = vec4(uFog * fo, 1.0);
}`;

export class GpuHullWater {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
  }

  draw(vp: Float32Array, eye: { x: number; y: number; z: number }, env: Env, time: number, ripples: Ripples): void {
    const hulls = ripples.swell.hulls;
    if (!hulls.some((h) => h.flood > 0.01)) return;
    const gl = this.gl;
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    ripples.bind(gl, p);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
    gl.uniform3f(loc(gl, p, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform3f(loc(gl, p, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    const at = tileCode('water') * 3;
    const far = farColours();
    gl.uniform3f(loc(gl, p, 'uTone'), (far[at] ?? 0) / 255, (far[at + 1] ?? 0) / 255, (far[at + 2] ?? 0) / 255);
    hulls.forEach((h, i) => {
      if (h.flood <= 0.01) return;
      const [c, s] = [Math.cos(h.yaw), Math.sin(h.yaw)];
      gl.uniform1i(loc(gl, p, 'uI'), i);
      gl.uniform1f(loc(gl, p, 'uWet'), h.wet);
      gl.uniform4f(loc(gl, p, 'uAt'), h.x, h.y, c, s);
      gl.uniform4f(loc(gl, p, 'uBox'), h.x0 + h.length / 2 - h.pivot[0], h.yc - h.pivot[1], h.length / 2 + POOL.past, Math.max(...h.ribs) + POOL.past);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
    gl.bindVertexArray(null);
  }
}
