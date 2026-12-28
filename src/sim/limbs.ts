// Limbs: a blow's harm also lands on the limb it struck; harm past what that limb has left (overkill) may cut it off
import { bodyOf, thingDef, ticksPerHour } from '../content';
import type { BodyRegionId, Effect, Entity, ItemStack, SimContext, ThingDef } from '../types';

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
  if (!b) return { x: e.pos.x, y: e.pos.y, z: e.z + bodyOf(ctx.content, ctx.state.tick, e, def).height * 0.6 };
  const side = (b.x + b.w / 2 - 0.5) * 2 * bodyOf(ctx.content, ctx.state.tick, e, def).radius;
  const a = e.angle + Math.PI / 2;
  return { x: e.pos.x + Math.cos(a) * side, y: e.pos.y + Math.sin(a) * side, z: e.z + bodyOf(ctx.content, ctx.state.tick, e, def).height * (1 - b.y - b.h / 2) };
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
  if (!limb || lost >= count || def.cherished) return;
  const most = Math.max(1, limb.share * e.maxHp);
  const taken = e.limbHarm?.[region] ?? 0;
  const over = taken + harm - most;
  const harmed = (e.limbHarm ??= {});
  harmed[region] = Math.min(most, taken + harm);
  // A head reels before it can be taken off: whoever is dazed has been warned.
  const reeling = limb.hurt !== undefined && (e.status[limb.hurt.status] ?? 0) > 0;
  if (limb.hurt?.ticks && harmed[region] >= limb.hurt.at * most) self(ctx, e, [{ type: 'status', id: limb.hurt.status, ticks: limb.hurt.ticks }]);
  if (over <= 0) return;
  const s = ctx.content.rules.combat.sever;
  // A head comes off someone already near the end, never out of nowhere.
  if (limb.fatal && (!reeling || e.hp > s.fatalUnder * e.maxHp)) return;
  if (!ctx.rng.chance(s.chance * sever * Math.min(1, over / Math.max(1, gap)) ** s.curve)) return;
  (e.severed ??= {})[region] = lost + 1;
  harmed[region] = 0;
  const drops: ItemStack[] = [];
  if (limb.holds && lost === 0 && e.actor?.weapon) {
    drops.push({ id: e.actor.weapon, count: 1 });
    if (e.ai) e.ai.lost = e.actor.weapon;
    e.actor.weapon = null;
    ctx.emit({ type: 'equip', entity: e.id, item: null });
  }
  const worn = e.worn?.[region];
  if (worn && e.worn && lost + 1 >= count) {
    drops.push({ id: worn, count: 1 });
    delete e.worn[region];
    ctx.emit({ type: 'armour', entity: e.id, region, item: null });
  }
  const z = e.z + bodyOf(ctx.content, ctx.state.tick, e, def).height * 0.6;
  if (drops.length) ctx.dropItems(e.pos.x, e.pos.y, z, drops);
  ctx.emit({ type: 'severed', entity: e.id, region, lost: lost + 1, x: e.pos.x, y: e.pos.y, z });
  if (limb.effects?.length) self(ctx, e, limb.effects);
  if (limb.lost) self(ctx, e, [{ type: 'status', id: limb.lost, ticks: KEPT }]);
  e.hp -= Math.round(s.shock * e.maxHp);
  if (limb.fatal) e.hp = 0;
}

const self = (ctx: SimContext, e: Entity, effects: readonly Effect[]): void => {
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects, source: null, from: null });
};

/** Every hurt limb eases by this share of what it can take. */
export function knitLimbs(ctx: SimContext, e: Entity, share: number): void {
  if (!e.limbHarm) return;
  for (const r of Object.keys(e.limbHarm)) {
    const left = (e.limbHarm[r] ?? 0) - share * (ctx.content.gear.regions[r]?.limb?.share ?? 0) * e.maxHp;
    if (left > 0) e.limbHarm[r] = left;
    else delete e.limbHarm[r];
  }
  if (Object.keys(e.limbHarm).length === 0) delete e.limbHarm;
}

/** Ticks a limb's own status is given at a time: renewed each second while its cause lasts. */
const KEPT = 30;

/** Once a second: hurt limbs knit a little by themselves, and one still badly hurt or gone keeps its mark on the body (a limp, a shaking arm). */
export function feelLimbs(ctx: SimContext, e: Entity): void {
  if (!e.limbHarm && !e.severed) return;
  knitLimbs(ctx, e, ((ctx.content.rules.combat.sever.knit * 20) / ticksPerHour(ctx.content)) * (e.actor?.sheet.mends ?? 1));
  for (const [r, d] of Object.entries(ctx.content.gear.regions)) {
    const limb = d.limb;
    if (!limb) continue;
    if (limb.lost && (e.severed?.[r] ?? 0) > 0) self(ctx, e, [{ type: 'status', id: limb.lost, ticks: KEPT }]);
    const h = limb.hurt;
    if (h && !h.ticks && (e.limbHarm?.[r] ?? 0) >= h.at * limb.share * e.maxHp) self(ctx, e, [{ type: 'status', id: h.status, ticks: KEPT }]);
  }
}

/** Grows back up to `count` lost limbs, the first lost body part first (lost gear stays lost), then mends battered ones. */
export function regrowLimbs(ctx: SimContext, e: Entity, count: number): void {
  let n = count;
  for (; n > 0 && e.severed; n--) {
    const region = Object.keys(e.severed).find((r) => (e.severed?.[r] ?? 0) > 0);
    if (region === undefined) break;
    const left = (e.severed[region] ?? 1) - 1;
    if (left > 0) e.severed[region] = left;
    else delete e.severed[region];
    if (e.limbHarm) delete e.limbHarm[region];
    if (Object.keys(e.severed).length === 0) delete e.severed;
    ctx.emit({ type: 'regrown', entity: e.id, region });
  }
  for (const region of Object.keys(e.limbHarm ?? {})) {
    if (n-- <= 0) break;
    delete e.limbHarm?.[region];
  }
}
