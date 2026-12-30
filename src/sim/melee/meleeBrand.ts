// A branded weapon's blow: the spell soaked into the hand goes into what it strikes, one charge a blow
import type { Entity, SimContext } from '../../types';
import { spellFor } from '../../content';

export function brandBlow(ctx: SimContext, e: Entity, o: Entity): void {
  const b = e.actor?.brand;
  const def = b ? spellFor(ctx.content, b.spell) : null;
  if (!b || !def || b.left <= 0) return;
  b.left--;
  if (!(def.friendly && o.faction === e.faction)) {
    ctx.state.queues.effects.push({ target: { kind: 'entity', id: o.id }, effects: def.hit, source: e.id, from: { x: e.pos.x, y: e.pos.y }, scale: b.power });
  }
  const z = o.z + 1;
  ctx.emit({ type: 'spellBurst', spell: def.id, x: o.pos.x, y: o.pos.y, z });
  if (def.burst.radius > 0 && def.burst.effects.length) {
    ctx.state.queues.effects.push({
      target: { kind: 'area', x: o.pos.x, y: o.pos.y, z: o.z, radius: def.burst.radius },
      effects: def.burst.effects,
      source: e.id,
      from: { x: e.pos.x, y: e.pos.y },
      scale: b.power,
      exclude: e.id,
      spare: def.friendly ? e.faction : undefined,
    });
  }
}
