// Prints feet leave in soft ground, kept where the world can read them: one store for every walker, filling in by the drawing's own rule (content/tracks.ts)
import type { Entity, SimContext, TrailPrint } from '../types';
import { TICK_RATE, packKey } from '../types';
import { SURFACES } from '../content/surfaces';
import { TRACKS } from '../content/tracks';

const LIFE = TRACKS.life * TICK_RATE;

/** How deep a print still is now (0 once filled in): its dent, fading over `TRACKS.life` as the drawing fades it. */
export function depthOf(p: TrailPrint, tick: number): number {
  return p.dent * Math.max(0, 1 - (tick - p.at) / LIFE);
}

/**
 * Every walking body pressing into ground that takes prints leaves one on each tile it steps onto (the same grounds,
 * wetness and lift rules as the picture), so a trail is there for any eye or nose to follow. Filled-in ones are swept away.
 */
export function pressTrails(ctx: SimContext): void {
  const { state, tiles, content } = ctx;
  const T = content.rules.senses.trail;
  const store = (state.trails ??= new Map());
  if (state.tick % T.sweep === 0) for (const [k, p] of store) if (depthOf(p, state.tick) <= 0 || p.realm !== state.realm) store.delete(k);
  for (const e of ctx.query.lively()) {
    if (e.dead || !e.actor || e.heldBy !== null || e.actor.aloft) continue;
    const tx = Math.floor(e.pos.x);
    const ty = Math.floor(e.pos.y);
    if (tx === Math.floor(e.prev.x) && ty === Math.floor(e.prev.y)) continue;
    if (Math.hypot(e.vel.x, e.vel.y) < TRACKS.slowest) continue;
    const g = tiles.ground(e.pos.x, e.pos.y);
    if (e.z - g > TRACKS.lift || state.volume.floorBelow(e.pos.x, e.pos.y, e.z + 0.1) > g + 0.05 || tiles.waterLevel(e.pos.x, e.pos.y) > g) continue;
    const pr = SURFACES[content.tiles[tiles.kind(e.pos.x, e.pos.y)]?.floor ?? '']?.print;
    if (!pr || (pr.wet && tiles.wet(e.pos.x, e.pos.y) <= TRACKS.wet)) continue;
    store.set(packKey(tx, ty), { by: e.id, at: state.tick, x: tx + 0.5, y: ty + 0.5, realm: state.realm, dent: pr.dent });
  }
}

/**
 * The freshest print within `reach` m of (x, y), left after tick `after`, still deep enough to read (`rules.senses.trail.faint`),
 * by a walker `follow` accepts. Prints are only ever looked for when a creature stops to think, never per tick.
 */
export function printNear(ctx: SimContext, x: number, y: number, reach: number, after: number, follow: (walker: Entity) => boolean): TrailPrint | undefined {
  const { state } = ctx;
  const store = state.trails;
  if (!store?.size || reach <= 0) return undefined;
  const faint = ctx.content.rules.senses.trail.faint;
  const r = Math.ceil(reach);
  let best: TrailPrint | undefined;
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (i * i + j * j > reach * reach) continue;
    const p = store.get(packKey(Math.floor(x) + i, Math.floor(y) + j));
    if (!p || p.at <= after || p.realm !== state.realm || (best && p.at <= best.at) || depthOf(p, state.tick) < faint) continue;
    const w = state.entities.get(p.by);
    if (w && !w.dead && follow(w)) best = p;
  }
  return best;
}
