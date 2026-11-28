// Limbs: a blow's harm also lands on the limb it struck; harm past what that limb has left (overkill) may cut it off
import { thingDef } from '../../content';
import type { BodyRegionId, Entity, ItemStack, SimContext, ThingDef } from '../../types';

/** How many limbs of `region` this body has: its own count, else the body part's. */
export function limbCount(ctx: SimContext, def: ThingDef, region: BodyRegionId): number {
  return def.limbs?.[region] ?? ctx.content.gear.regions[region]?.limb?.count ?? 0;
}

/** Every limb of this body part is gone: no blow can land there any more. */
export function limbGone(ctx: SimContext, def: ThingDef, e: Entity, region: BodyRegionId): boolean {
  const lost = e.severed?.[region] ?? 0;
  return lost > 0 && lost >= limbCount(ctx, def, region);
}

/** Where on the body a blow on `region` lands (its paperdoll box: high for the head, low for legs, out to a side for an arm). */
export function limbSpot(ctx: SimContext, def: ThingDef, e: Entity, region: BodyRegionId): { x: number; y: number; z: number } {
  const boxes = ctx.content.gear.regions[region]?.at ?? [];
  const b = boxes[(e.severed?.[region] ?? 0) % Math.max(1, boxes.length)];
  if (!b) return { x: e.pos.x, y: e.pos.y, z: e.z + def.body.height * 0.6 };
  const side = (b.x + b.w / 2 - 0.5) * 2 * def.body.radius;
  const a = e.angle + Math.PI / 2;
  return { x: e.pos.x + Math.cos(a) * side, y: e.pos.y + Math.sin(a) * side, z: e.z + def.body.height * (1 - b.y - b.h / 2) };
}

/**
 * `harm` lands on the next limb of `region`. Each limb takes up to its share of the body's full health; whatever goes
 * past that is overkill. The chance it comes off is overkill over `gap` (the most the blow could have done: the weapon's
 * full charge on that swing), shaped by `combat.sever`, times `sever` (how well that kind of harm cuts). Players and
 * creatures alike. Losing one runs the limb's effects (bleeding, a limp), drops what is held for a holding limb, drops the
 * armour when the last limb of the part goes, costs the body `sever.shock` of its full health, and kills for a fatal one
 * (the caller sees hp at 0).
 */
export function hurtLimb(ctx: SimContext, e: Entity, region: BodyRegionId, harm: number, gap: number, sever: number): void {
  const limb = ctx.content.gear.regions[region]?.limb;
  const def = thingDef(ctx.content, e.def);
  const count = limbCount(ctx, def, region);
  const lost = e.severed?.[region] ?? 0;
  if (!limb || lost >= count) return;
  const most = Math.max(1, limb.share * e.maxHp);
  const taken = e.limbHarm?.[region] ?? 0;
  const over = taken + harm - most;
  const harmed = (e.limbHarm ??= {});
  harmed[region] = Math.min(most, taken + harm);
  if (over <= 0) return;
  const s = ctx.content.rules.combat.sever;
  if (!ctx.rng.chance(s.chance * sever * Math.min(1, over / Math.max(1, gap)) ** s.curve)) return;
  (e.severed ??= {})[region] = lost + 1;
  harmed[region] = 0;
  const drops: ItemStack[] = [];
  if (limb.holds && lost === 0 && e.actor?.weapon) {
    drops.push({ id: e.actor.weapon, count: 1 });
    e.actor.weapon = null;
    ctx.emit({ type: 'equip', entity: e.id, item: null });
  }
  const worn = e.worn?.[region];
  if (worn && e.worn && lost + 1 >= count) {
    drops.push({ id: worn, count: 1 });
    delete e.worn[region];
    ctx.emit({ type: 'armour', entity: e.id, region, item: null });
  }
  const z = e.z + def.body.height * 0.6;
  if (drops.length) ctx.dropItems(e.pos.x, e.pos.y, z, drops);
  ctx.emit({ type: 'severed', entity: e.id, region, lost: lost + 1, x: e.pos.x, y: e.pos.y, z });
  if (limb.effects?.length) ctx.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: limb.effects, source: null, from: null });
  e.hp -= Math.round(s.shock * e.maxHp);
  if (limb.fatal) e.hp = 0;
}
