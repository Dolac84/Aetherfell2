// The paperdoll's figure: your own body sprite in what you wear and hold, big, turned by wheel or drag, and pointable part by part
import type { ArtDef, Entity } from '../../types';
import { CONTENT, thingDef } from '../../content';
import { ArtSprites } from '../entities/artSprites';
import { VIEW_DIRS } from '../entities/assembler';
import type { Sprite } from '../entities/sprites';
import { codeColour } from '../spriteInk';

/** The side it is first seen from: facing you. */
const FRONT = 2;
/** Gold rim drawn round the body part under the pointer. */
const RIM = [255, 214, 120] as const;

/**
 * The same assembler and gear-on-body pictures everyone else sees you as, painted big and pixel
 * sharp. Each pixel knows the body part (or hand) it shows (Sprite.wear), so pointing at the figure
 * points at what is worn there. Repainted only when the picture, the side or the pointed part changes.
 */
export class DollFigure {
  /** Painted finer than in the world (three times, by default), so the figure is big and still detailed. */
  private readonly art: ArtSprites;
  private dir = FRONT;
  private last: Sprite | null = null;
  private lastKey = '';
  private lastColours: Uint32Array | null = null;
  /** Where the last picture went on the canvas: offset and whole-pixel scale. */
  private ox = 0;
  private oy = 0;
  private k = 1;
  /** The body part to light up (pointed at, or about to receive a dropped piece). */
  hover: string | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, detail = 3) {
    this.art = new ArtSprites(detail, false);
  }

  /** One step round (wheel notch or a drag across); +1 turns it clockwise seen from above. */
  turn(step: number): void {
    this.dir = (((this.dir + step) % VIEW_DIRS) + VIEW_DIRS) % VIEW_DIRS;
  }

  /** Show it facing you again (the window opened). */
  reset(): void {
    this.dir = FRONT;
    this.last = null;
    this.lastKey = '';
  }

  /** The body part (region id or the hand slot) under this screen point, or null over empty space. */
  partAt(x: number, y: number): string | null {
    const s = this.last;
    if (!s?.wear || !s.wearIds) return null;
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || x < r.left || y < r.top || x > r.right || y > r.bottom) return null;
    const cx = ((x - r.left) / r.width) * this.canvas.width;
    const cy = ((y - r.top) / r.height) * this.canvas.height;
    const px = Math.floor((cx - this.ox) / this.k);
    const py = Math.floor((cy - this.oy) / this.k);
    // Forgiving: the nearest part within a couple of pixels, so thin limbs are easy to hit.
    for (let rad = 0; rad <= 2; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        const sx = px + dx;
        const sy = py + dy;
        if (sx < 0 || sy < 0 || sx >= s.w || sy >= s.h) continue;
        const code = s.wear[sy * s.w + sx] ?? 0;
        if (code) return s.wearIds[code - 1] ?? null;
      }
    }
    return null;
  }

  paint(e: Entity): void {
    const id = thingDef(CONTENT, e.def).sprite;
    const bare = id ? (CONTENT.art[id] as ArtDef | undefined) : undefined;
    if (!id || !bare) return;
    const { sprite: s, colours } = this.art.pick(e, id, bare, { dir: this.dir }, performance.now() / 1000);
    const key = `${this.dir}|${this.hover ?? ''}`;
    if (s === this.last && key === this.lastKey && colours === this.lastColours) return;
    this.last = s;
    this.lastColours = colours;
    this.lastKey = key;
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    // Whole pixels only, feet on the floor, the body filling the height (a long held item may run off the sides).
    const k = Math.max(1, Math.floor((H - 4) / s.h));
    this.k = k;
    this.ox = Math.floor((W - s.w * k) / 2);
    this.oy = H - 2 - s.h * k;
    const lit = this.hover && s.wearIds ? s.wearIds.indexOf(this.hover) + 1 : 0;
    const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= s.w || y >= s.h ? 0 : (s.wear?.[y * s.w + x] ?? 0));
    const img = g.createImageData(W, H);
    const d = img.data;
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        const o = y * s.w + x;
        let c = s.px[o] ?? 0;
        if (!c) continue;
        if (s.code?.[o]) c = codeColour(s.code[o] ?? 0, colours);
        let rgb = [c & 255, (c >>> 8) & 255, (c >>> 16) & 255];
        if (lit && at(x, y) === lit) {
          // The pointed part glows; its edge is traced in gold.
          const edge = at(x - 1, y) !== lit || at(x + 1, y) !== lit || at(x, y - 1) !== lit || at(x, y + 1) !== lit;
          rgb = edge ? [...RIM] : rgb.map((v) => v * 1.25 + 24);
        } else if (lit) rgb = rgb.map((v) => v * 0.7);
        for (let j = 0; j < k; j++) {
          for (let i = 0; i < k; i++) {
            const q = ((this.oy + y * k + j) * W + this.ox + x * k + i) * 4;
            if (q < 0 || q >= d.length || this.ox + x * k + i >= W || this.ox + x * k + i < 0) continue;
            d[q] = Math.min(255, rgb[0] ?? 0);
            d[q + 1] = Math.min(255, rgb[1] ?? 0);
            d[q + 2] = Math.min(255, rgb[2] ?? 0);
            d[q + 3] = 255;
          }
        }
      }
    }
    g.putImageData(img, 0, 0);
  }
}
