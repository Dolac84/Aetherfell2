// A live level of the air (smoke, fog) on the graphics card: its cells as a 3D texture, risen, spread and thinned there.
import type { LiveAirDef } from '../../types';
import { AirSmoke, type AirOp } from '../airSmoke';
import { compile, loc } from './glUtil';

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** One step of AirSmoke's rule per cell (or, on a move, clearing the cells that came into reach), one layer a draw. */
const STEP_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
uniform sampler3D uA;
uniform ivec3 uN;
uniform ivec3 uO;
uniform ivec3 uOld;
uniform int uZ;
uniform int uMove;
uniform vec4 uK;
out vec4 o;
int wrapI(int a, int n) { return ((a % n) + n) % n; }
ivec3 wrap3(ivec3 g) { return ivec3(wrapI(g.x, uN.x), wrapI(g.y, uN.y), wrapI(g.z, uN.z)); }
bool inside(ivec3 g, ivec3 o0) { return all(greaterThanEqual(g, o0)) && all(lessThan(g, o0 + uN)); }
float at(ivec3 g) { return inside(g, uO) ? min(1.0, texelFetch(uA, wrap3(g), 0).r) : 0.0; }
void main() {
  ivec3 s = ivec3(int(gl_FragCoord.x), int(gl_FragCoord.y), uZ);
  ivec3 g = uO + wrap3(s - uO);
  if (uMove == 1) { o = vec4(inside(g, uOld) ? texelFetch(uA, s, 0).r : 0.0); return; }
  float v = (at(g) * uK.x + at(g - ivec3(0, 0, 1)) * uK.y + (at(g - ivec3(1, 0, 0)) + at(g + ivec3(1, 0, 0)) + at(g - ivec3(0, 1, 0)) + at(g + ivec3(0, 1, 0))) * uK.z) * uK.w;
  o = vec4(v < 0.001 ? 0.0 : v);
}`;

/** Sources: one point per cell they feed, added into its layer. */
const ADD_VS = `#version 300 es
in vec3 aP;
uniform float uN;
out float vA;
void main() { gl_Position = vec4((aP.xy + 0.5) / uN * 2.0 - 1.0, 0.0, 1.0); gl_PointSize = 1.0; vA = aP.z; }`;
const ADD_FS = `#version 300 es
precision highp float;
in float vA;
out vec4 o;
void main() { o = vec4(vA); }`;

export class GpuLiveAir {
  readonly live: AirSmoke;
  private readonly texs: WebGLTexture[] = [];
  private cur = 0;
  private version = -1;
  private readonly fbo: WebGLFramebuffer | null = null;
  private readonly step: WebGLProgram | null = null;
  private readonly add: WebGLProgram | null = null;
  private readonly vao: WebGLVertexArrayObject | null = null;
  private readonly buf: WebGLBuffer | null = null;

  /**
   * `smooth`: read between cells (fog) with repeat wrapping like the storage, else cell by cell (smoke). With float
   * targets the cells are worked here (two textures, read one, write the other); without, the CPU works them and sends them.
   */
  constructor(private readonly gl: WebGL2RenderingContext, def: LiveAirDef, smooth: boolean) {
    this.live = new AirSmoke(def);
    const onCard = gl.getExtension('EXT_color_buffer_float') !== null;
    this.live.gpu = onCard;
    const l = this.live;
    for (let i = 0; i < (onCard ? 2 : 1); i++) {
      const t = gl.createTexture() as WebGLTexture;
      gl.bindTexture(gl.TEXTURE_3D, t);
      gl.texStorage3D(gl.TEXTURE_3D, 1, onCard ? gl.R16F : gl.R8, l.n, l.n, l.tall);
      for (const pn of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, pn, smooth ? gl.LINEAR : gl.NEAREST);
      if (smooth) for (const pn of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, pn, gl.REPEAT);
      this.texs.push(t);
    }
    if (!onCard) return;
    this.fbo = gl.createFramebuffer();
    this.step = compile(gl, VS, STEP_FS);
    this.add = compile(gl, ADD_VS, ADD_FS);
    this.vao = gl.createVertexArray();
    this.buf = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const a = gl.getAttribLocation(this.add, 'aP');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    // Start clear (texStorage leaves the cells undefined).
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.clearColor(0, 0, 0, 0);
    for (const t of this.texs) for (let z = 0; z < l.tall; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** The cells as they stand now. */
  get tex(): WebGLTexture {
    return this.texs[this.cur] as WebGLTexture;
  }

  /** Runs the queued work on the card, or sends the CPU's cells when they changed. */
  upload(): void {
    const l = this.live;
    const gl = this.gl;
    if (l.gpu) {
      if (l.ops.length) this.run(l.ops.splice(0));
      return;
    }
    if (l.version === this.version || !Number.isFinite(l.ox)) return;
    this.version = l.version;
    gl.bindTexture(gl.TEXTURE_3D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, l.n, l.n, l.tall, gl.RED, gl.UNSIGNED_BYTE, l.bytes);
  }

  private run(ops: AirOp[]): void {
    const gl = this.gl;
    const l = this.live;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, l.n, l.n);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    for (const op of ops) {
      if (op.kind === 'step' && op.adds.length) this.feed(op.adds);
      const p = this.step as WebGLProgram;
      gl.useProgram(p);
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_3D, this.tex);
      gl.uniform1i(loc(gl, p, 'uA'), 0);
      gl.uniform3i(loc(gl, p, 'uN'), l.n, l.n, l.tall);
      gl.uniform3i(loc(gl, p, 'uO'), op.o[0], op.o[1], op.o[2]);
      const old = op.kind === 'move' ? op.old ?? [op.o[0] + 1e6, 0, 0] : op.o;
      gl.uniform3i(loc(gl, p, 'uOld'), old[0], old[1], old[2]);
      gl.uniform1i(loc(gl, p, 'uMove'), op.kind === 'move' ? 1 : 0);
      if (op.kind === 'step') gl.uniform4f(loc(gl, p, 'uK'), op.k[0], op.k[1], op.k[2], op.k[3]);
      const out = this.texs[1 - this.cur] as WebGLTexture;
      const zl = loc(gl, p, 'uZ');
      for (let z = 0; z < l.tall; z++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, out, 0, z);
        gl.uniform1i(zl, z);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      this.cur = 1 - this.cur;
    }
    gl.bindTexture(gl.TEXTURE_3D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
  }

  /** Adds this step's sources into the current cells, one draw per layer that has any (the step clamps each cell to 1). */
  private feed(adds: number[]): void {
    const gl = this.gl;
    const l = this.live;
    const nn = l.n * l.n;
    const count = adds.length / 2;
    const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => (adds[a * 2] ?? 0) - (adds[b * 2] ?? 0));
    const pts = new Float32Array(count * 3);
    const firsts: number[] = [];
    let lastZ = -1;
    order.forEach((i, j) => {
      const slot = adds[i * 2] ?? 0;
      const z = Math.floor(slot / nn);
      if (z !== lastZ) (firsts.push(j, z), (lastZ = z));
      pts[j * 3] = slot % l.n;
      pts[j * 3 + 1] = Math.floor((slot % nn) / l.n);
      pts[j * 3 + 2] = adds[i * 2 + 1] ?? 0;
    });
    const p = this.add as WebGLProgram;
    gl.useProgram(p);
    gl.uniform1f(loc(gl, p, 'uN'), l.n);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STREAM_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let f = 0; f < firsts.length; f += 2) {
      const start = firsts[f] ?? 0;
      const end = firsts[f + 2] ?? count;
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tex, 0, firsts[f + 1] ?? 0);
      gl.drawArrays(gl.POINTS, start, end - start);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** The heights the level spans while it holds anything ([lo, hi], or an empty span). */
  span(): [number, number] {
    const l = this.live;
    return l.active ? [l.oz * l.cell, (l.oz + l.tall) * l.cell] : [1e9, -1e9];
  }
}
