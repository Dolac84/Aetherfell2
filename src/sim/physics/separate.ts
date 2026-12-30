// Bodies that overlap are pushed apart by weight, never into a wall of the ground or of the 3D layer (not even an edge of one).
import type { Entity, SimContext, ThingDef } from '../../types';
import { bodyOf, thingDef } from '../../content';
import { lyingOf } from '../rest';
import { MAX_STEP, still, topAt, volumeBlocked } from './physicsSystem';

export function separateBodies(ctx: SimContext): void {
  const { tiles, content } = ctx;
  const vol = ctx.state.volume;
  // Never shoved into a wall of the 3D layer (a crowd in a narrow hallway): caught inside one, a walker would climb out on top of it.
  // The whole footprint, as the body's own walk tests it: a shove that put only its edge into a wall would leave it there.
  const room = (e: Entity, d: ThingDef, x: number, y: number): boolean => {
    const b = bodyOf(content, ctx.state.tick, e, d);
    const clear = e.z + (e.actor ? MAX_STEP : 0.05);
    return !(topAt(tiles, x, y, b.radius) > clear) && !volumeBlocked(vol, x, y, b.radius * 0.8, clear, e.z + b.height);
  };
  for (const a of ctx.query.lively()) {
    if (still(a) || a.dead || a.heldBy !== null || a.seat !== undefined || lyingOf(a)?.bed != null) continue;
    const ad = thingDef(content, a.def);
    // Far off, on the same turns its walk is paced to (rules.lod pace).
    if (!ad.body.solid || (ctx.state.tick + a.id) % ctx.every(a.pos.x, a.pos.y) !== 0 || !ctx.awake(a.pos.x, a.pos.y)) continue;
    const own = bodyOf(content, ctx.state.tick, a, ad);
    for (const b of ctx.query.near(a.pos.x, a.pos.y, own.radius + 1)) {
      if (b === a || b.dead || (b.id < a.id && !still(b)) || b.heldBy !== null || b.seat !== undefined || lyingOf(b)?.bed != null) continue;
      const bd = thingDef(content, b.def);
      if (!bd.body.solid) continue;
      const other = bodyOf(content, ctx.state.tick, b, bd);
      if (Math.abs(a.z - b.z) > Math.max(own.height, other.height)) continue;
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const overlap = own.radius + other.radius - dist;
      if (overlap <= 0) continue;
      const total = ad.body.mass + bd.body.mass;
      const pa = (bd.body.mass / total) * overlap;
      const pb = (ad.body.mass / total) * overlap;
      const ux = dx / dist;
      const uy = dy / dist;
      const ax = a.pos.x - ux * pa;
      const ay = a.pos.y - uy * pa;
      if (room(a, ad, ax, ay)) {
        a.pos.x = ax;
        a.pos.y = ay;
      }
      const bx = b.pos.x + ux * pb;
      const by = b.pos.y + uy * pb;
      if (room(b, bd, bx, by)) {
        b.pos.x = bx;
        b.pos.y = by;
      }
    }
  }
}
