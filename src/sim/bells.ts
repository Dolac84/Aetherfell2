// Striking a bell: whoever's hand, it swings out, sounds, and comes to rest
import type { Entity, SimContext } from '../types';

/** Ticks a stroke holds the bell, and how many of them it hangs swung out. */
const STROKE = 16;
const SWUNG = 8;

/** One stroke by hand; `alarm`: it calls for help (telling the hour does not). False while the last still swings. */
export function strikeBell(ctx: SimContext, bell: Entity, by: Entity, alarm: boolean): boolean {
  if (bell.cooldown > 0) return false;
  bell.cooldown = STROKE;
  bell.on = true;
  ctx.emit({ type: 'rung', entity: by.id, bell: bell.id, alarm, x: bell.pos.x, y: bell.pos.y, z: bell.z });
  return true;
}

/** It swings back and comes to rest. */
export function swingBell(e: Entity): void {
  if (e.cooldown > 0 && --e.cooldown === STROKE - SWUNG) delete e.on;
}
