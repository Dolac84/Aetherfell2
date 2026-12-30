/**
 * Near things that are one solid set of pixels (entities/bodyPoints.ts; which and when: raycaster/stillness.ts). Every pixel keeps its
 * own place in the world; only its square faces you, as big as a pixel of its far picture is there. A square lies like a low
 * pyramid, highest in its middle, so two beside each other share a border that slides as you walk and never trade places at once;
 * one turning away from you, melting into the far card or right before your eye shrinks to nothing instead of going out.
 * One buffer a set, one draw a thing, nearest first.
 */
import type { Billboard } from '../entities/spriteRenderer';
import { type BodyPoints, POINT_BYTES, WAYS } from '../entities/bodyPoints';
import type { Env } from '../lighting';
import type { Still } from '../raycaster/stillness';
import { COVERED, type Drawn, GpuCover } from './gpuCover';
import { compile, FAR, loc, NEAR } from './glUtil';
import type { CamBasis } from './glUtil';
import { FACING_BYTES, SOLID } from './gpuSurfaces';
import { swayOf, type WindSway } from './gpuSway';
import { MELT, SPRITE_COLOUR, SPRITE_FADE, SPRITE_GLOW } from './gpuSpritesShader';

/**
 * `max` things at once (past that the rest stay cards). `size`: a square against its cell, so the steps of a slope close up. In depth it falls by
 * `slope` cells from its middle to its edge; past `whole` of the way there it drops off to `deep`, so that rim only shuts gaps and covers no leaf. `away`: how far
 * turned from the eye a square of wood starts to shrink and is gone (a leaf shows both its faces). `clear`: leaves this near the eye (m) shrink, so a low
 * crown never walls you in (not on what stays under your eye: a fern at your feet). `grain`: once a leaf is under this many pixels of the screen, fewer and bigger ones stand for all (`least` share of them), the last `ease` of those
 * drawn growing in; a thing of no more leaves than `few` keeps them all, and one of under `wisp` pixels this fine (m), all stalks and blades, has them the third size. `flat`: a thing whose leaves are smaller than this (pixels) needs no pyramids: plain squares, which the card can skip behind what is nearer.
 * `lots`: things are drawn near to far in lots parted at these distances (m); of each next lot, what those before hide whole is dropped before it is drawn.
 * A set not drawn for `rest` frames is let go.
 */
const POINTS = { max: 1024, size: 1.58, whole: 0.72, slope: 1, deep: 3, away: [0, -0.3], clear: [0.5, 2.2], grain: 4.2, least: 0.45, ease: 0.15, few: 1200, wisp: [320, 0.08, 1.12], flat: 4, lots: [6, 11], rest: 1800 } as const;
/** Place and colours' row; tint and scale; heat, flash, fade, sway; turn (cos, sin), how much of it shows, billboard number; lean x, y, height, distance (squared) from the eye; which way its own right lies (-1: mirrored), hangs. */
const STRIDE = 22;

const f = (v: number): string => v.toFixed(3);
const VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
// uM: from its own space (cells) onto the screen; uBend, uLean: what the wind and a push do there to its top; uE: the eye in its own space (m), uHow: its height, how far it reaches over your eye (0..1), its scale, how much of it shows.
uniform mat4 uM; uniform vec4 uBend, uLean, uGrid, uE, uHow, uTint, uFx, uTurn; uniform vec3 uFog; uniform vec4 uLeaf; uniform float uFogDist, uFpx, uMost, uId, uAfter; uniform vec2 uView; uniform sampler2D uPal;
in uvec4 aCell; in vec4 aInk; in vec4 aOut; in uvec2 aWays;
flat out uvec4 fOut;
#ifdef PYRAMID
flat out vec4 fBox;
#endif
${SPRITE_COLOUR}${MELT}${SPRITE_GLOW}${FACING_BYTES}${COVERED}
uint toBytes(vec4 v){ uvec4 b = uvec4(v * 255.0 + 0.5); return b.x | b.y << 8 | b.z << 16 | b.w << 24; }
void main(){
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0;
  vec3 c = vec3(aCell.xyz), q = uGrid.xyz + c * uGrid.w, e = uE.xyz - q;
  // From outside it, one that the rest of it always covers from this way is never drawn.
  float way = length(e.xz);
  if (uE.w > 0.0) {
    int round = int(floor(atan(e.z, e.x) * ${f(WAYS.round / 2 / Math.PI)} + 0.5)) & ${WAYS.round - 1};
    ${WAYS.up.map((v) => `if (e.y > way * ${f(Math.tan(v))}) round += ${WAYS.round};`).join(' ')}
    if ((aWays[round >> 5] >> (round & 31) & 1u) == 0u) return;
  }
  float up1 = clamp(q.y / uHow.x, 0.0, 1.0);
  // What hangs swings at its foot.
  float free = uFx.w > 0.5 ? 1.0 - up1 : up1;
  vec4 at = uM * vec4(c, 1.0) + uBend * (up1 * up1) + uLean * (free * mix(1.0, free, 0.4));
  if (at.w < 0.05) return;
  int kind = int(aOut.w * 127.0 + 0.5);
  bool leaf = (kind & 1) == 1;
  float scale = uHow.z, cell = uGrid.w * scale, h = max(cell * (leaf ? uLeaf.x : uLeaf.w) * uFpx / at.w, 1.0) * 0.5;
  vec2 c0 = (at.xy / at.w * 0.5 + 0.5) * uView;
  if (any(lessThan(c0, vec2(-h))) || any(greaterThan(c0, uView + h))) return;
  float own = length(e), len = max(own * scale, 1e-3), whole = kind > 0 ? 1.0 : smoothstep(${f(POINTS.away[1])}, ${f(POINTS.away[0])}, dot(aOut.xyz, e) / own);
  if (leaf) whole *= mix(1.0, smoothstep(${f(POINTS.clear[0])}, ${f(POINTS.clear[1])}, len), uHow.y) * clamp((uLeaf.y - float(gl_VertexID)) * uLeaf.z, 0.0, 1.0);
  if (uHow.w < 1.0) whole *= clamp((uHow.w * 1.3 - melts(ivec2(int(aCell.x) + int(aCell.z) * 157, int(aCell.y)))) / 0.3, 0.0, 1.0);
  if (whole <= 0.02) return;
  h *= whole;
  if (uAfter > 0.0 && covered(c0, h, at.z / at.w * 0.5 + 0.5)) return;
  // Points whose middle is out of view are dropped: one half in is held at the edge and cut to where it belongs.
  vec2 c1 = clamp(c0, vec2(0.01), uView - 0.01), off = abs(c1 - c0);
#ifdef PYRAMID
  gl_PointSize = min(uMost, 2.0 * (h + max(off.x, off.y)) + 1.0);
  // How much farther (depth buffer) its rim lies: \`deep\` cells straight away from the eye.
  float w1 = at.w * (1.0 + cell * ${f(POINTS.deep)} / len);
  fBox = vec4(c0, h, uTurn.w * (1.0 / at.w - 1.0 / w1));
#else
  gl_PointSize = min(uMost, 2.0 * (h - max(off.x, off.y)));
#endif
  gl_Position = vec4((c1 / uView * 2.0 - 1.0) * at.w, at.z, at.w);
  float side = aOut.z * uTurn.z;
  vec3 n = vec3(uTurn.x * aOut.x - uTurn.y * side, uTurn.y * aOut.x + uTurn.x * side, aOut.y);
  vec3 alb = spriteColour(aInk, int(uTint.w));
  float snow = fract(max(uTint.w, 0.0));
  if (snow > 0.0) alb = mix(alb, vec3(0.88, 0.91, 0.96), snow * smoothstep(0.15, 0.55, n.z));
  alb *= uTint.rgb;
  float fog = min(0.97, 1.0 - exp(-len / uFogDist));
  vec3 glow = glowOf(alb, uFx) * (1.0 - fog) + uFog * fog;
  vec4 a, b; facingBytes(alb, int(uId) + ${SOLID}, n, float(aCell.w) / 255.0, a, b);
  fOut = uvec4(toBytes(a), toBytes(b), packHalf2x16(glow.rg), packHalf2x16(vec2(glow.b, uFx.z)));
}`;
const FS = `#version 300 es
#extension GL_EXT_conservative_depth : enable
precision highp float; precision highp int;
${SPRITE_FADE}
flat in uvec4 fOut; layout(location = 0) out vec4 o; layout(location = 1) out vec4 oAlb; layout(location = 2) out vec4 oNrm;
#ifdef PYRAMID
flat in vec4 fBox;
#ifdef GL_EXT_conservative_depth
layout(depth_greater) out highp float gl_FragDepth;
#endif
#endif
vec4 fromBytes(uint v){ return vec4(uvec4(v, v >> 8, v >> 16, v >> 24) & 255u) / 255.0; }
void main(){
#ifdef PYRAMID
  vec2 d = abs(gl_FragCoord.xy - fBox.xy), bf = unpackHalf2x16(fOut.w); float far = max(d.x, d.y) / fBox.z;
  if ((far > 1.0 && fBox.z > 0.5) || faded(bf.y)) discard;
  gl_FragDepth = gl_FragCoord.z + fBox.w * min(far * ${f(POINTS.slope / POINTS.deep)} + max(0.0, far - ${f(POINTS.whole)}) * ${f((POINTS.deep - POINTS.slope) / POINTS.deep / (1 - POINTS.whole))}, 1.0);
#else
  vec2 bf = unpackHalf2x16(fOut.w);
#endif
  oAlb = fromBytes(fOut.x); oNrm = fromBytes(fOut.y);
  o = vec4(unpackHalf2x16(fOut.z), bf.x, 1.0);
}`;
/** Program text with `PYRAMID` on or off. */
const kind = (text: string, on: boolean): string => (on ? text.replace('precision', '#define PYRAMID\nprecision') : text);

/** One set on the card. */
interface Held {
  buf: WebGLBuffer;
  vao: WebGLVertexArrayObject;
  used: number;
}

const UNIFORMS = ['uM', 'uBend', 'uLean', 'uGrid', 'uE', 'uHow', 'uTint', 'uFx', 'uTurn', 'uFog', 'uLeaf', 'uFogDist', 'uFpx', 'uMost', 'uId', 'uView', 'uPal', 'uAfter', 'uCover'] as const;
type Prog = { prog: WebGLProgram; u: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null> | null };

export class GpuBodyPoints {
  /** With pyramids and without. */
  private readonly progs: [Prog, Prog];
  private readonly data = new Float32Array(STRIDE * POINTS.max);
  private readonly of: BodyPoints[] = [];
  private readonly order: number[] = [];
  private readonly sets = new Map<BodyPoints, Held>();
  private readonly m = new Float32Array(16);
  private readonly mostPoint: number;
  private count = 0;
  private frame = 0;
  /** Pixels handed to the card in the last frame. */
  drawn = 0;

  private readonly cover: GpuCover;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.cover = new GpuCover(gl);
    gl.getExtension('EXT_conservative_depth'); // lets the card skip hidden pyramids too, where it can
    this.progs = [{ prog: compile(gl, kind(VS, true), kind(FS, true)), u: null }, { prog: compile(gl, VS, FS), u: null }];
    this.mostPoint = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null)?.[1] ?? 64;
  }

  clear(): void {
    this.count = 0;
  }

  private hold(set: BodyPoints): Held {
    let h = this.sets.get(set);
    if (h) return h;
    const { gl } = this;
    const buf = gl.createBuffer() as WebGLBuffer;
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, set.data, gl.STATIC_DRAW);
    for (let a = 0; a < 4; a++) gl.enableVertexAttribArray(a);
    gl.vertexAttribIPointer(0, 4, gl.UNSIGNED_BYTE, POINT_BYTES, 0);
    gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, POINT_BYTES, 4);
    gl.vertexAttribPointer(2, 4, gl.BYTE, true, POINT_BYTES, 8);
    gl.vertexAttribIPointer(3, 2, gl.UNSIGNED_INT, POINT_BYTES, 12);
    this.sets.set(set, (h = { buf, vao, used: this.frame }));
    return h;
  }

  /** Billboard `b` standing as `s`, number `id` in the list, its colours in row `pal` (with its snow) and its picture `tall` m high; false when there is no room. */
  add(b: Billboard, set: BodyPoints, id: number, pal: number, tall: number, s: Still, share: number): boolean {
    if (this.count >= POINTS.max) return false;
    this.of[this.count] = set;
    this.data.set([b.x, b.y, b.z, pal, b.tr, b.tg, b.tb, b.scale, b.heat, b.flash, b.fade, b.sway ?? 0, s.turn.x, s.turn.y, share, id, b.leanX ?? 0, b.leanY ?? 0, tall, 0, s.mirrored ? -1 : 1, b.hung ? 1 : 0], this.count++ * STRIDE);
    return true;
  }

  /** Whether thing `i` stands in the view at all (a wood has as many beside it as in it): a ball round it against the view's sides. */
  private seen(i: number, vp: Float32Array): boolean {
    const t = this.data;
    const q = i * STRIDE;
    const { reach, top } = this.of[i] as BodyPoints;
    const scale = t[q + 7] as number;
    const z = (t[q + 2] as number) + (top * scale) / 2;
    const r = Math.hypot(reach, top / 2) * scale * 1.05;
    const v = (k: number): number => vp[k] ?? 0;
    for (let k = 0; k < 4; k++) {
      const s = k & 1 ? -1 : 1;
      const a = k >> 1;
      const nx = v(3) + s * v(a);
      const ny = v(7) + s * v(4 + a);
      const nz = v(11) + s * v(8 + a);
      if (nx * (t[q] as number) + ny * (t[q + 1] as number) + nz * z + v(15) + s * v(12 + a) <= -r * Math.hypot(nx, ny, nz)) return false;
    }
    return true;
  }

  /** Nearest first, so the card can skip what they hide. */
  draw(vp: Float32Array, cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, sway: WindSway, drawn: Drawn): void {
    const { gl, data: t, order } = this;
    this.frame++;
    this.drawn = 0;
    order.length = 0;
    for (let i = 0; i < this.count; i++) {
      if (!this.seen(i, vp)) continue;
      t[i * STRIDE + 19] = ((t[i * STRIDE] as number) - eye.x) ** 2 + ((t[i * STRIDE + 1] as number) - eye.y) ** 2;
      order.push(i);
    }
    for (const [set, h] of this.sets) if (this.frame - h.used > POINTS.rest) gl.deleteBuffer(h.buf), gl.deleteVertexArray(h.vao), this.sets.delete(set);
    if (!order.length) return;
    order.sort((a, b) => (t[a * STRIDE + 19] as number) - (t[b * STRIDE + 19] as number));
    const fpx = drawn.h / (2 * cam.tanY);
    let on: Prog | null = null;
    let last: BodyPoints | null = null;
    let lot = 0;
    for (const i of order) {
      const set = this.of[i] as BodyPoints;
      const v = (k: number): number => t[i * STRIDE + k] as number;
      const scale = v(7);
      const off = Math.sqrt(v(19));
      if (off > (POINTS.lots[lot] ?? Infinity)) {
        while (off > (POINTS.lots[lot] ?? Infinity)) lot++;
        if (this.drawn) this.cover.take(drawn, 2);
        on = last = null;
      }
      const leaf = (set.cell * scale * fpx) / Math.max(off, 0.1);
      const use = leaf < POINTS.flat && v(10) >= 1 ? this.progs[1] : this.progs[0];
      const u = (use.u ??= Object.fromEntries(UNIFORMS.map((n) => [n, loc(gl, use.prog, n)])) as NonNullable<Prog['u']>);
      if (use !== on) {
        on = use;
        gl.useProgram(use.prog);
        gl.uniform1i(u.uPal, 1);
        gl.uniform1i(u.uCover, 2);
        gl.uniform1f(u.uAfter, lot && this.drawn ? 1 : 0);
        gl.uniform3f(u.uFog, env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
        gl.uniform1f(u.uFogDist, env.fogDist);
        gl.uniform1f(u.uFpx, fpx);
        gl.uniform1f(u.uMost, this.mostPoint);
        gl.uniform2f(u.uView, drawn.w, drawn.h);
      }
      if (set !== last) {
        const h = this.hold((last = set));
        h.used = this.frame;
        gl.bindVertexArray(h.vao);
      }
      // Its own space (cells: forward, up, side) onto the screen.
      const [x, y, z, c, s, side] = [v(0), v(1), v(2), v(12), v(13), v(20)];
      const right = set.at[2] * side;
      const k = set.cell * scale;
      const { m } = this;
      const o = [x + (c * set.at[0] - s * right) * scale, y + (s * set.at[0] + c * right) * scale, z + set.at[1] * scale] as const;
      for (let r = 0; r < 4; r++) {
        const [a, b, d, e] = [vp[r] as number, vp[4 + r] as number, vp[8 + r] as number, vp[12 + r] as number];
        m[r] = (a * c + b * s) * k;
        m[4 + r] = d * k;
        m[8 + r] = (b * c - a * s) * k * side;
        m[12 + r] = a * o[0] + b * o[1] + d * o[2] + e;
      }
      gl.uniformMatrix4fv(u.uM, false, m);
      const [bx, by] = swayOf(sway.lean, x, y, v(11), v(18));
      gl.uniform4f(u.uBend, ...across(vp, bx, by));
      gl.uniform4f(u.uLean, ...across(vp, v(16), v(17)));
      gl.uniform4f(u.uGrid, set.at[0], set.at[1], set.at[2], set.cell);
      const [ex, ey] = [eye.x - x, eye.y - y];
      gl.uniform4f(u.uE, (c * ex + s * ey) / scale, (eye.z - z) / scale, ((c * ey - s * ex) / scale) * side, off > set.reach * scale ? 1 : 0);
      gl.uniform4f(u.uHow, v(18) / scale, Math.min(1, Math.max(0, (z + v(18) - eye.z) * 2 + 0.5)), scale, v(14));
      gl.uniform4f(u.uTint, v(4), v(5), v(6), v(3));
      gl.uniform4f(u.uFx, v(8), v(9), v(10), v(21));
      gl.uniform4f(u.uTurn, c, s, side, (FAR * NEAR) / (FAR - NEAR));
      gl.uniform1f(u.uId, v(15));
      const fine = Math.min(1, Math.max(POINTS.least, leaf / POINTS.grain, Math.cbrt(POINTS.few / Math.max(1, set.n - set.wood))));
      const share = fine ** 3;
      const n = set.wood + Math.ceil((set.n - set.wood) * share);
      const size = set.n < POINTS.wisp[0] && set.cell < POINTS.wisp[1] ? POINTS.wisp[2] : POINTS.size;
      gl.uniform4f(u.uLeaf, size / fine, share < 1 ? n : 1e9, 1 / ((n - set.wood) * POINTS.ease + 1), size);
      gl.drawArrays(gl.POINTS, 0, n);
      this.drawn += n;
    }
    gl.bindVertexArray(null);
  }
}

/** A step (x, y) across the land, on the screen. */
const across = (vp: Float32Array, x: number, y: number): [number, number, number, number] => [0, 1, 2, 3].map((r) => (vp[r] as number) * x + (vp[4 + r] as number) * y) as [number, number, number, number];
