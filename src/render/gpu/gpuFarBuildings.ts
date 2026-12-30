// Far buildings: every town building past the real 3D cells drawn as its true outline (walls, gable/hip/flat roof) in its own materials.
/**
 * Beyond `GPU_STRUCT.range` the 3D cells are gone, so each planned building is drawn from its far shape (sim/buildRolls.ts
 * `farForm`, baked per place in farPlaces.ts): one instanced box with a roof, scaled to the building's footprint, wall top
 * and peak, painted from the same surface atlas as the near walls and roofs, lit by the one light pass. It dithers in over
 * the band where the cells dither out, so the hand-over is seamless. A building not raised in the 3D layer yet (a town still
 * going up) is drawn whole however near, so a place stands from the moment it is seen. All shape data: no code per recipe.
 */
import type { ReadonlyVolume, SamplerSource, WorldSampler } from '../../types';
import type { JobPool } from '../../jobs/jobPool';
import type { FarPrints } from '../../jobs/jobKinds';
import { laneOf } from '../../jobs/lanes';
import { CONTENT } from '../../content';
import type { GpuSheets } from './gpuSheets';
import type { GpuYear } from './gpuYear';
import type { Env } from '../lighting';
import { attrib, compile, loc, type CamBasis } from './glUtil';
import { FAR_FORM_STRIDE, FS, MESH, VS, cellKey, formAttrs, isLive, isTall, pointForms, raisedAt, run, type FarCell, type FormAttr } from './gpuFarForms';
import { GpuWonderShade, outlineOf, type Outline } from './gpuWonderShade';
import { inView } from './gpuOccluder';
import { LEVEL_CELL, type TerrainLod } from '../raycaster/terrainLod';
import { GPU_STRUCT } from './gpuStructures';

/**
 * `every`: frames between looks at which near buildings stand unraised (or when the eye moves `move` m); `cell`: m square the GPU
 * list is grouped by (whole squares are dropped off-view or out of reach, the vertex shader drops single buildings);
 * `wide`: m square the wonders are asked for by (seen from `places.wonders`, far past the towns);
 * `warm`: ms a frame spent printing the towns round the eye (nearest rings first, then out to the view distance), whatever
 * the far ground is busy with; `boxes`: past this (m) a building is only its glow (gpuFarLights.ts), its shape too small to see.
 */
export const GPU_FAR_BUILDINGS = { every: 15, move: 12, tile: 1024, boxes: 3000, cell: 256, wide: 4096 } as const;
export { FAR_FORM_STRIDE };
const STRIDE = FAR_FORM_STRIDE;
/** Added to the key of a square's wonder pieces, so they are listed (and dropped far off) apart from its houses. */
const TALL = 2 ** 33;

/** One town's buildings in one cell, laid end to end as the GPU list wants them, and how low and high they reach. */
interface FarPart {
  key: number;
  n: number;
  rows: Float32Array;
  z0: number;
  z1: number;
}

/** A printed town in its parts, and the shadow outline if it is a wonder. */
interface FarTown {
  spent: boolean;
  parts: FarPart[];
  shade: Outline | null;
}

export class GpuFarBuildings {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  /** Every printed building once (`FAR_FORM_STRIDE` floats each), grouped by `cell` square; the far lights draw their glows from it too. */
  readonly buf: WebGLBuffer;
  private cells: FarCell[] = [];
  private all = new Float32Array(0);
  /** Buildings in `all`/`buf`; towns added since (by place key), those already in; `full`: start over. */
  private used = 0;
  private fresh: number[] = [];
  private readonly placed = new Set<number>();
  private readonly squares = new Set<number>();
  private full = true;
  /** Near buildings not raised in the 3D layer yet, drawn whole (`keep`): looked at again until they are. */
  private readonly nearBuf: WebGLBuffer;
  private near = new Float32Array(STRIDE * 64);
  private nearCount = 0;
  private frame = 0;
  private at = { x: NaN, y: NaN, v: -1 };
  /** This frame's runs of `buf` to draw as shapes and as glows: [first, count] pairs. */
  private shapes: number[] = [];
  private glows: number[] = [];
  /** Glowing buildings this frame, and how far they glow (m). */
  count = 0;
  glowReach = 0;
  tallReach = 0;
  /** Towns printed by background jobs, per square of `tile` metres asked for (null: asked, not back yet)... */
  private tiles = new Map<string, FarPrints | null>();
  /** ...and every printed town once, by its place's key; `version` goes up when one comes in. */
  private prints = new Map<number, Float32Array>();
  private readonly towns = new WeakMap<Float32Array, FarTown>();
  /** Wonders whose heart was taken (by place key): their living parts and lights are left out. */
  private spent: ReadonlySet<number> = new Set();
  private spentAt = 0;
  /** The wonders among them, for the shadows they throw. */
  readonly wonders = new GpuWonderShade();
  private version = 0;
  /** The ground the squares were printed from (another realm or world forgets them). */
  private src = '';
  private askedAt = { x: NaN, y: NaN };
  /** Buildings drawn in the last frame. */
  drawn = 0;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly surf: WebGLTexture, private readonly sampler: WorldSampler, private readonly lod: TerrainLod, private readonly pool: JobPool, private readonly year: GpuYear, private readonly sheets: GpuSheets) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    const mb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, mb);
    gl.bufferData(gl.ARRAY_BUFFER, MESH, gl.STATIC_DRAW);
    const aV = attrib(this.prog, 'aV');
    gl.enableVertexAttribArray(aV);
    gl.vertexAttribPointer(aV, 4, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer() as WebGLBuffer;
    this.nearBuf = gl.createBuffer() as WebGLBuffer;
    this.attrs = formAttrs(gl, this.prog, [['aA', 4, 0], ['aB', 4, 16], ['aC', 2, 32]]);
  }

  private readonly attrs: FormAttr[];

  /**
   * Asks the job pool (another core) to print the towns in every square within reach, nearest first; squares that fell
   * far behind are forgotten with their towns.
   */
  private ask(ex: number, ey: number): void {
    const src = this.sampler.source?.();
    const sk = src ? `${src.seed}:${src.ground}` : '';
    if (sk !== this.src) {
      for (const k of this.tiles.keys()) this.pool.drop(`far:${this.src}:${k}`);
      this.tiles.clear();
      this.prints.clear();
      this.version++;
      this.full = true;
      this.src = sk;
      this.askedAt = { x: NaN, y: NaN };
    }
    if (!src || Math.hypot(ex - this.askedAt.x, ey - this.askedAt.y) < GPU_FAR_BUILDINGS.move) return;
    this.askedAt = { x: ex, y: ey };
    let lost = false;
    for (const k of [...this.tiles.keys()]) {
      const [tx, ty, rare] = k.split(',').map(Number) as [number, number, number];
      const T = rare ? GPU_FAR_BUILDINGS.wide : GPU_FAR_BUILDINGS.tile;
      const R = this.reach(rare === 1);
      if (Math.hypot((tx + 0.5) * T - ex, (ty + 0.5) * T - ey) <= R + 2 * T) continue;
      this.pool.drop(`far:${sk}:${k}`);
      lost ||= this.tiles.get(k) !== null;
      this.tiles.delete(k);
    }
    if (lost) {
      this.prints.clear();
      for (const t of this.tiles.values()) if (t) t.keys.forEach((pk, i) => this.prints.set(pk, t.forms[i] as Float32Array));
      this.version++;
      this.full = true;
    }
    this.askRound(src, sk, ex, ey, false);
    this.askRound(src, sk, ex, ey, true);
  }

  /** Asks for the squares of towns (or of wonders: `rare`) within their reach that are not asked for yet. */
  private askRound(src: SamplerSource, sk: string, ex: number, ey: number, rare: boolean): void {
    const T = rare ? GPU_FAR_BUILDINGS.wide : GPU_FAR_BUILDINGS.tile;
    const R = this.reach(rare);
    for (let ty = Math.floor((ey - R) / T); ty <= Math.floor((ey + R) / T); ty++) {
      for (let tx = Math.floor((ex - R) / T); tx <= Math.floor((ex + R) / T); tx++) {
        const cx = (tx + 0.5) * T;
        const cy = (ty + 0.5) * T;
        const d = Math.hypot(cx - ex, cy - ey);
        const k = `${tx},${ty},${rare ? 1 : 0}`;
        if (d > R + T || this.tiles.get(k)) continue;
        this.tiles.set(k, null);
        this.pool.ask('farPrints', `far:${sk}:${k}`, { src, box: { x0: tx * T, y0: ty * T, x1: (tx + 1) * T, y1: (ty + 1) * T }, rare }, d, laneOf(cx, cy), (r) => {
          if (this.src !== sk || !this.tiles.has(k)) return;
          this.tiles.set(k, r);
          r.keys.forEach((pk, i) => {
            this.prints.set(pk, r.forms[i] as Float32Array);
            this.fresh.push(pk);
          });
          if (r.keys.length) this.version++;
        });
      }
    }
  }

  /** How far towns (or wonders) are printed and shown: `places.reach` at the usual view distance, wider or nearer with the setting. */
  private reach(rare = false): number {
    return ((rare ? CONTENT.world.places.wonders : CONTENT.world.places.reach) * (LEVEL_CELL[this.lod.reach] ?? 256)) / 256;
  }

  /** Starts the GPU list over from every printed town (a square was forgotten, or another world). */
  private rebuild(): void {
    this.full = false;
    this.placed.clear();
    this.squares.clear();
    this.cells = [];
    this.used = 0;
    this.fresh = [...this.prints.keys()];
    this.wonders.clear();
    this.append();
  }

  /** A printed town's buildings grouped by cell, worked out once: starting over only puts the groups together again. */
  private townOf(forms: Float32Array, spent: boolean): FarTown {
    const had = this.towns.get(forms);
    if (had && had.spent === spent) return had;
    const C = GPU_FAR_BUILDINGS.cell;
    const rows = new Map<number, number[]>();
    for (let i = 0; i + STRIDE <= forms.length; i += STRIDE) {
      const kind = forms[i + 7] ?? 0;
      if (spent && isLive(kind)) continue;
      const key = (isTall(kind) ? TALL : 0) + cellKey(Math.floor(((forms[i] ?? 0) + (forms[i + 2] ?? 0) / 2) / C), Math.floor(((forms[i + 1] ?? 0) + (forms[i + 3] ?? 0) / 2) / C));
      const l = rows.get(key);
      if (l) l.push(i);
      else rows.set(key, [i]);
    }
    const parts: FarPart[] = [];
    for (const [key, l] of rows) {
      const part = { key, n: l.length, rows: new Float32Array(l.length * STRIDE), z0: Infinity, z1: -Infinity };
      l.forEach((i, k) => {
        for (let j = 0; j < STRIDE; j++) part.rows[k * STRIDE + j] = forms[i + j] ?? 0;
        part.z0 = Math.min(part.z0, forms[i + 4] ?? 0);
        part.z1 = Math.max(part.z1, (forms[i + 4] ?? 0) + (forms[i + 6] ?? 0));
      });
      parts.push(part);
    }
    const town = { spent, parts, shade: outlineOf(forms, spent) };
    this.towns.set(forms, town);
    return town;
  }

  /** Adds the towns printed since, grouped by cell, sending only their part of the buffer: each frame only picks runs of cells. */
  private append(): void {
    const C = GPU_FAR_BUILDINGS.cell;
    const byCell = new Map<number, FarPart[]>();
    let n = 0;
    for (const pk of this.fresh) {
      const forms = this.prints.get(pk);
      if (!forms || this.placed.has(pk)) continue;
      this.placed.add(pk);
      const town = this.townOf(forms, this.spent.has(pk));
      this.wonders.add(town.shade);
      for (const part of town.parts) {
        const l = byCell.get(part.key);
        if (l) l.push(part);
        else byCell.set(part.key, [part]);
        n += part.n;
      }
    }
    this.fresh = [];
    if (n === 0) return;
    const from = this.used;
    const grow = (from + n) * STRIDE > this.all.length;
    if (grow) {
      const bigger = new Float32Array(Math.max(1024, from + n) * 2 * STRIDE);
      bigger.set(this.all.subarray(0, from * STRIDE));
      this.all = bigger;
    }
    let at = from;
    // Squares in key order (column by column), so neighbours in view join into one draw.
    for (const key of [...byCell.keys()].sort((a, b) => a - b)) {
      this.squares.add(key);
      const tall = key >= TALL;
      const q = tall ? key - TALL : key;
      const cell: FarCell = { x: (Math.floor(q / 65536) - 32768) * C, y: ((q % 65536) - 32768) * C, at, n: 0, z0: Infinity, z1: -Infinity, tall };
      for (const part of byCell.get(key) as FarPart[]) {
        this.all.set(part.rows, at * STRIDE);
        cell.z0 = Math.min(cell.z0, part.z0);
        cell.z1 = Math.max(cell.z1, part.z1);
        cell.n += part.n;
        at += part.n;
      }
      this.cells.push(cell);
    }
    this.used = at;
    // Towns that came in bit by bit split squares into many short runs: start over in one sorted piece.
    if (this.cells.length > 2 * this.squares.size + 64) this.full = true;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    if (grow) gl.bufferData(gl.ARRAY_BUFFER, this.all, gl.STATIC_DRAW);
    else gl.bufferSubData(gl.ARRAY_BUFFER, from * STRIDE * 4, this.all, from * STRIDE, (at - from) * STRIDE);
  }

  /** Picks the runs of cells in view and in reach (the vertex shader drops each building outside its band). */
  private choose(cam: CamBasis, eye: { x: number; y: number; z: number }): void {
    const C = GPU_FAR_BUILDINGS.cell;
    const towns = this.reach();
    const wonders = this.reach(true);
    const r0 = GPU_STRUCT.range - GPU_STRUCT.fade - 8;
    this.shapes.length = 0;
    this.glows.length = 0;
    this.count = this.nearCount;
    this.glowReach = towns;
    this.tallReach = wonders;
    this.drawn = this.nearCount;
    for (const c of this.cells) {
      const R = c.tall ? wonders : towns;
      const S = c.tall ? wonders : Math.min(R, GPU_FAR_BUILDINGS.boxes);
      const nx = Math.max(c.x - eye.x, 0, eye.x - c.x - C);
      const ny = Math.max(c.y - eye.y, 0, eye.y - c.y - C);
      const d2 = nx * nx + ny * ny;
      const fx = Math.max(Math.abs(c.x - eye.x), Math.abs(c.x + C - eye.x));
      const fy = Math.max(Math.abs(c.y - eye.y), Math.abs(c.y + C - eye.y));
      if (d2 > R * R || fx * fx + fy * fy < r0 * r0) continue;
      const hz = (c.z1 - c.z0) / 2 + 1;
      if (!inView(cam, c.x + C / 2 - eye.x, c.y + C / 2 - eye.y, c.z0 + hz - eye.z, Math.hypot(C * 0.75, hz))) continue;
      run(this.glows, c.at, c.n);
      this.count += c.n;
      if (d2 <= S * S) {
        run(this.shapes, c.at, c.n);
        this.drawn += c.n;
      }
    }
  }

  /** Lists the near buildings not raised yet (drawn whole however near), from the cells round the eye only. */
  private standing(ex: number, ey: number, vol: ReadonlyVolume): void {
    const C = GPU_FAR_BUILDINGS.cell;
    const r1 = GPU_STRUCT.range;
    this.at = { x: ex, y: ey, v: this.version };
    let n = 0;
    const forms = this.all;
    const squares = new Map<number, boolean>();
    for (const c of this.cells) {
      if (Math.max(c.x - ex, 0, ex - c.x - C) > r1 || Math.max(c.y - ey, 0, ey - c.y - C) > r1) continue;
      for (let i = c.at * STRIDE; i < (c.at + c.n) * STRIDE; i += STRIDE) {
        const dx = (forms[i] ?? 0) + (forms[i + 2] ?? 0) / 2 - ex;
        const dy = (forms[i + 1] ?? 0) + (forms[i + 3] ?? 0) / 2 - ey;
        if (dx * dx + dy * dy > r1 * r1 || raisedAt(vol, forms, i, squares)) continue;
        if ((n + 1) * STRIDE > this.near.length) {
          const bigger = new Float32Array(this.near.length * 2);
          bigger.set(this.near);
          this.near = bigger;
        }
        this.near.set(forms.subarray(i, i + STRIDE), n * STRIDE);
        this.near[n * STRIDE + 7] = (forms[i + 7] ?? 0) + 4;
        n++;
      }
    }
    this.nearCount = n;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nearBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.near.subarray(0, n * STRIDE), gl.DYNAMIC_DRAW);
  }

  /** Calls `fn` for each run of buildings to draw this frame (shapes, or glows), then the near standing ones. */
  each(glow: boolean, fn: (buf: WebGLBuffer, at: number, n: number) => void): void {
    const r = glow ? this.glows : this.shapes;
    for (let k = 0; k < r.length; k += 2) fn(this.buf, r[k] ?? 0, r[k + 1] ?? 0);
    if (this.nearCount) fn(this.nearBuf, 0, this.nearCount);
  }

  draw(vp: Float32Array, cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, vol: ReadonlyVolume, spent: ReadonlySet<number>): void {
    const gl = this.gl;
    this.ask(eye.x, eye.y);
    if (spent !== this.spent || spent.size !== this.spentAt) {
      this.spent = spent;
      this.spentAt = spent.size;
      this.full = true;
      this.version++;
    }
    if (this.full) this.rebuild();
    else if (this.fresh.length) this.append();
    this.wonders.pick(eye.x, eye.y);
    const moved = Math.hypot(eye.x - this.at.x, eye.y - this.at.y) > GPU_FAR_BUILDINGS.move || Number.isNaN(this.at.x);
    // Near standing buildings are looked at again now and then, or when the eye moves or towns change.
    if (moved || ((this.nearCount > 0 || this.version !== this.at.v) && this.frame % GPU_FAR_BUILDINGS.every === 0)) this.standing(eye.x, eye.y, vol);
    this.frame++;
    this.choose(cam, eye);
    if (this.shapes.length === 0 && this.nearCount === 0) return;
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.surf);
    this.year.bind(p);
    this.sheets.bind(p, 8, [env.lx, env.ly, env.lz]);
    gl.uniform1i(loc(gl, p, 'uSurf'), 0);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
    gl.uniform3f(loc(gl, p, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform3f(loc(gl, p, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
    gl.uniform2f(loc(gl, p, 'uFade'), GPU_STRUCT.range - GPU_STRUCT.fade, GPU_STRUCT.range);
    gl.uniform3f(loc(gl, p, 'uShow'), GPU_STRUCT.range - GPU_STRUCT.fade - 8, Math.min(this.reach(), GPU_FAR_BUILDINGS.boxes), this.reach(true));
    this.each(false, (buf, at, n) => {
      pointForms(gl, buf, this.attrs, at);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, MESH.length / 4, n);
    });
  }
}
