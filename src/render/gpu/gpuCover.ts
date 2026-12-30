// What this frame's nearest things hide of the rest: the farthest depth of every few pixels, taken between two lots of them and asked by the vertex shaders of what comes after
import { compile, loc, makeTexture } from './glUtil';

/** Screen pixels to a cell of the cover, each way. */
const CELL = 4;

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uDepth;
void main(){
  ivec2 a = ivec2(gl_FragCoord.xy) * ${CELL}, last = textureSize(uDepth, 0) - 1;
  float m = 0.0;
  for (int i = 0; i < ${CELL * CELL}; i++) m = max(m, texelFetch(uDepth, min(a + ivec2(i % ${CELL}, i / ${CELL}), last), 0).r);
  gl_FragDepth = m;
}`;

/** GLSL (vertex): whether a square of half width `h` (pixels) round `c` with its nearest at depth `z` is wholly hidden; one wider than a cell never is. */
export const COVERED = `
uniform sampler2D uCover;
bool covered(vec2 c, float h, float z){
  ivec2 a = ivec2((c - h) / ${CELL}.0), b = ivec2((c + h) / ${CELL}.0), last = textureSize(uCover, 0) - 1;
  if (h > ${CELL / 2}.0) return false;
  a = clamp(a, ivec2(0), last); b = clamp(b, ivec2(0), last);
  return z > max(max(texelFetch(uCover, a, 0).r, texelFetch(uCover, b, 0).r), max(texelFetch(uCover, ivec2(a.x, b.y), 0).r, texelFetch(uCover, ivec2(b.x, a.y), 0).r));
}`;

/** What a pass that takes a cover part way through needs: the depth drawn so far, its size and where drawing goes on. */
export interface Drawn {
  depth: WebGLTexture;
  w: number;
  h: number;
  back: WebGLFramebuffer;
}

export class GpuCover {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private tex: WebGLTexture | null = null;
  private w = 0;
  private h = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
  }

  /** Takes what is drawn so far and binds it to texture unit `unit`. */
  take({ depth, w, h, back }: Drawn, unit: number): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    if (this.w !== w || this.h !== h) {
      gl.deleteTexture(this.tex);
      gl.activeTexture(gl.TEXTURE0 + unit);
      this.tex = makeTexture(gl, gl.DEPTH_COMPONENT24, Math.ceil(w / CELL), Math.ceil(h / CELL), gl.DEPTH_COMPONENT, gl.UNSIGNED_INT);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tex, 0);
      [this.w, this.h] = [w, h];
    }
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.viewport(0, 0, Math.ceil(w / CELL), Math.ceil(h / CELL));
    gl.useProgram(this.prog);
    gl.uniform1i(loc(gl, this.prog, 'uDepth'), unit);
    gl.bindVertexArray(this.vao);
    gl.depthFunc(gl.ALWAYS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, back);
    gl.viewport(0, 0, w, h);
  }
}
