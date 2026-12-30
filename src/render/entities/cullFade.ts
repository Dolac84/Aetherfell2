// culled billboards (out of view, behind walls) dissolve over a moment, and shadows come back the same way
import type { Still } from '../raycaster/stillness';
import type { Sprite } from './sprites';

/** Seconds a shadow takes to dissolve or to come in; a frame counts for at most `most` s of it, so a hitch never makes one pop. */
export const CULL_FADE = { time: 0.4, most: 0.1 } as const;

/** Share of the fade that passes from time `from` to `to`. */
export function fadeStep(from: number, to: number): number {
  return Math.min(CULL_FADE.most, Math.max(0, to - from)) / CULL_FADE.time;
}

/** Anything drawn that lasts between frames (a grown tree, an entity's drawn record): enough to draw it again as it was. */
export interface CullKey {
  x: number;
  y: number;
  z: number;
  sprite: Sprite;
  scale: number;
  flip?: boolean;
  colours: Uint32Array | null;
  snow?: number;
  still?: Still | null;
  /** Its own colour cast, 0..255 per channel. */
  tint?: { r: number; g: number; b: number };
  /** The frame it was last drawn in and how faded it was then. */
  cullFrame?: number;
  cullFade?: number;
  /** How much of its shadow stands (0 to 1). */
  cast?: number;
}

interface Fading {
  key: CullKey;
  /** The entity it shows (-1: a tile's picture). */
  id: number;
  from: number;
}

/**
 * Remembers what was drawn last frame (by reference: nothing is copied). Whatever is not drawn again this frame is
 * handed back for CULL_FADE.time s with how much of it is left, so its picture and shadow dissolve together. Drawn
 * again, its picture is whole at once and its shadow comes in from however much of it still stood.
 */
export class CullFade {
  private frame = 0;
  private last: CullKey[] = [];
  private lastIds: number[] = [];
  private cur: CullKey[] = [];
  private curIds: number[] = [];
  private fading: Fading[] = [];
  private time = 0;
  private step = 0;

  begin(time: number): void {
    this.frame++;
    // The very first picture has every shadow whole.
    this.step = this.frame === 1 ? 1 : fadeStep(this.time, time);
    this.time = time;
    [this.last, this.cur] = [this.cur, this.last];
    [this.lastIds, this.curIds] = [this.curIds, this.lastIds];
    this.cur.length = 0;
    this.curIds.length = 0;
  }

  /** `key` (entity `id`, or -1 for a tile) was drawn this frame at `fade`; returns how strong its shadow is. */
  drawn(key: CullKey, id: number, fade: number): number {
    key.cullFrame = this.frame;
    key.cullFade = fade;
    this.cur.push(key);
    this.curIds.push(id);
    key.cast = Math.min(1, (key.cast ?? 0) + this.step);
    return key.cast * fade;
  }

  /** After everything drawn: each culled thing still dissolving, with how much of its picture and shadow is left. `alive` may move it. */
  end(alive: (key: CullKey, id: number) => boolean, out: (key: CullKey, fade: number, shade: number, id: number) => void): void {
    const f = this.frame;
    for (let i = 0; i < this.last.length; i++) {
      const key = this.last[i];
      if (key && key.cullFrame !== f) this.fading.push({ key, id: this.lastIds[i] ?? -1, from: this.time });
    }
    let n = 0;
    for (const r of this.fading) {
      if (r.key.cullFrame === f) continue;
      const k = 1 - (this.time - r.from) / CULL_FADE.time;
      const fade = r.key.cullFade ?? 1;
      r.key.cast = k > 0 && alive(r.key, r.id) ? Math.min(k, r.key.cast ?? 0) : 0;
      if (r.key.cast <= 0) continue;
      this.fading[n++] = r;
      out(r.key, k * fade, r.key.cast * fade, r.id);
    }
    this.fading.length = n;
  }
}
