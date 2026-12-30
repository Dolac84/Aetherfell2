// How a travelling group gets from one spot to another by its kind's way: along the roads on foot, by the sea lanes from berth or beach in a ship, straight through the air
import type { Group, Landfall, Location, SimContext, Vec2 } from '../types';
import type { makeRng } from './rng';
import { below } from './trailMarks';
import { underRoute } from './world/underRoute';
import { roadVia } from './world/groupRoads';
import { outOf, seaRoad } from './world/ports';
import { openWater, overSea } from './world/seaLanes';

/** Two ships want this much room between where they lie (m). */
const ROOM = 45;

/** Where a ship of this kind comes in at a place; undefined: it is no ship of the sea, or cannot land there. */
export function landfall(ctx: SimContext, kind: string, l: Location): Landfall | undefined {
  const lands = ctx.content.groups[kind]?.ship?.lands;
  return (lands && l.falls?.[lands]) || undefined;
}

/** Whether a group of this kind goes by sea. */
export const seafaring = (ctx: SimContext, kind: string): boolean => ctx.content.groups[kind]?.ship?.lands !== undefined;

/** The points it goes by from a to b (none: straight there), or null: it cannot get there at all. */
export function route(ctx: SimContext, kind: string, a: Vec2, b: Vec2): Vec2[] | null {
  const { state, content } = ctx;
  if (seafaring(ctx, kind)) return seaRoad(state, a, b);
  if (content.groups[kind]?.way !== 'ground') return [];
  if (below(ctx, kind)) return underRoute(state.seed, a, b);
  return overSea(state.seed, a, b) ? null : (roadVia(state.seed, a, b) ?? []);
}

/** Whether some other ship lies, or is bound to lie, at this spot. */
export function spoken(ctx: SimContext, at: Vec2, but?: Group): boolean {
  for (const o of ctx.state.groups?.list ?? []) if (o !== but && !o.lost && seafaring(ctx, o.kind) && Math.hypot(o.to.x - at.x, o.to.y - at.y) < ROOM) return true;
  return false;
}

/** A spot of open water `out` metres off where a ship lies, that she can make straight from there; null: none found. */
export function offshore(ctx: SimContext, at: Vec2, out: readonly [number, number], r: ReturnType<typeof makeRng>): Vec2 | null {
  const from = outOf(ctx.state, at).at(-1) ?? at;
  for (let n = 0; n < 14; n++) {
    const a = r.range(0, Math.PI * 2);
    const d = r.range(out[0], out[1]) * (n < 7 ? 1 : 0.6);
    const p = { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d };
    if (openWater(ctx.state.seed, from, p)) return p;
  }
  return null;
}

/** A place of this kind's that it can land at, with nobody else lying there. */
export function berthFree(ctx: SimContext, kind: string, l: Location): boolean {
  const f = landfall(ctx, kind, l);
  return !!f && !spoken(ctx, f.at);
}
