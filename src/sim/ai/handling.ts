// Brain behaviours for hands: grabbing loose items into the bag, throwing them at enemies and shooting a bow (the player's own pick-up, throw and draw).
import type { BehaviourDef, ItemDef } from '../../types';
import { actorHandling, bodyOf, chargeTicks, dirAngle, itemDef, itemWeapon, thingDef, throwSpeed, unsteady } from '../../content';
import { homeBook } from '../homes';
import { type Senses, clearShot, go, isEnemy } from './senses';

type Def<K extends BehaviourDef['do']> = Extract<BehaviourDef, { do: K }>;

/** Goes to a loose item it can see and, once in reach, asks for it (actor.wantPick; sim/rpg picks it up). */
export function grab(s: Senses, b: Def<'grab'>): boolean {
  const { me, ctx } = s;
  const carried = me.actor.inventory.reduce((n, st) => n + st.count, 0);
  if (carried >= b.keep) return false;
  // What their own town is missing is left for whoever takes it back to the store.
  const missing = homeBook(ctx.state, ctx.content, me)?.missing;
  const want = s.items.find((o) => o.d <= b.within && o.e.item && !missing?.[o.e.item.id] && (!b.throwables || !!itemDef(ctx.content, o.e.item.id)?.thrown) && (!b.want || itemDef(ctx.content, o.e.item.id)?.category === b.want));
  if (!want) return false;
  // Already on its way to this one: keep going without rolling again.
  const onIt = me.ai.doing === 'grab' && me.ai.goal !== null && Math.hypot(me.ai.goal.x - want.e.pos.x, me.ai.goal.y - want.e.pos.y) < 0.5;
  if (!onIt && !ctx.rng.chance(b.chance)) return false;
  if (Math.hypot(want.e.pos.x - me.pos.x, want.e.pos.y - me.pos.y) <= 1) {
    me.actor.wantPick = want.e.id;
    return go(s, 'idle', null);
  }
  return go(s, 'goto', { x: want.e.pos.x, y: want.e.pos.y });
}

/** Throws from the bag at an enemy in range with a clear line, aimed in an arc to land on them (actor.wantThrow). */
export function throwAt(s: Senses, b: Def<'throw'>): boolean {
  const { me, ctx } = s;
  const foe = s.seen.find((o) => isEnemy(s, o) && o.d >= b.range[0] && o.d <= b.range[1] && clearShot(s, o.e));
  if (!foe) return false;
  let pick: { id: string; def: ItemDef } | null = null;
  for (const st of me.actor.inventory) {
    const def = itemDef(ctx.content, st.id);
    if (!def) continue;
    if (def.thrown) {
      pick = { id: st.id, def };
      break;
    }
    if (b.anything && !pick) pick = { id: st.id, def };
  }
  if (!pick || !ctx.rng.chance(b.chance)) return false;
  const dx = foe.e.pos.x - me.pos.x;
  const dy = foe.e.pos.y - me.pos.y;
  const flat = Math.hypot(dx, dy);
  // The lower of the two arcs that carry this far at full speed; a bit higher for a foe up a slope.
  const v = throwSpeed(pick.def, 5);
  const lift = 0.5 * Math.asin(Math.min(1, (ctx.content.rules.gravity * flat) / (v * v))) + Math.atan2(foe.e.z - me.z, Math.max(1, flat)) * 0.5;
  const yaw = Math.atan2(dy, dx);
  me.angle = yaw;
  me.actor.wantThrow = { item: pick.id, yaw, lift, power: 1 };
  return go(s, 'idle', null, foe.e.id);
}

/** Draws a launcher in hand on an enemy in range with a clear line and lets it go at full draw (actor.wantSwing + wantCharge, aimLift). */
export function shootAt(s: Senses, b: Def<'shoot'>): boolean {
  const { me, ctx } = s;
  const a = me.actor;
  const sh = a.weapon ? itemWeapon(ctx.content, a.weapon)?.shoots : undefined;
  if (!sh || !a.inventory.some((st) => st.count > 0 && itemDef(ctx.content, st.id)?.ammo === sh.ammo)) return false;
  const foe = s.seen.find((o) => isEnemy(s, o) && o.d >= b.range[0] && o.d <= b.range[1] && clearShot(s, o.e));
  if (!foe) return false;
  const drawing = !!a.charge || !!a.swing;
  if (!drawing && !ctx.rng.chance(b.chance)) return false;
  const dx = foe.e.pos.x - me.pos.x;
  const dy = foe.e.pos.y - me.pos.y;
  const flat = Math.max(0.5, Math.hypot(dx, dy));
  const dz = foe.e.z + bodyOf(ctx.content, ctx.state.tick, foe.e).height * 0.6 - (me.z + ctx.content.rules.items.looseFrom);
  // Straight at the chest, raised by the arc a full draw needs to carry that far; a steady hand, not a perfect one.
  const lift = Math.atan2(dz, flat) + 0.5 * Math.asin(Math.min(1, (ctx.content.rules.gravity * flat) / (sh.speed * sh.speed)));
  me.angle = Math.atan2(dy, dx) + unsteady(ctx.content, me, ctx.state.tick);
  a.aimLift = lift + ctx.rng.range(-AIM_WOBBLE, AIM_WOBBLE);
  if (!drawing) {
    const angle = dirAngle('thrust');
    a.wantSwing = angle;
    a.wantCharge = chargeTicks(ctx.content, actorHandling(ctx.content, thingDef(ctx.content, me.def), a.weapon), angle);
  }
  return go(s, 'idle', null, foe.e.id);
}

/** How far off (radians, either way) a creature's aim may be. */
const AIM_WOBBLE = 0.025;
