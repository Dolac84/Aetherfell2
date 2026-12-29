// A traveller's fire after dark is seen a long way off: raiders with a clear line to it come to see who sits there (rules.camp.seen)
import type { Entity, SimContext } from '../types';
import { feelingOf, isDark, skyOver, thingDef } from '../content';

const EVERY = 100;

export function nightFires(ctx: SimContext): void {
  const { state, content } = ctx;
  if (state.tick % EVERY !== 0 || !skyOver(content, state.realm) || !isDark(content, state.realm, state.weather)) return;
  const C = content.rules.camp;
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    const fire = p && ctx.query.near(p.pos.x, p.pos.y, C.reach).find((o) => !o.dead && o.site === undefined && !!thingDef(content, o.def).feeds?.as && !!thingDef(content, o.def).light);
    if (!p || !fire) continue;
    const far = (thingDef(content, fire.def).light?.radius ?? 0) * C.seen;
    for (const e of ctx.query.lively()) if (Math.hypot(e.pos.x - fire.pos.x, e.pos.y - fire.pos.y) < far && drawn(ctx, e, p) && ctx.rng.chance(C.draw)) come(ctx, e, p, fire);
  }
}

/** Would they come for what a stranger at a fire has on them, and have they not been already tonight? */
function drawn(ctx: SimContext, e: Entity, p: Entity): boolean {
  const { ai } = e;
  const def = thingDef(ctx.content, e.def);
  if (!ai || e.dead || e.npc || e.crew || !def.speech || !def.mind?.likes.hunt || ai.raid || ai.bound || ai.yielded || ai.beaten || ai.asleep || ai.target !== null || ai.lit === ctx.state.weather.day) return false;
  return feelingOf(ctx.state.factions, e, p) < ctx.content.stances.cold;
}

function come(ctx: SimContext, e: Entity, p: Entity, fire: Entity): void {
  const { ai } = e;
  const eye = e.z + thingDef(ctx.content, e.def).body.height * 0.9;
  if (!ai || !ctx.matter.clearLine(e.pos.x, e.pos.y, eye, fire.pos.x, fire.pos.y, fire.z + 1.2)) return;
  ai.lit = ctx.state.weather.day;
  ai.think = 0;
  // One of a band leaves its road for it, and goes back to it after (places/groundWay.ts); anyone else goes to look, as for a noise.
  if (ai.band !== undefined) ai.raid = { prey: p.id, until: ctx.state.tick + ctx.content.rules.camp.hunt * 20, off: { ...ai.home } };
  else ai.heard = { x: fire.pos.x, y: fire.pos.y, at: ctx.state.tick };
}
