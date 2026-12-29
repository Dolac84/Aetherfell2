// Footprints pressed into soft ground (snow, sand, mud) by bodies near the eye, filling back in with time: a wrapping map the terrain shader dents
import type { ReadonlyTiles, ReadonlyVolume } from '../../types';
import { CONTENT } from '../../content';
import { groundTile } from '../../content/matterStates';
import { SURFACES } from '../../content/surfaces';
import { bladesOn } from '../../content/tallGrass';
import { TRACKS } from '../../content/tracks';
import type { NearBody } from './wakes';

const T = TRACKS;
const S = T.size;
const M = S - 1;
const FADE = Math.ceil((255 * T.fadeEvery) / T.life);

interface Walker { d: number; left: boolean; x: number; y: number; seen: number }

/** Bytes a texel: dent, darkening, how flat standing grass lies. */
export const TRACK_BYTES = 3;

/**
 * World texel (tx, ty) = floor(metres x res) lives at ((ty & M) x size + (tx & M)) x TRACK_BYTES,
 * so the map only wraps as the eye moves; the texels leaving the window are cleared. Render-only: strides are
 * counted from where bodies are drawn, so every machine prints the same feet without anything on the wire.
 */
export class Tracks {
  readonly data = new Uint8Array(S * S * TRACK_BYTES);
  /** The window's lowest world texel: it holds texels ox .. ox + size - 1. */
  ox = 0;
  oy = 0;
  /** Texture rows changed since the last upload (lo > hi: none); the GPU side clears them after uploading. */
  lo: number = S;
  hi = -1;
  /** World texels that may hold a print (x0 > x1: none). */
  private x0 = 1;
  private y0 = 1;
  private x1 = 0;
  private y1 = 0;
  private placed = false;
  private fadeIn = 0;
  private rinseIn = 0;
  private frame = 0;
  private readonly walkers = new Map<number, Walker>();

  /** Prints left by this frame's bodies near the eye, the map moved with the eye, old prints filled in. */
  step(bodies: readonly NearBody[], tiles: ReadonlyTiles, volume: ReadonlyVolume, eyeX: number, eyeY: number, dt: number, wash?: () => ((x: number, y: number) => number) | null): void {
    this.follow(eyeX, eyeY);
    this.frame++;
    for (const b of bodies) this.walk(b, tiles, volume);
    if ((this.frame & 63) === 0) for (const [id, w] of this.walkers) if (this.frame - w.seen > 64) this.walkers.delete(id);
    this.rinseIn -= dt;
    if (this.rinseIn <= 0) {
      this.rinseIn = T.rinseEvery;
      const top = this.x0 <= this.x1 && wash ? wash() : null;
      if (top) this.rinse(tiles, top);
    }
    this.fadeIn -= dt;
    if (this.fadeIn <= 0) {
      this.fadeIn = T.fadeEvery;
      this.fade();
    }
  }

  /** The print's dent, darkening and flattened grass (0..255) at a spot, for checks. */
  at(x: number, y: number): [number, number, number] {
    const tx = Math.floor(x * T.res);
    const ty = Math.floor(y * T.res);
    if (tx < this.ox || ty < this.oy || tx > this.ox + M || ty > this.oy + M) return [0, 0, 0];
    const i = ((ty & M) * S + (tx & M)) * TRACK_BYTES;
    return [this.data[i] ?? 0, this.data[i + 1] ?? 0, this.data[i + 2] ?? 0];
  }

  private walk(b: NearBody, tiles: ReadonlyTiles, volume: ReadonlyVolume): void {
    let w = this.walkers.get(b.id);
    if (!w) this.walkers.set(b.id, (w = { d: 0, left: false, x: b.x, y: b.y, seen: 0 }));
    const moved = Math.hypot(b.x - w.x, b.y - w.y);
    w.x = b.x;
    w.y = b.y;
    w.seen = this.frame;
    const g = tiles.ground(b.x, b.y);
    // Only feet on the ground itself: not a 3D floor or deck above it, not flying or jumping, not wading.
    const lifted = b.z - g > T.lift || volume.floorBelow(b.x, b.y, b.z + 0.1) > g + 0.05 || tiles.waterLevel(b.x, b.y) > g;
    if (lifted || moved > 3 || Math.hypot(b.vx, b.vy) < T.slowest) return;
    w.d += moved;
    const stride = T.stride * b.radius;
    if (w.d < stride) return;
    w.d = Math.min(w.d - stride, stride);
    w.left = !w.left;
    const sp = Math.hypot(b.vx, b.vy);
    const hx = b.vx / sp;
    const hy = b.vy / sp;
    const off = (w.left ? 1 : -1) * T.side * b.radius;
    const x = b.x - hy * off;
    const y = b.y + hx * off;
    const len = T.foot[0] * b.radius;
    const wid = T.foot[1] * b.radius;
    // Tall grass goes down a little wider than the sole and lies there till it has risen again; only the sole's own spot darkens.
    const trod = bladesOn(groundTile(tiles, x, y))?.trod;
    if (trod) {
      this.press(x, y, hx, hy, len * trod.wide, wid * trod.wide * 1.5, 0, 0, trod.flat);
      return this.press(x, y, hx, hy, len, wid, 0, trod.dark, 0);
    }
    const pr = SURFACES[CONTENT.tiles[groundTile(tiles, x, y)]?.floor ?? '']?.print;
    if (!pr || (pr.wet && tiles.wet(x, y) <= T.wet)) return;
    this.press(x, y, hx, hy, len, wid, pr.dent, pr.dark, 0);
  }

  /** An oval print, wider at the toe, deepest in the middle; a deeper print already there wins. */
  private press(x: number, y: number, hx: number, hy: number, len: number, wid: number, dent: number, dark: number, flat: number): void {
    const r = Math.ceil(len * 0.5 * T.res) + 1;
    const cx = x * T.res;
    const cy = y * T.res;
    const tx0 = Math.max(this.ox, Math.floor(cx) - r);
    const ty0 = Math.max(this.oy, Math.floor(cy) - r);
    const tx1 = Math.min(this.ox + M, Math.floor(cx) + r);
    const ty1 = Math.min(this.oy + M, Math.floor(cy) + r);
    if (tx0 > tx1 || ty0 > ty1) return;
    const hl = (len * 0.5 * T.res) ** -1;
    const hw = (wid * 0.5 * T.res) ** -1;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const dx = tx + 0.5 - cx;
        const dy = ty + 0.5 - cy;
        const u = (dx * hx + dy * hy) * hl;
        const v = ((-dx * hy + dy * hx) * hw) / (1 + 0.25 * u);
        const e = u * u + v * v;
        if (e >= 1) continue;
        const s = Math.min(1, (1 - e) * 2.5);
        const i = ((ty & M) * S + (tx & M)) * TRACK_BYTES;
        this.data[i] = Math.max(this.data[i] ?? 0, Math.round(dent * s * 255));
        this.data[i + 1] = Math.max(this.data[i + 1] ?? 0, Math.round(dark * s * 255));
        this.data[i + 2] = Math.max(this.data[i + 2] ?? 0, Math.round(flat * s * 255));
      }
    }
    if (this.x0 > this.x1) [this.x0, this.y0, this.x1, this.y1] = [tx0, ty0, tx1, ty1];
    else [this.x0, this.y0, this.x1, this.y1] = [Math.min(this.x0, tx0), Math.min(this.y0, ty0), Math.max(this.x1, tx1), Math.max(this.y1, ty1)];
    this.rows(ty0, ty1);
  }

  /** Prints a wave stands over (`top`: how high it is there) are gone, by the quarter metre. */
  private rinse(tiles: ReadonlyTiles, top: (x: number, y: number) => number): void {
    const B = T.res / 4;
    for (let by = Math.floor(this.y0 / B) * B; by <= this.y1; by += B) for (let bx = Math.floor(this.x0 / B) * B; bx <= this.x1; bx += B) {
      let any = false;
      for (let ty = by; ty < by + B && !any; ty++) for (let tx = bx; tx < bx + B; tx++) if (this.data[((ty & M) * S + (tx & M)) * TRACK_BYTES]) any = true;
      if (!any) continue;
      const x = (bx + B / 2) / T.res;
      const y = (by + B / 2) / T.res;
      if (tiles.ground(x, y) >= top(x, y)) continue;
      for (let ty = by; ty < by + B; ty++) for (let tx = bx; tx < bx + B; tx++) this.data.fill(0, ((ty & M) * S + (tx & M)) * TRACK_BYTES, ((ty & M) * S + (tx & M)) * TRACK_BYTES + TRACK_BYTES);
      this.rows(by, by + B - 1);
    }
  }

  /** Every print loses a step of depth; once none is left the map is known empty and fading stops. */
  private fade(): void {
    if (this.x0 > this.x1) return;
    let any = false;
    for (let ty = this.y0; ty <= this.y1; ty++) {
      const row = (ty & M) * S;
      for (let tx = this.x0; tx <= this.x1; tx++) {
        const i = (row + (tx & M)) * TRACK_BYTES;
        const a = this.data[i] ?? 0;
        const b = this.data[i + 1] ?? 0;
        const c = this.data[i + 2] ?? 0;
        if (a === 0 && b === 0 && c === 0) continue;
        this.data[i] = Math.max(0, a - FADE);
        this.data[i + 1] = Math.max(0, b - FADE);
        this.data[i + 2] = Math.max(0, c - FADE);
        any = true;
      }
    }
    this.rows(this.y0, this.y1);
    if (!any) this.x0 = this.y0 = 1, this.x1 = this.y1 = 0;
  }

  /** Moves the window with the eye in snaps; prints that fall out of it are wiped, as their texels now stand for new ground. */
  private follow(eyeX: number, eyeY: number): void {
    const nx = Math.floor((eyeX * T.res) / T.snap) * T.snap - S / 2;
    const ny = Math.floor((eyeY * T.res) / T.snap) * T.snap - S / 2;
    if (this.placed && nx === this.ox && ny === this.oy) return;
    if (this.placed && this.x0 <= this.x1) {
      for (let ty = this.y0; ty <= this.y1; ty++) {
        const out = ty < ny || ty > ny + M;
        const row = (ty & M) * S;
        for (let tx = this.x0; tx <= this.x1; tx++) if (out || tx < nx || tx > nx + M) this.data.fill(0, (row + (tx & M)) * TRACK_BYTES, (row + (tx & M)) * TRACK_BYTES + TRACK_BYTES);
      }
      this.rows(this.y0, this.y1);
      [this.x0, this.y0, this.x1, this.y1] = [Math.max(this.x0, nx), Math.max(this.y0, ny), Math.min(this.x1, nx + M), Math.min(this.y1, ny + M)];
    }
    this.placed = true;
    this.ox = nx;
    this.oy = ny;
  }

  private rows(y0: number, y1: number): void {
    const a = y0 & M;
    const b = y1 & M;
    if (y1 - y0 >= M || a > b) (this.lo = 0), (this.hi = M);
    else (this.lo = Math.min(this.lo, a)), (this.hi = Math.max(this.hi, b));
  }
}
