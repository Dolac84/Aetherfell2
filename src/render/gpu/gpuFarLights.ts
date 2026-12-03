// Far lights: every light too far to trace drawn as one cheap glowing point, so towns light up at night from afar.
/**
 * Two lists, one look. Lights past `FAR_LIGHT.near[0]` (lighting.ts `LightMap.far`) glow as they stop lighting the world,
 * so the hand-over is smooth; past the 3D cells (`GPU_STRUCT`) each far building drawn (gpuFarBuildings.ts, same buffer,
 * nothing re-sent) glows by the lights its recipe holds, fading in where its real lights fade out. A glow is a soft
 * additive point the size of a part of its light's reach, depth tested half that nearer the eye, so the light inside a
 * house spills over its walls and windows but a hill hides it. Brightest at night, gone by full day.
 */
import { FAR_LIGHT, type Env } from '../lighting';
import { compile, loc } from './glUtil';
import type { CamBasis } from './glUtil';
import { FAR_FORM_STRIDE, type GpuFarBuildings } from './gpuFarBuildings';
import { GPU_STRUCT } from './gpuStructures';

/** `size`: glow across, as a share of its light's reach; `push`: m nearer the eye, as a share of that; `minPx`: never smaller
 * than this on screen; `strength`: brightness; `day`: how much daylight dims it; `haze`: fog reaches it this much more slowly. */
export const GPU_FAR_LIGHTS = { size: 0.6, push: 0.5, minPx: 1.5, strength: 0.9, day: 0.95, haze: 1.6 } as const;

const COMMON = `
uniform mat4 uVP; uniform vec3 uEye; uniform float uFpx, uFogDist, uK; uniform vec4 uBands; // near fade in, far fade out
flat out vec3 fCol;
void glow(vec3 p, float reach, vec3 col, float w, float push){
  vec3 to = uEye - p; float d = length(to);
  p += to / max(d, 1e-3) * min(push, d * 0.5);
  gl_Position = uVP * vec4(p, 1.0);
  float fog = 1.0 - exp(-max(0.0, gl_Position.w) / (uFogDist * ${GPU_FAR_LIGHTS.haze.toFixed(2)}));
  float px = reach * ${GPU_FAR_LIGHTS.size.toFixed(2)} * uFpx / max(0.1, gl_Position.w);
  // However far, a glow stays a speck of light.
  gl_PointSize = max(${GPU_FAR_LIGHTS.minPx.toFixed(1)}, px);
  fCol = col * w * uK * (1.0 - fog);
  if (w <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

// A light of the world: x, y, z, reach | r, g, b.
const VS_LIGHT = `#version 300 es
in vec4 aA; in vec4 aB;
${COMMON}
void main(){
  float d = length(aA.xy - uEye.xy);
  float w = smoothstep(uBands.x, uBands.y, d) * (1.0 - smoothstep(uBands.z, uBands.w, d));
  glow(aA.xyz, aA.w, aB.rgb, w, aA.w * ${GPU_FAR_LIGHTS.push.toFixed(2)});
}`;

// A far building: x, y, fx, fy | floor z, wall top, roof peak, roof kind (+4 drawn whole) | lights, colour, reach.
const VS_FORM = `#version 300 es
in vec4 aA; in vec4 aB; in vec3 aG;
${COMMON}
void main(){
  vec2 mid = aA.xy + aA.zw * 0.5;
  float d = length(mid - uEye.xy);
  float w = aB.w > 3.5 ? 1.0 : smoothstep(uBands.z, uBands.w, d);
  float c = aG.y;
  vec3 col = vec3(floor(c / 65536.0), mod(floor(c / 256.0), 256.0), mod(c, 256.0)) * (1.25 / 255.0);
  float n = aG.x;
  // More lights inside: brighter and a little wider.
  glow(vec3(mid, aB.x + min(aB.y, 1.6)), aG.z * sqrt(max(n, 0.0)), col * sqrt(max(n, 0.0)), n > 0.0 ? w : 0.0, max(aA.z, aA.w) * 0.5 + 1.0);
}`;

const FS = `#version 300 es
precision highp float;
flat in vec3 fCol; out vec4 o;
void main(){
  vec2 q = (gl_PointCoord - 0.5) * 2.0; float d2 = dot(q, q);
  if (d2 > 1.0) discard;
  float a = (1.0 - d2) * (1.0 - d2);
  o = vec4(fCol * (a * 0.45 + smoothstep(0.12, 0.0, d2) * 0.8), 0.0);
}`;

export class GpuFarLights {
  private readonly lightProg: WebGLProgram;
  private readonly formProg: WebGLProgram;
  private readonly lightVao: WebGLVertexArrayObject;
  private readonly formVao: WebGLVertexArrayObject;
  private readonly buf: WebGLBuffer;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly forms: GpuFarBuildings) {
    this.lightProg = compile(gl, VS_LIGHT, FS);
    this.formProg = compile(gl, VS_FORM, FS);
    // Every glow is one instanced point.
    this.buf = gl.createBuffer() as WebGLBuffer;
    const S = FAR_LIGHT.stride * 4;
    this.lightVao = this.vao(this.lightProg, this.buf, S, [['aA', 4, 0], ['aB', 4, 16]]);
    const F = FAR_FORM_STRIDE * 4;
    this.formVao = this.vao(this.formProg, forms.buf, F, [['aA', 4, 0], ['aB', 4, 16], ['aG', 3, 40]]);
  }

  private vao(p: WebGLProgram, buf: WebGLBuffer, stride: number, attrs: readonly (readonly [string, number, number])[]): WebGLVertexArrayObject {
    const gl = this.gl;
    const v = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (const [name, size, off] of attrs) {
      const a = gl.getAttribLocation(p, name);
      if (a < 0) continue;
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, size, gl.FLOAT, false, stride, off);
      gl.vertexAttribDivisor(a, 1);
    }
    gl.bindVertexArray(null);
    return v;
  }

  /** Draws the glows over the lit scene (depth tested, never written), `lights`/`count` from `LightMap.far`. */
  draw(vp: Float32Array, cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, h: number, lights: Float32Array, count: number): void {
    const k = GPU_FAR_LIGHTS.strength * (1 - GPU_FAR_LIGHTS.day * env.day);
    if (k <= 0.01 || (count === 0 && this.forms.count === 0)) return;
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    const bands: [number, number, number, number] = [FAR_LIGHT.near[0], FAR_LIGHT.near[1], GPU_STRUCT.range - GPU_STRUCT.fade, GPU_STRUCT.range];
    const set = (p: WebGLProgram): void => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
      gl.uniform3f(loc(gl, p, 'uEye'), eye.x, eye.y, eye.z);
      gl.uniform1f(loc(gl, p, 'uFpx'), h / (2 * cam.tanY));
      gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
      gl.uniform1f(loc(gl, p, 'uK'), k);
      gl.uniform4f(loc(gl, p, 'uBands'), bands[0], bands[1], bands[2], bands[3]);
    };
    if (count > 0) {
      set(this.lightProg);
      gl.bindVertexArray(this.lightVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, lights.subarray(0, count * FAR_LIGHT.stride), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.POINTS, 0, 1, count);
    }
    if (this.forms.count > 0) {
      set(this.formProg);
      gl.bindVertexArray(this.formVao);
      gl.drawArraysInstanced(gl.POINTS, 0, 1, this.forms.count);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
