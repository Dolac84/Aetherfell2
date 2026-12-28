// The surf at a spot now: what it lifts and drags, what a wave runs over up the shore, and how much its roar drowns
import type { SimContext, Surf, SurfSpot, Vec2 } from '../types';
import { TICK_RATE, surfLift, surfNow, surfShove, surfSize, surfSpot, surfTop, surfWander, swellHeight } from '../types';
import { rainAt, skyOver } from '../content';

export type Shore = Pick<SimContext, 'state' | 'tiles' | 'content'>;

const at: SurfSpot = { d: 0, nx: 0, ny: 0, open: 0 };

function surfOf(c: Shore, x: number, y: number): Surf {
  const w = c.state.weather;
  const S = c.content.rules.sea;
  return surfNow(S.surf, swellHeight(S.swell, w.wind, rainAt(c.content.sky, w, x, y, 0)), c.state.tick / TICK_RATE);
}

/** The spot last asked about: one body asks for its lift, its wash and its drag in a row. */
const last: { tiles: unknown; tick: number; x: number; y: number; near: boolean } = { tiles: null, tick: 0, x: 0, y: 0, near: false };

function nearShore(c: Shore, x: number, y: number): boolean {
  if (last.tiles === c.tiles && last.tick === c.state.tick && last.x === x && last.y === y) return last.near;
  last.tiles = c.tiles;
  last.tick = c.state.tick;
  last.x = x;
  last.y = y;
  return (last.near = skyOver(c.content, c.state.realm) && surfSpot(c.tiles, c.content.rules.sea.surf, x, y, at));
}

/** How far the breaking waves lift the water here over its still level (m). */
export const breakers = (c: Shore, x: number, y: number): number => (nearShore(c, x, y) ? surfLift(c.content.rules.sea.surf, surfOf(c, x, y), x, y, at) : 0);

/** Land low enough by an open shore for these waves to reach: the surf there, or null (nearly everywhere, at once). */
function strand(c: Shore, x: number, y: number): Surf | null {
  const g = c.tiles.ground(x, y);
  if (g > 3) return null;
  const s = surfOf(c, x, y);
  return g < s.run && nearShore(c, x, y) && at.d <= 0 ? s : null;
}

/** How deep a wave washing up the shore stands over dry land here now (m; 0: none). */
export function washOver(c: Shore, x: number, y: number): number {
  const s = strand(c, x, y);
  return s ? Math.max(0, surfTop(c.content.rules.sea.surf, s, x, y, at.open) - c.tiles.ground(x, y)) : 0;
}

/** Whether the wave on the shore now wets this land at the top of its run. */
export function washed(c: Shore, x: number, y: number): boolean {
  const s = strand(c, x, y);
  return !!s && surfTop(c.content.rules.sea.surf, s, x, y, at.open, true) > c.tiles.ground(x, y);
}

/** Adds the surf's push at a spot to `out` (m/s); returns how high a crest breaks over it this very tick (m; 0: none does). */
export function surfDrag(c: Shore, x: number, y: number, out: Vec2): number {
  if (!nearShore(c, x, y)) return 0;
  const r = c.content.rules.sea.surf;
  const s = surfOf(c, x, y);
  const v = surfShove(r, s, x, y, at);
  out.x += at.nx * v;
  out.y += at.ny * v;
  const q = s.beat - surfWander(x, y) + Math.max(0, at.d) / r.length;
  if (at.d > s.breaks * 1.3 || Math.floor(q) === Math.floor(q - 1 / (r.period * TICK_RATE))) return 0;
  return s.lift * at.open * surfSize(Math.floor(q));
}

/** Broadside on to breaking waves, a hull takes them over her side: the waves' height here and how squarely she lies along them (0..1). */
export function broach(c: Shore, x: number, y: number, yaw: number): { height: number; beam: number } | null {
  if (!nearShore(c, x, y)) return null;
  const s = surfOf(c, x, y);
  return at.d > s.breaks * 1.5 ? null : { height: s.lift * at.open, beam: Math.abs(Math.sin(yaw) * at.nx - Math.cos(yaw) * at.ny) };
}

/** The share of a noise made here that is still heard over the surf. */
export function overSurf(c: Shore, x: number, y: number): number {
  if (c.tiles.ground(x, y) > 6 || !nearShore(c, x, y)) return 1;
  const r = c.content.rules.sea.surf;
  return 1 - r.drown * at.open * (1 - Math.abs(at.d) / r.reach) * Math.min(1, 0.25 + surfOf(c, x, y).lift);
}
