// How fast a body walks for what it carries and is doing: one rule for travellers, people and beasts alike (rules.pace)
import type { Content, Entity, ThingDef } from '../types';
import { bagOf } from '../types';
import { carryLimit, wornWeight } from './itemDefs';
import { moveFactor, stackWeight } from './helpers';

/** What a body carries (kg): its bag, what it wears, and a share of what it holds in its arms. */
export function bodyLoad(c: Content, e: Entity, held: ThingDef | null): number {
  return stackWeight(bagOf(e)) + wornWeight(c, e.worn) + (held ? held.body.mass * c.rules.pace.held : 0);
}

/** What the season's ice bears (kg), `ice` 0..255 thick. */
export function iceBears(c: Content, ice: number): number {
  return c.rules.ice.bears * (ice / 255) ** 2;
}

/** What its worn gear weighs as a share of what it can carry (rules.burden): strong bodies bear the same plate better. */
export function burdenOf(c: Content, e: Entity): number {
  const a = e.actor;
  return a && e.worn ? wornWeight(c, e.worn) / Math.max(1, carryLimit(c, a.sheet)) : 0;
}

/** Share taken off by what it wears: `per` (a `rules.burden` dial) of its burden, at most `burden.most`. */
export function burdenCost(c: Content, e: Entity, per: number): number {
  return Math.min(c.rules.burden.most, burdenOf(c, e) * per);
}

/**
 * Share of its own walking speed a body moves at now: Athletics, deep water, a raised guard, a blow wound up, a load past
 * its limit (`feather` lifts that), a cart in tow (`tow`, its share), crouching, the ground underfoot (`ground`, sim/footing.ts
 * step: snow, mud, wading) and its conditions.
 */
export function bodyPace(c: Content, e: Entity, o: { held: ThingDef | null; swimming: boolean; tow?: number; feather?: boolean; ground?: number }): number {
  const a = e.actor;
  if (!a) return moveFactor(c, e.status);
  const P = c.rules.pace;
  let k = 1 + (a.sheet.skills.athletics.level - 1) * P.athletics;
  if (e.npc && c.roles[e.npc.role]?.old) k *= P.aged;
  if (o.swimming) k *= P.swim;
  const most = o.feather ? Infinity : carryLimit(c, a.sheet);
  const worn = o.feather ? 0 : wornWeight(c, e.worn);
  // Worn gear weighs on every step, and far more in deep water.
  if (worn) k *= 1 - Math.min(c.rules.burden.most, (worn / Math.max(1, most)) * (c.rules.burden.pace * (o.swimming ? c.rules.burden.swim : 1)));
  if (a.guard) k *= P.guard;
  if (a.charge != null) k *= c.rules.combat.charge.slow;
  if (!o.feather && stackWeight(bagOf(e)) + worn + (o.held ? o.held.body.mass * P.held : 0) > most) k *= P.over;
  if (o.tow !== undefined && !o.feather) k *= o.tow;
  if (a.crouch) k *= P.crouch;
  if (a.sheet.channel) k *= P.channel;
  else if (a.sheet.drawing?.length) k *= P.draw;
  if (o.ground !== undefined) k *= o.ground;
  return k * moveFactor(c, e.status);
}
