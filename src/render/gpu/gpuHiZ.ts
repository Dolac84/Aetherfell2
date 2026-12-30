// Occlusion culling: a small grid of the farthest world depth per screen tile, read back a frame or two late, says which things stand wholly behind walls.
import { compile, loc, makeTexture } from './glUtil';

/** Grid size in tiles; `move` = metres the eye may have moved since the grid was taken before it stops being trusted. */
export const GPU_HIZ = { w: 64, h: 36, move: 1.5, near: 3, margin: 0.6, slope: 0.02 } as const;

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uDepth; uniform ivec2 uSize; uniform float uNear, uFar; out vec4 o;
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy), g = ivec2(${GPU_HIZ.w}, ${GPU_HIZ.h});
  ivec2 a = c * uSize / g, b = max(a + 1, (c + 1) * uSize / g);
  float m = 0.0;
  for (int y = a.y; y < b.y; y++) for (int x = a.x; x < b.x; x++) m = max(m, texelFetch(uDepth, ivec2(x, y), 0).r);
  float d = m >= 1.0 ? 1e9 : 2.0 * uNear * uFar / (uFar + uNear - (m * 2.0 - 1.0) * (uFar - uNear));
  float v = min(65535.0, floor(d * 32.0));
  o = vec4(floor(v / 256.0), mod(v, 256.0), 0.0, 255.0) / 255.0;
}`;

export type Hidden = (x: number, y: number, z: number, r: number, h: number) => boolean;

export class GpuHiZ {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private readonly tex: WebGLTexture;
  private readonly pbo: WebGLBuffer;
  private readonly bytes = new Uint8Array(GPU_HIZ.w * GPU_HIZ.h * 4);
  private readonly depth = new Float32Array(GPU_HIZ.w * GPU_HIZ.h);
  private sync: WebGLSync | null = null;
  private pending = { vp: new Float32Array(16), eye: { x: 0, y: 0, z: 0 } };
  private ready = { vp: new Float32Array(16), eye: { x: 0, y: 0, z: 0 }, ok: false };

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.tex = makeTexture(gl, gl.RGBA8, GPU_HIZ.w, GPU_HIZ.h, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    this.pbo = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, this.bytes.length, gl.STREAM_READ);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  }

  /** Takes the world's depth (walls, land, buildings: drawn before sprites) into the grid, unless the last one is still on its way. */
  capture(depth: WebGLTexture, w: number, h: number, vp: Float32Array, eye: { x: number; y: number; z: number }, near: number, far: number, back: WebGLFramebuffer): void {
    const gl = this.gl;
    if (this.sync) return;
    const depthTest = gl.isEnabled(gl.DEPTH_TEST);
    const blend = gl.isEnabled(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, GPU_HIZ.w, GPU_HIZ.h);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.uniform1i(loc(gl, this.prog, 'uDepth'), 0);
    gl.uniform2i(loc(gl, this.prog, 'uSize'), w, h);
    gl.uniform1f(loc(gl, this.prog, 'uNear'), near);
    gl.uniform1f(loc(gl, this.prog, 'uFar'), far);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.readPixels(0, 0, GPU_HIZ.w, GPU_HIZ.h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.pending.vp.set(vp);
    this.pending.eye = { ...eye };
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, back);
    gl.viewport(0, 0, w, h);
    if (depthTest) gl.enable(gl.DEPTH_TEST);
    if (blend) gl.enable(gl.BLEND);
  }

  /** The grid read back, once the card has finished it (never waits for it). */
  /** Call first thing in a frame: Chrome's read is a round trip that waits for every GL call queued before it, so read before queuing this frame's. */
  collect(): void {
    const gl = this.gl;
    if (!this.sync || gl.getSyncParameter(this.sync, gl.SYNC_STATUS) !== gl.SIGNALED) return;
    gl.deleteSync(this.sync);
    this.sync = null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.bytes);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const b = this.bytes;
    for (let i = 0; i < this.depth.length; i++) this.depth[i] = ((b[i * 4] ?? 255) * 256 + (b[i * 4 + 1] ?? 255)) / 32;
    this.ready.vp.set(this.pending.vp);
    this.ready.eye = this.pending.eye;
    this.ready.ok = true;
  }

  /** A test for this frame (null: no grid yet, or the eye moved too far since it was taken). */
  tester(eye: { x: number; y: number; z: number }): Hidden | null {
    const r = this.ready;
    if (!r.ok || Math.hypot(eye.x - r.eye.x, eye.y - r.eye.y, eye.z - r.eye.z) > GPU_HIZ.move) return null;
    return (x, y, z, rad, h) => this.hidden(x, y, z, rad, h);
  }

  /** True when the box around a thing lies, in the grid's own view, wholly behind the world in every tile it covers. */
  private hidden(x: number, y: number, z: number, rad: number, h: number): boolean {
    const m = this.ready.vp;
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity, wMin = Infinity;
    for (let i = 0; i < 8; i++) {
      const px = x + (i & 1 ? rad : -rad), py = y + (i & 2 ? rad : -rad), pz = z + (i & 4 ? h : 0);
      const w = (m[3] ?? 0) * px + (m[7] ?? 0) * py + (m[11] ?? 0) * pz + (m[15] ?? 0);
      if (w < GPU_HIZ.near) return false;
      const u = ((m[0] ?? 0) * px + (m[4] ?? 0) * py + (m[8] ?? 0) * pz + (m[12] ?? 0)) / w;
      const v = ((m[1] ?? 0) * px + (m[5] ?? 0) * py + (m[9] ?? 0) * pz + (m[13] ?? 0)) / w;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); wMin = Math.min(wMin, w);
    }
    // Partly outside the grid's view: what lies there was never seen, so it may well be in sight now.
    if (u0 < -1 || v0 < -1 || u1 >= 1 || v1 >= 1) return false;
    const W = GPU_HIZ.w, H = GPU_HIZ.h;
    const tx0 = Math.floor((u0 * 0.5 + 0.5) * W), tx1 = Math.floor((u1 * 0.5 + 0.5) * W);
    const ty0 = Math.floor((v0 * 0.5 + 0.5) * H), ty1 = Math.floor((v1 * 0.5 + 0.5) * H);
    const front = wMin - GPU_HIZ.margin - wMin * GPU_HIZ.slope;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if ((this.depth[ty * W + tx] ?? 0) >= front) return false;
    return true;
  }
}
