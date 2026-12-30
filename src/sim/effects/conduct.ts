// Harm that runs on (rules.conduct): a shock in a body that carries it (soaked, metal-clad) leaps to the next such body near it
import type { DamageKind, EffectRequest, Entity, SimContext } from '../../types';
import { bodyOf, itemDef, thingDef } from '../../content';

/** 0..1 how well a body carries harm that runs on: its own material, any status it has (soaked), what it wears. */
export function conductance(ctx: SimContext, e: Entity): number {
  const c = ctx.content;
  let k = c.materials[thingDef(c, e.def).material]?.conducts ?? 0;
  for (const id in e.status) if ((e.status[id] ?? 0) > 0) k = Math.max(k, c.statuses[id]?.conducts ?? 0);
  if (e.worn) {
    for (const id of Object.values(e.worn)) {
      const m = itemDef(c, id)?.material;
      k = Math.max(k, (m ? c.materials[m]?.conducts : undefined) ?? 0);
    }
  }
  return k;
}

/** `harm` of `kind` just landed on `e`: if it runs on and `e` carries it, it leaps to the nearest carrier not yet passed through. */
export function runOn(ctx: SimContext, e: Entity, r: EffectRequest, kind: DamageKind, harm: number): void {
  const row = ctx.content.rules.conduct[kind];
  if (!row || harm <= 0) return;
  const k0 = conductance(ctx, e);
  const ran = [...(r.ran ?? []), e.id];
  if (k0 <= 0 || ran.length > row.jumps) return;
  let next: Entity | null = null;
  let best = Infinity;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, row.reach)) {
    if (o.dead || ran.includes(o.id) || !thingDef(ctx.content, o.def).health) continue;
    const k = conductance(ctx, o);
    const d = Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y, o.z - e.z);
    // It leaps to what carries it best, near before far: a man in plate draws it over a soaked one beside him.
    if (k <= 0 || d > row.reach || d / k >= best) continue;
    next = o;
    best = d / k;
  }
  if (!next) return;
  const h0 = bodyOf(ctx.content, ctx.state.tick, e).height * 0.6;
  const h1 = bodyOf(ctx.content, ctx.state.tick, next).height * 0.6;
  ctx.emit({ type: 'spellBeam', spell: row.look, x: e.pos.x, y: e.pos.y, z: e.z + h0, tx: next.pos.x, ty: next.pos.y, tz: next.z + h1 });
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: next.id }, effects: [{ type: 'damage', amount: harm * row.keep * k0, kind }], source: r.source, from: { x: e.pos.x, y: e.pos.y }, ran });
}
