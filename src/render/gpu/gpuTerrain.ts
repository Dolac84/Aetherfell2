/**
 * GPU terrain: a clipmap of nested grids around the eye, one per LOD level (cell 1 m .. 128 m), fed from the same
 * `TerrainLod` blocks the CPU renderer reads (so burns, soot, frozen lakes and far colours all carry over).
 * Heights and colours live in textures; the vertex shader displaces a fixed grid. Each level hides the part the
 * finer one already covers. Fog is depth based. Read-only on the sim.
 */
import { bindNoise } from './gpuNoise';
import type { MossRings } from './gpuMoss';
import { compile, loc, makeTexture, makeTextureArray } from './glUtil';
import { bindStateLooks, STATE_LAYERS } from './gpuStates';
import type { Env } from '../lighting';
import { BLOCK, LEVEL_CELL, slopeIn, TerrainLod } from '../raycaster/terrainLod';
import type { ReadonlyTiles } from '../../types';
import { refreshGroundState, type StateLevel } from './gpuTerrainState';
import { CANOPY_FULL, FLORA_FADE } from '../raycaster/tileBillboards';
import { GPU_STRUCT } from './gpuStructures';
import { FarTrees, GPU_CANOPY, treeKeep } from './gpuCanopy';
import { shoreField } from './gpuShore';
import { TILE, tileBounds, tiledIndices, tilesSeen, treeCells, viewSides } from './gpuTerrainTiles';
import type { Ripples } from './gpuWater';
import type { GpuTracks } from './gpuTracks';
import { GpuGround } from './gpuGround';
import type { GpuSurfaceFog } from './gpuSurfaceFog';
import { terrainShaders } from './gpuTerrainShader';
import { LIQUID_SHINE } from './gpuSurfaces';
import type { WindSway } from './gpuSway';
import { HEARTS_DRAWN, type HeartView } from '../heartView';
import type { GpuYear } from './gpuYear';

/** All numbers live here. */
export const GPU_TERRAIN = { cells: 128, snapCells: 16, levels: LEVEL_CELL.length, refillEvery: 10, recolourEvery: 15, texLevels: 2, surfLevels: 4, texFade: [70, 95], sink: 0.03, farSoak: 0.75, settle: 3, hold: 32 } as const;
const N = GPU_TERRAIN.cells;
const V = N + 1;
const SQ = N / TILE;
/** Indices a square takes. */
const PER = TILE * TILE * 6;

interface Level {
  cs: number;
  ox: number;
  oy: number;
  hTex: WebGLTexture;
  cTex: WebGLTexture;
  h: Float32Array;
  /** Lowest and highest point of each square of the grid. */
  lo: Float32Array;
  hi: Float32Array;
  /** The far trees on it: their cells, and where each square's begin. */
  trees: { buf: WebGLBuffer; cells: Uint16Array; quads: Uint16Array; starts: Uint16Array } | null;
  c: Uint8Array;
  /** The same colours, a cell at a time. */
  rgba: Uint32Array;
  code: Uint8Array;
  codeTex: WebGLTexture;
  /** Goes up whenever a tile code on it may have changed. */
  codes: number;
  seen?: StateLevel['seen'];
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

/** How wet rain has open ground that no puddle lies on. */
export const rainWet = (env: Env): number => (env.rain * (1 - env.snow) > 0 ? 0.5 : 0);

const NO_HEARTS = new Float32Array(HEARTS_DRAWN * 3);

export class GpuTerrain {
  private readonly prog: WebGLProgram;
  private readonly trees: FarTrees;
  /** The view's sides and the runs of squares drawn this level (gpuTerrainTiles.ts). */
  private readonly sides = new Float32Array(16);
  private readonly runs: number[] = [];
  private readonly hole = new Float32Array(4);
  private readonly vao: WebGLVertexArrayObject;
  private readonly levels: Level[] = [];
  private frame = 0;
  private paintedSeen = 0;
  /** The footprint map, read by the near levels. */
  tracks: GpuTracks | null = null;
  air: GpuSurfaceFog | null = null;
  private readonly ground: GpuGround;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly lod: TerrainLod, private readonly tiles: ReadonlyTiles, private readonly surf: WebGLTexture, private readonly year: GpuYear) {
    const sh = terrainShaders(V);
    this.prog = compile(gl, sh.vs, sh.fs);
    this.trees = new FarTrees(gl, N, year);
    this.ground = new GpuGround(gl);
    const idx = tiledIndices(N);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    for (let L = 0; L < GPU_TERRAIN.levels; L++) {
      const c = new Uint8Array(V * V * 4);
      this.levels.push({
        cs: LEVEL_CELL[L] ?? 1, ox: NaN, oy: NaN, frame: 0, built: -1, coarse: true, valid: false, recolour: false, codes: 0,
        hTex: makeTexture(gl, gl.RGBA32F, V, V, gl.RGBA, gl.FLOAT),
        cTex: makeTexture(gl, gl.RGBA8, V, V, gl.RGBA, gl.UNSIGNED_BYTE),
        lo: new Float32Array(SQ * SQ), hi: new Float32Array(SQ * SQ),
        trees: (GPU_CANOPY.levels as readonly number[]).includes(L) ? { buf: gl.createBuffer() as WebGLBuffer, cells: new Uint16Array(N * N), quads: new Uint16Array(N * N * 4), starts: new Uint16Array(SQ * SQ + 1) } : null,
        h: new Float32Array(V * V * 4), c, rgba: new Uint32Array(c.buffer), code: new Uint8Array(V * V).fill(255), st: new Uint8Array(V * V * 4 * STATE_LAYERS), stDirty: true,
        stTex: makeTextureArray(gl, gl.RGBA8, V, V, STATE_LAYERS, gl.RGBA, gl.UNSIGNED_BYTE),
        codeTex: makeTexture(gl, gl.R8UI, V, V, gl.RED_INTEGER, gl.UNSIGNED_BYTE),
      });
    }
  }

  /** The ground's own colours where something grows out of it (gpuBladeShade.ts GROUND_UNDER), on four units from `unit`. */
  bindUnder(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    const l = this.levels[0];
    this.ground.bindColours(p, unit);
    bindNoise(gl, p, unit + 2);
    gl.activeTexture(gl.TEXTURE0 + unit + 3);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, l?.stTex ?? null);
    gl.uniform1i(loc(gl, p, 'uState'), unit + 3);
    gl.uniform2f(loc(gl, p, 'uStateAt'), l?.valid ? l.ox : 1e9, l?.oy ?? 0);
  }

  /** A level's heights (r ground, g canopy x0.1, b buildings x0.1, a how it turns + its warmth) and colours (a: water) for passes that walk the land (sun shadows far away, the map's miniature). */
  heights(L: number): { tex: WebGLTexture; col: WebGLTexture; ox: number; oy: number; cs: number } | null {
    const l = this.levels[L];
    return l && l.valid ? { tex: l.hTex, col: l.cTex, ox: l.ox, oy: l.oy, cs: l.cs } : null;
  }

  forget(): void {
    for (const l of this.levels) l.valid = false;
  }

  /** The land near the eye is there in full, no coarse stand-ins. */
  get settled(): boolean {
    return this.levels.slice(0, GPU_TERRAIN.settle).every((l) => l.valid && !l.coarse);
  }

  /** Refills at most two levels a frame, finest first (a level moves when the eye passes its snap step, or refills once finer blocks it was missing have been built). */
  update(ex: number, ey: number): void {
    this.frame++;
    if (this.frame % 4 === 0) for (let L = 0; L < GPU_TERRAIN.texLevels; L++) { const l = this.levels[L]; if (l && l.valid && refreshGroundState(this.gl, this.tiles, l, V, this.year.white, this.frame % 32 === 0)) (l.recolour = true), l.codes++; }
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
      // Its own land not there yet: it stays a while where it was, in full, rather than move onto coarse stand-ins.
      if (l.valid && !l.coarse && !l.recolour && Math.max(Math.abs(ex - l.ox - (N / 2) * l.cs), Math.abs(ey - l.oy - (N / 2) * l.cs)) < GPU_TERRAIN.hold * l.cs && !this.lod.ready(this.levels.indexOf(l), ox, oy, ox + N * l.cs, oy + N * l.cs)) continue;
      const stale = !l.valid || ox !== l.ox || oy !== l.oy || waiting;
      if (!stale || budget <= 0) continue;
      budget--;
      this.fill(l, ox, oy);
    }
  }

  /** Lays the ground out where the eye came or the ground changed (its shaders must be built). */
  carve(ex: number, ey: number): void {
    const l = this.levels[0];
    this.ground.step(ex, ey, l?.valid ? l : null, N);
  }

  private fill(l: Level, ox: number, oy: number): void {
    const gl = this.gl;
    const L = this.levels.indexOf(l);
    let coarse = false;
    const textured = L < GPU_TERRAIN.texLevels;
    const span = l.cs * BLOCK;
    const { h, rgba } = l;
    for (let by = Math.floor(oy / span); by * span < oy + V * l.cs; by++) {
      const j0 = Math.max(0, (by * span - oy) / l.cs);
      const j1 = Math.min(V, ((by + 1) * span - oy) / l.cs);
      for (let bx = Math.floor(ox / span); bx * span < ox + V * l.cs; bx++) {
        const i0 = Math.max(0, (bx * span - ox) / l.cs);
        const i1 = Math.min(V, ((bx + 1) * span - ox) / l.cs);
        const b = this.lod.get(L, bx * span, by * span);
        const standIn = b.level !== L;
        if (standIn) coarse = true;
        for (let j = j0; j < j1; j++) {
          const iy = Math.max(0, Math.min(BLOCK, Math.round((oy + j * l.cs - b.oy) / b.cs)));
          const hy = iy * (BLOCK + 1);
          const qy = Math.min(BLOCK - 1, iy) * BLOCK;
          for (let i = i0; i < i1; i++) {
            const ix = Math.max(0, Math.min(BLOCK, Math.round((ox + i * l.cs - b.ox) / b.cs)));
            const k = j * V + i;
            const q = qy + Math.min(BLOCK - 1, ix);
            // Far away, buildings and walls (lift) and treetops (canopy) stand up from the ground; near the eye real tiles and billboards do that.
            h[k * 4] = standIn ? slopeIn(b, ox + i * l.cs, oy + j * l.cs) : (b.h[hy + ix] as number);
            h[k * 4 + 1] = (b.canopy[q] as number) * 0.1;
            h[k * 4 + 2] = textured ? 0 : (b.lift[q] as number) * 0.1;
            // How the ground and its trees turn with the year (whole part) and the land's own warmth (fraction).
            h[k * 4 + 3] = (b.turn[q] as number) + Math.min(0.999, b.heat[q] as number);
            rgba[k] = ((b.col[q] as number) & 0xffffff) | ((b.water[q] ? 255 : (b.glow[q] as number) >> 1) << 24);
          }
        }
      }
    }
    tileBounds(h, N, l.lo, l.hi);
    if (l.trees) {
      const n = treeCells(h, N, ox, oy, l.cs, treeKeep(l.cs), GPU_CANOPY.fullAt, l.trees.cells, l.trees.starts);
      gl.bindBuffer(gl.ARRAY_BUFFER, l.trees.buf);
      const { cells, quads } = l.trees;
      for (let k = 0; k < n; k++) quads.fill(cells[k] as number, k * 4, k * 4 + 4);
      gl.bufferData(gl.ARRAY_BUFFER, quads.subarray(0, n * 4), gl.DYNAMIC_DRAW);
    }
    if (L < GPU_TERRAIN.surfLevels) shoreField(h, rgba, V, l.cs, textured);
    gl.bindTexture(gl.TEXTURE_2D, l.hTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, V, V, gl.RGBA, gl.FLOAT, l.h);
    gl.bindTexture(gl.TEXTURE_2D, l.cTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, V, V, gl.RGBA, gl.UNSIGNED_BYTE, l.c);
    l.ox = ox;
    l.oy = oy;
    // States are indexed by cell from the origin: re-read them with the move, or fire/wet show shifted until the next refresh.
    if (textured) (l.stDirty = true), (l.seen = undefined), l.code.fill(255), refreshGroundState(gl, this.tiles, l, V, this.year.white, true), l.codes++;
    l.frame = this.frame;
    l.built = this.lod.built;
    l.coarse = coarse;
    l.valid = true;
    l.recolour = false;
  }

  draw(vp: Float32Array, eye: { x: number; y: number; z: number }, env: Env, time: number, ripples: Ripples, sway: WindSway, moss: MossRings, hearts: HeartView | undefined): void {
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
    this.year.bind(p);
    gl.uniform3fv(loc(gl, p, 'uHearts'), hearts?.edges ?? NO_HEARTS);
    gl.uniform3fv(loc(gl, p, 'uHeartCol'), hearts?.edgeCols ?? NO_HEARTS);
    this.tracks?.bind(p, 7);
    this.air?.bindAir(p, 8);
    this.ground.bind(p, 9, [env.lx, env.ly, env.lz]);
    bindNoise(gl, p, 14); // 13 is the water's own waves (gpuWater), 15 the year
    gl.uniform1f(loc(gl, p, 'uRainWet'), rainWet(env));
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    gl.uniform4fv(loc(gl, p, 'uWave'), sway.wave);
    ripples.bind(gl, p);
    moss.bind(gl, p, time);
    // Far land has no surface per spot: its films shine like `farSoak` ground, its water like the liquid tiles' surfaces.
    gl.uniform2f(loc(gl, p, 'uFarFilm'), 1 - GPU_TERRAIN.farSoak, LIQUID_SHINE);
    viewSides(vp, this.sides);
    for (let L = 0; L < this.levels.length; L++) {
      const l = this.levels[L];
      if (L > this.lod.reach) break;
      if (!l || !l.valid) continue;
      const inner = this.levels[L - 1];
      const hole = this.hole.fill(0);
      if (inner && inner.valid) {
        const m = 2 * inner.cs;
        hole[0] = inner.ox + m;
        hole[1] = inner.oy + m;
        hole[2] = inner.ox + N * inner.cs - m;
        hole[3] = inner.oy + N * inner.cs - m;
      }
      const runs = tilesSeen(l, N, this.sides, hole, this.runs);
      if (runs.length === 0) continue;
      gl.uniform4fv(loc(gl, p, 'uHole'), hole);
      gl.uniform2f(loc(gl, p, 'uOrigin'), l.ox, l.oy);
      gl.uniform1f(loc(gl, p, 'uCell'), l.cs);
      // Coarser levels sit a little lower so they never fight the finer ones where they overlap.
      gl.uniform1f(loc(gl, p, 'uSink'), GPU_TERRAIN.sink * l.cs);
      [l.hTex, l.cTex, l.codeTex].forEach((t, u) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); });
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, l.stTex);
      gl.uniform1f(loc(gl, p, 'uTexOn'), L < GPU_TERRAIN.texLevels ? 1 : 0);
      for (let r = 0; r < runs.length; r += 2) gl.drawElements(gl.TRIANGLES, (runs[r + 1] as number) * PER, gl.UNSIGNED_INT, (runs[r] as number) * PER * 4);
    }
    this.trees.draw(vp, eye, env, this.levels, this.lod.reach, this.sides);
  }
}
