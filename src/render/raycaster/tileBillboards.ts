import type { ArtDef, Chunk, ReadonlyTiles } from '../../types';
import { CHUNK_SIZE, packKey } from '../../types';
import { CONTENT } from '../../content';
import { TILES } from '../../content/tiles';
import { rhash } from '../color';
import { missingSprite } from '../entities/sprites';
import type { Sprite } from '../entities/sprites';
import type { DrawnBody } from '../vfx/crumble';
import { ArtBank, artVariants, NOT_YET, artPaintNear, assemble, thinned } from '../entities/assembler';
import { viewBand } from '../entities/bodyPaint';
import { artColours } from '../entities/artGrow';
import { type Still, STILL, crowdOf, fineness, nearShare, newStill, nextSide } from './stillness';
import { type FloraYear, yearLook, yearStep } from './floraYear';

/** Trees and rocks are drawn as pictures out to this distance (m)... */
export const FLORA_RANGE = 90;
/** ...fading out (dithered) from here, while the far terrain's treetops rise in over the same band. */
export const FLORA_FADE = 62;
/** Distance by which the far terrain's canopy is at full height. */
export const CANOPY_FULL = FLORA_RANGE + 14;
/** Past this distance (m) a thing with more than 8 sides shows every other one: they differ by less than a pixel there, and half the pictures fit the atlas. */
export const FLORA_FULL_SIDES = 24;

export interface TileBillboard {
  /** The frame it was last drawn in (render/entities/cullFade.ts). */
  cullFrame?: number;
  /** The tile kind it was grown for: a changed tile (felled, burnt) is not faded out, it crumbles. */
  kind: number;
  x: number;
  y: number;
  z: number;
  /** The picture for the side the camera sees now (set just before each draw). */
  sprite: Sprite;
  scale: number;
  chunk: Chunk;
  idx: number;
  /** Its grown individual (null only for a tile whose form is missing). */
  bank: ArtBank | null;
  /** Which way it was set down (radians). */
  yaw: number;
  /** Its own colours for the picture's colour regions (null for a picture without regions). */
  colours: Uint32Array | null;
  /** Its own colours before the year turns them, and its individual (0..variants-1). */
  own: Uint32Array | null;
  variant: number;
  /** Snow lying on what faces up of it, 0..1. */
  snow: number;
  /** Its own light/colour cast, 0..255 per channel (255 = none). */
  tint: { r: number; g: number; b: number };
  /** Drawn out to this distance; small things stop sooner than trees. */
  range: number;
  /** Share of its height its top bends in a full wind (its tile's `sway`). */
  sway: number;
  /** The look-down view shown last (-1 = none yet), held until the view is clearly past the line to the next. */
  band: number;
  /** Side and view of `sprite` (side × 8 + band), or -1: while they stay the same the picture is not looked up again. */
  shown: number;
  /** How it stands, for a form that keeps still as you walk round it (null: it turns to face the eye), and which pictures `next` and `cast` are (as `shown`). */
  still: Still | null;
  nextShown: number;
  castShown: number;
}

interface ChunkFlora {
  chunk: Chunk;
  version: number;
  /** Step of the year its colours were worked out for. */
  step: number;
  items: TileBillboard[];
  /** The pass over the woods it was last asked for in. */
  used: number;
}

const NO_FLORA: Pick<ChunkFlora, 'items'> = { items: [] };

/** How far a thing of this height is worth drawing: small plants up close, trees and tall stones to the full range. */
function rangeFor(height: number): number {
  return Math.min(FLORA_RANGE, 26 + height * 22);
}

/** Which side (in sides, not rounded) of a thing set down at `yaw` is seen looking along (vx, vy); `turn`: which way the screen's right lies. */
function turnedBy(yaw: number, vx: number, vy: number, turn: number, sides: number): number {
  const ox = turn > 0 ? -vy : vy;
  const oy = turn > 0 ? vx : -vx;
  const ca = Math.cos(yaw);
  const sa = Math.sin(yaw);
  return (Math.atan2(-ox * sa + oy * ca, ox * ca + oy * sa) / (Math.PI * 2)) * sides;
}

/**
 * Billboards for tiles that have a sprite (trees, bushes, rocks, standing stones, reeds…), read
 * from live tiles and cached per chunk until the chunk changes. Each is one of several individuals
 * grown from the tile's form (content/forms.ts), set down at its own angle, size and tint, and
 * drawn from the side the camera sees. They fade with distance so trees hand over smoothly to the
 * far terrain's treetops instead of popping in.
 */
export class TileBillboards {
  /** Which way the sun or moon stands (its level part, of length 1). */
  readonly light = { x: 0, y: -1 };
  private cache = new Map<number, ChunkFlora>();
  /** Grown individuals by form, variant and screen handedness. */
  private banks = new Map<string, ArtBank>();
  /** Draw range per form (from the height of its first individual). */
  private ranges = new Map<string, number>();
  private hand = 1;
  private pass = 0;
  /** Still things this frame near enough to be solid, and how thick that makes the wood (stillness.ts). */
  private stills = 0;
  private crowd = 0;
  /** A chunk has taken the year's new colours this frame. */
  private turned = false;

  private bank(formId: string, form: ArtDef, variant: number, keep: readonly number[] | null): ArtBank {
    const key = `${formId}|${variant}|${this.hand}|${keep?.join() ?? ''}`;
    let b = this.banks.get(key);
    if (!b) {
      const asm = assemble(formId, form, variant);
      const whole = new ArtBank(asm, this.hand, undefined, true, true, true);
      b = keep ? new ArtBank(thinned(asm, keep), this.hand, undefined, true, true, true) : whole;
      this.banks.set(key, b);
      if (!this.ranges.has(formId)) this.ranges.set(formId, rangeFor(whole.top));
    }
    return b;
  }

  /** The billboard last drawn on tile (x, y), as it looked then (a broken fence crumbles from it); null if none. */
  at(x: number, y: number): DrawnBody | null {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    const idx = (y - cy * CHUNK_SIZE) * CHUNK_SIZE + (x - cx * CHUNK_SIZE);
    const t = this.cache.get(packKey(cx, cy))?.items.find((b) => b.idx === idx);
    return t ? { x: t.x, y: t.y, z: t.z, sprite: t.sprite, scale: t.scale, flip: false, colours: t.colours } : null;
  }

  /** Colours, leaves and snow of a chunk's plants as the year has them now. */
  private turn(tiles: ReadonlyTiles, items: readonly TileBillboard[], year: FloraYear | null): void {
    for (const t of items) {
      const id = TILES[t.kind]?.sprite ?? '';
      const form = CONTENT.art[id];
      if (!form) continue;
      const x = Math.floor(t.x);
      const y = Math.floor(t.y);
      const look = year && t.own ? yearLook(form, t.own, year, tiles.heat(x, y) - year.warmth, rhash(x, y, 10)) : null;
      t.colours = look?.colours ?? t.own;
      t.snow = year ? tiles.shown('snow', x, y) / 255 : 0;
      const bank = this.bank(id, form, t.variant, look?.keep ?? null);
      if (bank !== t.bank) (t.bank = bank), (t.shown = t.nextShown = t.castShown = -1);
      t.range = this.ranges.get(id) ?? FLORA_RANGE;
    }
  }

  /** How `t` keeps still seen from `d` m off: its solid pixels near, the side its card melts to far off, and the side its shadow is cast by. */
  private keepStill(t: TileBillboard, s: Still, turned: number, side: number, band: number, d: number, turn: number): void {
    const { bank } = t;
    if (!bank) return;
    artPaintNear(d);
    const off = d * fineness(bank.asm.ppm);
    s.near = nearShare(off, this.crowd || 1);
    if (off < STILL.far) this.stills += Math.min(1, (s.points?.n ?? 0) / STILL.full);
    s.turn.x = Math.cos(t.yaw);
    s.turn.y = Math.sin(t.yaw);
    // As the year thins it the last ones stay until the new are made.
    if (off < STILL.ask) s.points = bank.points() ?? s.points;
    /** Its picture from there, or null while that is still being painted. */
    const ask = (a: number, b: number): Sprite | null => {
      const p = bank.sprite('idle', 0, a, 0, b);
      return bank.stoodIn || p === NOT_YET ? null : p;
    };
    const next = nextSide(turned, bank.nviews);
    s.odd = side % 2 === 1;
    // A stand-in from another side melts into nothing: it is whole until its own picture comes.
    s.share = s.near < 1 && t.shown >= 0 ? next.share : 0;
    if (s.share <= 0) s.next = null;
    else if (next.side * 8 + band !== t.nextShown || !s.next) (s.next = ask(next.side, band)), (t.nextShown = next.side * 8 + band);
    // Its shadow keeps still too: it is the shadow of the side the light sees, wherever you stand.
    const lit = Math.round(turnedBy(t.yaw, -this.light.x, -this.light.y, turn, bank.nviews));
    if (lit * 8 + band !== t.castShown || !s.cast) {
      const cast = ask(lit, band);
      if (cast) (s.cast = cast), (t.castShown = lit * 8 + band), (s.castAlong = Math.atan2(-this.light.y, -this.light.x));
    }
  }

  private chunkFlora(tiles: ReadonlyTiles, cx: number, cy: number, year: FloraYear | null): Pick<ChunkFlora, 'items'> {
    // Only loaded ground: the world builds chunks ahead a few a step (rules.chunks); building here stalled whole frames.
    const c = tiles.peekChunk(cx, cy);
    if (!c) return NO_FLORA;
    const k = packKey(cx, cy);
    const step = year ? yearStep(year.phase) : -1;
    const hit = this.cache.get(k);
    if (hit) hit.used = this.pass;
    if (hit && hit.chunk === c && hit.version === c.version) {
      // One chunk a frame, so a wood turns tree by tree and no frame pays for all of it.
      if (hit.step !== step && !this.turned) (this.turned = true), (hit.step = step), this.turn(tiles, hit.items, year);
      return hit;
    }
    const items: TileBillboard[] = [];
    // Rebuilt (rain wets a tile, a door opens): unchanged tiles keep their object, so they don't count as culled (cullFade.ts).
    const prev = hit ? new Map(hit.items.map((t) => [t.idx, t])) : null;
    for (let j = 0; j < CHUNK_SIZE; j++) {
      for (let i = 0; i < CHUNK_SIZE; i++) {
        const idx = j * CHUNK_SIZE + i;
        const info = TILES[c.kind[idx] ?? 0];
        if (!info?.sprite) continue;
        const x = cx * CHUNK_SIZE + i;
        const y = cy * CHUNK_SIZE + j;
        const jx = (rhash(x, y, 1) - 0.5) * 0.4;
        const jy = (rhash(x, y, 2) - 0.5) * 0.4;
        const form = CONTENT.art[info.sprite];
        let variant = 0;
        let sprite: Sprite = NOT_YET;
        let scale = 1;
        let colours: Uint32Array | null = null;
        if (form) {
          colours = artColours(form, Math.floor(rhash(x, y, 9) * 0x7fffffff));
          variant = Math.floor(rhash(x, y, 3) * artVariants(form));
          scale = 1 + (rhash(x, y, 4) - 0.5) * 2 * (form.vary ?? 0.12);
        } else sprite = missingSprite();
        // Each one a touch warmer, cooler, lighter or darker than its neighbours.
        const tint = { r: 255 - rhash(x, y, 6) * 26, g: 255 - rhash(x, y, 7) * 18, b: 255 - rhash(x, y, 8) * 30 };
        const it: TileBillboard = { kind: c.kind[idx] ?? 0, x: x + 0.5 + jx, y: y + 0.5 + jy, z: tiles.ground(x + 0.5, y + 0.5), sprite, scale, chunk: c, idx, bank: null, yaw: rhash(x, y, 5) * Math.PI * 2, colours, own: colours, variant, snow: 0, tint, range: FLORA_RANGE, sway: info.sway ?? 0, band: -1, shown: -1, still: form?.still ? (prev?.get(idx)?.still ?? newStill()) : null, nextShown: -1, castShown: -1 };
        const old = prev?.get(idx);
        items.push(old && old.kind === it.kind ? Object.assign(old, it) : it);
      }
    }
    this.turn(tiles, items, year);
    const entry = { chunk: c, version: c.version, step, items, used: this.pass };
    this.cache.set(k, entry);
    // Only woods left behind go: a tree in view given a new object would lose its shadow and grow it again.
    if (this.cache.size > 400) for (const [key, f] of this.cache) if (f.used < this.pass - 600) this.cache.delete(key);
    return entry;
  }

  /**
   * Calls `fn` for every tile billboard within its range of the camera and in front of it, with its
   * fade (1 = solid, towards 0 = mostly see-through) and whether it is burning. (rx, ry) is the
   * camera's right vector: it says which way round the screen is, so each object shows the right side.
   */
  each(tiles: ReadonlyTiles, camX: number, camY: number, camZ: number, fx: number, fy: number, rx: number, ry: number, year: FloraYear | null, fn: (b: TileBillboard, fade: number, burning: boolean) => void): void {
    this.turned = false;
    this.pass++;
    if (this.stills) this.crowd = crowdOf(this.stills, this.crowd);
    this.stills = 0;
    const hand = -ry * fx + rx * fy < 0 ? -1 : 1;
    if (hand !== this.hand) {
      // Mirrored screen: the cached objects point at pictures painted the other way round.
      this.hand = hand;
      this.cache.clear();
    }
    if (this.banks.size > 1500) this.banks.clear();
    // Which way the right vector turns from forward: the same turn gives each object's own "right".
    const turn = fx * ry - fy * rx > 0 ? 1 : -1;
    const camCx = Math.floor(camX / CHUNK_SIZE);
    const camCy = Math.floor(camY / CHUNK_SIZE);
    const R = Math.ceil(FLORA_RANGE / CHUNK_SIZE);
    const span = FLORA_RANGE - FLORA_FADE;
    for (let cy = camCy - R; cy <= camCy + R; cy++) {
      for (let cx = camCx - R; cx <= camCx + R; cx++) {
        // Skip whole chunks behind the camera.
        const mx = (cx + 0.5) * CHUNK_SIZE - camX;
        const my = (cy + 0.5) * CHUNK_SIZE - camY;
        if (mx * fx + my * fy < -CHUNK_SIZE) continue;
        if (mx * mx + my * my > (FLORA_RANGE + CHUNK_SIZE) * (FLORA_RANGE + CHUNK_SIZE)) continue;
        for (const t of this.chunkFlora(tiles, cx, cy, year).items) {
          const dx = t.x - camX;
          const dy = t.y - camY;
          // A crown reaches over you when its trunk is already behind; a flat picture there is not seen.
          if (dx * fx + dy * fy < (t.still?.points ? -t.still.points.reach * t.scale : 0.25)) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 > t.range * t.range) continue;
          // Trees hand over to the far canopy over the fixed band; smaller things fade over the last part of their range.
          const fadeFrom = t.range >= FLORA_RANGE ? FLORA_FADE : t.range * 0.7;
          const fade = d2 <= fadeFrom * fadeFrom ? 1 : 1 - (Math.sqrt(d2) - fadeFrom) / (t.range >= FLORA_RANGE ? span : t.range - fadeFrom);
          if (t.bank) {
            const d = Math.sqrt(d2) || 1;
            // How steeply the eye looks down on its middle picks how far down it is painted from.
            const elev = Math.atan2(camZ - t.z - t.bank.top * t.scale * 0.5, d);
            if (t.bank.bands > 1) t.band = viewBand(elev, t.band);
            const band = Math.max(0, t.band);
            const n = t.bank.nviews;
            let side = 0;
            let turned = 0;
            if (n > 1) {
              // The side seen: the object's facing measured against the line from the camera to it.
              const step = n > 8 && d > FLORA_FULL_SIDES ? 2 : 1;
              turned = turnedBy(t.yaw, dx / d, dy / d, turn, n);
              side = (((Math.round(turned / step) * step) % n) + n) % n;
            }
            const shown = side * 8 + band;
            if (shown !== t.shown) {
              artPaintNear(d);
              // As the year turns it to other pictures, the last one stays until the new is painted.
              const made = t.bank.sprite('idle', 0, side, 0, band);
              if (made !== NOT_YET) t.sprite = made;
              t.shown = t.bank.stoodIn ? -1 : shown;
            }
            if (t.still && t.sprite !== NOT_YET) this.keepStill(t, t.still, turned, side, band, d, turn);
          }
          if (t.sprite === NOT_YET) continue;
          fn(t, fade, (t.chunk.fire[t.idx] ?? 0) > 0);
        }
      }
    }
  }
}
