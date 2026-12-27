// GPU particles: every particle of the one particle system (vfx/motes.ts) as a square pixel (a streak along its flight for kinds with one); lit ones in the surface pass, shining ones added after
import type { Env } from '../lighting';
import { attrib, compile, loc } from './glUtil';
import type { CamBasis } from './glUtil';
import { SURFACE_OUT } from './gpuSurfaces';
import { MOTE_STRIDE } from '../vfx/motes';
import { PARTICLE_RULES } from '../../content/particles';

/** The particle system's vertex data: x y z size, r g b glow, life (1..0) fade (share of life it dissolves over) streak (s) opacity; and each one's velocity. */
export interface MoteData {
  readonly data: Float32Array;
  readonly vel: Float32Array;
  readonly count: number;
}

// `uShine` picks which particles this draw takes: lit ones (glow under 0.5) or shining ones; the rest are pushed off screen.
// A streak: the point is grown to cover the pixels from where it is to where it was `streak` s ago, and the fragment keeps
// only the pixels on that line (fSeg, window pixels; fW half its width), fading towards the tail.
const VS = `#version 300 es
uniform mat4 uVP; uniform float uFpx, uShine, uMost; uniform vec2 uNear, uView;
in vec4 aPos; in vec4 aCol; in vec4 aLife; in vec3 aVel;
flat out vec3 fCol; flat out float fLife; flat out float fSee; flat out vec4 fSeg; flat out float fW; out float vDist;
void main(){
  if ((aCol.w >= 0.5) != (uShine > 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  vec4 c = uVP * vec4(aPos.xyz, 1.0);
  float px = max(1.0, aPos.w * uFpx / max(0.1, c.w));
  gl_Position = c;
  gl_PointSize = px;
  vec2 a = (c.xy / max(0.1, c.w) * 0.5 + 0.5) * uView;
  vec2 b = a;
  if (aLife.z > 0.0 && c.w > 0.1) {
    vec4 t = uVP * vec4(aPos.xyz - aVel * aLife.z, 1.0);
    if (t.w > 0.1) {
      b = (t.xy / t.w * 0.5 + 0.5) * uView;
      vec2 d = b - a; float l = length(d); float most = max(0.0, uMost - px);
      if (l > most) b = a + d * (most / l);
      vec2 e = abs(b - a);
      gl_PointSize = max(e.x, e.y) + px;
      gl_Position = vec4(((a + b) / uView - 1.0) * c.w, c.z, c.w);
    }
  }
  fSeg = vec4(a, b); fW = px * 0.5;
  fCol = aCol.rgb; fLife = min(1.0, aLife.x / max(0.01, aLife.y)); vDist = max(0.0, c.w);
  fSee = aLife.w * smoothstep(uNear.x, uNear.y, c.w);
}`;
const DITHER = `const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
bool gone(float life){ ivec2 px = ivec2(gl_FragCoord.xy); return BAYER[(px.y & 3) * 4 + (px.x & 3)] >= floor(life * 16.0 + 0.5); }
flat in vec4 fSeg; flat in float fW;
// 0 at the head .. 1 at the tail of a streak (0 for a plain square), or -1 off its line.
float along(){
  vec2 ab = fSeg.zw - fSeg.xy; float l = dot(ab, ab);
  if (l < 0.25) return 0.0;
  vec2 p = gl_FragCoord.xy; float t = clamp(dot(p - fSeg.xy, ab) / l, 0.0, 1.0);
  vec2 q = abs(p - fSeg.xy - ab * t);
  return max(q.x, q.y) > max(0.5, fW) ? -1.0 : t;
}`;
const LIT_FS = `#version 300 es
precision highp float;
uniform vec3 uFog; uniform float uFogDist;
${SURFACE_OUT}
flat in vec3 fCol; flat in float fLife; flat in float fSee; in float vDist; layout(location = 0) out vec4 o;
${DITHER}
void main(){
  float t = along();
  if (t < 0.0 || gone(fLife * fSee * (1.0 - 0.7 * t))) discard;
  // A sprite pixel that is no sprite of its own (number -1): lit from all sides, shades nothing of itself.
  spriteOut(fCol, -1);
  float f = min(0.97, 1.0 - exp(-vDist / uFogDist));
  o = vec4(uFog * f, 1.0);
}`;
const SHINE_FS = `#version 300 es
precision highp float;
uniform float uFogDist;
flat in vec3 fCol; flat in float fLife; flat in float fSee; in float vDist; out vec4 o;
${DITHER}
void main(){
  float t = along();
  if (t < 0.0 || gone(fLife) || fSee < 0.02) discard;
  o = vec4(fCol * fSee * (1.0 - 0.75 * t) * (1.0 - min(0.95, 1.0 - exp(-vDist / uFogDist))), 0.0);
}`;

export class GpuMotes {
  private readonly lit: WebGLProgram;
  private readonly shine: WebGLProgram;
  private readonly vaos: WebGLVertexArrayObject[] = [];
  private readonly buf: WebGLBuffer;
  private readonly velBuf: WebGLBuffer;
  /** Largest point the card draws (px). */
  private readonly mostPoint: number;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.lit = compile(gl, VS, LIT_FS);
    this.shine = compile(gl, VS, SHINE_FS);
    this.buf = gl.createBuffer() as WebGLBuffer;
    this.velBuf = gl.createBuffer() as WebGLBuffer;
    const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null;
    this.mostPoint = range?.[1] ?? 64;
    for (const pg of [this.lit, this.shine]) {
      const vao = gl.createVertexArray() as WebGLVertexArrayObject;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      for (const [i, name] of ['aPos', 'aCol', 'aLife'].entries()) {
        const a = attrib(pg, name);
        if (a < 0) continue;
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 4, gl.FLOAT, false, MOTE_STRIDE * 4, i * 16);
      }
      const av = attrib(pg, 'aVel');
      if (av >= 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.velBuf);
        gl.enableVertexAttribArray(av);
        gl.vertexAttribPointer(av, 3, gl.FLOAT, false, 12, 0);
      }
      this.vaos.push(vao);
    }
  }

  /** Drawn while the surface targets are bound, after the sprites: each lit particle writes its depth, colour and "sprite" mark. */
  drawLit(vp: Float32Array, cam: CamBasis, env: Env, height: number, m: MoteData): void {
    if (m.count === 0) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, m.data.subarray(0, m.count * MOTE_STRIDE), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.velBuf);
    gl.bufferData(gl.ARRAY_BUFFER, m.vel.subarray(0, m.count * 3), gl.DYNAMIC_DRAW);
    this.use(this.lit, 0, vp, cam, env, height);
    gl.uniform3f(loc(gl, this.lit, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.drawArrays(gl.POINTS, 0, m.count);
  }

  /** Drawn over the lit scene: shining particles (flames, sparks, glowing spell motes) add their light, depth-tested. */
  drawShine(vp: Float32Array, cam: CamBasis, env: Env, height: number, m: MoteData): void {
    if (m.count === 0) return;
    const gl = this.gl;
    this.use(this.shine, 1, vp, cam, env, height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, m.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  private use(pg: WebGLProgram, shine: number, vp: Float32Array, cam: CamBasis, env: Env, height: number): void {
    const gl = this.gl;
    gl.useProgram(pg);
    gl.bindVertexArray(this.vaos[shine] ?? null);
    gl.uniformMatrix4fv(loc(gl, pg, 'uVP'), false, vp);
    gl.uniform1f(loc(gl, pg, 'uFpx'), height / (2 * cam.tanY));
    gl.uniform1f(loc(gl, pg, 'uShine'), shine);
    gl.uniform2f(loc(gl, pg, 'uView'), height * cam.aspect, height);
    gl.uniform1f(loc(gl, pg, 'uMost'), Math.min(this.mostPoint, PARTICLE_RULES.streakMost));
    gl.uniform1f(loc(gl, pg, 'uFogDist'), env.fogDist);
    gl.uniform2f(loc(gl, pg, 'uNear'), PARTICLE_RULES.near[0], PARTICLE_RULES.near[1]);
  }
}
