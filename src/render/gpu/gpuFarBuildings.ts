// Far buildings: every town building past the real 3D cells drawn as its true outline (walls, gable/hip/flat roof) in its own materials.
/**
 * Beyond `GPU_STRUCT.range` the 3D cells are gone, so each planned building is drawn from its far shape (sim/buildRolls.ts
 * `farForm`, baked per place in farPlaces.ts): one instanced box with a roof, scaled to the building's footprint, wall top
 * and peak, painted from the same surface atlas as the near walls and roofs, lit by the one light pass. It dithers in over
 * the band where the cells dither out, so the hand-over is seamless. A building not raised in the 3D layer yet (a town still
 * going up) is drawn whole however near, so a place stands from the moment it is seen. All shape data: no code per recipe.
 */
import type { ReadonlyVolume, WorldSampler } from '../../types';
import type { JobPool } from '../../jobs/jobPool';
import type { FarPrints } from '../../jobs/jobKinds';
import { laneOf } from '../../jobs/lanes';
import { CONTENT } from '../../content';
import type { Env } from '../lighting';
import { compile, loc } from './glUtil';
import { LEVEL_CELL, type TerrainLod } from '../raycaster/terrainLod';
import { GPU_STRUCT } from './gpuStructures';
import { SURFACE_OUT, SURFACE_SHADER } from './gpuSurfaces';

/**
 * `max`: buildings listed at most; `every`: frames between looks at which are near (or when the eye moves `move` m);
 * `warm`: ms a frame spent printing the towns round the eye (nearest rings first, then out to the view distance), whatever
 * the far ground is busy with; `boxes`: past this (m) a building is only its glow (gpuFarLights.ts), its shape too small to see.
 */
export const GPU_FAR_BUILDINGS = { max: 200000, every: 15, move: 12, tile: 1024, boxes: 3000 } as const;
/** Floats per building (farPlaces.ts FORM): x, y, fx, fy, floor z, wall top, roof peak, roof kind, wall tile, roof tile, then its glow (gpuFarLights.ts reads it). */
export const FAR_FORM_STRIDE = 13;
const STRIDE = FAR_FORM_STRIDE;

// The unit house: walls (role 0 ground, 1 wall top) on a 1 x 1 footprint; the roof's ridge (roles 2, 3) runs along y.
// Each vertex: x, y, role, part (0 wall, 1 roof slope, 2 gable end: wall on a gable, roof on a hip).
const V: number[] = [];
const wall = (ax: number, ay: number, bx: number, by: number): void => {
  V.push(ax, ay, 0, 0, bx, by, 0, 0, bx, by, 1, 0, ax, ay, 0, 0, bx, by, 1, 0, ax, ay, 1, 0);
};
wall(0, 0, 1, 0);
wall(1, 0, 1, 1);
wall(1, 1, 0, 1);
wall(0, 1, 0, 0);
V.push(0, 0, 1, 1, 0, 1, 1, 1, 0, 0, 3, 1, 0, 0, 1, 1, 0, 0, 3, 1, 0, 0, 2, 1);
V.push(1, 0, 1, 1, 0, 0, 2, 1, 0, 0, 3, 1, 1, 0, 1, 1, 0, 0, 3, 1, 1, 1, 1, 1);
V.push(0, 0, 1, 2, 0, 0, 2, 2, 1, 0, 1, 2, 0, 1, 1, 2, 1, 1, 1, 2, 0, 0, 3, 2);
const MESH = new Float32Array(V);

const VS = `#version 300 es
uniform mat4 uVP;
in vec4 aV; in vec4 aA; in vec4 aB; in vec2 aC;
out vec3 vPos; flat out float fMat; flat out float fRoof; flat out float fKeep;
void main(){
  bool alongX = aA.z > aA.w;
  vec2 ext = alongX ? aA.wz : aA.zw;   // across the ridge, along it
  float kind = mod(aB.w, 4.0);
  fKeep = aB.w > 3.5 ? 1.0 : 0.0;
  float flat_ = kind > 1.5 ? 1.0 : 0.0;
  float top = flat_ > 0.5 ? aB.z : aB.y;
  float hip = kind > 0.5 && kind < 1.5 ? min(ext.x, ext.y) * 0.5 : 0.0;
  vec3 p;
  if (aV.z < 0.5) p = vec3(aV.xy * ext, 0.0);
  else if (aV.z < 1.5) p = vec3(aV.xy * ext, top);
  else p = vec3(ext.x * 0.5, aV.z < 2.5 ? hip : ext.y - hip, aB.z);
  if (alongX) p.xy = p.yx;
  p += vec3(aA.xy, aB.x);
  vPos = p;
  fRoof = aV.w > 1.5 ? (hip > 0.0 ? 1.0 : 0.0) : aV.w;
  fMat = fRoof > 0.5 ? aC.y : aC.x;
  gl_Position = uVP * vec4(p, 1.0);
}`;
const FS = `#version 300 es
precision highp float; precision highp int;
${SURFACE_SHADER}
${SURFACE_OUT}
uniform vec3 uEye, uFog; uniform float uFogDist; uniform vec2 uFade;
in vec3 vPos; flat in float fMat; flat in float fRoof; flat in float fKeep; layout(location = 0) out vec4 o;
void main(){
  // Shows where the real cells have dithered out (the same pattern, the other half); whole where none are raised yet.
  float away = smoothstep(uFade.x, uFade.y, length(vPos.xy - uEye.xy));
  if (fKeep < 0.5 && away <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  n = dot(n, uEye - vPos) < 0.0 ? -n : n;
  surfLodFrom(max(fwidth(vPos.xy), fwidth(vPos.zz)) * 16.0);
  vec3 col; vec2 suv;
  if (fRoof > 0.5 || abs(n.z) > 0.6) { suv = vPos.xy * 16.0; col = surf(int(fMat), false, suv, ivec3(floor(vPos - n * 0.01))); }
  else { float across = abs(n.x) > abs(n.y) ? vPos.y : vPos.x; suv = vec2(across * 16.0, -vPos.z * 16.0); col = surf(int(fMat), true, suv, ivec3(floor(vPos - n * 0.01))); }
  surfaceOut(col, n, 1.0, surfShine);
  float f = min(0.97, 1.0 - exp(-length(vPos - uEye) / uFogDist));
  o = vec4(uFog * f, 1.0);
}`;

/** Has anything of the building at `forms[i]` been raised in the 3D layer (its middle or a corner, a metre in)? */
function raisedAt(vol: ReadonlyVolume, forms: Float32Array, i: number): boolean {
  const x = forms[i] ?? 0, y = forms[i + 1] ?? 0, fx = forms[i + 2] ?? 0, fy = forms[i + 3] ?? 0, z = (forms[i + 4] ?? 0) + 1;
  if (vol.worldTop(x + fx / 2, y + fy / 2) >= z) return true;
  for (const [a, b] of [[1, 1], [fx - 1, 1], [1, fy - 1], [fx - 1, fy - 1]] as const) if (vol.worldTop(x + a, y + b) >= z) return true;
  return false;
}

export class GpuFarBuildings {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  /** The buildings drawn (`count` of them, `FAR_FORM_STRIDE` floats each): the far lights draw their glows from it. */
  readonly buf: WebGLBuffer;
  private data = new Float32Array(STRIDE * 1024);
  count = 0;
  /** The first `boxes` of them are near enough to draw as shapes. */
  private boxes = 0;
  private frame = 0;
  private at = { x: NaN, y: NaN, v: -1 };
  /** Near buildings drawn whole because they are not raised yet: looked at again until they are. */
  private standing = 0;
  /** Towns printed by background jobs, per square of `tile` metres asked for (null: asked, not back yet)... */
  private tiles = new Map<string, FarPrints | null>();
  /** ...and every printed town once, by its place's key; `version` goes up when one comes in. */
  private prints = new Map<number, Float32Array>();
  private version = 0;
  /** The ground the squares were printed from (another realm or world forgets them). */
  private src = '';
  private askedAt = { x: NaN, y: NaN };
  /** Buildings drawn in the last frame. */
  drawn = 0;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly surf: WebGLTexture, private readonly sampler: WorldSampler, private readonly lod: TerrainLod, private readonly pool: JobPool) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    const mb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, mb);
    gl.bufferData(gl.ARRAY_BUFFER, MESH, gl.STATIC_DRAW);
    const aV = gl.getAttribLocation(this.prog, 'aV');
    gl.enableVertexAttribArray(aV);
    gl.vertexAttribPointer(aV, 4, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const [name, size, off] of [['aA', 4, 0], ['aB', 4, 16], ['aC', 2, 32]] as const) {
      const a = gl.getAttribLocation(this.prog, name);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, size, gl.FLOAT, false, STRIDE * 4, off);
      gl.vertexAttribDivisor(a, 1);
    }
  }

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
      this.src = sk;
      this.askedAt = { x: NaN, y: NaN };
    }
    if (!src || Math.hypot(ex - this.askedAt.x, ey - this.askedAt.y) < GPU_FAR_BUILDINGS.move) return;
    this.askedAt = { x: ex, y: ey };
    const T = GPU_FAR_BUILDINGS.tile;
    const R = this.reach();
    let lost = false;
    for (const k of [...this.tiles.keys()]) {
      const [tx, ty] = k.split(',').map(Number) as [number, number];
      if (Math.hypot((tx + 0.5) * T - ex, (ty + 0.5) * T - ey) <= R + 2 * T) continue;
      this.pool.drop(`far:${sk}:${k}`);
      lost ||= this.tiles.get(k) !== null;
      this.tiles.delete(k);
    }
    if (lost) {
      this.prints.clear();
      for (const t of this.tiles.values()) if (t) t.keys.forEach((pk, i) => this.prints.set(pk, t.forms[i] as Float32Array));
      this.version++;
    }
    for (let ty = Math.floor((ey - R) / T); ty <= Math.floor((ey + R) / T); ty++) {
      for (let tx = Math.floor((ex - R) / T); tx <= Math.floor((ex + R) / T); tx++) {
        const cx = (tx + 0.5) * T;
        const cy = (ty + 0.5) * T;
        const d = Math.hypot(cx - ex, cy - ey);
        const k = `${tx},${ty}`;
        if (d > R + T || this.tiles.get(k)) continue;
        this.tiles.set(k, null);
        this.pool.ask('farPrints', `far:${sk}:${k}`, { src, box: { x0: tx * T, y0: ty * T, x1: (tx + 1) * T, y1: (ty + 1) * T } }, d, laneOf(cx, cy), (r) => {
          if (this.src !== sk || !this.tiles.has(k)) return;
          this.tiles.set(k, r);
          r.keys.forEach((pk, i) => this.prints.set(pk, r.forms[i] as Float32Array));
          if (r.keys.length) this.version++;
        });
      }
    }
  }

  /** How far towns are printed and shown: `places.reach` at the usual view distance, wider or nearer with the setting. */
  private reach(): number {
    return (CONTENT.world.places.reach * (LEVEL_CELL[this.lod.reach] ?? 256)) / 256;
  }

  /** Lists the far shapes between the near cells' fade and the far sight: those near enough to draw as shapes first. */
  private gather(ex: number, ey: number, vol: ReadonlyVolume): void {
    const R = this.reach();
    const B2 = GPU_FAR_BUILDINGS.boxes ** 2;
    const r0 = GPU_STRUCT.range - GPU_STRUCT.fade - 8;
    const r1 = GPU_STRUCT.range;
    let standing = 0;
    this.at = { x: ex, y: ey, v: this.version };
    let n = 0;
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 1) this.boxes = n;
      for (const forms of this.prints.values()) {
        for (let i = 0; i + STRIDE <= forms.length && n < GPU_FAR_BUILDINGS.max; i += STRIDE) {
          const dx = (forms[i] ?? 0) + (forms[i + 2] ?? 0) / 2 - ex;
          const dy = (forms[i + 1] ?? 0) + (forms[i + 3] ?? 0) / 2 - ey;
          const d2 = dx * dx + dy * dy;
          if (d2 > R * R || (d2 > B2) === (pass === 0)) continue;
          // Within the real cells' range: drawn whole while the building is not raised yet, else left to its cells.
          let keep = 0;
          if (d2 < r1 * r1) {
            if (!raisedAt(vol, forms, i)) keep = 4;
            else if (d2 < r0 * r0) continue;
          }
          if ((n + 1) * STRIDE > this.data.length) {
            const bigger = new Float32Array(this.data.length * 2);
            bigger.set(this.data);
            this.data = bigger;
          }
          this.data.set(forms.subarray(i, i + STRIDE), n * STRIDE);
          this.data[n * STRIDE + 7] = (forms[i + 7] ?? 0) + keep;
          if (keep) standing++;
          n++;
        }
      }
    }
    this.count = n;
    this.standing = standing;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, n * STRIDE), gl.DYNAMIC_DRAW);
  }

  draw(vp: Float32Array, eye: { x: number; y: number; z: number }, env: Env, vol: ReadonlyVolume): void {
    const gl = this.gl;
    this.ask(eye.x, eye.y);
    const moved = Math.hypot(eye.x - this.at.x, eye.y - this.at.y) > GPU_FAR_BUILDINGS.move || Number.isNaN(this.at.x);
    if (this.frame++ % GPU_FAR_BUILDINGS.every === 0 || moved) {
      if (moved || this.version !== this.at.v || this.standing > 0) this.gather(eye.x, eye.y, vol);
    }
    this.drawn = this.boxes;
    if (this.boxes === 0) return;
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.surf);
    gl.uniform1i(loc(gl, p, 'uSurf'), 0);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
    gl.uniform3f(loc(gl, p, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform3f(loc(gl, p, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
    gl.uniform2f(loc(gl, p, 'uFade'), GPU_STRUCT.range - GPU_STRUCT.fade, GPU_STRUCT.range);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, MESH.length / 4, this.boxes);
  }
}
