// Culling for ray-marched boxes (bricks): off-screen boxes dropped, the rest drawn nearest first with a depth copy between batches so hidden pixels skip their march.
import type { CamBasis } from './glUtil';
import { makeTexture } from './glUtil';

/**
 * Passes that set `gl_FragDepth` lose the card's early depth test: every covered pixel runs its whole march even when a
 * nearer wall already hides it. Drawing nearest first in a few batches and copying the depth between them lets each
 * later pixel compare where its box starts against what already stands there and stop at once. The copy is one blit of
 * the low-res target's depth.
 */
export class DepthCopy {
  private readonly fbo: WebGLFramebuffer;
  private tex: WebGLTexture | null = null;
  private w = 0;
  private h = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
  }

  /** Copies the depth of `from` (the bound scene target, `w` x `h`) and keeps drawing into it. Returns the copy. */
  copy(from: WebGLFramebuffer, w: number, h: number): WebGLTexture {
    const gl = this.gl;
    if (!this.tex || w !== this.w || h !== this.h) {
      if (this.tex) gl.deleteTexture(this.tex);
      this.tex = makeTexture(gl, gl.DEPTH_COMPONENT24, w, h, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT);
      this.w = w;
      this.h = h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tex, 0);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, from);
    return this.tex;
  }
}

/** True when a box (centre `c` relative to the eye, bounding radius `r`) may show: in front of the eye and inside the view's sides. */
export function inView(cam: CamBasis, cx: number, cy: number, cz: number, r: number): boolean {
  const f = cx * cam.fwd[0] + cy * cam.fwd[1] + cz * cam.fwd[2];
  if (f < -r) return false;
  const tx = cam.tanY * cam.aspect;
  const sx = Math.abs(cx * cam.right[0] + cy * cam.right[1] + cz * cam.right[2]);
  if (sx - f * tx > r * Math.sqrt(1 + tx * tx)) return false;
  const sy = Math.abs(cx * cam.up[0] + cy * cam.up[1] + cz * cam.up[2]);
  return !(sy - f * cam.tanY > r * Math.sqrt(1 + cam.tanY * cam.tanY));
}

/**
 * Instances (`stride` floats each) sorted nearest first and cut into batches at the `cuts` shares (GPU_STRUCT.occlude):
 * `draw(data, n, occ)` is called per batch, `occ` the depth copy made just before it (null for the first batch).
 */
export function nearFirst(src: Float32Array, dist: Float32Array, n: number, stride: number, cuts: readonly number[], min: number, depth: () => WebGLTexture | null, draw: (data: Float32Array, n: number, occ: WebGLTexture | null) => void): void {
  if (n < min) {
    draw(src.subarray(0, n * stride), n, null);
    return;
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (dist[a] ?? 0) - (dist[b] ?? 0));
  const out = new Float32Array(n * stride);
  order.forEach((k, i) => out.set(src.subarray(k * stride, k * stride + stride), i * stride));
  let from = 0;
  for (const share of [...cuts, 1]) {
    const to = Math.min(n, Math.max(from, Math.round(n * share)));
    if (to > from) draw(out.subarray(from * stride, to * stride), to - from, from === 0 ? null : depth());
    from = to;
  }
}
