/**
 * GPU structures (stage 2): the 3D brick layer drawn in the same depth buffer as the land. Bricks near the eye are copied
 * into one atlas texture (shape + material per cell); each brick's box is rasterised and every pixel walks the cells inside it,
 * paints the hit from the material's surface textures, and writes its own depth. Shapes come from `content/shapes.ts` as textures.
 */
import type { MossRings } from './gpuMoss';
import type { Lie, ReadonlyVolume, VolumeBrick, VolumeFrame } from '../../types';
import { turnOf } from '../../types';
import { brickKey, FINE_CELLS } from '../../types';
import type { DoorSwings } from '../doorSwings';
import type { Env } from '../lighting';
import { attrib, compile, frameView, loc, makeTexture, makeTextureArray, viewProj } from './glUtil';
import type { GpuSheets } from './gpuSheets';
import type { GpuYear } from './gpuYear';
import { bindStateLooks, packStates, STATE_LAYERS } from './gpuStates';
import type { CamBasis } from './glUtil';
import { GRID, STRUCT_FS, STRUCT_VS } from './gpuStructShader';
import { makeShapeTextures } from './gpuSolid';
import { DepthCopy, inView, nearFirst, copyIfChanged } from './gpuOccluder';
import { brickNear, freshReach } from './gpuBrickPick';

/** All numbers live here. */
const UPRIGHT = turnOf(0);
const ZERO = { x: 0, y: 0, z: 0 };
/** `occlude`: bricks are drawn nearest first, the depth copied at these shares of them so farther hidden pixels skip their
 * march (only with at least `occludeMin` bricks). `landAfter`: how many of those copies come before the land is drawn. */
export const GPU_STRUCT = { range: 170, fade: 36, slots: 1024, uploadsPerFrame: 24, freshPerFrame: 64, tile: 64, occlude: [0.06, 0.15, 0.3, 0.55], occludeMin: 8, landAfter: 1 } as const;
const GW = GRID.win * 2 + 1;
const ATLAS = 32 * GPU_STRUCT.tile;
/** Fine cells of split bricks: each fine slot is 32 layers of 32 × 32 laid 8 × 4 (256 × 128); 16 × 32 slots (towns split many bricks). */
const FINE_ATLAS = 4096;
const FINE_SLOTS = 512;
/** Rows of 16 fine slots the atlas starts with (4 MB); it doubles as towns split more bricks, up to 32 rows (32 MB). */
const FINE_ROWS = 4;
/** Numbers per brick drawn. */
const STRIDE = 16;
const CORNERS = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1]);
const INDICES = new Uint8Array([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]);

interface Resident {
  slot: number;
  /** The brick's `rev` when it was last copied (-1 = never): its cells and their states (wet, frost, fire…). */
  version: number;
  /** What the atlas holds for it (to upload only real changes). */
  copy: Uint8Array;
  /** What the state atlas holds for it (every matter state per cell, gpuStates layout), or null while it is all zero there. */
  copyState: Uint8Array | null;
  /** Whether any cell of it is wet, frosted, burning…: where none is, a pixel looks up no states. */
  any: boolean;
  /** Which of its 4 × 4 × 4 blocks of 4 cells hold anything (`blocksOf`): the walk looks nothing up in the empty ones. */
  blocks: Float32Array;
  /** Its fine slot (-1 = none: it has no split cells, or every fine slot is taken). */
  fslot: number;
}

/** A brick's tile bytes (atlas order: x, layer in its row of four, y, row of layers) as one number a column, x then y: bit z = a filled cell. */
export function columns(t: Uint8Array): Uint16Array {
  const out = new Uint16Array(256);
  for (let i = 0; i < 4096; i++) if (t[i * 2]) out[((i >> 6) & 15) * 16 + (i & 15)]! |= 1 << ((i >> 10) * 4 + ((i >> 4) & 3));
  return out;
}

/** The same bytes as four numbers of 16 bits, one a row of blocks upward: bit y * 4 + x = that block of 4 × 4 × 4 cells holds something. */
export function blocksOf(t: Uint8Array): Float32Array {
  const out = [0, 0, 0, 0];
  for (let i = 0; i < 4096; i++) if (t[i * 2]) out[i >> 10]! |= 1 << (((i >> 8) & 3) * 4 + ((i >> 2) & 3));
  return new Float32Array(out);
}

export class GpuStructures {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly inst: WebGLBuffer;
  private readonly atlas: WebGLTexture;
  private readonly stateAtlas: WebGLTexture;
  /** Which cells of every column of a brick are filled (see `columns`), 16 × 16 a slot. */
  private readonly cols: WebGLTexture;
  private fineAtlas: WebGLTexture;
  private fineRows = FINE_ROWS;
  private readonly fineFree: number[] = [];
  private readonly fineData = new Uint8Array(FINE_CELLS * 2);
  private readonly stateData = new Uint8Array(4096 * 4 * STATE_LAYERS);
  private readonly page: WebGLTexture;
  private readonly pieces: WebGLTexture;
  private readonly shapeIdx: WebGLTexture;
  private readonly resident = new Map<number, Resident>();
  private readonly free: number[] = [];
  private readonly pageData = new Uint16Array(GW * GW * GRID.zCount);
  /** What the page table texture holds (re-sent only when a frame's table differs). */
  private readonly pageSent = new Uint16Array(GW * GW * GRID.zCount);
  private readonly tileData = new Uint8Array(4096 * 2);
  private instData = new Float32Array(STRIDE * 64);
  private dist = new Float32Array(64);
  private readonly depth: DepthCopy;
  /** The scene target bricks draw into (its depth is copied between batches); null = no occlusion. */
  scene: WebGLFramebuffer | null = null;
  private count = 0;
  private budget = 0;
  private fresh = 1;
  /** Bricks drawn in the last frame. */
  bricks = 0;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly surf: WebGLTexture, private readonly year: GpuYear, private readonly sheets: GpuSheets) {
    this.depth = new DepthCopy(gl);
    this.prog = compile(gl, STRUCT_VS, STRUCT_FS);
    for (let i = GPU_STRUCT.slots - 1; i >= 0; i--) this.free.push(i);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, CORNERS, gl.STATIC_DRAW);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, INDICES, gl.STATIC_DRAW);
    this.inst = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    const aC = attrib(this.prog, 'aCorner');
    gl.enableVertexAttribArray(aC);
    gl.vertexAttribPointer(aC, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    for (const [i, name] of ['aB0', 'aB1', 'aB2', 'aB3'].entries()) {
      const a = attrib(this.prog, name);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(a, 1);
    }
    this.atlas = makeTexture(gl, gl.RG8UI, ATLAS, ATLAS, gl.RG_INTEGER, gl.UNSIGNED_BYTE);
    this.stateAtlas = makeTextureArray(gl, gl.RGBA8, ATLAS, ATLAS, STATE_LAYERS, gl.RGBA, gl.UNSIGNED_BYTE);
    this.cols = makeTexture(gl, gl.R16UI, 512, 512, gl.RED_INTEGER, gl.UNSIGNED_SHORT);
    this.fineAtlas = makeTexture(gl, gl.RG8UI, FINE_ATLAS, FINE_ROWS * 128, gl.RG_INTEGER, gl.UNSIGNED_BYTE);
    for (let i = FINE_ROWS * 16 - 1; i >= 0; i--) this.fineFree.push(i);
    this.page = makeTexture(gl, gl.R16UI, GW * GW, GRID.zCount, gl.RED_INTEGER, gl.UNSIGNED_SHORT);
    [this.pieces, this.shapeIdx] = makeShapeTextures(gl);
  }

  private moss: MossRings | null = null;

  /** The last frame had room for every new brick near the eye. */
  get settled(): boolean {
    return this.fresh > 0;
  }

  forget(): void {
    this.resident.clear();
    this.free.length = 0;
    for (let i = GPU_STRUCT.slots - 1; i >= 0; i--) this.free.push(i);
    this.fineFree.length = 0;
    for (let i = this.fineRows * 16 - 1; i >= 0; i--) this.fineFree.push(i);
  }

  /** The doors on the move, and the change of them already looked at. */
  private doors: DoorSwings | null = null;
  private doorRev = 0;

  /** Copies a brick's cells into its atlas tile if they differ from what is there. Returns false when nothing changed. */
  private upload(b: VolumeBrick, r: Resident): boolean {
    const gl = this.gl;
    const slot = r.slot;
    const t = this.tileData;
    t.fill(0);
    const doors = this.doors?.bricks.has(brickKey(b.bx, b.by, b.bz)) ? this.doors : null;
    b.cells.each((i, s, m) => {
      const x = i & 15;
      const y = (i >> 4) & 15;
      const z = i >> 8;
      const o = (((z >> 2) * 16 + y) * 64 + (z & 3) * 16 + x) * 2;
      t[o] = doors ? doors.byteAt(b.bx * 16 + x, b.by * 16 + y, b.bz * 16 + z, s) : s;
      t[o + 1] = m;
    });
    const m = b.matter;
    const ts = this.stateData;
    r.any = false;
    if (m) {
      for (let i = 0; i < 4096; i++) {
        if (packStates(m, i, ts, ((i >> 8 >> 2) * 16 + ((i >> 4) & 15)) * 64 + ((i >> 8) & 3) * 16 + (i & 15), 4096)) r.any = true;
      }
    }
    this.uploadFine(b, r);
    const stateSame = m ? r.copyState !== null && ts.every((v, i) => v === (r.copyState?.[i] ?? 0)) : r.copyState === null;
    if (r.version >= 0 && stateSame && t.every((v, i) => v === r.copy[i])) return false;
    r.copy.set(t);
    r.blocks = blocksOf(t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (slot % 32) * 64, Math.floor(slot / 32) * 64, 64, 64, gl.RG_INTEGER, gl.UNSIGNED_BYTE, t);
    gl.bindTexture(gl.TEXTURE_2D, this.cols);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (slot % 32) * 16, Math.floor(slot / 32) * 16, 16, 16, gl.RED_INTEGER, gl.UNSIGNED_SHORT, columns(t));
    if (m || r.copyState) {
      if (m) r.copyState = (r.copyState ?? new Uint8Array(ts.length)).fill(0);
      if (m && r.copyState) r.copyState.set(ts);
      else r.copyState = null;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.stateAtlas);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, (slot % 32) * 64, Math.floor(slot / 32) * 64, 0, 64, 64, STATE_LAYERS, gl.RGBA, gl.UNSIGNED_BYTE, m ? ts : new Uint8Array(ts.length));
    }
    return true;
  }

  /** Copies a brick's fine cells into a fine slot of its own (taken on its first split cell, given back when it has none). */
  private uploadFine(b: VolumeBrick, r: Resident): void {
    if (!b.fine) {
      if (r.fslot >= 0) this.fineFree.push(r.fslot);
      r.fslot = -1;
      return;
    }
    if (r.fslot < 0) r.fslot = this.fineFree.pop() ?? this.growFine();
    if (r.fslot < 0) return;
    const t = this.fineData;
    t.fill(0);
    // Only split cells hold fine cells: the rest of the slot stays empty.
    b.fine.each((i, shape, mat) => {
      const x = i & 31;
      const y = (i >> 5) & 31;
      const z = i >> 10;
      const o = (((z >> 3) * 32 + y) * 256 + (z & 7) * 32 + x) * 2;
      t[o] = shape;
      t[o + 1] = mat;
    });
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.fineAtlas);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (r.fslot % 16) * 256, Math.floor(r.fslot / 16) * 128, 256, 128, gl.RG_INTEGER, gl.UNSIGNED_BYTE, t);
  }

  /** Twice the fine slots (what the atlas held is copied across on the GPU); a free slot, or -1 when it is full size. */
  private growFine(): number {
    if (this.fineRows * 16 >= FINE_SLOTS) return -1;
    const gl = this.gl;
    const rows = Math.min(FINE_SLOTS / 16, this.fineRows * 2);
    const old = this.fineAtlas;
    const grown = makeTexture(gl, gl.RG8UI, FINE_ATLAS, rows * 128, gl.RG_INTEGER, gl.UNSIGNED_BYTE);
    const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, old, 0);
    gl.bindTexture(gl.TEXTURE_2D, grown);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, FINE_ATLAS, this.fineRows * 128);
    // A driver that will not copy integer texels: every brick with split cells is copied in again instead.
    if (gl.getError() !== gl.NO_ERROR) {
      console.warn('fine atlas: copy refused, copying bricks in again');
      for (const r of this.resident.values()) if (r.fslot >= 0) r.version = -1;
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(old);
    this.fineAtlas = grown;
    for (let i = rows * 16 - 1; i >= this.fineRows * 16; i--) this.fineFree.push(i);
    this.fineRows = rows;
    return this.fineFree.pop() ?? -1;
  }

  /**
   * Draws the bricks around the eye, then each moving frame (an airship) from its own point of view: the eye and view are
   * turned into the frame's cells and the projection carries them back, so its bricks march exactly like a building's.
   * `land` draws the land: once, after the nearest bricks, so it is not painted where they stand and hides what lies behind it.
   */
  draw(vp: Float32Array, cam: CamBasis, w: number, h: number, time: number, eye: { x: number; y: number; z: number }, env: Env, vol: ReadonlyVolume, near: number, far: number, views: readonly VolumeFrame[], moss: MossRings, doors: DoorSwings, land: () => void): void {
    this.moss = moss;
    this.bricks = 0;
    if (vol.bricks.size === 0) {
      this.fresh = 1;
      land();
      return;
    }
    const seen = new Set<number>();
    this.budget = GPU_STRUCT.uploadsPerFrame;
    this.fresh = GPU_STRUCT.freshPerFrame;
    this.doors = doors;
    if (doors.rev !== this.doorRev) {
      this.doorRev = doors.rev;
      // Straight away, whatever else waits its turn: a leaf must not lag behind the hand.
      for (const key of doors.bricks) {
        const r = this.resident.get(key);
        const b = vol.bricks.get(key);
        if (r && b && r.version >= 0) this.upload(b, r);
      }
      doors.settle();
    }
    let landed = false;
    let asked = 0;
    const once = (): boolean => asked++ >= GPU_STRUCT.landAfter && !landed && ((landed = true), land(), true);
    this.drawView(vp, viewProj(ZERO, cam, near, far), cam, w, h, time, eye, env, vol, seen, UPRIGHT, undefined, once);
    if (!landed) land();
    for (const f of views) {
      // A ship out of reach draws nothing (its far picture stands in); one in reach draws only its own slot's bricks.
      if (Math.hypot(f.wx - eye.x, f.wy - eye.y) > GPU_STRUCT.range + Math.hypot(f.x1 - f.x0, f.y1 - f.y0)) continue;
      const v = frameView(vp, cam, eye, f);
      this.drawView(v.vp, viewProj(ZERO, v.cam, near, far), v.cam, w, h, time, v.eye, env, vol, seen, v.lie, f);
    }
    for (const [key, r] of this.resident) {
      if (!seen.has(key)) {
        this.free.push(r.slot);
        if (r.fslot >= 0) this.fineFree.push(r.fslot);
        this.resident.delete(key);
      }
    }
  }

  /** `vp0` = the view with the eye at 0 (depth from the eye-relative hit, exact however far out the cells are). */
  private drawView(vp: Float32Array, vp0: Float32Array, cam: CamBasis, w: number, h: number, time: number, eye: { x: number; y: number; z: number }, env: Env, vol: ReadonlyVolume, seen: Set<number>, lie: Lie, clip?: VolumeFrame, land?: () => boolean): void {
    const gl = this.gl;
    const gx0 = (Math.floor(eye.x) >> 4) - GRID.win;
    const gy0 = (Math.floor(eye.y) >> 4) - GRID.win;
    this.pageData.fill(0);
    this.count = 0;
    // After a swap (another realm) hundreds of bricks are new at once: the nearest are copied first, so nothing near pops in late.
    const reach = freshReach(vol.bricks, (key) => (this.resident.get(key)?.version ?? -1) >= 0, eye, gx0, gy0, GPU_STRUCT.range, this.fresh);
    for (const [key, b] of vol.bricks) {
      const d2 = brickNear(b, eye, gx0, gy0, GPU_STRUCT.range);
      if (d2 < 0) continue;
      const gx = b.bx - gx0, gy = b.by - gy0, gz = b.bz + GRID.zLow;
      const bx0 = b.bx * 16 + (b.box[0] ?? 0), by0 = b.by * 16 + (b.box[1] ?? 0), bz0 = b.bz * 16 + (b.box[2] ?? 0);
      const bx1 = b.bx * 16 + (b.box[3] ?? 16), by1 = b.by * 16 + (b.box[4] ?? 16), bz1 = b.bz * 16 + (b.box[5] ?? 16);
      if (clip && (bx1 <= clip.x0 || bx0 >= clip.x1 || by1 <= clip.y0 || by0 >= clip.y1 || bz1 <= clip.z0 || bz0 >= clip.z1)) continue;
      seen.add(key);
      let r = this.resident.get(key);
      if (!r) {
        const slot = this.free.pop();
        if (slot === undefined) continue;
        r = { slot, version: -1, copy: new Uint8Array(4096 * 2), copyState: null, any: false, blocks: new Float32Array(4), fslot: -1 };
        this.resident.set(key, r);
      }
      // New bricks come first (their own budget); changed ones are re-checked a few a frame, so a busy world never starves new walls.
      if (r.version < 0 ? this.fresh > 0 && d2 <= reach : r.version !== b.rev && this.budget > 0) {
        if (r.version < 0) this.fresh--;
        else this.budget--;
        this.upload(b, r);
        r.version = b.rev;
      }
      if (r.version < 0) continue;
      this.pageData[(gz * GW + gy) * GW + gx] = r.slot + 1;
      const hx = (bx1 - bx0) / 2, hy = (by1 - by0) / 2, hz = (bz1 - bz0) / 2;
      if (!inView(cam, bx0 + hx - eye.x, by0 + hy - eye.y, bz0 + hz - eye.z, Math.hypot(hx, hy, hz))) continue;
      if ((this.count + 1) * STRIDE > this.instData.length) {
        const bigger = new Float32Array(this.instData.length * 2);
        bigger.set(this.instData);
        this.instData = bigger;
        const far = new Float32Array(this.dist.length * 2);
        far.set(this.dist);
        this.dist = far;
      }
      this.dist[this.count] = d2;
      this.instData.set([bx0, by0, bz0, r.slot, bx1, by1, bz1, r.fslot + 1, b.bx * 16, b.by * 16, b.bz * 16, r.any ? 1 : 0, ...r.blocks], this.count * STRIDE);
      this.count++;
    }
    this.bricks += this.count;
    if (this.count === 0) return;
    const p = this.prog;
    gl.bindTexture(gl.TEXTURE_2D, this.page);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (copyIfChanged(this.pageData, this.pageSent)) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GW * GW, GRID.zCount, gl.RED_INTEGER, gl.UNSIGNED_SHORT, this.pageData);
    const ready = (): void => {
      gl.useProgram(p);
      gl.bindVertexArray(this.vao);
      const bind = (unit: number, tex: WebGLTexture, name: string): void => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(loc(gl, p, name), unit);
      };
      bind(0, this.atlas, 'uAtlas'); bind(1, this.page, 'uPage'); bind(2, this.pieces, 'uPieces'); bind(3, this.shapeIdx, 'uShapeIdx'); bind(4, this.surf, 'uSurf'); bind(5, this.fineAtlas, 'uFine'); bind(12, this.cols, 'uCols');
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.stateAtlas);
      bindStateLooks(gl, p, 6);
      this.year.bind(p);
      this.sheets.bind(p, 8, [env.lx, env.ly, env.lz]);
      gl.uniform1f(loc(gl, p, 'uRainWet'), env.rain * (1 - env.snow) > 0 ? 0.5 : 0);
      gl.uniform1f(loc(gl, p, 'uTime'), time);
      this.moss?.bind(gl, p, time);
      gl.uniformMatrix3fv(loc(gl, p, 'uTurn'), false, lie);
      gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
      gl.uniform3f(loc(gl, p, 'uFwd'), cam.fwd[0], cam.fwd[1], cam.fwd[2]);
      gl.uniform3f(loc(gl, p, 'uRight'), cam.right[0], cam.right[1], cam.right[2]);
      gl.uniform3f(loc(gl, p, 'uUp'), cam.up[0], cam.up[1], cam.up[2]);
      gl.uniform3f(loc(gl, p, 'uRes'), w, h, cam.tanY);
      gl.uniform3f(loc(gl, p, 'uEye'), eye.x, eye.y, eye.z);
      const ex = Math.floor(eye.x), ey = Math.floor(eye.y), ez = Math.floor(eye.z);
      gl.uniform3i(loc(gl, p, 'uEyeCell'), ex, ey, ez);
      gl.uniform3f(loc(gl, p, 'uEyeFrac'), eye.x - ex, eye.y - ey, eye.z - ez);
      gl.uniformMatrix4fv(loc(gl, p, 'uVP0'), false, vp0);
      gl.uniform3f(loc(gl, p, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
      gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
      gl.uniform2f(loc(gl, p, 'uFade'), GPU_STRUCT.range - GPU_STRUCT.fade, GPU_STRUCT.range);
      gl.uniform2i(loc(gl, p, 'uGrid0'), gx0, gy0);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.uniform1i(loc(gl, p, 'uOcc'), 7);
    };
    ready();
    const scene = this.scene;
    const occLoc = loc(gl, p, 'uOccOn');
    const depth = (): WebGLTexture | null => {
      gl.disable(gl.CULL_FACE);
      if (land?.()) ready();
      gl.enable(gl.CULL_FACE);
      return scene ? this.depth.copy(scene, w, h) : null;
    };
    nearFirst(this.instData, this.dist, this.count, STRIDE, scene ? GPU_STRUCT.occlude : [], scene ? GPU_STRUCT.occludeMin : Infinity, depth, (data, n, occ) => {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, occ);
      gl.uniform1f(occLoc, occ ? 1 : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.drawElementsInstanced(gl.TRIANGLES, INDICES.length, gl.UNSIGNED_BYTE, 0, n);
    });
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.disable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE0);
  }
}

