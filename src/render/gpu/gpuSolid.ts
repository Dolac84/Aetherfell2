/**
 * What blocks light near the eye, for the per-pixel shadow rays (`gpuLight.ts`): one 1 m solid field around the camera
 * built from the same matter every pass draws: tile walls and closed doors (the boxes `gpuTileBlocks` draws), every
 * filled cell of the 3D layer, and the ground as a height grid (hills shade too); moving frames (airships) shade through
 * their own grid (`gpuFrameShade.ts`). Rebuilt when the eye moves a step,
 * the 3D layer changes, or every few frames (doors, walls burnt away).
 */
import type { ReadonlyTiles, ReadonlyVolume, VolumeFrame } from '../../types';
import { BRICK_SIZE, CHUNK_SIZE } from '../../types';
import { TILES } from '../../content/tiles';
import { PIECE_FLOATS, SHAPE_COUNT, SHAPE_CUBE, SHAPE_FINE, SHAPE_PIECES, SHAPE_START, SHAPE_SWING, shapeId } from '../../content/shapes';
import { DOOR_PIECES, DoorSwings, groundTurn } from '../doorSwings';
import { loc, makeTexture } from './glUtil';
import { GPU_TILE_BLOCKS } from './gpuTileBlocks';
import { FRAME_SHADER, GpuFrameShade } from './gpuFrameShade';
import { SHAPE_TOUCH } from './gpuSolidTouch';
import { fillWater } from './gpuSolidWater';

export const GPU_SOLID = { size: 96, height: 48, step: 8, rebuildEvery: 12, waterEvery: 8 } as const;
const S = GPU_SOLID.size;
const H = GPU_SOLID.height;
/** Blocks of 4 cells a side with anything in them (cells or ground), kept in the field's own texture above its top layer: rays cross empty ones in one step. */
const B = 4;
const BS = S / B;
const BH = H / B;
const SLABS = shapeId('slabs');

const shapeTextures = new WeakMap<WebGL2RenderingContext, [pieces: WebGLTexture, idx: WebGLTexture]>();

/** Texels a piece takes: its low corner and how many planes cut it, its high corner, then a texel a plane. One look-up a corner, not one a number. */
const PIECE_TEXELS = 2 + (PIECE_FLOATS - 7) / 4;
/** Rows of the shape table (`PIECE_FLOATS` numbers each) laid out that way. */
export function packPieces(rows: Float32Array): Float32Array {
  const n = rows.length / PIECE_FLOATS, out = new Float32Array(n * PIECE_TEXELS * 4);
  for (let i = 0; i < n; i++) {
    const s = i * PIECE_FLOATS, o = i * PIECE_TEXELS * 4;
    out.set(rows.subarray(s, s + 3), o);
    out[o + 3] = rows[s + 6] ?? 0;
    out.set(rows.subarray(s + 3, s + 6), o + 4);
    out.set(rows.subarray(s + 7, s + PIECE_FLOATS), o + 8);
  }
  return out;
}

/** The shape table (content/shapes.ts) as two textures, `uPieces` and `uShapeIdx`, for SHAPE_SHADER, one pair for every pass; its last rows are doors on the move (`sendDoors`). */
export function makeShapeTextures(gl: WebGL2RenderingContext): [pieces: WebGLTexture, idx: WebGLTexture] {
  const had = shapeTextures.get(gl);
  if (had) return had;
  const n = SHAPE_PIECES.length / PIECE_FLOATS;
  const each = DOOR_PIECES;
  const pieces = makeTexture(gl, gl.RGBA32F, PIECE_TEXELS, n + DoorSwings.spare.length * each, gl.RGBA, gl.FLOAT);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PIECE_TEXELS, n, gl.RGBA, gl.FLOAT, packPieces(SHAPE_PIECES));
  const idx = makeTexture(gl, gl.RG32F, 256, 1, gl.RG, gl.FLOAT);
  const v = new Float32Array(512);
  for (let i = 0; i < 256; i++) {
    v[i * 2] = SHAPE_START[i] ?? 0;
    v[i * 2 + 1] = SHAPE_COUNT[i] ?? 0;
  }
  DoorSwings.spare.forEach((byte, i) => {
    v[byte * 2] = n + i * each;
    v[byte * 2 + 1] = each;
  });
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RG, gl.FLOAT, v);
  const made: [WebGLTexture, WebGLTexture] = [pieces, idx];
  shapeTextures.set(gl, made);
  return made;
}

/** Where the leaves of moving doors are this frame. */
export function sendDoors(gl: WebGL2RenderingContext, doors: DoorSwings): void {
  if (!doors.moving) return;
  gl.bindTexture(gl.TEXTURE_2D, makeShapeTextures(gl)[0]);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, SHAPE_PIECES.length / PIECE_FLOATS, PIECE_TEXELS, doors.table.length / PIECE_FLOATS, gl.RGBA, gl.FLOAT, packPieces(doors.table));
}

/** GLSL, shared by the structure pass and the shadow rays: `pieceSpan` is where a ray (cell's 0..1 coordinates) is inside one piece of a shape. */
export const SHAPE_SHADER = `
uniform highp sampler2D uPieces, uShapeIdx;
vec4 pieceAt(int pc, int k){ return texelFetch(uPieces, ivec2(k, pc), 0); }
ivec2 shapeOf(int byte){ return ivec2(texelFetch(uShapeIdx, ivec2(byte, 0), 0).rg); } // its first piece, how many
bool pieceSpan(int pc, vec3 o, vec3 d, out float t0, out float t1, out vec3 nn){
  t0 = -1e9; t1 = 1e9; nn = vec3(0.0); vec4 low = pieceAt(pc, 0), high = pieceAt(pc, 1);
  for (int a = 0; a < 3; a++){
    float oo = o[a], dd = d[a], lo = low[a], hi = high[a];
    if (abs(dd) < 1e-9){ if (oo < lo || oo > hi) return false; continue; }
    float ta = (lo - oo) / dd, tb = (hi - oo) / dd; if (ta > tb){ float x = ta; ta = tb; tb = x; }
    if (ta > t0){ t0 = ta; nn = vec3(0.0); nn[a] = dd > 0.0 ? -1.0 : 1.0; }
    if (tb < t1) t1 = tb;
  }
  if (t0 > t1) return false; // past the box altogether: its cuts can't bring it back
  int cuts = int(low.a);
  for (int c = 0; c < 4; c++){ if (c >= cuts) break; vec4 cut = pieceAt(pc, 2 + c); vec3 cn = cut.xyz; float cd = cut.a;
    float den = dot(cn, d), num = cd - dot(cn, o);
    if (abs(den) < 1e-9){ if (num < 0.0) return false; continue; }
    float t = num / den;
    if (den < 0.0){ if (t > t0){ t0 = t; nn = normalize(cn); } } else if (t < t1) t1 = t;
  }
  return t0 <= t1;
}
/** Does the ray o + d*t, t in 0..len, pass through the shape? By more than a hair near its start, so a surface never shades itself; by any sliver farther on. */
bool shapeBlocks(int byte, vec3 o, vec3 d, float len){
  ivec2 of = shapeOf(byte); int n = of.y, s = of.x;
  for (int k = 0; k < 4; k++){ if (k >= n) break; float t0, t1; vec3 nn;
    if (pieceSpan(s + k, o, d, t0, t1, nn) && min(t1, len) - max(t0, 0.0) > (t0 > ${SHAPE_TOUCH.near} ? ${SHAPE_TOUCH.far} : ${SHAPE_TOUCH.hair})) return true; }
  return false;
}`;

/** GLSL uniforms of the field; put them before CASTER_SHADER (gpuCasters.ts) and SOLID_SHADER. */
export const SOLID_UNIFORMS = `
float gThrough = 1.0; // how much light the fading shadows a ray met on its way let by
// How much a speck of a fading shadow blocks: each comes in or goes at its own moment (dither 0..1), softly over half the fade.
float softShare(float share, float dither){ return clamp(share * 2.0 - dither, 0.0, 1.0); }
uniform highp sampler3D uSolid; uniform highp sampler2D uGround; uniform ivec3 uSolid0; uniform float uSkyZ;
${SHAPE_SHADER}
${FRAME_SHADER}`;

/**
 * GLSL: `solidShape(cell)` (0 empty, 255 whole block, else the 3D layer's shape byte), `groundAt(xy)` and
 * `shadowRay(from, dir, length, steps, sprites, selfSprite)` (1 = reaches, 0 = blocked, between = through a shadow that is fading), and `skyRay` (the same for sun or
 * moon, which under rock must climb out up a skylight's shaft). Shaped cells (roofs, slopes, slabs)
 * block only where the ray really passes through their pieces, so they shade by their true shape, themselves included.
 */
export const SOLID_SHADER = `
int solidShape(ivec3 c){ ivec3 q = c - uSolid0; if (any(lessThan(q, ivec3(0))) || any(greaterThanEqual(q, ivec3(${S}, ${S}, ${H})))) return 0; return int(texelFetch(uSolid, q, 0).r * 255.0 + 0.5); }
float groundAt(vec2 p){
  vec2 g = p - vec2(uSolid0.xy); if (g.x < 0.0 || g.y < 0.0 || g.x >= ${S}.0 || g.y >= ${S}.0) return -1e9;
  return textureLod(uGround, (g + 0.5) / ${S + 1}.0, 0.0).r + float(uSolid0.z); // one filtered fetch: heights are kept relative to the field
}
// How far along the ray the first blocker is (-1: nothing in the way). Reflections use it to know what they mirror.
float rayHit(vec3 o, vec3 d, float len, int steps, bool sprites, int self){
  gCastK = -1; gThrough = 1.0;
  if (uFrameN > 0 && frameBlocks(o, d, len)) return 0.0; // a moving frame (an airship) in the way
  ivec3 held = ivec3(-9); ivec3 cell = ivec3(floor(o)); vec3 st = sign(d); vec3 ad = max(abs(d), vec3(1e-5));
  vec3 tMax = (st * (vec3(cell) + 0.5 - o) + 0.5) / ad; vec3 tDelta = 1.0 / ad; float t = 0.0; vec3 e = o + d * len;
  bool newCol = true;
  // Reach a fixed distance, not a fixed count of cells: a ray beside a cell seam crosses one more cell edge than its
  // neighbours, so a count ran out a cell early in thin lines along every seam (the 1-pixel gaps in roof shadows).
  float lim = min(len, float(steps - 2) / (ad.x + ad.y + ad.z));
  for (int i = 0; i < steps; i++){
    if (t >= lim) return -1.0;
    ivec3 q = cell - uSolid0;
    if (q.x < 0 || q.y < 0 || q.x >= ${S} || q.y >= ${S} || (q.z >= ${H} && d.z >= 0.0)) return -1.0; // left the field: the far land takes over
    // Nothing in the whole ${B} m block (no cell, ground or sprite where the ray passes): on to its far side at once.
    ivec3 blk = q >> 2;
    if (blk != held && q.z >= 0 && q.z < ${H}){
      ivec3 k = q & 3; k = ivec3(st.x > 0.0 ? 3 - k.x : k.x, st.y > 0.0 ? 3 - k.y : k.y, st.z > 0.0 ? 3 - k.z : k.z);
      vec3 tb = tMax + vec3(k) * tDelta; float te = min(min(tb.x, tb.y), tb.z);
      bool empty = texelFetch(uSolid, ivec3(blk.xy, ${H} + blk.z), 0).r == 0.0;
      if (empty && sprites){ float za = o.z + d.z * t, zb = o.z + d.z * min(te, len); empty = !castersIn(blk.xy, min(za, zb), max(za, zb)); }
      if (empty){
        ivec3 n = clamp(ivec3(floor((vec3(te) - tMax) / tDelta)) + 1, ivec3(0), k);
        if (tb.x == te) n.x = k.x + 1; else if (tb.y == te) n.y = k.y + 1; else n.z = k.z + 1;
        cell += ivec3(st) * n; tMax += vec3(n) * tDelta; t = te; newCol = true; continue;
      }
      held = blk;
    }
    float tn = min(min(tMax.x, tMax.y), tMax.z);
    vec3 m = o + d * min((t + tn) * 0.5, len);
    if (t > 0.5 && m.z < groundAt(m.xy) - 0.3) return t; // the drawn land is a mesh over the same heights: allow it a little slack
    int sh = solidShape(cell);
    if (sh == 255){ if (i > 0) return t; } // a whole block; the first cell is the one the surface lies on
    else if (sh > 0 && shapeBlocks(sh, o - vec3(cell), d, min(tn, len))) return t;
    if (sprites && newCol){ float za = o.z + d.z * t, zb = o.z + d.z * min(tn, len); if (castersAt(cell.xy, o, d, len, e, self, min(za, zb), max(za, zb))) return t; }
    newCol = tMax.z != tn;
    if (tMax.x == tn){ cell.x += int(st.x); tMax.x += tDelta.x; } else if (tMax.y == tn){ cell.y += int(st.y); tMax.y += tDelta.y; } else { cell.z += int(st.z); tMax.z += tDelta.z; }
    t = tn;
  }
  return -1.0;
}
float shadowRay(vec3 o, vec3 d, float len, int steps, bool sprites, int self){ return rayHit(o, d, len, steps, sprites, self) < 0.0 ? gThrough : 0.0; }
// The sun or moon under rock (uSkyZ, the top of the skylight shafts near; below -1e8 on open land, where it is shadowRay):
// lit only by a ray that climbs clear to that height, so a walk that runs out of steps in a big cave is dark, not lit.
bool skyReach(vec3 o, vec3 d, int steps, inout float len){
  if (uSkyZ < -1e8) return true;
  float up = (uSkyZ - o.z) / max(d.z, 1e-4); len = max(up, 0.01);
  return up <= float(steps - 2) / (abs(d.x) + abs(d.y) + abs(d.z));
}
float skyRay(vec3 o, vec3 d, float len, int steps, bool sprites, int self){
  if (!skyReach(o, d, steps, len)) return 0.0;
  return shadowRay(o, d, len, steps, sprites, self);
}`;

export class GpuSolid {
  private readonly solid: WebGLTexture;
  private readonly ground: WebGLTexture;
  private readonly shapes: [WebGLTexture, WebGLTexture];
  private readonly cells = new Uint8Array(S * S * H);
  /** The same cells four at a time: a row across one block. */
  private readonly fours = new Uint32Array(this.cells.buffer);
  private readonly blocks = new Uint8Array(BS * BS * BH);
  /** Per corner: ground, nearest water's surface, nearness to it (gpuSolidWater.ts), unused; all but nearness less `oz`. */
  private readonly heights = new Float32Array((S + 1) * (S + 1) * 4);
  private readonly scratch = [new Float32Array((S + 1) * (S + 1)), new Float32Array((S + 1) * (S + 1))] as const;
  private ox = NaN;
  private oy = NaN;
  private oz = NaN;
  /** What the field was last built from (chunks and bricks reaching it, with their versions), and whether its water has not caught up. */
  private readonly from: (object | undefined)[] = [];
  private readonly fromAt: number[] = [];
  private waterOld = true;
  private version = -1;
  private doorRev = 0;
  private frame = 0;
  private readonly frames: GpuFrameShade;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.frames = new GpuFrameShade(gl);
    this.solid = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_3D, this.solid);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, S, S, H + BH, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    this.ground = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, this.ground);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, S + 1, S + 1, 0, gl.RGBA, gl.FLOAT, null);
    this.shapes = makeShapeTextures(gl);
  }

  update(eye: { x: number; y: number; z: number }, tiles: ReadonlyTiles, vol: ReadonlyVolume, frames: readonly VolumeFrame[], doors: DoorSwings, time: number): void {
    this.frames.update(eye, vol, frames, time);
    const st = GPU_SOLID.step;
    const ox = Math.floor(eye.x / st) * st - S / 2;
    const oy = Math.floor(eye.y / st) * st - S / 2;
    const oz = Math.floor(eye.z / st) * st - H / 2;
    const due = this.frame++ % GPU_SOLID.rebuildEvery === 0;
    const moved = ox !== this.ox || oy !== this.oy || oz !== this.oz;
    if (!due && !moved && vol.version === this.version && doors.rev === this.doorRev) return;
    this.doorRev = doors.rev;
    this.ox = ox;
    this.oy = oy;
    this.oz = oz;
    this.version = vol.version;
    const water = moved || this.frame % (GPU_SOLID.rebuildEvery * GPU_SOLID.waterEvery) === 1;
    // The look now and then costs a list of versions; the field is built and sent again only when something in it is new.
    if (!this.changed(tiles, vol, doors) && !moved && !(water && this.waterOld)) return;
    this.waterOld = !water;
    this.build(tiles, vol, doors, water);
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_3D, this.solid);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, S, S, H, gl.RED, gl.UNSIGNED_BYTE, this.cells);
    this.fillBlocks();
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, H, BS, BS, BH, gl.RED, gl.UNSIGNED_BYTE, this.blocks);
    gl.bindTexture(gl.TEXTURE_2D, this.ground);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S + 1, S + 1, gl.RGBA, gl.FLOAT, this.heights);
  }

  private fillBlocks(): void {
    const { fours, blocks, heights } = this;
    blocks.fill(0);
    for (let z = 0, w = 0; z < H; z++) {
      for (let y = 0; y < S; y++) {
        const at = ((z >> 2) * BS + (y >> 2)) * BS;
        for (let x = 0; x < BS; x++, w++) if (fours[w] !== 0) blocks[at + x] = 255;
      }
    }
    for (let y = 0; y < BS; y++) {
      for (let x = 0; x < BS; x++) {
        let top = -Infinity;
        for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++) top = Math.max(top, heights[((y * B + j) * (S + 1) + x * B + i) * 4] as number);
        for (let z = 0; z < BH && z * B < top; z++) blocks[(z * BS + y) * BS + x] = 255;
      }
    }
  }

  /** Has any chunk or brick the field reaches, or a door, changed since the last look? */
  private changed(tiles: ReadonlyTiles, vol: ReadonlyVolume, doors: DoorSwings): boolean {
    const { ox, oy, from, fromAt } = this;
    let n = 0;
    let fresh = false;
    const see = (o: object | undefined, v: number): void => {
      if (from[n] !== o || fromAt[n] !== v) (fresh = true), (from[n] = o), (fromAt[n] = v);
      n++;
    };
    see(tiles, doors.rev);
    see(vol, 0);
    for (let cy = Math.floor((oy - 1) / CHUNK_SIZE); cy * CHUNK_SIZE <= oy + S + 1; cy++) {
      for (let cx = Math.floor((ox - 1) / CHUNK_SIZE); cx * CHUNK_SIZE <= ox + S + 1; cx++) {
        const ch = tiles.peekChunk(cx, cy);
        see(ch, ch?.version ?? -1);
      }
    }
    for (const b of vol.bricks.values()) if (this.reaches(b)) see(b, b.rev);
    if (from.length !== n) (fresh = true), (from.length = fromAt.length = n);
    return fresh;
  }

  private reaches(b: { bx: number; by: number; bz: number }): boolean {
    const bx = b.bx * BRICK_SIZE - this.ox;
    const by = b.by * BRICK_SIZE - this.oy;
    const bz = b.bz * BRICK_SIZE - this.oz;
    return bx < S && by < S && bz < H && bx + BRICK_SIZE > 0 && by + BRICK_SIZE > 0 && bz + BRICK_SIZE > 0;
  }

  /** The ground at every corner of the field, kept from its floor: a chunk's own corners, a row at a time. */
  private lay(tiles: ReadonlyTiles): void {
    const { ox, oy, oz, heights } = this;
    for (let cy = Math.floor(oy / CHUNK_SIZE); cy * CHUNK_SIZE <= oy + S; cy++) {
      for (let cx = Math.floor(ox / CHUNK_SIZE); cx * CHUNK_SIZE <= ox + S; cx++) {
        const h = tiles.chunk(cx, cy).height;
        const x0 = cx * CHUNK_SIZE - ox;
        const y0 = cy * CHUNK_SIZE - oy;
        const i1 = Math.min(S, x0 + CHUNK_SIZE - 1);
        const j1 = Math.min(S, y0 + CHUNK_SIZE - 1);
        for (let j = Math.max(0, y0); j <= j1; j++) for (let i = Math.max(0, x0); i <= i1; i++) heights[(j * (S + 1) + i) * 4] = (h[(j - y0) * (CHUNK_SIZE + 1) + i - x0] ?? 0) - oz;
      }
    }
  }

  private build(tiles: ReadonlyTiles, vol: ReadonlyVolume, doors: DoorSwings, water: boolean): void {
    const { ox, oy, oz, cells, heights } = this;
    cells.fill(0);
    this.lay(tiles);
    if (water) fillWater(heights, tiles, ox, oy, oz, S, this.scratch[0], this.scratch[1]); // water moves seldom: on a move, else now and then
    // Tile walls and doors, the same boxes the tile-block pass draws.
    for (let cy = Math.floor(oy / CHUNK_SIZE); cy * CHUNK_SIZE < oy + S; cy++) {
      for (let cx = Math.floor(ox / CHUNK_SIZE); cx * CHUNK_SIZE < ox + S; cx++) {
        const ch = tiles.peekChunk(cx, cy);
        if (!ch) continue;
        for (let k = 0; k < CHUNK_SIZE * CHUNK_SIZE; k++) {
          const info = TILES[ch.kind[k] ?? 0];
          if (!info || info.height <= 0) continue;
          if (info.shape !== 'block' && info.shape !== 'door') continue;
          const i = cx * CHUNK_SIZE + (k % CHUNK_SIZE) - ox;
          const j = cy * CHUNK_SIZE + Math.floor(k / CHUNK_SIZE) - oy;
          if (i < 0 || j < 0 || i >= S || j >= S) continue;
          const g = tiles.ground(ox + i + 0.5, oy + j + 0.5) - GPU_TILE_BLOCKS.sink;
          const z0 = Math.max(0, Math.floor(g) - oz);
          const z1 = Math.min(H, Math.ceil(g + GPU_TILE_BLOCKS.sink + info.height) - oz);
          let byte = 255;
          if (info.shape === 'door') {
            // By its leaf's shape: bars let light through, a pair stands thin on its jambs.
            const moving = doors.groundByte(ox + i, oy + j);
            const p = doors.openness(ox + i, oy + j, (ch.door[k] ?? 0) >= 128);
            const shape = p > 0.6 ? (SHAPE_SWING[info.hung ?? 0] ?? 0) : (info.hung ?? 0);
            byte = moving >= 0 ? moving : shape === SLABS ? 255 : SHAPE_COUNT[shape] ? shape | (groundTurn(tiles, ox + i, oy + j) << 6) : 0;
          }
          for (let z = z0; z < z1; z++) cells[(z * S + j) * S + i] = byte;
        }
      }
    }
    // Every filled cell of the 3D layer.
    for (const b of vol.bricks.values()) {
      if (b.count === 0 || !this.reaches(b)) continue;
      const bx = b.bx * BRICK_SIZE - ox;
      const by = b.by * BRICK_SIZE - oy;
      const bz = b.bz * BRICK_SIZE - oz;
      b.cells.each((c, byte) => {
        const i = bx + (c & 15);
        const j = by + ((c >> 4) & 15);
        const z = bz + (c >> 8);
        if (i < 0 || j < 0 || z < 0 || i >= S || j >= S || z >= H) return;
        // A split cell shades like a block when at least half of it is filled.
        cells[(z * S + j) * S + i] = (byte & 63) === SHAPE_CUBE || ((byte & 63) === SHAPE_FINE && fineFill(vol, i + ox, j + oy, z + oz) >= 4) ? 255 : (byte & 63) === SHAPE_FINE ? 0 : byte;
      });
    }
    doors.eachCell((x, y, z, byte) => {
      const i = x - ox, j = y - oy, k = z - oz;
      if (i >= 0 && j >= 0 && k >= 0 && i < S && j < S && k < H) cells[(k * S + j) * S + i] = byte;
    });
  }

  /** Binds the moving frames' cells (FRAME_SHADER, part of SOLID_UNIFORMS) on one more texture unit. */
  bindFrames(p: WebGLProgram, unit: number): void {
    this.frames.bind(p, unit);
  }

  /** Corner of the field (whole metres). */
  get origin(): { x: number; y: number } {
    return { x: this.ox, y: this.oy };
  }

  /** Binds the field and the shape table on four texture units for a program that includes SOLID_UNIFORMS. */
  bind(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_3D, this.solid);
    gl.uniform1i(loc(gl, p, 'uSolid'), unit);
    gl.activeTexture(gl.TEXTURE0 + unit + 1);
    gl.bindTexture(gl.TEXTURE_2D, this.ground);
    gl.uniform1i(loc(gl, p, 'uGround'), unit + 1);
    this.shapes.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + unit + 2 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, p, i === 0 ? 'uPieces' : 'uShapeIdx'), unit + 2 + i);
    });
    gl.uniform3i(loc(gl, p, 'uSolid0'), this.ox, this.oy, this.oz);
  }
}

/** How many of a split cell's eight fine cells hold anything. */
function fineFill(vol: ReadonlyVolume, x: number, y: number, z: number): number {
  let n = 0;
  for (let o = 0; o < 8; o++) if (vol.fineAt(x * 2 + (o & 1), y * 2 + ((o >> 1) & 1), z * 2 + (o >> 2)) !== 0) n++;
  return n;
}
