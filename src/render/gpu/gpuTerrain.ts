/**
 * GPU terrain: a clipmap of nested grids around the eye, one per LOD level (cell 1 m .. 128 m), fed from the same
 * `TerrainLod` blocks the CPU renderer reads (so burns, soot, frozen lakes and far colours all carry over).
 * Heights and colours live in textures; the vertex shader displaces a fixed grid. Each level hides the part the
 * finer one already covers. Fog is depth based. Read-only on the sim.
 */
import { compile, loc, makeTexture, makeTextureArray } from './glUtil';
import { bindStateLooks, STATE_LAYERS, STATE_SHADER } from './gpuStates';
import type { Env } from '../lighting';
import { BLOCK, LEVEL_CELL, TerrainLod } from '../raycaster/terrainLod';
import { CHUNK_SIZE } from '../../types';
import type { ReadonlyTiles } from '../../types';
import { refreshGroundState } from './gpuTerrainState';
import { CANOPY_FULL, FLORA_FADE } from '../raycaster/tileBillboards';
import { GPU_STRUCT } from './gpuStructures';
import { CANOPY_SHADER, FarTrees, GPU_CANOPY } from './gpuCanopy';
import { WATER_SHADER, type Ripples } from './gpuWater';
import { LIQUID_SHINE, SURFACE_MIX, SURFACE_OUT, SURFACE_SHADER } from './gpuSurfaces';

/** All numbers live here. */
export const GPU_TERRAIN = { cells: 128, snapCells: 16, levels: LEVEL_CELL.length, refillEvery: 10, recolourEvery: 15, texLevels: 2, texFade: [30, 90], sink: 0.03, farSoak: 0.75 } as const;
const N = GPU_TERRAIN.cells;
const V = N + 1;

const VS = `#version 300 es
uniform mat4 uVP; uniform sampler2D uH; uniform sampler2D uC; uniform vec3 uEye; uniform vec2 uCanopy; uniform vec2 uLift; uniform vec2 uOrigin; uniform float uCell; uniform float uSink;
${WATER_SHADER}
out vec3 vPos; out vec3 vCol; out float vCov; out vec2 vFlow; flat out float vA;
void main(){
  int i = gl_VertexID % ${V}; int j = gl_VertexID / ${V};
  vec3 hc = texelFetch(uH, ivec2(i, j), 0).rgb;
  vec2 xy = uOrigin + vec2(i, j) * uCell;
  // Treetops rise in with distance while the tree pictures fade out, so forests never pop.
  float dd = length(xy - uEye.xy);
  // Building and wall blocks rise exactly where the real structures dissolve (gpuStructures fade).
  float rise = smoothstep(uCanopy.x, uCanopy.y, dd);
  vCov = clamp(hc.g * rise / ${GPU_CANOPY.fullAt.toFixed(2)}, 0.0, 1.0); // far woods (gpuCanopy)
  float h = hc.r + hc.g * rise + hc.b * smoothstep(uLift.x, uLift.y, dd) - uSink;
  vec4 cc = texelFetch(uC, ivec2(i, j), 0); vCol = cc.rgb; vA = cc.a; // alpha (water, fire glow) is per triangle: it must never blend, or water edges glow like fire
  vFlow = waterFlow(uH, uC, ivec2(i, j), uCell); if (cc.a > 0.99) h += waterLift(xy, vFlow, dd); // rivers run downhill; water waves (gpuWater)
  vec3 p = vec3(xy, h);
  vPos = p; gl_Position = uVP * vec4(p, 1.0);
}`;
const FS = `#version 300 es
precision highp float; precision highp usampler2D;
${SURFACE_SHADER}
${SURFACE_OUT}
${STATE_SHADER}
${CANOPY_SHADER}
${WATER_SHADER}
uniform vec3 uEye; uniform vec3 uFog; uniform float uFogDist;
uniform vec4 uHole; uniform usampler2D uCode; uniform vec2 uOrigin; uniform float uCell; uniform float uTexOn; uniform vec2 uTexFade;
uniform float uRainWet; uniform vec3 uHorizon; uniform float uDay; uniform vec2 uFarFilm;
in vec3 vPos; in vec3 vCol; in float vCov; in vec2 vFlow; flat in float vA; layout(location = 0) out vec4 o;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// A cell's floor at this texel, drifted for that cell (this tile's surface if the cell is colour only).
vec3 floorAt(ivec2 c, uint own, vec2 uv){ uint k = texelFetch(uCode, clamp(c, ivec2(0), textureSize(uCode, 0) - 1), 0).r;
  return surf(int(k == 255u ? own : k), false, uv, ivec3(ivec2(floor(uOrigin / uCell + 0.5)) + c, 0)); }
void main(){
  surfLodFrom(fwidth(vPos.xy * 16.0)); // before any branch: screen derivatives
  if (vPos.x > uHole.x && vPos.x < uHole.z && vPos.y > uHole.y && vPos.y < uHole.w) discard;
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos))); if (n.z < 0.0) n = -n;
  float d = length(vPos - uEye);
  vec3 base = vCol;
  if (uTexOn > 0.5) {
    // Every two neighbour tiles meet by the one edge rule (edgeLean), same kind too, so each tile's colour drift fades into the next.
    vec2 uv = vPos.xy * 16.0, tuv = vA > 0.99 ? uv - waterDrift(vPos.xy, vFlow) * 16.0 : uv, cf = ((floor(uv) + 0.5) / 16.0 - uOrigin) / uCell, f = fract(cf);
    ivec2 ci = ivec2(floor(cf)); uint code = texelFetch(uCode, ci, 0).r;
    if (code != 255u) {
      vec3 t = floorAt(ci, code, tuv);
      vec2 w = edgeLean(f, vec2(uCell * 16.0), ${SURFACE_MIX.blend.toFixed(1)});
      if (w.x + w.y > 0.0) {
        ivec2 s = ivec2(f.x < 0.5 ? -1 : 1, f.y < 0.5 ? -1 : 1);
        t = mix(mix(t, floorAt(ci + ivec2(s.x, 0), code, tuv), w.x), mix(floorAt(ci + ivec2(0, s.y), code, tuv), floorAt(ci + s, code, tuv), w.x), w.y);
      }
      base = mix(t, base, smoothstep(uTexFade.x, uTexFade.y, d));
    }
  }
  // How much a film shines on this ground: its own surface's, fading to far land's (no surface known there) with the detail.
  surfGloss = mix(surfGloss < 0.0 ? uFarFilm.x : surfGloss, uFarFilm.x, uTexOn > 0.5 ? smoothstep(uTexFade.x, uTexFade.y, d) : 1.0);
  // Soft patches across the land (the near ground never looks flat).
  base = surfPatches(base, vPos.xy, d);
  if (vCov > 0.0) base = canopyShade(base, vCol, vCov);
  // Lit later, per pixel, by the one light pass (gpuLight.ts): here only what it is, what glows, and the fog.
  vec3 glow = vec3(0.0);
  if (vA > 0.99) { surfShine = max(surfShine, uFarFilm.y); n = waterNormal(vPos.xy, vFlow, d, uRainWet); } // far water mirrors like near water; waves, ripples, rain rings
  else if (uTexOn < 0.5) base = rainStates(base, vPos.xy * 16.0, uRainWet); // far land gets wet in the rain too
  if (uTexOn > 0.5 && vA <= 0.99) base = blendStates(base, ivec2(floor((vPos.xy - uOrigin) / uCell)), vPos.xy * 16.0, uRainWet, 0.7 + 0.3 * sin(uTime * 20.0 + vPos.x * 3.0), glow);
  vec3 emit = base * glow;
  if (vA > 0.99) {
    float glint = d < 900.0 && h2(floor(vPos.xy * 0.5 + vec2(floor(uTime * 2.0), 0.0))) > 0.992 ? (1.4 * uDay + 0.3) * 0.31 : 0.0;
    base = base * 0.75 + uHorizon * 0.25 + glint; // a quarter sky, lit like the ground
  } else if (vA > 0.0) emit += vec3(0.9, 0.38, 0.09) * vA * 2.0 * (0.75 + 0.25 * sin(uTime * 9.0 + vPos.x * 0.7 + vPos.y * 0.3));
  surfaceOut(base, n, 1.0, surfShine);
  float f = min(0.97, 1.0 - exp(-d / uFogDist));
  o = vec4(emit * (1.0 - f) + uFog * f, 1.0);
}`;

interface Level {
  cs: number;
  ox: number;
  oy: number;
  hTex: WebGLTexture;
  cTex: WebGLTexture;
  h: Float32Array;
  c: Uint8Array;
  code: Uint8Array;
  codeTex: WebGLTexture;
  st: Uint8Array;
  stDirty: boolean;
  stTex: WebGLTexture;
  frame: number;
  /** The LOD's built count at the last fill: a level on coarse stand-ins refills only once new blocks have landed. */
  built: number;
  coarse: boolean;
  valid: boolean;
  /** A tile kind changed under this level: its far colours (the base the detail fades into) need refilling from the LOD. */
  recolour: boolean;
}

export class GpuTerrain {
  private readonly prog: WebGLProgram;
  private readonly trees: FarTrees;
  private readonly indexCount: number;
  private readonly vao: WebGLVertexArrayObject;
  private readonly levels: Level[] = [];
  private frame = 0;
  private paintedSeen = 0;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly lod: TerrainLod, private readonly tiles: ReadonlyTiles, private readonly surf: WebGLTexture) {
    this.prog = compile(gl, VS, FS);
    this.trees = new FarTrees(gl, N);
    const idx = new Uint32Array(N * N * 6);
    let k = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * V + i;
      idx.set([a, a + 1, a + V, a + 1, a + V + 1, a + V], k);
      k += 6;
    }
    this.indexCount = idx.length;
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    for (let L = 0; L < GPU_TERRAIN.levels; L++) {
      this.levels.push({
        cs: LEVEL_CELL[L] ?? 1, ox: NaN, oy: NaN, frame: 0, built: -1, coarse: true, valid: false, recolour: false,
        hTex: makeTexture(gl, gl.RGB32F, V, V, gl.RGB, gl.FLOAT),
        cTex: makeTexture(gl, gl.RGBA8, V, V, gl.RGBA, gl.UNSIGNED_BYTE),
        h: new Float32Array(V * V * 3), c: new Uint8Array(V * V * 4), code: new Uint8Array(V * V).fill(255), st: new Uint8Array(V * V * 4 * STATE_LAYERS), stDirty: true,
        stTex: makeTextureArray(gl, gl.RGBA8, V, V, STATE_LAYERS, gl.RGBA, gl.UNSIGNED_BYTE),
        codeTex: makeTexture(gl, gl.R8UI, V, V, gl.RED_INTEGER, gl.UNSIGNED_BYTE),
      });
    }
  }

  /** Tile code at a point if its chunk is loaded (live tiles carry the real material), else 255 (colour only). */
  private tileCode(x: number, y: number): number {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const ch = this.tiles.peekChunk(Math.floor(tx / CHUNK_SIZE), Math.floor(ty / CHUNK_SIZE));
    return ch ? (ch.kind[(ty - ch.cy * CHUNK_SIZE) * CHUNK_SIZE + (tx - ch.cx * CHUNK_SIZE)] ?? 255) : 255;
  }

  /** A level's heights (r ground, g canopy x0.1, b buildings x0.1) for passes that walk the land (sun shadows far away). */
  heights(L: number): { tex: WebGLTexture; ox: number; oy: number; cs: number } | null {
    const l = this.levels[L];
    return l && l.valid ? { tex: l.hTex, ox: l.ox, oy: l.oy, cs: l.cs } : null;
  }

  forget(): void {
    for (const l of this.levels) l.valid = false;
  }

  /** Refills at most two levels a frame, finest first (a level moves when the eye passes its snap step, or refills once finer blocks it was missing have been built). */
  update(ex: number, ey: number): void {
    this.frame++;
    if (this.frame % 4 === 0) for (let L = 0; L < GPU_TERRAIN.texLevels; L++) { const l = this.levels[L]; if (l && l.valid && refreshGroundState(this.gl, this.tiles, l, V)) l.recolour = true; }
    if (this.lod.painted !== this.paintedSeen) {
      this.paintedSeen = this.lod.painted;
      for (let L = 0; L < GPU_TERRAIN.texLevels; L++) { const l = this.levels[L]; if (l) l.recolour = true; }
    }
    let budget = 2;
    for (const l of this.levels) {
      if (l.cs > (LEVEL_CELL[this.lod.reach] ?? 128)) break;
      const snap = GPU_TERRAIN.snapCells * l.cs;
      const ox = Math.round(ex / snap) * snap - (N / 2) * l.cs;
      const oy = Math.round(ey / snap) * snap - (N / 2) * l.cs;
      const waiting = l.recolour ? this.frame - l.frame > GPU_TERRAIN.recolourEvery : l.coarse && l.built !== this.lod.built && this.frame - l.frame > GPU_TERRAIN.refillEvery;
      const stale = !l.valid || ox !== l.ox || oy !== l.oy || waiting;
      if (!stale || budget <= 0) continue;
      budget--;
      this.fill(l, ox, oy);
    }
  }

  private fill(l: Level, ox: number, oy: number): void {
    const gl = this.gl;
    const L = this.levels.indexOf(l);
    let coarse = false;
    const textured = L < GPU_TERRAIN.texLevels;
    // Every cell inside one of this level's blocks gets the same block back, so it is asked once per block, not per cell.
    const span = (LEVEL_CELL[L] ?? 128) * BLOCK;
    let kx = NaN;
    let ky = NaN;
    let b = this.lod.get(L, ox, oy);
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < V; i++) {
        const x = ox + i * l.cs;
        const y = oy + j * l.cs;
        const bx = Math.floor(x / span);
        const by = Math.floor(y / span);
        if (bx !== kx || by !== ky) (b = this.lod.get(L, x, y)), (kx = bx), (ky = by);
        if (b.level !== L) coarse = true;
        const fx = (x - b.ox) / b.cs;
        const fy = (y - b.oy) / b.cs;
        const ix = Math.max(0, Math.min(BLOCK, Math.round(fx)));
        const iy = Math.max(0, Math.min(BLOCK, Math.round(fy)));
        const k = j * V + i;
        const q = Math.min(BLOCK - 1, iy) * BLOCK + Math.min(BLOCK - 1, ix);
        // Far away, buildings and walls (lift) and treetops (canopy) stand up from the ground; near the eye real tiles and billboards do that.
        l.h[k * 3] = b.h[iy * (BLOCK + 1) + ix] ?? 0;
        l.h[k * 3 + 1] = (b.canopy[q] ?? 0) * 0.1;
        l.h[k * 3 + 2] = L >= GPU_TERRAIN.texLevels ? (b.lift[q] ?? 0) * 0.1 : 0;
        const col = b.col[q] ?? 0;
        l.c[k * 4] = col & 255;
        l.c[k * 4 + 1] = (col >>> 8) & 255;
        l.c[k * 4 + 2] = (col >>> 16) & 255;
        l.c[k * 4 + 3] = b.water[q] ? 255 : (b.glow[q] ?? 0) >> 1;
        if (textured) l.code[k] = this.tileCode(x, y);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, l.hTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, V, V, gl.RGB, gl.FLOAT, l.h);
    gl.bindTexture(gl.TEXTURE_2D, l.cTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, V, V, gl.RGBA, gl.UNSIGNED_BYTE, l.c);
    if (textured) {
      gl.bindTexture(gl.TEXTURE_2D, l.codeTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, V, V, gl.RED_INTEGER, gl.UNSIGNED_BYTE, l.code);
    }
    l.ox = ox;
    l.oy = oy;
    l.frame = this.frame;
    l.built = this.lod.built;
    l.coarse = coarse;
    l.valid = true;
    l.recolour = false;
  }

  draw(vp: Float32Array, eye: { x: number; y: number; z: number }, env: Env, time: number, ripples: Ripples): void {
    const gl = this.gl;
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
    gl.uniform3f(loc(gl, p, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform3f(loc(gl, p, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
    gl.uniform1i(loc(gl, p, 'uH'), 0);
    gl.uniform1i(loc(gl, p, 'uC'), 1);
    gl.uniform1i(loc(gl, p, 'uCode'), 2);
    gl.uniform1i(loc(gl, p, 'uSurf'), 3);
    gl.uniform2f(loc(gl, p, 'uTexFade'), GPU_TERRAIN.texFade[0], GPU_TERRAIN.texFade[1]);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.surf);
    gl.uniform3f(loc(gl, p, 'uHorizon'), env.horizon[0] / 255, env.horizon[1] / 255, env.horizon[2] / 255);
    gl.uniform2f(loc(gl, p, 'uCanopy'), FLORA_FADE, CANOPY_FULL);
    gl.uniform2f(loc(gl, p, 'uLift'), GPU_STRUCT.range - GPU_STRUCT.fade, GPU_STRUCT.range);
    gl.uniform1f(loc(gl, p, 'uDay'), env.day);
    bindStateLooks(gl, p, 6);
    gl.uniform1f(loc(gl, p, 'uRainWet'), env.rain > 0 ? 0.5 : 0);
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    ripples.bind(gl, p);
    // Far land has no surface per spot: its films shine like `farSoak` ground, its water like the liquid tiles' surfaces.
    gl.uniform2f(loc(gl, p, 'uFarFilm'), 1 - GPU_TERRAIN.farSoak, LIQUID_SHINE);
    for (let L = 0; L < this.levels.length; L++) {
      const l = this.levels[L];
      if (L > this.lod.reach) break;
      if (!l || !l.valid) continue;
      const inner = this.levels[L - 1];
      if (inner && inner.valid) {
        const m = 2 * inner.cs;
        gl.uniform4f(loc(gl, p, 'uHole'), inner.ox + m, inner.oy + m, inner.ox + N * inner.cs - m, inner.oy + N * inner.cs - m);
      } else gl.uniform4f(loc(gl, p, 'uHole'), 0, 0, 0, 0);
      gl.uniform2f(loc(gl, p, 'uOrigin'), l.ox, l.oy);
      gl.uniform1f(loc(gl, p, 'uCell'), l.cs);
      // Coarser levels sit a little lower so they never fight the finer ones where they overlap.
      gl.uniform1f(loc(gl, p, 'uSink'), GPU_TERRAIN.sink * l.cs);
      [l.hTex, l.cTex, l.codeTex].forEach((t, u) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); });
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, l.stTex);
      gl.uniform1f(loc(gl, p, 'uTexOn'), L < GPU_TERRAIN.texLevels ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0);
    }
    this.trees.draw(vp, eye, env, this.levels, this.lod.reach);
  }
}
