// Bodies and open water: one rule turns a body's mass, size and velocity into a splash event (falls, wading, blows), and the current carries what is in it.
import type { Current, Entity, ReadonlyTiles, SimContext, ThingDef } from '../types';
import { bodyOf } from '../content';
import { waterCurrent } from '../types';
import { breakers, surfDrag, washOver } from './surf';
import { undertow } from './undertow';

/** The open water surface here (not ice, not dry land), or null. */
export function openWater(tiles: ReadonlyTiles, x: number, y: number): number | null {
  const lvl = tiles.waterLevel(x, y);
  if (tiles.ground(x, y) >= lvl) return null;
  const info = tiles.info(x, y);
  return info.level && !info.liquid ? null : lvl;
}

/**
 * A splash at the surface `z`: its force is the energy (½·mass·speed²) against `rules.splash.full`, square-rooted so
 * small things still show. Ripples, spray and sound read force, size and velocity alike, whatever made it.
 */
export function splash(ctx: SimContext, x: number, y: number, z: number, mass: number, r: number, vx: number, vy: number, vz: number): void {
  const energy = 0.5 * mass * (vx * vx + vy * vy + vz * vz);
  const force = Math.min(1, Math.sqrt(energy / ctx.content.rules.splash.full));
  if (force < 0.02) return;
  ctx.emit({ type: 'splash', x, y, z, force, r, vx, vy, vz });
}

/** Falling through the water's surface splashes; walking or swimming in it leaves a ring every few metres it moves (any body, by its own mass and size). */
export function stirWater(ctx: SimContext, e: Entity, d: ThingDef, z0: number): void {
  const lvl = openWater(ctx.tiles, e.pos.x, e.pos.y);
  if (lvl === null || e.z >= lvl || e.aboard !== undefined || e.craft) return;
  const rules = ctx.content.rules.splash;
  const b = bodyOf(ctx.content, ctx.state.tick, e, d);
  if (z0 >= lvl && e.vz < -rules.fall) splash(ctx, e.pos.x, e.pos.y, lvl, b.mass, b.radius, e.vel.x, e.vel.y, e.vz);
  else if (e.z + b.height > lvl && Math.hypot(e.vel.x, e.vel.y) > rules.wade && crossed(e.prev.x, e.pos.x, rules.step) + crossed(e.prev.y, e.pos.y, rules.step) > 0) {
    splash(ctx, e.pos.x, e.pos.y, lvl, b.mass, b.radius, e.vel.x, e.vel.y, 0);
  }
}

/** Grid lines `step` apart passed between a and b: rings by distance moved, so slow and fast wading space them alike. */
function crossed(a: number, b: number, step: number): number {
  return Math.abs(Math.floor(b / step) - Math.floor(a / step));
}

const cur: Current = { x: 0, y: 0, rush: 0, drop: 0 };
const carry = { x: 0, y: 0, wet: false, surf: false };

/**
 * The current on a body below the water's surface this tick (`rules.current`). A thing's own speed is pulled toward the
 * water's (it floats on with it, and still water stops it instead of ground friction); a creature steering itself is
 * pushed by its share, returned to ride on its walk like knockback. `wet`: it is in open water (no ground friction).
 * By an open shore the surf drives and drags it too, and a wave run up the land takes hold there as well.
 * A body on a 3D floor over the water (a deck, a raft) stands above the surface and is never carried.
 */
export function drift(ctx: SimContext, e: Entity, d: ThingDef, dt: number): Readonly<typeof carry> {
  carry.x = carry.y = 0;
  carry.wet = carry.surf = false;
  if (d.body.anchored || e.aboard !== undefined) return carry;
  const wash = washOver(ctx, e.pos.x, e.pos.y);
  const lvl = wash > 0 ? ctx.tiles.ground(e.pos.x, e.pos.y) + wash : openWater(ctx.tiles, e.pos.x, e.pos.y);
  // (On a breaking crest a floating thing rides over the sea's still level.)
  if (lvl === null || (e.z >= lvl && (lvl !== 0 || e.z >= breakers(ctx, e.pos.x, e.pos.y)))) return carry;
  const c = ctx.content.rules.current;
  waterCurrent(ctx.tiles, c, e.pos.x, e.pos.y, cur);
  if (wash > 0 || lvl === 0) {
    const crest = surfDrag(ctx, e.pos.x, e.pos.y, cur);
    undertow(ctx, e.pos.x, e.pos.y, cur);
    carry.surf = Math.abs(cur.x) + Math.abs(cur.y) > 0.03;
    if (e.actor && crest > ctx.content.rules.sea.surf.slap) ctx.emit({ type: 'splash', x: e.pos.x, y: e.pos.y, z: lvl + crest * 0.5, force: Math.min(1, 0.1 + crest * 0.45), r: d.body.radius, vx: cur.x, vy: cur.y, vz: 0 });
  }
  carry.wet = true;
  const b = bodyOf(ctx.content, ctx.state.tick, e, d);
  const rate = (c.grip * b.radius * b.radius) / Math.sqrt(Math.max(0.1, b.mass));
  if (!e.actor) {
    const k = 1 - Math.exp(-rate * dt);
    e.vel.x += (cur.x - e.vel.x) * k;
    e.vel.y += (cur.y - e.vel.y) * k;
    return carry;
  }
  const share = (rate / (1 + rate)) * Math.min(1, (lvl - e.z) / Math.max(0.1, b.height * 0.62));
  carry.x = cur.x * share;
  carry.y = cur.y * share;
  return carry;
}
