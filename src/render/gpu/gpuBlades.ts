// Standing grass near the eye: finds the tiles that carry it, drops those out of sight, and draws their blades as single-pixel lines, fewer and simpler further off
import type { ReadonlyTiles } from '../../types';
import { CHUNK_SIZE } from '../../types';
import { BLADE_IDS, BLADE_KINDS, BLADES as B } from '../../content/tallGrass';
import { TILES } from '../../content/tiles';
import { turnRow } from '../../content/yearClock';
import type { Env } from '../lighting';
import type { NearBody } from '../vfx/wakes';
import { BLADES_FS, BLADES_VS } from './gpuBladesShader';
import type { GpuSurfaceFog } from './gpuSurfaceFog';
import type { GpuTracks } from './gpuTracks';
import type { GpuYear } from './gpuYear';
import { attrib, compile, loc } from './glUtil';
import type { CamBasis } from './glUtil';

/** Floats a tile: its place, growth and kind; corner heights; corner thickness. */
const STRIDE = 12;
const R = Math.ceil(B.range);
const SIDE = 2 * R + 2;
const MOST = SIDE * SIDE;
/** The points a blade's lines join, by how many bends it has. */
const BENDS: Record<1 | 2 | 3, readonly number[]> = { 1: [0, 3], 2: [0, 2, 2, 3], 3: [0, 1, 1, 2, 2, 3] };
const KIND = new Int8Array(256).fill(-1);
for (const t of Object.values(TILES)) if (t.blades !== undefined) KIND[t.code] = BLADE_IDS.indexOf(t.blades);
const bandOf = (d: number): number => { const i = B.bands.findIndex((b) => d < b.to); return i < 0 ? B.bands.length - 1 : i; };
/** Blades worth drawing from this distance out: the shader sinks the rest away (`far` there). */
export const bladesAt = (d: number): number => Math.max(0, Math.min(B.count, Math.ceil((B.count * (B.range - d)) / (B.range - B.full))));

interface Up { kind: number; h: number }

/** The tiles round the eye with grass standing on them, kept until the eye or the land moves. */
export class BladeTiles {
  readonly data = new Float32Array(MOST * STRIDE);
  count = 0;
  private sig = '';
  private seen = new Map<number, Up>();
  private rising = false;
  private last = 0;
  private readonly near = new Int8Array((SIDE + 2) * (SIDE + 2));

  /** Looks round again when something changed; `time` (s) lets cut grass come up by eye instead of jumping. */
  update(eye: { x: number; y: number }, tiles: ReadonlyTiles, time: number): void {
    const ox = Math.floor(eye.x) - R;
    const oy = Math.floor(eye.y) - R;
    let sig = `${ox},${oy}`;
    for (let cy = Math.floor((oy - 1) / CHUNK_SIZE); cy <= Math.floor((oy + SIDE) / CHUNK_SIZE); cy++) {
      for (let cx = Math.floor((ox - 1) / CHUNK_SIZE); cx <= Math.floor((ox + SIDE) / CHUNK_SIZE); cx++) sig += `,${tiles.peekChunk(cx, cy)?.version ?? -1}`;
    }
    const dt = Math.max(0, Math.min(0.1, time - this.last));
    this.last = time;
    if (sig === this.sig && !this.rising) return;
    this.sig = sig;
    this.rising = false;
    this.count = 0;
    const w = SIDE + 2;
    let any = false;
    for (let j = 0; j < w; j++) {
      for (let i = 0; i < w; i++) {
        const x = ox - 1 + i;
        const y = oy - 1 + j;
        const k = tiles.loaded(x, y) ? (KIND[tiles.kind(x, y)] ?? -1) : -1;
        this.near[j * w + i] = k;
        if (k >= 0) any = true;
      }
    }
    const was = this.seen;
    this.seen = new Map();
    if (!any) return;
    const has = (i: number, j: number): number => ((this.near[j * w + i] ?? -1) >= 0 ? 0.25 : 0);
    const deep = (i: number, j: number): number => has(i - 1, j - 1) + has(i, j - 1) + has(i - 1, j) + has(i, j);
    for (let j = 1; j <= SIDE; j++) {
      for (let i = 1; i <= SIDE; i++) {
        const kind = this.near[j * w + i] ?? -1;
        if (kind < 0) continue;
        const x = ox - 1 + i;
        const y = oy - 1 + j;
        const key = (x & 0xffff) * 0x10000 + (y & 0xffff);
        const old = was.get(key);
        const tall = (k: number): number => BLADE_KINDS[BLADE_IDS[k] ?? '']?.tall[1] ?? 1;
        // Grown into something taller it comes up from what it was; cut, it is short at once.
        const h = !old ? 1 : old.kind === kind ? Math.min(1, old.h + dt / B.rise) : Math.min(1, (old.h * tall(old.kind)) / tall(kind));
        if (h < 1) this.rising = true;
        this.seen.set(key, { kind, h });
        this.data.set([x, y, h, kind, tiles.ground(x, y), tiles.ground(x + 1, y), tiles.ground(x, y + 1), tiles.ground(x + 1, y + 1), deep(i, j), deep(i + 1, j), deep(i, j + 1), deep(i + 1, j + 1)], this.count * STRIDE);
        this.count++;
      }
    }
  }
}

export class GpuBlades {
  private readonly pg: WebGLProgram;
  private readonly vaos: WebGLVertexArrayObject[] = [];
  private readonly buf: WebGLBuffer;
  private readonly tiles = new BladeTiles();
  private readonly bands = B.bands.map(() => ({ data: new Float32Array(MOST * STRIDE), n: 0 }));
  private readonly from: number[] = [];
  private readonly kinds = new Float32Array(BLADE_IDS.length * 12);
  private readonly bodies = new Float32Array(B.body.most * 4);
  private readonly names: number[];
  /** Blades and tiles sent last frame, for the bench. */
  readonly sent = { tiles: 0, blades: 0 };

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.pg = compile(gl, BLADES_VS(BLADE_IDS.length), BLADES_FS);
    this.names = [];
    this.buf = gl.createBuffer() as WebGLBuffer;
    const lines = gl.createBuffer() as WebGLBuffer;
    const idx: number[] = [];
    for (const b of B.bands) {
      this.from.push(idx.length);
      for (let i = 0; i < B.count; i++) for (const p of BENDS[b.bends]) idx.push(i * 4 + p);
    }
    B.bands.forEach((_, i) => {
      const vao = gl.createVertexArray() as WebGLVertexArrayObject;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lines);
      if (i === 0) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      this.vaos.push(vao);
    });
    gl.bindVertexArray(null);
    BLADE_IDS.forEach((id, i) => {
      const k = BLADE_KINDS[id];
      if (!k) return;
      const c = (v: readonly number[]): number[] => v.map((n) => n / 255);
      this.kinds.set([k.tall[0], k.tall[1], k.gives, k.drier, ...c(k.colour), turnRow(k.turn), ...c(k.dry), 0], i * 12);
    });
  }

  /** Drawn while the surface targets are bound: the light pass lights every blade pixel like any other. Nothing standing in sight: no call at all. */
  draw(vp: Float32Array, cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, tiles: ReadonlyTiles, near: readonly NearBody[], time: number, year: GpuYear, tracks: GpuTracks | null, air: GpuSurfaceFog): void {
    this.tiles.update(eye, tiles, time);
    this.sent.tiles = this.sent.blades = 0;
    if (this.tiles.count === 0) return;
    this.sort(cam, eye);
    if (this.sent.tiles === 0) return;
    const gl = this.gl;
    const pg = this.pg;
    gl.useProgram(pg);
    gl.uniformMatrix4fv(loc(gl, pg, 'uVP'), false, vp);
    gl.uniform3f(loc(gl, pg, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform1f(loc(gl, pg, 'uTime'), time % 1000);
    gl.uniform3f(loc(gl, pg, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(loc(gl, pg, 'uFogDist'), env.fogDist);
    gl.uniform4fv(loc(gl, pg, 'uKind'), this.kinds);
    let n = 0;
    for (const b of near) {
      if (n >= B.body.most) break;
      if (Math.hypot(b.x - eye.x, b.y - eye.y) > B.range) continue;
      this.bodies.set([b.x, b.y, b.z, b.radius], n++ * 4);
    }
    gl.uniform4fv(loc(gl, pg, 'uBody'), this.bodies);
    gl.uniform1i(loc(gl, pg, 'uBodies'), n);
    year.bind(pg);
    tracks?.bind(pg, 0);
    air.bindAir(pg, 1);
    if (this.names.length === 0) for (const a of ['aCell', 'aGround', 'aThick']) this.names.push(attrib(pg, a));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.sent.tiles * STRIDE * 4, gl.DYNAMIC_DRAW);
    let at = 0;
    this.bands.forEach((b, i) => {
      if (b.n === 0) return;
      gl.bufferSubData(gl.ARRAY_BUFFER, at, b.data.subarray(0, b.n * STRIDE));
      gl.bindVertexArray(this.vaos[i] ?? null);
      this.names.forEach((a, j) => {
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 4, gl.FLOAT, false, STRIDE * 4, at + j * 16);
        gl.vertexAttribDivisor(a, 1);
      });
      const count = this.countIn(i);
      gl.drawElementsInstanced(gl.LINES, count * BENDS[B.bands[i]?.bends ?? 1].length, gl.UNSIGNED_SHORT, (this.from[i] ?? 0) * 2, b.n);
      this.sent.blades += count * b.n;
      at += b.n * STRIDE * 4;
    });
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  private countIn(band: number): number {
    return bladesAt(band === 0 ? 0 : (B.bands[band - 1]?.to ?? 0));
  }

  /** The tiles in view, by distance band. */
  private sort(cam: CamBasis, eye: { x: number; y: number; z: number }): void {
    for (const b of this.bands) b.n = 0;
    const { data, count } = this.tiles;
    const tx = cam.tanY * cam.aspect;
    // A tile with its blades leaning out of it fits in a ball this big.
    const ball = 1.15;
    const sx = ball * Math.hypot(1, tx);
    const sy = ball * Math.hypot(1, cam.tanY);
    for (let i = 0; i < count; i++) {
      const o = i * STRIDE;
      const dx = (data[o] ?? 0) + 0.5 - eye.x;
      const dy = (data[o + 1] ?? 0) + 0.5 - eye.y;
      const dz = ((data[o + 4] ?? 0) + (data[o + 7] ?? 0)) / 2 + 0.3 - eye.z;
      const d = Math.hypot(dx, dy, dz) - 0.9;
      if (d > B.range) continue;
      const fz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
      if (fz < -ball) continue;
      const fx = Math.abs(dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2]);
      const fy = Math.abs(dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2]);
      if (fx > Math.max(0, fz) * tx + sx || fy > Math.max(0, fz) * cam.tanY + sy) continue;
      const b = this.bands[bandOf(d)];
      if (!b) continue;
      b.data.set(data.subarray(o, o + STRIDE), b.n++ * STRIDE);
      this.sent.tiles++;
    }
  }
}
