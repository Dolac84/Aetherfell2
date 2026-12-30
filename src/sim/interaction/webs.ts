// Webs and the like: they hold fast whoever walks into them, longer the lighter it is, and a heavy one tears straight through
import type { Entity, SimContext, ThingDef } from '../../types';
import { thingDef } from '../../content';

/** What each catch costs the web, as a share of its health for one as heavy as it can bear. */
const STRAIN = 0.6;
/** How far off (m) its own feel it go, whatever walls stand between: the strands run home. */
const FEELS = 18;

export function hold(ctx: SimContext, web: Entity, o: Entity, h: NonNullable<NonNullable<ThingDef['contact']>['holds']>): void {
  const { effects } = ctx.state.queues;
  const { mass } = thingDef(ctx.content, o.def).body;
  const { health } = thingDef(ctx.content, web.def);
  const whole = typeof health === 'object' ? health.hp : (health ?? 1);
  const torn = mass >= h.strong;
  effects.push({ target: { kind: 'entity', id: web.id }, effects: [{ type: 'damage', amount: torn ? whole : Math.ceil((whole * STRAIN * mass) / h.strong), kind: 'cut' }], source: null, from: null });
  for (const own of ctx.query.near(web.pos.x, web.pos.y, FEELS)) {
    if (!h.spares.includes(own.def) || !own.ai || own.dead) continue;
    own.ai.heard = { x: web.pos.x, y: web.pos.y, at: ctx.state.tick };
    if (own.ai.mode !== 'attack' && own.ai.mode !== 'chase') own.ai.think = 0;
  }
  if (torn || !o.actor) return;
  const ticks = Math.min(h.most, Math.round(h.ticks * (h.strong / mass - 1)));
  if (ticks > 0) effects.push({ target: { kind: 'entity', id: o.id }, effects: [{ type: 'status', id: h.status, ticks }], source: web.id, from: null });
}
