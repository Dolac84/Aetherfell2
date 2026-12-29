/**
 * Tile walls on the GPU: every solid tile near the eye (walls, posts, windows, doors; `shape: 'block' | 'door'`) is a
 * box rising from the ground to the tile's `height`, painted from the tile's wall surface (floor surface on top), lit by the light pass and
 * the light grid, fogged, in the shared depth buffer, with its matter states (soot, frost…) blended over it. Tile data only:
 * a new wall tile needs no render code.
 */
import { CHUNK_SIZE } from '../../types';
import type { ReadonlyTiles } from '../../types';
import { TILES } from '../../content/tiles';
import { type DoorSwings, groundBoxes, groundTurn } from '../doorSwings';
import type { Env } from '../lighting';
import { attrib, compile, loc, makeTextureArray } from './glUtil';
import { DOOR_SHADER } from './gpuDoorFittings';
import type { GpuSheets } from './gpuSheets';
import { SHEET_SHADER } from './gpuSheetShader';
import type { GpuYear } from './gpuYear';
import { bindStateLooks, packStates, STATE_LAYERS, STATE_SHADER } from './gpuStates';
import { SURFACE_OUT, SURFACE_SHADER } from './gpuSurfaces';
import { MOSS_SHADER, type MossRings } from './gpuMoss';

/** All numbers live here. */
export const GPU_TILE_BLOCKS = { range: 56, rebuildEvery: 4, max: 12000, sink: 0.6 } as const;
/** Box (x, y, z, height), material + turn + pin, footprint in the tile (x, y, wide, deep), slide (x, y, z), height of its ring over its foot (0 = none). */
const STRIDE = 16;
/** Block i's states sit at texel (i % ST_W, i / ST_W) of the state texture. */
const ST_W = 256;
const ST_H = Math.ceil(GPU_TILE_BLOCKS.max / ST_W);

const CORNERS = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1]);
// Counter-clockwise seen from outside.
const INDICES = new Uint8Array([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]);

const VS = `#version 300 es
uniform mat4 uVP;
in vec3 aCorner; in vec4 aBox; in vec4 aMat; in vec4 aFoot; in vec4 aSlide;
out vec3 vPos, vRest, vLeaf; flat out float fMat; flat out int vInst;
void main(){
  vInst = gl_InstanceID;
  vec2 f = aFoot.xy + aCorner.xy * aFoot.zw, q = f - aMat.zw; float c = cos(aMat.y), s = sin(aMat.y);
  vRest = aBox.xyz + vec3(f, aCorner.z * aBox.w); // shut: what its boards and stones are laid by
  vLeaf = vec3(f, aSlide.w > 0.0 ? aCorner.z * aBox.w - aSlide.w : -9.0);
  vec3 p = aBox.xyz + vec3(aMat.zw + vec2(c * q.x - s * q.y, s * q.x + c * q.y), aCorner.z * aBox.w) + aSlide.xyz;
  vPos = p; fMat = aMat.x; gl_Position = uVP * vec4(p, 1.0);
}`;
const FS = `#version 300 es
precision highp float; precision highp int;
${SURFACE_SHADER}
${SHEET_SHADER}
${STATE_SHADER}
${DOOR_SHADER}
${SURFACE_OUT}
${MOSS_SHADER}
uniform vec3 uEye, uFog; uniform float uFogDist, uRainWet, uTime, uStAny;
in vec3 vPos, vRest, vLeaf; flat in float fMat; flat in int vInst; layout(location = 0) out vec4 o;
void main(){
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos))), m = normalize(cross(dFdx(vRest), dFdy(vRest))), d = vPos - uEye; float far = length(d); d /= far;
  if (dot(n, d) > 0.0) { n = -n; m = -m; }
  float texels = max(max(fwidth(vPos.x), fwidth(vPos.y)), fwidth(vPos.z)) * 16.0; surfLodFrom(vec2(texels)); surfLand = yrLand(vPos.z);
  // Laid by where it stands shut, seen the way it has swung (turned from m to n).
  bool wall = abs(n.z) <= 0.6; vec3 rest = wall ? vRest : vPos; ivec3 o0 = ivec3(floor(rest)); ivec2 at; vec2 uv; vec3 T, B; int key; sheetFace(wall ? m : n, o0, rest - vec3(o0), at, uv, T, B, key);
  if (wall) { float c = dot(m.xy, n.xy), s = m.x * n.y - m.y * n.x; T.xy = vec2(c * T.x - s * T.y, s * T.x + c * T.y); B = vec3(0.0, 0.0, -1.0); }
  float lie = wall ? 0.0 : yrLie(vPos.xy, surfLand) * surfHolds(int(fMat), false);
  sheetBegin(sheetCut(int(fMat), wall), key, vec2(at) + uv);
  vec3 col = sheet(int(fMat), wall, at, uv, rest, T, B, n, d, far, texels * max(abs(dot(n, d)), 0.2), uSunDir);
  // A pair of leaves has a ring each, either side of where they meet.
  if (wall && vLeaf.z > -5.0) { float u = (abs(m.x) > abs(m.y) ? vLeaf.y : vLeaf.x) - 0.5; col = doorRing(col, vec2(abs(u) * 16.0 - 3.0, vLeaf.z * 16.0)); }
  vec3 glow = vec3(0.0);
  if (uStAny > 0.0 || uRainWet > 0.0 || lie > 0.0) col = blendStates(col, ivec2(vInst % ${ST_W}, vInst / ${ST_W}), vec2(shAt & 4095) + 0.5, uRainWet, lie, 0.75 + 0.25 * sin(uTime * 40.0 + vPos.x * 1.7 + vPos.y * 2.3), glow);
  vec3 moss = mossOn(int(fMat), wall, vPos, far, col); if (uStAny > 0.0 && moss != vec3(0.0)) moss *= mossAlive(ivec2(vInst % ${ST_W}, vInst / ${ST_W}));
  surfaceOut(col, normalize(mix(shN, n, 0.7 * lie)), 0.76 + 0.24 * shSun, surfShine);
  float f = min(0.97, 1.0 - exp(-far / uFogDist));
  o = vec4((col * glow + moss) * (1.0 - f) + uFog * f, 1.0);
}`;

export class GpuTileBlocks {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buf: WebGLBuffer;
  private data = new Float32Array(STRIDE * 1024);
  private count = 0;
  private readonly stTex: WebGLTexture;
  private readonly st = new Uint8Array(ST_W * ST_H * 4 * STATE_LAYERS);
  /** Some block carried a state at the last upload (so a clean list is sent once more to clear it). */
  private stAny = true;
  private frame = 0;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly surf: WebGLTexture, private readonly year: GpuYear, private readonly sheets: GpuSheets) {
    this.prog = compile(gl, VS, FS);
    this.stTex = makeTextureArray(gl, gl.RGBA8, ST_W, ST_H, STATE_LAYERS, gl.RGBA, gl.UNSIGNED_BYTE);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, CORNERS, gl.STATIC_DRAW);
    const aC = attrib(this.prog, 'aCorner');
    gl.enableVertexAttribArray(aC);
    gl.vertexAttribPointer(aC, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, INDICES, gl.STATIC_DRAW);
    this.buf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const [i, name] of ['aBox', 'aMat', 'aFoot', 'aSlide'].entries()) {
      const a = attrib(this.prog, name);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(a, 1);
    }
  }

  /** Walks the loaded chunks near the eye and lists their solid tiles. */
  private rebuild(tiles: ReadonlyTiles, ex: number, ey: number, doors: DoorSwings): void {
    const R = GPU_TILE_BLOCKS.range;
    let n = 0;
    let any = false;
    for (const ch of tiles.loadedChunks()) {
      const x0 = ch.cx * CHUNK_SIZE;
      const y0 = ch.cy * CHUNK_SIZE;
      if (x0 + CHUNK_SIZE < ex - R || x0 > ex + R || y0 + CHUNK_SIZE < ey - R || y0 > ey + R) continue;
      for (let j = 0; j < CHUNK_SIZE; j++) {
        for (let i = 0; i < CHUNK_SIZE; i++) {
          const k = j * CHUNK_SIZE + i;
          const code = ch.kind[k] ?? 0;
          const info = TILES[code];
          if (!info || info.height <= 0) continue;
          if (info.shape !== 'block' && info.shape !== 'door') continue;
          const dx = x0 + i - ex;
          const dy = y0 + j - ey;
          if (dx * dx + dy * dy > R * R || n >= GPU_TILE_BLOCKS.max) continue;
          const g = tiles.ground(x0 + i + 0.5, y0 + j + 0.5) - GPU_TILE_BLOCKS.sink;
          const high = info.height + GPU_TILE_BLOCKS.sink;
          const box = (z: number, h: number, turn: number, px: number, py: number, fx: number, fy: number, w: number, d: number, sx: number, sy: number, sz: number, ring: number): void => {
            if (n >= GPU_TILE_BLOCKS.max) return;
            if ((n + 1) * STRIDE > this.data.length) {
              const bigger = new Float32Array(this.data.length * 2);
              bigger.set(this.data);
              this.data = bigger;
            }
            this.data.set([x0 + i, y0 + j, z, h, code, turn, px, py, fx, fy, w, d, sx, sy, sz, ring], n * STRIDE);
            if (packStates(ch, k, this.st, n, ST_W * ST_H)) any = true;
            n++;
          };
          if (info.shape === 'block') {
            box(g, high, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0);
            continue;
          }
          const p = doors.openness(x0 + i, y0 + j, (ch.door[k] ?? 0) >= 128);
          groundBoxes(info.hung ?? 0, groundTurn(tiles, x0 + i, y0 + j), p, (b, turn, px, py, sx, sy, sunk) => {
            // Upright pieces run the door's whole height; a crossbar comes once a metre.
            const whole = b[2] <= 0 && b[5] >= 1;
            for (let up = 0; up < (whole ? 1 : info.height); up++) {
              const z = whole ? g : g + GPU_TILE_BLOCKS.sink + up + b[2];
              box(z, whole ? high : b[5] - b[2], turn, px, py, b[0], b[1], b[3] - b[0], b[4] - b[1], sx, sy, -sunk * (info.height + 0.1), px ? GPU_TILE_BLOCKS.sink + 1 : 0);
            }
          });
        }
      }
    }
    this.count = n;
    if (!any && !this.stAny) return;
    this.stAny = any;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.stTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, ST_W, ST_H, STATE_LAYERS, gl.RGBA, gl.UNSIGNED_BYTE, this.st);
  }

  draw(vp: Float32Array, eye: { x: number; y: number; z: number }, env: Env, tiles: ReadonlyTiles, time: number, moss: MossRings, doors: DoorSwings): void {
    const gl = this.gl;
    if (this.frame++ % GPU_TILE_BLOCKS.rebuildEvery === 0 || doors.onGround) this.rebuild(tiles, eye.x, eye.y, doors);
    if (this.count === 0) return;
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * STRIDE), gl.DYNAMIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.surf);
    gl.uniform1i(loc(gl, p, 'uSurf'), 0);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.stTex);
    bindStateLooks(gl, p, 2);
    this.year.bind(p);
    this.sheets.bind(p, 8, [env.lx, env.ly, env.lz]);
    gl.uniform1f(loc(gl, p, 'uRainWet'), env.rain * (1 - env.snow) > 0 ? 0.5 : 0);
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    gl.uniform1f(loc(gl, p, 'uStAny'), this.stAny ? 1 : 0);
    moss.bind(gl, p, time);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
    gl.uniform3f(loc(gl, p, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform3f(loc(gl, p, 'uFog'), env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(loc(gl, p, 'uFogDist'), env.fogDist);
    gl.enable(gl.CULL_FACE);
    // The view maps the world mirrored (x east, y south, z up), so faces wound counter-clockwise from outside show clockwise: cull FRONT, or every wall is drawn by its far face a metre too deep.
    gl.cullFace(gl.FRONT);
    gl.drawElementsInstanced(gl.TRIANGLES, INDICES.length, gl.UNSIGNED_BYTE, 0, this.count);
    gl.disable(gl.CULL_FACE);
  }
}
