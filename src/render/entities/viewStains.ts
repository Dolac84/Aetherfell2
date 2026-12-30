// Blood and grime on the held item in first person: landed blows stain it toward the tip in runs and blotches; rain and water wash it off
import type { SimEvent, SimState } from '../../types';
import { CONTENT, thingDef } from '../../content';
import { VIEW_STAINS as V } from '../../content/viewStains';
import { VIEW_ART, acrossOf, alongOf, type HeldSprite } from './spriteWarp';

interface Dirt { blood: number; grime: number }

const TOP = V.levels - 1;
const made = new Map<string, HeldSprite>();

function hash(a: number, b: number): number {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
/** Smooth blotches about `cell` pixels across. */
function blotch(x: number, y: number, cell: number): number {
  const fx = x / cell;
  const fy = y / cell;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const u = fx - ix;
  const v = fy - iy;
  const s = (t: number): number => t * t * (3 - 2 * t);
  const a = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * s(u);
  const b = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * s(u);
  return a + (b - a) * s(v);
}

/** Paints `share` (0..1) of a stain colour over the striking end of a picture: blotches and runs, thickest at the tip. */
function stain(px: Uint32Array, from: HeldSprite, share: number, look: { colour: number; mix: number }, salt: number): void {
  if (share <= 0) return;
  const sr = (look.colour >> 16) & 255;
  const sg = (look.colour >> 8) & 255;
  const sb = look.colour & 255;
  const span = Math.max(0.01, from.tipLen - from.hold);
  for (let y = 0; y < VIEW_ART; y++) {
    for (let x = 0; x < VIEW_ART; x++) {
      const i = y * VIEW_ART + x;
      const c = px[i] as number;
      if (c >>> 24 < 128) continue;
      const t = (alongOf(x, y) - from.hold) / span;
      if (t <= 0) continue;
      const run = hash(Math.floor(acrossOf(x, y) * V.streaks * 4) + salt, 7.3);
      const near = Math.min(1, Math.max(0, (t - V.from[0]) / (V.from[1] - V.from[0])));
      const n = 0.65 * blotch(x + salt * 13, y, VIEW_ART / 10) + 0.35 * run;
      if (n > share * near * (2 - near) * 1.25) continue;
      const r = c & 255;
      const g = (c >> 8) & 255;
      const b = (c >> 16) & 255;
      // The stain takes the metal's own light and dark, so the shape still reads under it; thick spots clot darker.
      const l = (0.35 + (0.65 * (r + g + b)) / 765) * (1 - 0.35 * blotch(x, y + salt, VIEW_ART / 16));
      const m = look.mix;
      const R = r + (sr * l - r) * m;
      const G = g + (sg * l - g) * m;
      const B = b + (sb * l - b) * m;
      px[i] = ((c & 0xff000000) | (B << 16) | (G << 8) | R) >>> 0;
    }
  }
}

/** What each held item carries (by item id): changed by your blows, by rain and by water; the stained picture made per step. */
export class ViewStains {
  private readonly on = new Map<string, Dirt>();

  onEvent(e: SimEvent, state: SimState, localId: number): void {
    const held = state.entities.get(localId)?.actor?.weapon;
    if (!held) return;
    if (e.type === 'hit' && e.source === localId && e.dir && !e.blocked && !e.parried) {
      const t = state.entities.get(e.target);
      const bleeds = t ? thingDef(CONTENT, t.def).bleeds : false;
      this.add(held, bleeds ? 'blood' : 'grime', V.hit + e.damage * V.perDamage + (e.killed ? V.kill : 0));
    } else if (e.type === 'strike' && e.source === localId && CONTENT.materials[e.material]?.kick) this.add(held, 'grime', V.dig);
  }

  /** Rain under the open sky and water wash what is held. */
  step(held: string | null, dt: number, rain: boolean, water: boolean): void {
    const d = held ? this.on.get(held) : undefined;
    if (!d || (!rain && !water)) return;
    const k = (water ? V.water : V.rain) * dt;
    d.blood = Math.max(0, d.blood - k);
    d.grime = Math.max(0, d.grime - k);
  }

  /** How much blood and grime show on an item (0..1 each, in steps). */
  shown(held: string): [number, number] {
    const d = this.on.get(held);
    return d ? [Math.round(d.blood * TOP) / TOP, Math.round(d.grime * TOP) / TOP] : [0, 0];
  }

  /** The item's picture with what it carries painted on (the clean one when it carries nothing). */
  sprite(held: string, clean: HeldSprite): HeldSprite {
    const [b, g] = this.shown(held);
    if (b === 0 && g === 0) return clean;
    const key = `${held}|${b}|${g}`;
    let s = made.get(key);
    if (!s) {
      const px = clean.px.slice();
      stain(px, clean, g, V.grime, 3);
      stain(px, clean, b, V.blood, 11);
      made.set(key, (s = { ...clean, px }));
    }
    return s;
  }

  private add(held: string, kind: keyof Dirt, n: number): void {
    let d = this.on.get(held);
    if (!d) this.on.set(held, (d = { blood: 0, grime: 0 }));
    d[kind] = Math.min(1, d[kind] + n);
  }
}
