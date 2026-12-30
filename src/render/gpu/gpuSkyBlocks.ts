// Which blocks of the cloud maps hold anything: how low and how high in two bytes a layer, so the cloud march steps over clear air
import { CONTENT } from '../../content';
import { compile, loc } from './glUtil';
import { MAP_VS } from './gpuSkyMapShader';

/** Map texels a block is wide. */
const B = 16;

const FS = (nl: number, n: number): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2DArray uMap; uniform int uRing; uniform float uFrom; uniform vec4 uL[${nl}]; // softness, tower, billow, rain
uniform vec4 uLA[${nl}];
out uvec4 o;
void main(){
  ivec2 b = ivec2(gl_FragCoord.xy) * ${B}; uvec4 m4 = uvec4(0u);
  for (int l = 0; l < ${nl}; l++){
    float e = 0.0, wet = 0.0, lo = 1.0, hi = 0.0, th = 0.0;
    // One texel past the block too: the maps are read smoothly.
    for (int j = -1; j <= ${B}; j++) for (int i = -1; i <= ${B}; i++){
      vec4 m = texelFetch(uMap, ivec3((b + ivec2(i, j) + ${n}) % ${n}, uRing * ${nl} + l), 0);
      e = max(e, m.r - 0.5); wet = max(wet, m.a); lo = min(lo, m.g); hi = max(hi, m.g); th = max(th, m.b);
    }
    if (e <= 0.0) continue;
    vec4 L = uL[l], A = uLA[l]; float r = min(1.0, e / (L.x + 0.25));
    float top = L.y < 0.0 ? 1.0 : min(1.0, 1.0 - L.y + L.y * r * (2.0 - r) + 0.11 * L.z);
    float k = clamp(e / L.x, 0.0, 1.0), span = A.y + A.z;
    bool falls = L.w > 0.5 && wet > 0.01 && k * k * (3.0 - 2.0 * k) > uFrom * (1.0 - 0.4 * wet);
    uint from = falls ? 0u : uint(clamp(floor(lo * A.y / span * 254.0), 1.0, 254.0));
    uint to = uint(clamp(ceil((hi * A.y + max(1.0, th * A.z) * top) / span * 254.0) + 1.0, 1.0, 255.0));
    m4[l >> 1] |= (from | to << 8) << ((l & 1) * 16);
  }
  o = m4;
}`;

/**
 * GLSL `blockAt(pd, d, left)`: what the block at pd holds and how far along d it goes on; `liveAt(m, z, dz, gate)`: which of its
 * layers matter at height z, and how far up or down the slope dz the next of them is. A layer is two bytes, the lowest and
 * highest cloud in the block (shares of the layer's span; lowest 0: it rains, down to the ground), so eight layers are one read.
 */
export const blocksGlsl = (nl: number, nr: number, n: number): string => `
uniform highp usampler2DArray uHas;
uvec4 blockOf(vec2 k, int r){ return texelFetch(uHas, ivec3(k - ${n / B}.0 * floor(k / ${n / B}.0), r), 0); }
uvec4 blockAt(vec2 pd, vec2 d, out float left, out uvec4 more){
  left = 1e9; more = uvec4(0u);
  for (int r = 0; r < ${nr}; r++){
    vec4 R = uRing[r]; vec2 a = abs(pd - R.xy); float e = max(a.x, a.y);
    if (e >= R.z) continue;
    float w = R.w * ${(B / n).toFixed(8)}; vec2 c = floor(pd / w);
    // The next map is blended in toward this one's edge.
    if (r + 1 < ${nr} && e > R.z * 0.75 - w) more = blockOf(floor(pd / (uRing[r + 1].w * ${(B / n).toFixed(8)})), r + 1);
    vec2 x = (c + step(0.0, d)) * w - pd;
    if (abs(d.x) > 1e-5) left = x.x / d.x;
    if (abs(d.y) > 1e-5) left = min(left, x.y / d.y);
    return blockOf(c, r);
  }
  return uvec4(0u);
}
void liveIn(uvec4 m, float z, float dz, inout uint o, inout float gate){
  for (int l = 0; l < ${nl}; l++){
    uint b = m[l >> 1] >> ((l & 1) * 16) & 65535u; if (b == 0u) continue;
    vec4 A = uLA[l]; float k = (A.y + A.z) / 254.0, lo = (b & 255u) == 0u ? -1e9 : A.x + float((b & 255u) - 1u) * k, hi = A.x + float(b >> 8) * k;
    if (z < lo){ if (dz > 0.0) gate = min(gate, (lo - z) / dz); }
    else if (z > hi){ if (dz < 0.0) gate = min(gate, (hi - z) / dz); }
    else o |= 1u << l;
  }
}`;

export class GpuSkyBlocks {
  private readonly tex: WebGLTexture;
  private readonly prog: WebGLProgram;
  private readonly side: number;
  private readonly look: number[];

  constructor(private readonly gl: WebGL2RenderingContext, n: number, nl: number, nr: number) {
    if (nl > 8 || n % B !== 0) throw new Error('sky blocks: at most 8 layers, maps a multiple of the block');
    this.side = n / B;
    this.prog = compile(gl, MAP_VS, FS(nl, n));
    this.look = CONTENT.sky.layers.flatMap((l) => [Math.max(0.01, l.softness), (l.thickness ?? 0) <= 0 ? -1 : l.tower ?? 0, l.billow ?? 0.6, l.rain ? 1 : 0]);
    this.tex = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.NEAREST);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA32UI, this.side, this.side, nr);
  }

  /** Looks again at the blocks of map `ring` that the redrawn texel rectangles touch (framebuffer, scissor test and vertex array as the map fill left them). */
  update(map: WebGLTexture, spans: readonly number[], ring: number, rects: readonly (readonly [number, number, number, number])[]): void {
    const gl = this.gl;
    const p = this.prog;
    gl.useProgram(p);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tex, 0, ring);
    gl.viewport(0, 0, this.side, this.side);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, map);
    gl.uniform1i(loc(gl, p, 'uMap'), 0);
    gl.uniform1i(loc(gl, p, 'uRing'), ring);
    gl.uniform1f(loc(gl, p, 'uFrom'), CONTENT.sky.rain.from);
    gl.uniform4fv(loc(gl, p, 'uL'), this.look);
    gl.uniform4fv(loc(gl, p, 'uLA'), spans);
    for (const [x, y, w, h] of rects) for (const [bx, bw] of this.runs(x, w)) for (const [by, bh] of this.runs(y, h)) {
      gl.scissor(bx, by, bw, bh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  /** The wrapped block slots that texels a..a+len and their neighbours fall in. */
  private runs(a: number, len: number): [number, number][] {
    const s = this.side;
    const i0 = Math.floor((a - 1) / B);
    const i1 = Math.floor((a + len) / B) + 1;
    if (len <= 0) return [];
    if (i1 - i0 >= s) return [[0, s]];
    if (i0 < 0) return [[s + i0, -i0], [0, i1]];
    if (i1 > s) return [[i0, s - i0], [0, i1 - s]];
    return [[i0, i1 - i0]];
  }

  bind(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.uniform1i(loc(gl, p, 'uHas'), unit);
  }
}
