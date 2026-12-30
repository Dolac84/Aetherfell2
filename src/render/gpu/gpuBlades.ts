// Standing grass: every blade a ribbon one ground pixel wide on a ground pixel of its own, thick at the feet and thinning out into the distance; the card is sent tiles, and only when they change
import type { ReadonlyTiles } from '../../types';
import { BLADE_IDS, BLADE_KINDS, BLADES as B, bladeShade } from '../../content/tallGrass';
import { SURFACES } from '../../content/surfaces';
import { TILES } from '../../content/tiles';
import { SURFACE_FOG } from '../../content/surfaceFog';
import { turnRow } from '../../content/yearClock';
import type { Env } from '../lighting';
import { surfaceTexture } from '../materials';
import { unpackRGB } from '../raycaster/lodLooks';
import type { NearBody } from '../vfx/wakes';
import { BladePlots, STRIDE } from './gpuBladePlots';
import { BLADES_FS, BLADES_VS } from './gpuBladesShader';
import type { GpuSurfaceFog } from './gpuSurfaceFog';
import type { WindSway } from './gpuSway';
import { type GpuTerrain, rainWet } from './gpuTerrain';
import { viewSides } from './gpuTerrainTiles';
import type { GpuYear } from './gpuYear';
import { attrib, compile, loc } from './glUtil';
import type { CamBasis } from './glUtil';

/** The heights (of four, foot to tip) a blade's ribbon is joined at, by how many bends it has. */
const JOINTS: Record<1 | 2 | 3, readonly number[]> = { 1: [0, 3], 2: [0, 2, 3], 3: [0, 1, 2, 3] };
/** Bytes a corner: its blade's texel (x, y), its tuft's own number, spare; four numbers of the blade's own. */
const CORNER = 8;
/** Past this (m) no blade is in the air's own field (a square, to its corners), so far plots leave out the near work. */
const NEAR = SURFACE_FOG.span * 0.5 * Math.SQRT2;

/**
 * The blades of a tile, thinnest first: any first few of them are spread over all the tufts, so dropping the last ones thins a
 * patch evenly. No two share a texel. Tiles shift and turn this one layout (the shader), so no two near ones look the same.
 */
export function bladeLayout(): { x: number; y: number; tuft: number }[] {
  let s = 77;
  const rnd = (): number => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  const T = B.texels;
  const free = new Set(Array.from({ length: T * T }, (_, i) => i));
  const off = (a: number, b: number): number => { const d = Math.abs(a - b) % T; return Math.min(d, T - d); };
  const tufts = Array.from({ length: B.tufts }, (_, i) => ({ x: ((i * 0.618) % 1) * T, y: ((i + 0.5) / B.tufts) * T, wide: 2.4 + rnd() * 2.4 }));
  return Array.from({ length: B.count }, (_, i) => {
    const t = tufts[i % B.tufts] as (typeof tufts)[number];
    let best = -1;
    let least = Infinity;
    for (const c of free) {
      const far = Math.hypot(off((c % T) + 0.5, t.x), off(Math.floor(c / T) + 0.5, t.y)) / t.wide + rnd() * 1.6;
      if (far < least) (least = far), (best = c);
    }
    free.delete(best);
    return { x: best % T, y: Math.floor(best / T), tuft: i % B.tufts };
  });
}

export class GpuBlades {
  private readonly pg: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly plots: BladePlots;
  private readonly from: Partial<Record<number, number>> = {};
  private readonly kinds = new Float32Array(BLADE_IDS.length * 16);
  private readonly bodies = new Float32Array(B.body.most * 4);
  private readonly sides = new Float32Array(16);
  private readonly names: number[];
  /** What was sent last frame, for the bench. */
  readonly sent = { draws: 0, tiles: 0, blades: 0 };

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.pg = compile(gl, BLADES_VS(BLADE_IDS.length), BLADES_FS);
    this.plots = new BladePlots(gl);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    const corners = new Uint8Array(B.count * 8 * CORNER);
    bladeLayout().forEach((b, i) => {
      const own = [1, 2, 3, 4].map((k) => (Math.imul(i * 4 + k, 0x9e3779b1) >>> 24));
      for (let c = 0; c < 8; c++) corners.set([b.x, b.y, (b.tuft * 97 + 31) & 255, 0, ...own], (i * 8 + c) * CORNER);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    ['aTexel', 'aOwn'].forEach((a, i) => {
      const at = attrib(this.pg, a);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 4, gl.UNSIGNED_BYTE, false, CORNER, i * 4);
    });
    this.names = ['aCell', 'aGround'].map((a) => attrib(this.pg, a));
    for (const a of this.names) {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribDivisor(a, 1);
    }
    const idx: number[] = [];
    for (const n of [1, 2, 3] as const) {
      this.from[n] = idx.length;
      const j = JOINTS[n];
      for (let i = 0; i < B.count; i++) for (let k = 0; k < n; k++) {
        const a = i * 8 + (j[k] ?? 0) * 2;
        const b = i * 8 + (j[k + 1] ?? 0) * 2;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    BLADE_IDS.forEach((id, i) => {
      const k = BLADE_KINDS[id];
      if (!k) return;
      const tile = Object.values(TILES).find((t) => t.blades === id);
      const floor = tile?.floor ?? 'grass';
      const c = (v: readonly number[]): number[] => v.map((n) => n / 255);
      this.kinds.set([k.tall[0], k.tall[1], k.gives, k.drier, ...c(k.colour), turnRow(k.turn), ...c(k.dry), (tile ? bladeShade(tile.code) : 0) * (k.blunt ? -1 : 1), ...c(unpackRGB(surfaceTexture(floor).avg)), turnRow(SURFACES[floor]?.turn)], i * 16);
    });
  }

  /** Drawn while the surface targets are bound: the light pass lights every blade pixel like any other. Nothing standing in sight: no call at all. */
  draw(vp: Float32Array, cam: CamBasis, h: number, eye: { x: number; y: number; z: number }, env: Env, tiles: ReadonlyTiles, near: readonly NearBody[], time: number, sway: WindSway, year: GpuYear, terrain: GpuTerrain, air: GpuSurfaceFog): void {
    this.plots.update(eye, tiles, time);
    viewSides(vp, this.sides);
    const seen = this.plots.view(eye, this.sides);
    this.sent.draws = seen.length;
    this.sent.tiles = this.sent.blades = 0;
    if (seen.length === 0) return;
    const gl = this.gl;
    const pg = this.pg;
    gl.useProgram(pg);
    gl.uniformMatrix4fv(loc(gl, pg, 'uVP'), false, vp);
    gl.uniform3f(loc(gl, pg, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform1f(loc(gl, pg, 'uTime'), time);
    gl.uniform1f(loc(gl, pg, 'uPixel'), (2 * cam.tanY) / h);
    gl.uniform3f(loc(gl, pg, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(loc(gl, pg, 'uFogDist'), env.fogDist);
    gl.uniform4fv(loc(gl, pg, 'uKind'), this.kinds);
    gl.uniform4fv(loc(gl, pg, 'uWave'), sway.wave);
    let n = 0;
    for (const b of near) {
      if (n >= B.body.most) break;
      if (Math.hypot(b.x - eye.x, b.y - eye.y) > B.body.within) continue;
      this.bodies.set([b.x, b.y, b.z, b.radius], n++ * 4);
    }
    gl.uniform4fv(loc(gl, pg, 'uBody'), this.bodies);
    year.bind(pg);
    terrain.tracks?.bind(pg, 0);
    air.bindAir(pg, 1);
    terrain.bindUnder(pg, 2);
    gl.uniform1f(loc(gl, pg, 'uRainWet'), rainWet(env));
    gl.bindVertexArray(this.vao);
    let bodies = -2;
    for (const p of seen) {
      // Bodies, tracks and the air's own field only reach the plots round the eye.
      const on = p.d < NEAR ? n : -1;
      if (on !== bodies) gl.uniform1i(loc(gl, pg, 'uBodies'), (bodies = on));
      gl.bindBuffer(gl.ARRAY_BUFFER, p.buf);
      this.names.forEach((a, j) => gl.vertexAttribPointer(a, 4, gl.FLOAT, false, STRIDE * 4, p.first * STRIDE * 4 + j * 16));
      const bends = B.bends.find((b) => p.d < b.to)?.bends ?? 1;
      gl.drawElementsInstanced(gl.TRIANGLES, p.blades * bends * 6, gl.UNSIGNED_SHORT, (this.from[bends] ?? 0) * 2, p.count);
      this.sent.tiles += p.count;
      this.sent.blades += p.blades * p.count;
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}
