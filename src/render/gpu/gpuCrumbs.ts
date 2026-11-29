// GPU crumbs: the crumble's pixels (vfx/crumble.ts) as solid squares in the surface pass, so the one light pass lights them like sprites
import type { Env } from '../lighting';
import { compile, loc } from './glUtil';
import type { CamBasis } from './glUtil';
import { SURFACE_OUT } from './gpuSurfaces';

/** Floats per crumb (the motes' vertex layout): x y z size, r g b glow, life soft palette solid. */
const STRIDE = 12;
/** Life share (1..0) over which a crumb dissolves in a dither. */
const FADE = 0.3;

const VS = `#version 300 es
uniform mat4 uVP; uniform float uFpx;
in vec4 aPos; in vec4 aCol; in vec4 aLife;
flat out vec3 fCol; flat out float fLife; out float vDist;
void main(){
  gl_Position = uVP * vec4(aPos.xyz, 1.0);
  gl_PointSize = max(1.0, aPos.w * uFpx / max(0.1, gl_Position.w));
  fCol = aCol.rgb; fLife = aLife.x; vDist = max(0.0, gl_Position.w);
}`;
const FS = `#version 300 es
precision highp float;
uniform vec3 uFog; uniform float uFogDist;
${SURFACE_OUT}
flat in vec3 fCol; flat in float fLife; in float vDist; layout(location = 0) out vec4 o;
const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (BAYER[(px.y & 3) * 4 + (px.x & 3)] >= floor(min(1.0, fLife / ${FADE}) * 16.0 + 0.5)) discard;
  // A sprite pixel that is no sprite of its own (number -1): lit from all sides, shades nothing of itself.
  spriteOut(fCol, -1);
  float f = min(0.97, 1.0 - exp(-vDist / uFogDist));
  o = vec4(uFog * f, 1.0);
}`;

export class GpuCrumbs {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buf: WebGLBuffer;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    this.buf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const [i, name] of ['aPos', 'aCol', 'aLife'].entries()) {
      const a = gl.getAttribLocation(this.prog, name);
      if (a < 0) continue;
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(a, 1);
    }
  }

  /** Drawn while the surface targets are bound, after the sprites: each crumb writes its depth, colour and "sprite" mark. */
  draw(vp: Float32Array, cam: CamBasis, env: Env, height: number, crumbs: { readonly data: Float32Array; readonly count: number }): void {
    if (crumbs.count === 0) return;
    const gl = this.gl;
    const pg = this.prog;
    gl.useProgram(pg);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, crumbs.data.subarray(0, crumbs.count * STRIDE), gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(loc(gl, pg, 'uVP'), false, vp);
    gl.uniform1f(loc(gl, pg, 'uFpx'), height / (2 * cam.tanY));
    gl.uniform1f(loc(gl, pg, 'uFogDist'), env.fogDist);
    gl.uniform3f(loc(gl, pg, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.drawArraysInstanced(gl.POINTS, 0, 1, crumbs.count);
  }
}
