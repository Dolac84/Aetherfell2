// Bridge ends meet the land: ground level with each ramp's foot, and nothing painted under a deck (chunks and near ground share it).
import { CHUNK_SIZE } from '../../types';
import { CONTENT } from '../../content';
import { dug, spanLocal, type Span } from './decks';
import { spansIn } from './crossings';
import type { Terrain } from './terrain';

/** Is (x, y) under a span's deck (between its ends, inside its width)? Nothing is painted there: no way runs under a bridge. */
export function underDeck(spans: readonly Span[], x: number, y: number): boolean {
  for (const s of spans) {
    if (s.kind !== 'bridge') continue;
    const { u, v } = spanLocal(s, x, y);
    if (u >= s.c0 && u < s.c1 + 1 && v >= s.l0 && v < s.l1 + 1) return true;
  }
  return false;
}

/**
 * Ground `g` at (x, y) with every span's ends made level with its ramp's foot (`top - 1`): under the ramp, easing off under the deck's
 * first metre, `approach.flat` m out along the way and a metre past each side, easing back to the land over `blend` m.
 * A harbour's water is dug out here too (decks.ts `dug`). So walking onto a bridge is a level step onto its ramp, never a dip or a hump.
 */
export function approachGround(spans: readonly Span[], x: number, y: number, g: number): number {
  const A = CONTENT.world.water.approach;
  const ease = (t: number): number => (t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t));
  for (const s of spans) {
    if (s.kind !== 'bridge') {
      g = dug(s, x, y, g);
      continue;
    }
    const { u, v } = spanLocal(s, x, y);
    const wv = ease(Math.max(s.l0 - 1 - v, v - (s.l1 + 2), 0) / A.blend);
    if (wv <= 0) continue;
    for (let e = 0; e < 2; e++) {
      if (!s.ramps[e]) continue;
      // Metres out from the ramp's foot (negative: under the ramp, then the deck).
      const out = e === 0 ? s.c0 - 1 - u : u - (s.c1 + 2);
      const wu = out > A.flat ? ease((out - A.flat) / A.blend) : ease(-out - 1);
      if (wu > 0) g += (s.top - 1 - g) * wu * wv;
    }
  }
  return g;
}

const nearBy = new WeakMap<Terrain, Map<number, Span[]>>();

/** The spans whose ends' level ground may reach the chunk-sized square holding (x, y), cached per square. */
export function spansNear(land: Terrain, x: number, y: number): Span[] {
  let m = nearBy.get(land);
  if (!m) nearBy.set(land, (m = new Map()));
  const cx = Math.floor(x / CHUNK_SIZE), cy = Math.floor(y / CHUNK_SIZE);
  const k = (cx + 32768) * 65536 + (cy + 32768);
  let list = m.get(k);
  if (!list) {
    if (m.size > 4096) m.clear();
    const A = CONTENT.world.water.approach;
    const r = A.flat + A.blend + 3;
    list = spansIn(land, cx * CHUNK_SIZE - r, cy * CHUNK_SIZE - r, (cx + 1) * CHUNK_SIZE + r, (cy + 1) * CHUNK_SIZE + r);
    m.set(k, list);
  }
  return list;
}

/** Ground `g` at (x, y) with the spans round it levelled into (near ground and chunks alike). */
export function nearGround(land: Terrain, x: number, y: number, g: number): number {
  const sp = spansNear(land, x, y);
  return sp.length ? approachGround(sp, x, y, g) : g;
}
