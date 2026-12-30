// What a body is briefly at with its hands and voice (Actor.act): a posture row by its stance, held where it stands, seen and heard by everyone near
import type { Entity, MaterialId, SimContext, SimState } from '../types';
import { TICK_RATE } from '../types';

/** Starts (or carries on) an act for `secs`; carried on, its cycle runs unbroken. `of`: the stuff it works, for its sound and motes. */
export function act(state: SimState, e: Entity, stance: string, secs: number, of?: MaterialId): void {
  const a = e.actor;
  if (!a) return;
  const until = state.tick + Math.round(secs * TICK_RATE);
  const on = a.act?.stance === stance && a.act.until > state.tick ? a.act : undefined;
  if (!on) a.act = { stance, since: state.tick, until, ...(of === undefined ? {} : { of }) };
  // Topped up only when it runs low: every change is sent to friends.
  else if (on.until - state.tick < TICK_RATE) on.until = until;
}

/** Ticks it has been at this act, or -1. */
export const actingFor = (state: SimState, e: Entity, stance: string): number => (e.actor?.act?.stance === stance ? state.tick - e.actor.act.since : -1);

/** Two people in each other's arms, if they stand close and nothing else is on. */
export function embrace(ctx: SimContext, e: Entity, o: Entity, secs: number): boolean {
  const free = (p: Entity): boolean => !!p.actor && !p.dead && !p.ai?.asleep && (!p.ai || p.ai.target === null) && ctx.state.entities.get(p.id) === p;
  if (!free(e) || !free(o) || Math.hypot(e.pos.x - o.pos.x, e.pos.y - o.pos.y) > 1.5 || Math.abs(e.z - o.z) > 1) return false;
  e.angle = Math.atan2(o.pos.y - e.pos.y, o.pos.x - e.pos.x);
  o.angle = e.angle + Math.PI;
  act(ctx.state, e, 'embrace', secs);
  act(ctx.state, o, 'embrace', secs);
  return true;
}

/** Acts that have run their time are over. */
export function endActs(ctx: SimContext): void {
  for (const e of ctx.query.lively()) {
    const a = e.actor;
    if (a?.act && (ctx.state.tick >= a.act.until || e.dead)) delete a.act;
  }
}
