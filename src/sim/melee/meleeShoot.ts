// Launchers (a bow): a drawn blow let go looses the first fitting ammo in the bag along the look, then the next is set to the string
import type { Entity, ShootDef, SimContext, WeaponStats } from '../../types';
import { bodyOf, itemDef, nearestDir } from '../../content';
import { wearHeld } from './meleeSurface';

/**
 * Lets a drawn launcher go. The shaft itself leaves through the hands' own throw (sim/rpg/throwing.ts, `speed` set), so
 * it flies, strikes, lodges and breaks like anything thrown. With nothing to loose the string only snaps.
 */
export function looseFrom(ctx: SimContext, e: Entity, w: WeaponStats, s: ShootDef, frac: number, angle: number): void {
  const a = e.actor;
  if (!a) return;
  const ammo = a.inventory.find((st) => st.count > 0 && itemDef(ctx.content, st.id)?.ammo === s.ammo)?.id;
  const p = e.player;
  const lift = p ? Math.atan(p.input.pitch * ctx.content.rules.items.lookTan) : (a.aimLift ?? liftTo(ctx, e));
  if (ammo) a.wantThrow = { item: ammo, yaw: e.angle, lift, power: 1, speed: s.speed * (s.tap + (1 - s.tap) * frac) };
  else if (p) ctx.emit({ type: 'notice', player: e.id, text: `You have no ${s.ammo}s.` });
  ctx.emit({ type: 'loose', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z + 1.4, power: frac, ammo: !!ammo });
  if (ammo && ctx.rng.chance(frac)) wearHeld(ctx, e, 1, e.pos.x, e.pos.y);
  a.charge = null;
  delete a.aimLift;
  // Setting the next one to the string: the hands are busy, as after a swing, but nothing is struck.
  a.swing = { dir: nearestDir(angle), angle, t: 0, strikeAt: 0, recover: Math.max(1, Math.round(s.nock * w.speed)), struck: true, power: frac };
}

/** A brain loosing without a shot of its own aimed (a blow in close): straight at the chest of whatever it is after. */
function liftTo(ctx: SimContext, e: Entity): number {
  const t = e.ai?.target != null ? ctx.state.entities.get(e.ai.target) : undefined;
  if (!t) return 0;
  const flat = Math.max(0.5, Math.hypot(t.pos.x - e.pos.x, t.pos.y - e.pos.y));
  return Math.atan2(t.z + bodyOf(ctx.content, ctx.state.tick, t).height * 0.6 - (e.z + ctx.content.rules.items.looseFrom), flat);
}
