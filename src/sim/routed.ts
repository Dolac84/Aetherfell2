// Beaten without being killed: whoever gives up to the party, or runs from it badly hurt and gets clear, has had enough and leaves for good (the running itself: sim/ai/flight.ts)
import type { Entity, SimContext } from '../types';
import { thingDef } from '../content';
import { behind } from './behind';
import { travellerNamed } from './scoreMarks';

const FIGHTING: ReadonlySet<string> = new Set(['chase', 'attack', 'cast', 'spar']);

/** Tells the world once that this one is beaten, and by whom (jobs, the place's record). */
export function beaten(ctx: SimContext, e: Entity, by: number, how: 'yielded' | 'fled'): void {
  if (!e.ai || e.ai.beaten) return;
  e.ai.beaten = true;
  ctx.emit({ type: 'beaten', entity: e.id, def: e.def, x: e.pos.x, y: e.pos.y, by, how, ...(how === 'yielded' && e.ai.lost ? { threw: e.ai.lost } : {}), ...(e.ai.raid ? { raid: true as const } : {}) });
}

/** Out of the fight and off into the wilds: no raid, no band, a long walk away from `from`. Folk with a home keep to it. */
export function quit(ctx: SimContext, e: Entity, from: Entity): void {
  const { state, content } = ctx;
  if (!e.ai || e.npc || !thingDef(content, e.def).mind?.likes.march) return;
  const g = state.groups?.list.find((x) => x.id === e.ai?.band);
  // Someone on a road of their own goes on with it (sim/rivalKeep.ts).
  if (g && content.groups[g.kind]?.lone) return;
  if (g?.live) g.live = g.live.filter((id) => id !== e.id);
  // Nothing between them any more, unless they are set upon again.
  if (e.actor) e.actor.lastAttacker = null;
  delete e.ai.band;
  delete e.ai.raid;
  delete e.ai.path;
  delete e.ai.aim;
  const a = Math.atan2(e.pos.y - from.pos.y, e.pos.x - from.pos.x);
  const away = content.rules.rout.away;
  e.ai.trek = { x: e.pos.x + Math.cos(a) * away, y: e.pos.y + Math.sin(a) * away };
}

/** The one of `side` who is still on its tail: within `shake` metres, or further off with it in plain sight. */
function onTail(ctx: SimContext, e: Entity, side: string): Entity | undefined {
  const R = ctx.content.rules.rout;
  let best: Entity | undefined;
  let near = Infinity;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, R.sight)) {
    if (o.faction !== side || o.dead || !o.actor) continue;
    const d = Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y);
    if (d < near && (d < R.shake || ctx.matter.clearLine(o.pos.x, o.pos.y, o.z + 1.6, e.pos.x, e.pos.y, e.z + 1.2))) [best, near] = [o, d];
  }
  return best;
}

/** Once a second: anyone badly hurt who runs from the party keeps running till nobody is on their tail; once `clear` of them they have had enough. */
export function routs(ctx: SimContext): void {
  const { content } = ctx;
  const R = content.rules.rout;
  for (const e of ctx.query.lively()) {
    const ai = e.ai;
    if (!ai || !e.actor || e.dead || ai.yielded) continue;
    if (e.hp >= e.maxHp * R.hurt || FIGHTING.has(ai.mode)) delete ai.routed;
    else if (ai.routed === undefined && (ai.mode === 'flee' || (ai.band !== undefined && e.scores?.length))) ai.routed = (behind(ctx, e.actor.lastAttacker) ?? behind(ctx, e.litBy) ?? travellerNamed(ctx.state, e.scores?.at(-1)?.with ?? ''))?.id;
    const by = ai.routed === undefined ? undefined : ctx.state.entities.get(ai.routed);
    if (!by) {
      delete ai.routed;
      delete ai.shaken;
      continue;
    }
    const after = onTail(ctx, e, by.faction);
    if (after) {
      ai.routed = after.id;
      delete ai.shaken;
    } else ai.shaken = true;
    if (ai.beaten || e.npc || !thingDef(content, e.def).mind?.likes.march) continue;
    if (after && Math.hypot(after.pos.x - e.pos.x, after.pos.y - e.pos.y) < R.clear) continue;
    beaten(ctx, e, by.id, 'fled');
    quit(ctx, e, by);
  }
}
