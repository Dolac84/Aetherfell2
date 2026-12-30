// Far forests: past the near tree pictures, the terrain's own forest cover grows small GPU-placed trees and darkens the canopy under them
/**
 * Near the eye trees are pictures (tileBillboards); past them the terrain's canopy rises (gpuTerrain). Here every cell
 * of the terrain levels (2..8 m) may hold one far tree: the cells that do (by their cover and a seeded hash) are listed once
 * when the level is filled (gpuTerrainTiles.ts), the vertex shader reads that level's own height/canopy texture and stands a lumpy crown on a trunk there, half sunk in the risen canopy
 * so forests get bumpy edges. The land already knows where its woods are. Trees dither in
 * over the same band the near pictures dither out, and out again before the canopy alone carries the horizon.
 * Written as albedo + normal like the ground, so the one light pass lights and shades them.
 */
import { attrib, compile, loc } from './glUtil';
import { tilesSeen } from './gpuTerrainTiles';
import { SURFACE_OUT } from './gpuSurfaces';
import type { Env } from '../lighting';
import { type GpuYear, YEAR_SHADER } from './gpuYear';
import { CANOPY_FULL, FLORA_FADE } from '../raycaster/tileBillboards';

/** All numbers live here. */
export const GPU_CANOPY = {
  /** Canopy height (m) that counts as full cover. */
  fullAt: 2.5,
  /** How dark the land under a full canopy is. */
  gap: 0.35,
  /** One far tree per this many metres squared at full cover. */
  spacing: 4.5,
  /** Terrain levels that grow far trees (cells 2, 4, 8 m). */
  levels: [1, 2, 3],
  /** Far trees dither out over this distance (m). */
  fadeOut: [420, 520],
  /** Smallest tree height (m), so thin woods still show. */
  minTall: 5,
} as const;

/** The share of cells `cs` m wide that hold a tree at full cover. */
export const treeKeep = (cs: number): number => Math.min(1, (cs * cs) / (GPU_CANOPY.spacing * GPU_CANOPY.spacing));

const f = (v: number): string => v.toFixed(3);

const HASH = `
uint crownHash(ivec2 c, uint s){ uint h = uint(c.x) * 0x8da6b343u ^ uint(c.y) * 0xd8163841u ^ s * 0xcb1ab31fu; h ^= h >> 13; h *= 0x5bd1e995u; h ^= h >> 15; return h; }
float crownRand(ivec2 c, uint s){ return float(crownHash(c, s) & 0xffffu) / 65535.0; }
// Sparse woods: the far colour is mostly the ground's, so leaves darken it; dense ones already are leaves.
vec3 leafy(vec3 col, float cover){ return col * mix(vec3(0.6, 0.7, 0.58), vec3(0.95), cover); }`;

/** For the terrain: `canopyShade(ground, far colour, cover)` darkens land under far woods toward their leaves. */
export const CANOPY_SHADER = `${HASH}
vec3 canopyShade(vec3 ground, vec3 col, float cover){ return mix(ground * (1.0 - ${f(GPU_CANOPY.gap)} * cover), leafy(col, cover) * 0.85, cover * 0.7); }`;

const VS = `#version 300 es
uniform mat4 uVP; uniform sampler2D uH; uniform sampler2D uC; uniform vec3 uEye; uniform vec2 uOrigin; uniform float uCell;
uniform vec4 uHole; uniform vec2 uIn; uniform vec2 uOut; uniform float uKeep; uniform int uN;
in uint aCell; // four corners a tree, told apart by their place in the list
${YEAR_SHADER}
${HASH}
flat out float vKeep; flat out float vLie;
out vec2 vUV; out vec3 vPos; flat out vec3 vCol; flat out float vFade; flat out float vSeed; flat out vec2 vSide;
void main(){
  vec2 aQ = vec2(float(gl_VertexID & 1) - 0.5, float((gl_VertexID >> 1) & 1));
  ivec2 c = ivec2(int(aCell) % uN, int(aCell) / uN);
  ivec2 w = ivec2(floor(uOrigin / uCell + 0.5)) + c;
  vec4 hc = texelFetch(uH, c, 0);
  float cover = clamp(hc.g / ${f(GPU_CANOPY.fullAt)}, 0.0, 1.0);
  vec2 xy = uOrigin + (vec2(c) + 0.1 + 0.8 * vec2(crownRand(w, 2u), crownRand(w, 3u))) * uCell;
  float d = length(xy - uEye.xy);
  float fade = smoothstep(uIn.x, uIn.y, d) * (1.0 - smoothstep(uOut.x, uOut.y, d));
  bool hole = xy.x > uHole.x && xy.x < uHole.z && xy.y > uHole.y && xy.y < uHole.w;
  if (crownRand(w, 1u) >= cover * uKeep || fade <= 0.0 || hole) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float tall = max(hc.g, ${f(GPU_CANOPY.minTall)}) * (0.75 + 0.5 * crownRand(w, 4u));
  float rise = smoothstep(uIn.x, uIn.y, d);
  vec2 v = normalize(xy - uEye.xy); vSide = vec2(-v.y, v.x);
  vec3 p = vec3(xy, hc.r + hc.g * rise - 0.45 * tall * rise) + vec3(vSide * aQ.x * tall * 0.75, aQ.y * tall);
  vUV = aQ; vPos = p; vFade = fade; vSeed = crownRand(w, 5u);
  float land = fract(hc.a); vec4 tt = yrTurn(int(floor(hc.a)) >> 4, land); vKeep = tt.a; vLie = yrLie(xy, land);
  vCol = leafy(yrCrown(texelFetch(uC, c, 0).rgb, tt), cover) * (0.82 + 0.3 * crownRand(w, 6u));
  gl_Position = uVP * vec4(p, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
${SURFACE_OUT}
uniform vec3 uEye; uniform vec3 uFog; uniform float uFogDist;
flat in float vKeep; flat in float vLie; in vec2 vUV; in vec3 vPos; flat in vec3 vCol; flat in float vFade; flat in float vSeed; flat in vec2 vSide;
layout(location = 0) out vec4 o;
const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (BAYER[(px.y & 3) * 4 + (px.x & 3)] >= floor(vFade * 16.0 + 0.5)) discard;
  // A lumpy round crown over a short trunk; the lumps turn with each tree's seed.
  vec2 q = vec2(vUV.x / 0.42, (vUV.y - 0.6) / 0.4);
  float a = atan(q.y, q.x);
  float edge = 1.0 + 0.12 * sin(a * 5.0 + vSeed * 40.0) + 0.07 * sin(a * 9.0 + vSeed * 17.0);
  float r = length(q);
  bool trunk = abs(vUV.x) < 0.05 && vUV.y < 0.4;
  if (r > edge && !trunk) discard;
  // A crown that has lost its leaves is a haze of twigs.
  if (!trunk && vKeep < 1.0 && fract(sin(dot(floor(vUV * 26.0), vec2(12.99, 78.23)) + vSeed * 50.0) * 43758.5) > 0.42 + 0.58 * vKeep) discard;
  vec3 toEye = normalize(vec3(uEye.xy - vPos.xy, 0.0));
  vec3 n; vec3 col;
  if (r <= edge) {
    // A dome facing the eye, so the sun lights one side of the crown and the other falls in shade.
    float z = sqrt(max(0.0, 1.0 - min(1.0, r / edge) * min(1.0, r / edge)));
    n = normalize(vec3(vSide, 0.0) * q.x + vec3(0.0, 0.0, 1.0) * (q.y + 0.35) + toEye * z);
    col = vCol * mix(0.7, 1.0, z);
    col = mix(col, vec3(0.86, 0.89, 0.94), vLie * smoothstep(0.25, 0.65, n.z) * (0.45 + 0.5 * vKeep));
  } else { n = toEye; col = vCol * vec3(0.55, 0.42, 0.32); }
  surfaceOut(col, n, 1.0, 0.0);
  float fg = min(0.97, 1.0 - exp(-length(vPos - uEye) / uFogDist));
  o = vec4(uFog * fg, 1.0);
}`;

/** A terrain level as far trees need it. */
export interface CanopyLevel {
  readonly cs: number;
  readonly ox: number;
  readonly oy: number;
  readonly hTex: WebGLTexture;
  readonly cTex: WebGLTexture;
  readonly valid: boolean;
  readonly lo: Float32Array;
  readonly hi: Float32Array;
  readonly trees: { readonly buf: WebGLBuffer; readonly starts: Uint16Array } | null;
}

export class FarTrees {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly cell: number;
  private readonly runs: number[] = [];

  constructor(private readonly gl: WebGL2RenderingContext, private readonly n: number, private readonly year: GpuYear) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    const idx = new Uint32Array(n * n * 6);
    for (let t = 0; t < n * n; t++) [0, 1, 2, 2, 1, 3].forEach((v, k) => { idx[t * 6 + k] = t * 4 + v; });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.cell = attrib(this.prog, 'aCell');
    gl.enableVertexAttribArray(this.cell);
    gl.bindVertexArray(null);
  }

  draw(vp: Float32Array, eye: { x: number; y: number; z: number }, env: Env, levels: readonly (CanopyLevel | undefined)[], reach: number, sides: Float32Array): void {
    const gl = this.gl;
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    this.year.bind(p);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
    gl.uniform3f(loc(gl, p, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform3f(loc(gl, p, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
    gl.uniform1i(loc(gl, p, 'uH'), 0);
    gl.uniform1i(loc(gl, p, 'uC'), 1);
    gl.uniform1i(loc(gl, p, 'uN'), this.n);
    gl.uniform2f(loc(gl, p, 'uIn'), FLORA_FADE, CANOPY_FULL);
    gl.uniform2f(loc(gl, p, 'uOut'), GPU_CANOPY.fadeOut[0], GPU_CANOPY.fadeOut[1]);
    for (const L of GPU_CANOPY.levels) {
      const l = levels[L];
      if (L > reach || !l || !l.valid || !l.trees) continue;
      // Each level grows only outside the finer one (as the terrain itself draws), so no spot gets trees twice.
      const inner = levels[L - 1];
      const hole = inner && inner.valid ? [inner.ox, inner.oy, inner.ox + this.n * inner.cs, inner.oy + this.n * inner.cs] : [0, 0, 0, 0];
      const runs = tilesSeen(l, this.n, sides, hole, this.runs, eye, FLORA_FADE, GPU_CANOPY.fadeOut[1]);
      if (runs.length === 0) continue;
      gl.uniform4fv(loc(gl, p, 'uHole'), hole);
      gl.uniform2f(loc(gl, p, 'uOrigin'), l.ox, l.oy);
      gl.uniform1f(loc(gl, p, 'uCell'), l.cs);
      gl.uniform1f(loc(gl, p, 'uKeep'), treeKeep(l.cs));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, l.hTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, l.cTex);
      gl.bindBuffer(gl.ARRAY_BUFFER, l.trees.buf);
      gl.vertexAttribIPointer(this.cell, 1, gl.UNSIGNED_SHORT, 0, 0);
      for (let r = 0; r < runs.length; r += 2) {
        const at = l.trees.starts[runs[r] as number] as number;
        const n = (l.trees.starts[(runs[r] as number) + (runs[r + 1] as number)] as number) - at;
        if (n <= 0) continue;
        gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_INT, at * 24);
      }
    }
    gl.activeTexture(gl.TEXTURE0);
  }
}
