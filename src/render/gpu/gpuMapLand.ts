// The halls under the ground for the map: laid out from the far land's own blocks, with what is solid told apart from floor (the terrain's near levels leave walls to be drawn as tiles)
import { BLOCK, LEVEL_CELL, type TerrainLod } from '../raycaster/terrainLod';
import { makeTexture } from './glUtil';

/** Cells it moves by, so walking does not lay it out anew each step. */
const SNAP = 16;

export class GpuMapLand {
  readonly tex: WebGLTexture;
  readonly col: WebGLTexture;
  ox = NaN;
  oy = NaN;
  private readonly level: number;
  private readonly n: number;
  private readonly h: Float32Array;
  private readonly c: Uint8Array;
  private readonly rgba: Uint32Array;
  private built = -1;
  private painted = -1;
  private whole = false;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly lod: TerrainLod, readonly cs: number, reach: number) {
    this.level = (LEVEL_CELL as readonly number[]).indexOf(cs);
    this.n = 2 * (Math.ceil(reach / cs) + SNAP);
    this.h = new Float32Array(this.n * this.n * 4);
    this.c = new Uint8Array(this.n * this.n * 4);
    this.rgba = new Uint32Array(this.c.buffer);
    this.tex = makeTexture(gl, gl.RGBA32F, this.n, this.n, gl.RGBA, gl.FLOAT);
    this.col = makeTexture(gl, gl.RGBA8, this.n, this.n, gl.RGBA, gl.UNSIGNED_BYTE);
  }

  /** The halls round a world spot. */
  at(x: number, y: number): this {
    const { cs, n, lod } = this;
    const ox = (Math.round(x / cs / SNAP) * SNAP - n / 2) * cs;
    const oy = (Math.round(y / cs / SNAP) * SNAP - n / 2) * cs;
    const news = lod.painted !== this.painted || (!this.whole && lod.built !== this.built);
    if (ox !== this.ox || oy !== this.oy || news) this.fill(ox, oy);
    return this;
  }

  private fill(ox: number, oy: number): void {
    const { gl, cs, n, lod, h, rgba, level } = this;
    this.whole = lod.ready(level, ox, oy, ox + n * cs, oy + n * cs);
    [this.ox, this.oy, this.built, this.painted] = [ox, oy, lod.built, lod.painted];
    const span = cs * BLOCK;
    for (let by = Math.floor(oy / span); by * span < oy + n * cs; by++) {
      for (let bx = Math.floor(ox / span); bx * span < ox + n * cs; bx++) {
        const b = lod.get(level, bx * span, by * span);
        const [i0, i1] = [Math.max(0, (bx * span - ox) / cs), Math.min(n, ((bx + 1) * span - ox) / cs)];
        const [j0, j1] = [Math.max(0, (by * span - oy) / cs), Math.min(n, ((by + 1) * span - oy) / cs)];
        for (let j = j0; j < j1; j++) {
          const iy = Math.floor((oy + j * cs - b.oy) / b.cs);
          for (let i = i0; i < i1; i++) {
            const ix = Math.floor((ox + i * cs - b.ox) / b.cs);
            const q = iy * BLOCK + ix;
            const k = j * n + i;
            h[k * 4] = b.h[iy * (BLOCK + 1) + ix] ?? 0;
            h[k * 4 + 2] = (b.lift[q] ?? 0) * 0.1;
            h[k * 4 + 3] = 0.5;
            rgba[k] = ((b.col[q] ?? 0) & 0xffffff) | (b.water[q] ? 0xff000000 : 0);
          }
        }
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.FLOAT, h);
    gl.bindTexture(gl.TEXTURE_2D, this.col);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, this.c);
  }
}
