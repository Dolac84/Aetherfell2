/**
 * GPU billboards: trees, props, creatures, items. `SpriteRenderer.collect` still decides WHAT is drawn (and the sprite art
 * stays procedural, cached on the CPU); here each picture lives ONCE in one atlas texture and every billboard is an instanced
 * quad, depth-tested in the shared depth buffer, lit by the light pass, fogged. A picture's colour-region pixels are stored as
 * (region, shade) codes; each individual's colours are one row of a small palette texture, so a forest of differently
 * coloured trees shares a handful of pictures instead of filling the atlas.
 */
import type { Billboard } from '../entities/spriteRenderer';
import type { Sprite } from '../entities/sprites';
import type { Env } from '../lighting';
import type { Drawn } from './gpuCover';
import { attrib, compile, loc, makeTexture } from './glUtil';
import type { CamBasis } from './glUtil';
import { type Still, cardShare, pointShare } from '../raycaster/stillness';
import { packFlip, type WindSway } from './gpuSway';
import { GPU_SPRITES, PAL_PER_LINE, SPRITE_FS, SPRITE_VS } from './gpuSpritesShader';
import { GpuBodyPoints } from './gpuBodyPoints';

export { GPU_SPRITES, SPRITE_COLOUR } from './gpuSpritesShader';

const STRIDE = 32;
const PAL_LINES = GPU_SPRITES.palRows / PAL_PER_LINE;

/** The shape of a picture painted without one: on the picture's plane, no facing, open. */
function flatShape(n: number): Uint8Array {
  const out = new Uint8Array(n * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return out;
}

interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
  /** The band it lies in and the frame it was last drawn in. */
  band: Band;
  used: number;
}

/** A strip of the atlas, filled left to right in shelves. When none is free the one with least on it still being drawn is emptied. */
interface Band {
  y: number;
  shelfX: number;
  shelfY: number;
  shelfH: number;
  held: { s: Sprite; coded: boolean; slot: Slot }[];
}

const UNIFORMS = ['uAtlas', 'uPal', 'uShape', 'uVP', 'uRight', 'uEye', 'uFog', 'uFogDist', 'uSway'] as const;

export class GpuSprites {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buf: WebGLBuffer;
  private readonly atlas: WebGLTexture;
  private readonly pal: WebGLTexture;
  /** Per atlas texel, Sprite.shape: how far its surface stands toward the viewer, its facing and openness (0, 0, 0, 255 for flat pictures). */
  private readonly shape: WebGLTexture;
  private u: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null> | null = null;
  /** Per picture: its slot with colour regions coded (`coded`) and/or as painted (`plain`, for no individual colours). */
  private slots = new Map<Sprite, { coded?: Slot; plain?: Slot }>();
  private readonly bands: Band[] = Array.from({ length: GPU_SPRITES.bands }, (_, i) => ({ y: i * GPU_SPRITES.band, shelfX: 0, shelfY: 0, shelfH: 0, held: [] }));
  /** Bands with nothing on them; the one being filled; one emptied this frame, written from the next (last frame's shadow casters still read it). */
  private free: Band[] = [...this.bands].reverse();
  private open: Band | undefined = this.free.pop();
  private resting: Band | null = null;
  private frame = 0;
  /** Palette row of each individual's colours; rows are reused only between frames, never inside one. */
  private rows = new Map<Uint32Array, number>();
  private readonly palPx = new Uint32Array(GPU_SPRITES.atlas * PAL_LINES);
  private dirtyLo = PAL_LINES;
  private dirtyHi = -1;
  private readonly data = new Float32Array(STRIDE * GPU_SPRITES.max);
  /** The near things that keep still, each a solid set of pixels. */
  readonly points: GpuBodyPoints;
  /** Billboards drawn in the last frame. */
  drawn = 0;
  /** Last frame's billboards as shadow casters: per billboard x,y,z, atlas rect, size, flip, shade (see `draw`), and the atlas. */
  get casters(): { data: Float32Array; count: number; stride: number; atlas: WebGLTexture; pal: WebGLTexture } {
    return { data: this.data, count: this.drawn, stride: STRIDE, atlas: this.atlas, pal: this.pal };
  }

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, SPRITE_VS, SPRITE_FS);
    this.points = new GpuBodyPoints(gl);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.vao);
    this.buf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (const [i, name] of ['aPos', 'aRect', 'aTint', 'aFx', 'aSize', 'aLean', 'aNext'].entries()) {
      const a = attrib(this.prog, name);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(a, 1);
    }
    gl.bindVertexArray(null);
    this.atlas = makeTexture(gl, gl.RGBA8, GPU_SPRITES.atlas, GPU_SPRITES.bands * GPU_SPRITES.band, gl.RGBA, gl.UNSIGNED_BYTE);
    this.pal = makeTexture(gl, gl.RGBA8, GPU_SPRITES.atlas, PAL_LINES, gl.RGBA, gl.UNSIGNED_BYTE);
    this.shape = makeTexture(gl, gl.RGBA8, GPU_SPRITES.atlas, GPU_SPRITES.bands * GPU_SPRITES.band, gl.RGBA, gl.UNSIGNED_BYTE);
  }

  private empty(b: Band): void {
    for (const { s, coded } of b.held) {
      const per = this.slots.get(s);
      if (!per) continue;
      delete per[coded ? 'coded' : 'plain'];
      if (!per.coded && !per.plain) this.slots.delete(s);
    }
    b.held = [];
    b.shelfX = b.shelfY = b.shelfH = 0;
  }

  /** Empties the atlas; only ever between filling two frames' instances, so no queued billboard points at a reused slot. */
  private resetAtlas(): void {
    this.slots.clear();
    for (const b of this.bands) this.empty(b);
    this.free = [...this.bands].reverse();
    this.open = this.free.pop();
    this.resting = null;
  }

  /** Before a frame is filled: keeps a band in hand by emptying the one with the least on it that was drawn last frame (that little is copied in again). */
  private makeRoom(): void {
    this.frame++;
    if (this.resting) this.free.push(this.resting);
    this.resting = null;
    this.open ??= this.free.pop();
    if (this.free.length > 0) return;
    let least = Infinity;
    for (const b of this.bands) {
      if (b === this.open) continue;
      let live = 0;
      for (const { slot } of b.held) if (slot.used >= this.frame - 1) live += slot.w * slot.h;
      if (live < least) (least = live), (this.resting = b);
    }
    if (this.resting) this.empty(this.resting);
  }

  /** Room for a picture on the open band, or on the next free one. */
  private place(w: number, h: number): { x: number; y: number; band: Band } | null {
    for (let b = this.open; b; b = this.open = this.free.pop()) {
      if (b.shelfX + w > GPU_SPRITES.atlas) {
        b.shelfX = 0;
        b.shelfY += b.shelfH;
        b.shelfH = 0;
      }
      if (b.shelfY + h > GPU_SPRITES.band) continue;
      const at = { x: b.shelfX, y: b.y + b.shelfY, band: b };
      b.shelfX += w;
      b.shelfH = Math.max(b.shelfH, h);
      return at;
    }
    return null;
  }

  /** A picture copied into the atlas once (colour regions coded when `coded`); null when the atlas is full. */
  private slotFor(s: Sprite, coded: boolean): Slot | null {
    const per = this.slots.get(s);
    const hit = coded ? per?.coded : per?.plain;
    if (hit) {
      hit.used = this.frame;
      return hit;
    }
    const at = s.h > GPU_SPRITES.band || s.w > GPU_SPRITES.atlas ? null : this.place(s.w, s.h);
    if (!at) return null;
    let px = s.px;
    const { code } = s;
    if (coded && code) {
      px = new Uint32Array(s.px);
      for (let i = 0; i < px.length; i++) if (px[i] && code[i]) px[i] = code[i] ?? 0;
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, at.x, at.y, s.w, s.h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
    gl.bindTexture(gl.TEXTURE_2D, this.shape);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, at.x, at.y, s.w, s.h, gl.RGBA, gl.UNSIGNED_BYTE, s.shape ?? flatShape(s.w * s.h));
    const slot: Slot = { ...at, w: s.w, h: s.h, used: this.frame };
    at.band.held.push({ s, coded, slot });
    if (per) per[coded ? 'coded' : 'plain'] = slot;
    else this.slots.set(s, coded ? { coded: slot } : { plain: slot });
    return slot;
  }

  /** This individual's palette row, written into the CPU copy (uploaded once per frame). */
  private rowFor(colours: Uint32Array): number {
    const hit = this.rows.get(colours);
    if (hit !== undefined) return hit;
    const row = this.rows.size;
    this.rows.set(colours, row);
    const line = Math.floor(row / PAL_PER_LINE);
    const o = line * GPU_SPRITES.atlas + (row % PAL_PER_LINE) * GPU_SPRITES.palW;
    const n = Math.min(colours.length, GPU_SPRITES.palW);
    for (let i = 0; i < n; i++) this.palPx[o + i] = colours[i] ?? 0;
    this.dirtyLo = Math.min(this.dirtyLo, line);
    this.dirtyHi = Math.max(this.dirtyHi, line);
    return row;
  }

  /** Writes this frame's instances; false when the atlas filled up part way (nothing queued is drawn then). */
  private fill(list: readonly Billboard[], n: number, giveUp: boolean): boolean {
    const d = this.data;
    let o = 0;
    this.points.clear();
    for (let i = 0; i < n; i++) {
      const b = list[i];
      if (!b) continue;
      const coded = b.colours !== null && b.sprite.code !== undefined;
      const slot = this.slotFor(b.sprite, coded);
      if (!slot) {
        if (giveUp || b.sprite.h > GPU_SPRITES.band || b.sprite.w > GPU_SPRITES.atlas) continue;
        return false;
      }
      d[o] = b.x;
      d[o + 1] = b.y;
      // The quad starts below the foot by as much as the picture reaches under it (`foot`, passed on with `lean`):
      // its bottom edge, as an upright card for the shadow casters.
      const foot = (b.sprite.foot ?? 0) * b.scale;
      const lean = b.sprite.lean ?? 0;
      d[o + 2] = b.z - foot * Math.cos(lean);
      d[o + 3] = coded && b.colours ? this.rowFor(b.colours) + Math.min(0.99, b.snow ?? 0) : -1; // fraction: snow on it
      d[o + 4] = slot.x;
      d[o + 5] = slot.y;
      d[o + 6] = slot.w;
      d[o + 7] = slot.h;
      d[o + 8] = b.tr;
      d[o + 9] = b.tg;
      d[o + 10] = b.tb;
      d[o + 11] = lean;
      d[o + 12] = b.heat;
      d[o + 13] = b.flash;
      d[o + 14] = b.fade;
      d[o + 15] = packFlip(b.flip, b.sway ?? 0);
      d[o + 16] = b.sprite.worldW * b.scale;
      d[o + 17] = b.sprite.worldH * b.scale;
      d[o + 18] = b.shade;
      d[o + 19] = foot;
      d[o + 20] = b.leanX ?? 0;
      d[o + 21] = b.leanY ?? 0;
      d[o + 22] = b.hung ? 1 : 0;
      d[o + 23] = b.rooted ? 1 : 0;
      d[o + 26] = d[o + 27] = d[o + 30] = 0;
      if (b.still) this.keepStill(b, b.still, o, coded);
      o += STRIDE;
    }
    this.drawn = o / STRIDE;
    return true;
  }

  /** A thing that keeps still: far off the side its card melts into beside its own, near the eye its solid set of pixels in the card's place. */
  private keepStill(b: Billboard, s: Still, o: number, coded: boolean): void {
    const d = this.data;
    const like = (p: Sprite | null): Slot | null => (p && p.w === b.sprite.w && p.h === b.sprite.h ? this.slotFor(p, coded) : null);
    const next = s.share > 0 ? like(s.next) : null;
    d[o + 24] = next?.x ?? 0;
    d[o + 25] = next?.y ?? 0;
    d[o + 26] = next ? (s.odd ? -0.5 : 0.5) * s.share : 0;
    // Its shadow is cast by the side the light sees (gpuCasters.ts).
    const cast = like(s.cast);
    if (cast) (d[o + 28] = cast.x), (d[o + 29] = cast.y), (d[o + 30] = 10 + s.castAlong);
    const { points } = s;
    if (points && s.near > 0 && this.points.add(b, points, o / STRIDE, d[o + 3] ?? -1, d[o + 17] ?? 1, s.turn, pointShare(s.near))) d[o + 27] = 1 - cardShare(s.near);
  }

  /** Writes this frame's cards, and draws those near ones that are solid sets of pixels: before the land, so none of it is painted behind them. */
  drawSolid(vp: Float32Array, cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, list: readonly Billboard[], sway: WindSway, drawn: Drawn): void {
    const gl = this.gl;
    const n = Math.min(GPU_SPRITES.max, list.length);
    // Palette rows only start over between frames, and there are more rows than one frame can use.
    if (this.rows.size + n > GPU_SPRITES.palRows) this.rows.clear();
    this.makeRoom();
    // More new pictures at once than there is room for: the atlas starts over and the frame is filled again (pictures are shared, so one frame always fits).
    if (!this.fill(list, n, false)) {
      this.resetAtlas();
      this.fill(list, n, true);
    }
    const count = this.drawn;
    if (count === 0) return;
    if (this.dirtyHi >= this.dirtyLo) {
      gl.bindTexture(gl.TEXTURE_2D, this.pal);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      const lo = this.dirtyLo * GPU_SPRITES.atlas;
      const hi = (this.dirtyHi + 1) * GPU_SPRITES.atlas;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, this.dirtyLo, GPU_SPRITES.atlas, this.dirtyHi + 1 - this.dirtyLo, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(this.palPx.buffer, lo * 4, (hi - lo) * 4));
      this.dirtyLo = PAL_LINES;
      this.dirtyHi = -1;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.pal);
    gl.activeTexture(gl.TEXTURE0);
    this.points.draw(vp, cam, eye, env, sway, drawn);
  }

  /** The cards themselves, after `drawSolid`. */
  draw(vp: Float32Array, cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, sway: WindSway): void {
    const gl = this.gl;
    const count = this.drawn;
    if (count === 0) return;
    // Asked at the first draw: before the program is built it would wait for it.
    const u = (this.u ??= Object.fromEntries(UNIFORMS.map((n) => [n, loc(gl, this.prog, n)])) as NonNullable<typeof this.u>);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, count * STRIDE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(u.uAtlas, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.pal);
    gl.uniform1i(u.uPal, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.shape);
    gl.uniform1i(u.uShape, 2);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    // Level right (a leaning view never tips the billboards: they stand upright in the world).
    const fl = Math.max(1e-6, Math.hypot(cam.fwd[0], cam.fwd[1]));
    gl.uniform3f(u.uRight, -cam.fwd[1] / fl, cam.fwd[0] / fl, 0);
    gl.uniform3f(u.uEye, eye.x, eye.y, eye.z);
    gl.uniform4fv(u.uSway, sway.lean);
    gl.uniform3f(u.uFog, env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform1f(u.uFogDist, env.fogDist);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }
}
