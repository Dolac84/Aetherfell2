// How well a raised guard meets a blow (by the side it is held toward), the parry window, and the Blade practice blows give
import type { Entity, SimContext, SwingDir } from '../../types';

/**
 * How far off the guard was, 0 (held toward the side the blow comes from) .. 1 (the farthest way round). A blow swung
 * toward the striker's right comes in from the right of the one facing it, a chop from above, a rising cut from below:
 * the side is the swing's own angle turned upside down. A thrust comes straight on, met best by a guard held straight.
 */
export function guardMiss(ctx: SimContext, guardAngle: number | null | undefined, swing: SwingDir, angle: number): number {
  const still = ctx.content.rules.combat.block.still;
  const thrust = swing === 'thrust';
  if (guardAngle === null || guardAngle === undefined) return thrust ? 0 : still;
  if (thrust) return still;
  const side = Math.atan2(-Math.sin(angle), Math.cos(angle));
  return Math.abs(Math.atan2(Math.sin(guardAngle - side), Math.cos(guardAngle - side))) / Math.PI;
}

/** Ticks after raising a guard in which a blow is parried: longer the better its Blade. */
export function parryWindow(ctx: SimContext, e: Entity): number {
  const p = ctx.content.rules.combat.parry;
  return p.window + ((e.actor?.sheet.skills.blade.level ?? 1) - 1) * p.perLevel;
}

const FIGHTS_BACK: ReadonlySet<string> = new Set(['chase', 'attack', 'cast', 'spar']);

/** Share of full practice a blow on `foe` gives: a foe fighting back (a traveller always is) teaches, one running or giving up does not. */
export function worthPractice(ctx: SimContext, foe: Entity, by: Entity): number {
  if (foe.player) return 1;
  const ai = foe.ai;
  if (!ai || ai.yielded) return 0;
  return FIGHTS_BACK.has(ai.mode) || (ai.target === by.id && ai.mode !== 'flee') ? 1 : ctx.content.rules.combat.practice.fleeing;
}

/** Blade practice for one in a fight. */
export function practise(e: Entity | undefined, xp: number): void {
  if (e?.actor && xp > 0) e.actor.sheet.skills.blade.xp += xp;
}
