// Lifting and heaving big things (crates, pots, barrels) in both hands, and hitching a cart behind: one way for players and creatures (actor.wantLift / wantHeave).
import { beastFor, isTowed, looses, pulledBy } from '../towed';
import { handle, holdOf } from '../handling';
import type { Entity, SimContext } from '../../types';
import { handsOf, heaveSpeed, liftable, swimming, thingDef } from '../../content';

/** Ticks until the arms are round a thing, and the ticks it then takes to come up: one for so many kg, between these. */
const HOIST = { reach: 3, kg: 12, least: 3, most: 9 } as const;

/** Takes thing `id` up in both hands, if it is liftable, in reach and the hands are free. */
export function lift(ctx: SimContext, e: Entity, id: number): void {
  const a = e.actor;
  const o = ctx.state.entities.get(id);
  if (a && o && thingDef(ctx.content, o.def).hitch) {
    hitch(ctx, e, o);
    return;
  }
  if (!a || a.holding !== null || !o || o === e || !liftable(ctx.content, o)) return;
  if (Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > 2.8 || Math.abs(o.z - e.z) > 2) return;
  if (handsOf(ctx.content, e) < 2) {
    if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `The ${thingDef(ctx.content, o.def).name.toLowerCase()} takes two arms.` });
    return;
  }
  const { body } = thingDef(ctx.content, o.def);
  handle(ctx, e, 'heft', holdOf(e, o, { radius: 0, height: body.height }, 0.42), { thing: o.id });
  o.heldBy = e.id;
  o.hoist = { wait: HOIST.reach, up: Math.round(Math.max(HOIST.least, Math.min(HOIST.most, body.mass / HOIST.kg))) };
  a.holding = o.id;
}

/** Lets go of what is carried: thrown along `yaw` at `lift` radians up with `power` of a full heave (0 = set down). */
export function heave(ctx: SimContext, e: Entity, aim: { yaw: number; lift: number; power: number }): void {
  const a = e.actor;
  const held = a?.holding != null ? ctx.state.entities.get(a.holding) : undefined;
  if (!a || !held) return;
  a.holding = null;
  held.heldBy = null;
  delete held.hoist;
  if (aim.power <= 0) return;
  const v = heaveSpeed(thingDef(ctx.content, held.def).body.mass, e.actor?.sheet.stats.might ?? 5) * aim.power;
  held.thrownBy = e.id;
  held.vel.x = Math.cos(aim.yaw) * v * Math.cos(aim.lift) + e.vel.x;
  held.vel.y = Math.sin(aim.yaw) * v * Math.cos(aim.lift) + e.vel.y;
  held.vz = 2.5 + Math.sin(aim.lift) * v;
  handle(ctx, e, 'hurl', { x: held.pos.x, y: held.pos.y, z: held.z }, { thing: held.id });
  ctx.emit({ type: 'thrown', entity: held.id, x: held.pos.x, y: held.pos.y });
}

/** A cart is hitched behind (or let go if it already is): it follows wherever its puller walks. */
function hitch(ctx: SimContext, e: Entity, o: Entity): void {
  const a = e.actor;
  if (!a) return;
  const name = thingDef(ctx.content, o.def).name;
  const by = looses(ctx.state, ctx.content, e, o);
  if (by) {
    unhitch(ctx, by);
    if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `You let go of the ${name}.` });
    return;
  }
  if (isTowed(ctx.state, o) || o.dead || Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > (e.seat === undefined ? 3 : 4)) return;
  const beast = e.player ? beastFor(ctx.content, ctx.query.near(o.pos.x, o.pos.y, 5), e, o) : undefined;
  const puller = beast ?? (e.seat === undefined ? e : undefined);
  if (!puller?.actor || puller.actor.towing != null) return;
  handle(ctx, e, 'grip', holdOf(e, o, thingDef(ctx.content, o.def).body, 0.6), { thing: o.id });
  puller.actor.towing = o.id;
  o.towedBy = puller.id;
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `You hitch the ${name} behind ${beast ? `the ${thingDef(ctx.content, beast.def).name}` : 'you'} (F to let go).` });
}

/** The cart this person or their beast pulls, if any (its goods are to hand for making and building). */
export const pulled = (ctx: SimContext, e: Entity): Entity | undefined => (e.player || e.actor?.towing != null ? pulledBy(ctx.state, ctx.content, e) : undefined);

export function unhitch(ctx: SimContext, e: Entity): void {
  const cart = e.actor?.towing != null ? ctx.state.entities.get(e.actor.towing) : undefined;
  if (cart?.towedBy === e.id) delete cart.towedBy;
  if (e.actor) e.actor.towing = null;
}

/** The cart rolls after its puller, `gap` behind on the line between them; stuck past `loose` (stairs, walls, deep water) it is left. */
export function tow(ctx: SimContext, e: Entity): void {
  const cart = ctx.state.entities.get(e.actor?.towing ?? -1);
  const h = cart ? thingDef(ctx.content, cart.def).hitch : undefined;
  if (!cart || !h || cart.towedBy !== e.id || cart.dead || e.dead || (e.player?.downed ?? 0) > 0) {
    unhitch(ctx, e);
    return;
  }
  const dx = e.pos.x - cart.pos.x;
  const dy = e.pos.y - cart.pos.y;
  const d = Math.hypot(dx, dy) || 1;
  // A long beast stands further ahead of it.
  const long = Math.max(0, thingDef(ctx.content, e.def).body.radius - 0.35) * 2;
  const teller = e.player ? e : ctx.state.entities.get(e.rider ?? -1);
  if (d > h.loose + long || Math.abs(e.z - cart.z) > 2.5 || swimming(ctx.tiles, cart.pos.x, cart.pos.y, cart.z)) {
    unhitch(ctx, e);
    if (teller?.player) ctx.emit({ type: 'notice', player: teller.id, text: `The ${thingDef(ctx.content, cart.def).name} is stuck and comes loose.` });
    return;
  }
  const gap = h.gap + long;
  const v = d > gap ? Math.min(12, (d - gap) * 8) : 0;
  cart.vel.x = (dx / d) * v;
  cart.vel.y = (dy / d) * v;
  if (v > 0) cart.angle = Math.atan2(dy, dx);
}
