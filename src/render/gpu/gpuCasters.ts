/**
 * Everything drawn as a sprite (creatures, people, dropped items, props, trees, rocks) casts a shadow of its own shape.
 * Each billboard the sprite pass drew last frame is filed under the 1 m columns of the solid field it covers (two per
 * column); a shadow ray crossing a column meets the sprite as a card turned toward the ray and is blocked where the
 * picture is solid. A caster around the ray's start or end (the pixel's own sprite, the hand holding the torch) is skipped.
 * A fading caster (`shade` < 1) blocks only some of its picture's texels, so its shadow dissolves with it instead of popping.
 */
import { loc, makeTexture } from './glUtil';
import { GPU_SOLID } from './gpuSolid';

export const GPU_CASTERS = { max: 4096, perColumn: 2 } as const;
const S = GPU_SOLID.size;
const ROW = 64;
/** Blocks of 4 columns a side with the height band of all casters on them, kept in rows under the grid itself. */
const BS = S / 4;

/**
 * GLSL (needs `uSolid0` from SOLID_UNIFORMS and the eye `uEye`): `castersAt(column, from, dir, length, end, self)` is true when a sprite
 * blocks the ray. `self` is the sprite the ray starts on (-1 for none), which never shades itself; a caster holding the
 * ray's end (a torch in its hand) is skipped too. A column first rejects by the height band of its casters.
 */
export const CASTER_SHADER = `
uniform highp sampler2D uCastGrid, uCasters; uniform highp sampler2D uAtlas; uniform vec2 uCastFace;
int gCastK = -1; ivec2 gCastTx; // the last sprite a ray met and the picture texel it met (reflections colour it)
float castDither(ivec2 tx){ uint h = uint(tx.x) * 73856093u ^ uint(tx.y) * 19349663u; h ^= h >> 13; h *= 0x5bd1e995u; h ^= h >> 15; return float(h & 1023u) / 1024.0; }
vec4 castT(int k, int j){ return texelFetch(uCasters, ivec2((k % ${ROW}) * 3 + j, k / ${ROW}), 0); }
bool castBlocks(int k, vec3 o, vec3 d, float len, vec3 e){
  vec4 a = castT(k, 0); vec4 c = castT(k, 2);
  if (length(e.xy - a.xy) < a.w * 0.5 + 0.1 && e.z > a.z && e.z < a.z + c.x) return false;
  float hl = length(d.xy); vec2 dh = hl > 0.05 ? d.xy / hl : uCastFace;
  float den = dot(d.xy, dh); if (abs(den) < 1e-4) return false;
  float t = dot(a.xy - o.xy, dh) / den; if (t <= 0.0 || t >= len) return false;
  vec3 q = o + d * t;
  float u = dot(q.xy - a.xy, vec2(-dh.y, dh.x)) / (2.0 * a.w) + 0.5; float v = (q.z - a.z) / c.x;
  if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) return false;
  // The drawn picture faces the eye, the card faces the ray: seen from the light's side they look opposite ways, so mirror it back.
  if ((c.y > 0.5) != (dot(a.xy - uEye.xy, dh) < 0.0)) u = 1.0 - u;
  vec4 b = castT(k, 1);
  ivec2 tx = ivec2(b.xy) + clamp(ivec2(vec2(u, 1.0 - v) * b.zw), ivec2(0), ivec2(b.zw) - 1);
  if (texelFetch(uAtlas, tx, 0).a <= 0.5) return false;
  if (c.w < 1.0 && castDither(tx) >= c.w) return false;
  gCastK = k; gCastTx = tx; return true;
}
// Is any caster on this block of 4 x 4 columns within this band of heights?
bool castersIn(ivec2 blk, float zLo, float zHi){ vec4 s = texelFetch(uCastGrid, ivec2(blk.x, ${S} + blk.y), 0); return s.x > 0.5 && zHi >= s.z && zLo <= s.w; }
int castPal(int k){ return int(castT(k, 2).z); }
bool castersAt(ivec2 col, vec3 o, vec3 d, float len, vec3 e, int self, float zLo, float zHi){
  ivec2 q = col - uSolid0.xy; if (q.x < 0 || q.y < 0 || q.x >= ${S} || q.y >= ${S}) return false;
  vec4 s = texelFetch(uCastGrid, q, 0);
  if (s.x < 0.5 || zHi < s.z || zLo > s.w) return false;
  if (int(s.x) - 1 != self && castBlocks(int(s.x) - 1, o, d, len, e)) return true;
  return s.y > 0.5 && int(s.y) - 1 != self && castBlocks(int(s.y) - 1, o, d, len, e);
}`;

export interface CasterList {
  data: Float32Array;
  count: number;
  stride: number;
  atlas: WebGLTexture;
  pal: WebGLTexture;
}

export class GpuCasters {
  private readonly grid: WebGLTexture;
  private readonly casters: WebGLTexture;
  private readonly g = new Float32Array(S * (S + BS) * 4);
  private readonly c = new Float32Array(ROW * 3 * (GPU_CASTERS.max / ROW) * 4);
  private atlas: WebGLTexture | null = null;
  private pal: WebGLTexture | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.grid = makeTexture(gl, gl.RGBA32F, S, S + BS, gl.RGBA, gl.FLOAT);
    this.casters = makeTexture(gl, gl.RGBA32F, ROW * 3, GPU_CASTERS.max / ROW, gl.RGBA, gl.FLOAT);
  }

  /** Files last frame's billboards (`GpuSprites.casters`, stride 24: xyz, rect, tint, fx(z fade, w flip sign and sway), size(xy, z shade), lean) under the field's columns. */
  update(list: CasterList, ox: number, oy: number): void {
    const { g, c } = this;
    g.fill(0);
    // Caster k is billboard instance k, so the light pass can tell which sprite a pixel belongs to.
    const n = Math.min(list.count, GPU_CASTERS.max);
    for (let i = 0; i < n; i++) {
      const o = i * list.stride;
      const d = list.data;
      const x = d[o] ?? 0;
      const y = d[o + 1] ?? 0;
      const z = d[o + 2] ?? 0;
      const hw = (d[o + 16] ?? 0) / 2;
      // A picture painted looking down leans back (gpuSprites): as an upright card it stands only as tall as it rises.
      const h = (d[o + 17] ?? 0) * Math.cos(d[o + 11] ?? 0);
      // Three texels per caster, rows of ROW casters back to back: caster i starts at float i * 12 (no per-frame arrays).
      const q = i * 12;
      c[q] = x;
      c[q + 1] = y;
      c[q + 2] = z;
      c[q + 3] = hw;
      for (let k = 4; k < 8; k++) c[q + k] = d[o + k] ?? 0;
      c[q + 8] = h;
      c[q + 9] = (d[o + 15] ?? 0) < 0 ? 1 : 0;
      c[q + 10] = d[o + 3] ?? -1; // palette row, for reflections
      const shade = d[o + 18] ?? 0;
      c[q + 11] = shade;
      if (shade <= 0 || hw <= 0 || h <= 0) continue;
      const i0 = Math.max(0, Math.floor(x - hw) - ox);
      const i1 = Math.min(S - 1, Math.floor(x + hw) - ox);
      const j0 = Math.max(0, Math.floor(y - hw) - oy);
      const j1 = Math.min(S - 1, Math.floor(y + hw) - oy);
      for (let j = j0 >> 2; j <= j1 >> 2; j++) {
        for (let k = i0 >> 2; k <= i1 >> 2; k++) {
          const at = ((S + j) * S + k) * 4;
          g[at + 2] = g[at] ? Math.min(g[at + 2] as number, z) : z;
          g[at + 3] = g[at] ? Math.max(g[at + 3] as number, z + h) : z + h;
          g[at] = 1;
        }
      }
      for (let j = j0; j <= j1; j++) {
        for (let k = i0; k <= i1; k++) {
          const at = (j * S + k) * 4;
          const slot = (g[at] ?? 0) === 0 ? at : (g[at + 1] ?? 0) === 0 ? at + 1 : -1;
          if (slot < 0) continue;
          g[slot] = i + 1;
          g[at + 2] = slot === at ? z : Math.min(g[at + 2] ?? z, z);
          g[at + 3] = slot === at ? z + h : Math.max(g[at + 3] ?? 0, z + h);
        }
      }
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.grid);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S, S + BS, gl.RGBA, gl.FLOAT, g);
    gl.bindTexture(gl.TEXTURE_2D, this.casters);
    const rows = Math.max(1, Math.ceil(n / ROW));
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW * 3, rows, gl.RGBA, gl.FLOAT, c.subarray(0, rows * ROW * 3 * 4));
    this.atlas = list.atlas;
    this.pal = list.pal;
  }

  /** Binds three units for a program that includes CASTER_SHADER; `face` is the card direction for rays going straight up. */
  bind(p: WebGLProgram, unit: number, face: readonly [number, number]): void {
    const gl = this.gl;
    const texs: [string, WebGLTexture | null][] = [['uCastGrid', this.grid], ['uCasters', this.casters], ['uAtlas', this.atlas]];
    texs.forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + unit + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, p, name), unit + i);
    });
    gl.uniform2f(loc(gl, p, 'uCastFace'), face[0], face[1]);
  }

  /** Binds the sprites' palette as \`uPal\` (for \`SPRITE_COLOUR\` on a caster's texel). */
  bindPalette(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.pal);
    gl.uniform1i(loc(gl, p, 'uPal'), unit);
  }
}
