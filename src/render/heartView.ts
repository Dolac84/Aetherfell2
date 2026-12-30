// What the hearts of the wonders change in the view: which wonders stand withered, the line of light where each heart stops reaching, and the lights carried off from their towers.
import type { SimState } from '../types';
import { CONTENT, thingDef } from '../content';
import { reachOf } from '../sim/hearts';
import { FAR_LIGHT } from './lighting';
import { cellKey } from './gpu/gpuFarForms';

/** The size of a region (m). */
const REGION = 256;
/** Most hearts drawn at once (the nearest edges; the nearest lights). */
export const HEARTS_DRAWN = 4;

export interface HeartView {
  /** Wonders (by place key) without their heart. The same set until one changes. */
  spent: ReadonlySet<number>;
  /** x, y, reach for each heart that reaches out (reach 0: no more), and the colour of its edge. */
  edges: Float32Array;
  edgeCols: Float32Array;
  /** Hearts out of their seats, as far lights (lighting.ts `FAR_LIGHT.stride`). */
  glows: Float32Array;
  count: number;
}

export function heartViews(): (state: SimState, x: number, y: number) => HeartView {
  const v = { spent: new Set<number>() as ReadonlySet<number>, edges: new Float32Array(HEARTS_DRAWN * 3), edgeCols: new Float32Array(HEARTS_DRAWN * 3), glows: new Float32Array(HEARTS_DRAWN * FAR_LIGHT.stride), count: 0 };
  let was = '';
  return (state, x, y) => {
    v.edges.fill(0);
    v.count = 0;
    const all = state.hearts;
    if (!all?.length || CONTENT.realms[state.realm]?.ground !== 'surface') return v;
    const gone = all.filter((h) => h.seat && (h.away || h.lost)).map((h) => cellKey(Math.floor((h.seat?.cx ?? 0) / REGION), Math.floor((h.seat?.cy ?? 0) / REGION)));
    if (gone.join() !== was) (was = gone.join()), (v.spent = new Set(gone));
    const near = all.filter((h) => !h.lost).map((h) => ({ h, d: Math.hypot(h.x - x, h.y - y), reach: reachOf(CONTENT, h) }));
    near.sort((a, b) => a.d - b.d);
    for (const { h } of near) {
      const l = thingDef(CONTENT, h.thing).light;
      if (h.away && l && v.count < HEARTS_DRAWN) v.glows.set([h.x, h.y, h.z + (l.at ?? 1), l.radius, l.r * 2, l.g * 2, l.b * 2], v.count++ * FAR_LIGHT.stride);
    }
    near
      .filter((o) => o.reach > 0)
      .sort((a, b) => Math.abs(a.d - a.reach) - Math.abs(b.d - b.reach))
      .slice(0, HEARTS_DRAWN)
      .forEach(({ h, reach }, i) => {
        const l = thingDef(CONTENT, h.thing).light;
        const top = Math.max(l?.r ?? 1, l?.g ?? 1, l?.b ?? 1, 0.01);
        v.edges.set([h.x, h.y, reach], i * 3);
        v.edgeCols.set([(l?.r ?? 1) / top, (l?.g ?? 1) / top, (l?.b ?? 1) / top], i * 3);
      });
    return v;
  };
}
