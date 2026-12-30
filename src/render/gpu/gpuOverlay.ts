/** The held item laid over the scene, always on top: its warped picture drawn by the GPU, then the pixel buffer `ViewModel` paints its trails and sparks into. */
import { compile, loc, makeTexture } from './glUtil';
import type { Surface } from '../vfx/glow';
import type { WarpJob } from '../entities/spriteWarp';

const VS = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; uniform sampler2D uTex; in vec2 vUv; out vec4 o;
void main(){
  vec4 c = texture(uTex, vUv);
  // alpha 1: the item (replaces). alpha 0 with colour: light added on top. In between: a speck covering what is behind.
  if (c.a == 0.0) { if (c.r + c.g + c.b == 0.0) discard; o = vec4(c.rgb, 0.0); }
  else o = vec4(c.rgb * c.a, c.a);
}`;

// Same sums as spriteWarp.blitWarped: each pixel undoes the warp at four points of itself and keeps the picture's colour if two land on it.
const WARP_FS = `#version 300 es
precision highp float; uniform sampler2D uArt; uniform float uH; uniform vec2 uGrip; uniform vec4 uAxis; uniform vec4 uShape; uniform vec2 uTaper; uniform vec4 uLight; out vec4 o;
void main(){
  float x = floor(gl_FragCoord.x);
  float y = uH - 1.0 - floor(gl_FragCoord.y);
  int n = 0;
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    vec2 off = vec2((k & 1) == 1 ? 0.75 : 0.25, k > 1 ? 0.75 : 0.25);
    float dx = x + off.x - uGrip.x;
    float dy = y + off.y - uGrip.y;
    float dl = dx * uAxis.x + dy * uAxis.y;
    float dc = dx * uAxis.z + dy * uAxis.w;
    float a = 0.0; float c = 0.0; float p = 1.0;
    for (int i = 0; i < 3; i++) {
      a = dl / (uShape.x * p * uShape.y);
      c = (dc / (uShape.x * p) - a * uShape.w) / uShape.z;
      p = 1.0 / (1.0 + uTaper.x * clamp(a / uTaper.y, 0.0, 1.2));
    }
    float u = 0.1 + (a + c) * 0.70710678;
    float v = 0.9 + (c - a) * 0.70710678;
    if (u < 0.0 || v < 0.0 || u >= 1.0 || v >= 1.0) continue;
    ivec2 sz = textureSize(uArt, 0);
    vec4 t = texelFetch(uArt, ivec2(int(floor(u * float(sz.x))), int(floor(v * float(sz.y)))), 0);
    if (t.a * 255.0 < 127.5) continue;
    n++;
    sum += floor(t.rgb * 255.0 + 0.5);
  }
  if (n < 2) discard;
  o = vec4(floor(min(vec3(255.0), sum / float(n) * uLight.rgb + uLight.a)) / 255.0, 1.0);
}`;

export class GpuOverlay {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private tex: WebGLTexture;
  private readonly warpProg: WebGLProgram;
  /** Each item picture's texture, made once. */
  private readonly arts = new WeakMap<Uint32Array, WebGLTexture>();
  /** Pixels the held item paints into (transparent = 0). Same size as the frame. */
  readonly surface: Surface = { width: 0, height: 0, pixels: new Uint32Array(0), clear: true, warped: [] };

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, FS);
    this.warpProg = compile(gl, VS, WARP_FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.tex = makeTexture(gl, gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE);
  }

  /** Clears the buffer for a new frame (resizing it with the frame). */
  begin(w: number, h: number): Surface {
    const s = this.surface;
    s.warped = [];
    if (s.width !== w || s.height !== h) {
      s.width = w;
      s.height = h;
      s.pixels = new Uint32Array(w * h);
      const gl = this.gl;
      gl.deleteTexture(this.tex);
      this.tex = makeTexture(gl, gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE);
    } else s.pixels.fill(0);
    return s;
  }

  draw(): void {
    const gl = this.gl;
    const s = this.surface;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    for (const job of s.warped ?? []) this.warp(job);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.width, s.height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(s.pixels.buffer));
    gl.uniform1i(loc(gl, this.prog, 'uTex'), 0);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }

  private warp(job: WarpJob): void {
    const gl = this.gl;
    const { s, w, box } = job;
    let art = this.arts.get(s.px);
    if (!art) {
      const side = Math.round(Math.sqrt(s.px.length));
      art = makeTexture(gl, gl.RGBA8, side, side, gl.RGBA, gl.UNSIGNED_BYTE);
      gl.bindTexture(gl.TEXTURE_2D, art);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, side, side, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(s.px.buffer, s.px.byteOffset, s.px.byteLength));
      this.arts.set(s.px, art);
    }
    const H = this.surface.height;
    const p = this.warpProg;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, art);
    gl.uniform1i(loc(gl, p, 'uArt'), 0);
    gl.uniform1f(loc(gl, p, 'uH'), H);
    gl.uniform2f(loc(gl, p, 'uGrip'), w.x, w.y);
    const ax = Math.sin(w.angle);
    const ay = -Math.cos(w.angle);
    gl.uniform4f(loc(gl, p, 'uAxis'), ax, ay, -ay, ax);
    gl.uniform4f(loc(gl, p, 'uShape'), w.side, w.along, w.across, w.shear);
    gl.uniform2f(loc(gl, p, 'uTaper'), w.taper, s.tipLen);
    gl.uniform4f(loc(gl, p, 'uLight'), w.r, w.g, w.b, w.flare * 70);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(box[0], H - 1 - box[3], box[2] - box[0] + 1, box[3] - box[1] + 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }
}
