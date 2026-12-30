// A ridden mount goes where its rider's reins point at its own pace (its load, the ground, deep water, its wind), or, still wild, where it likes
import type { Creature, Entity, SimContext } from '../../types';
import { bodyLoad, bodyPace, swimming, thingDef, towSpeed } from '../../content';
import { footing } from '../footing';
import { drive } from './gait';
import { boundFor } from '../bound';
import { type Senses, go, goVia, isEnemy } from './senses';

/** Steps a mount with a rider on it; false when nobody rides it (its own brain moves it then). Foresight steps a guest's mount with it. */
export function rideStep(ctx: SimContext, m: Creature): boolean {
  const r = m.rider !== undefined ? ctx.state.entities.get(m.rider) : undefined;
  if (!r || r.seat !== m.id) return false;
  const c = ctx.content;
  const R = c.rules.riding;
  const def = thingDef(c, m.def);
  const a = m.actor;
  const wet = !!ctx.tiles.info(m.pos.x, m.pos.y).liquid && swimming(ctx.tiles, m.pos.x, m.pos.y, m.z);
  const cart = ctx.state.entities.get(a.towing ?? -1);
  const tow = cart ? towSpeed(c, cart, ctx.tiles.info(cart.pos.x, cart.pos.y).material, def.body.mass) : undefined;
  const base = (def.actor?.speed ?? 3) * bodyPace(c, m, { held: null, ...(tow === undefined ? {} : { tow }), swimming: wet, ground: a.onGround ? footing(ctx, m).step : undefined });
  if (r.faction !== m.faction) {
    // Not broken yet: it bolts and twists about under its rider, heedless of the reins.
    const h = (m.ai.yaw ?? m.angle) + Math.sin(ctx.state.tick * 0.09 + m.id) * 1.4;
    m.angle = h;
    drive(ctx, m, Math.cos(h) * base * 0.8, Math.sin(h) * base * 0.8);
    return true;
  }
  const rein = r.actor?.reins ?? { x: 0, y: 0 };
  const pull = Math.hypot(rein.x, rein.y);
  let share = Math.min(R.gallop, pull);
  // Winded, it will not gallop; past what it can bear (rider, pack and plate) it plods like any overloaded body.
  if (share > R.trot && a.sheet.stamina <= 1) share = R.trot;
  if (def.saddle && thingDef(c, r.def).body.mass + bodyLoad(c, r, null) > def.saddle.carry) share *= c.rules.pace.over;
  // Its wind comes back by the rule every body's does (rpgSystem); a gallop spends it faster than that.
  if (share > R.trot) a.sheet.stamina = Math.max(0, a.sheet.stamina - R.tire * ctx.dt);
  const k = pull > 0 ? (share / pull) * base : 0;
  // A body turns toward where it is told to face (turnSystem eases it round at its own rate).
  if (pull > 0.05) m.angle = Math.atan2(rein.y, rein.x);
  drive(ctx, m, rein.x * k, rein.y * k);
  return true;
}

/**
 * A follower whose lead rides: the nearest free mount of their side close by, to go to and get on (asked through
 * `wantRide`, as a traveller's key asks); their lead on foot again, they get down. Mounts themselves never ride.
 */
export function saddleFor(ctx: SimContext, me: Creature, lead: Entity): Entity | null {
  if (thingDef(ctx.content, me.def).saddle) return null;
  if (lead.seat === undefined) {
    if (me.seat !== undefined) me.actor.wantRide = -1;
    return null;
  }
  if (me.seat !== undefined) return null;
  let best: Entity | null = null;
  let bd = SPARE;
  for (const o of ctx.query.near(me.pos.x, me.pos.y, SPARE)) {
    if (o.dead || o.rider !== undefined || o.faction !== me.faction || o.id === lead.seat || !thingDef(ctx.content, o.def).saddle) continue;
    const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y);
    if (d < bd) [best, bd] = [o, d];
  }
  if (best && bd <= ctx.content.rules.riding.reach * 0.8) me.actor.wantRide = best.id;
  return best;
}

/**
 * Someone with a beast of their own (a mounted band): into the saddle when there is far to go, a foe making off
 * included, and down off it to fight or once there. True while walking to it.
 */
export function ownSaddle(s: Senses): boolean {
  const { me, ctx } = s;
  const R = ctx.content.rules.riding;
  const m = ctx.state.entities.get(me.ai.mount ?? -1);
  if (!m || m.dead || m.ai?.keeper !== me.id) {
    delete me.ai.mount;
    return false;
  }
  const foe = s.seen.find((o) => isEnemy(s, o))?.e ?? ctx.state.entities.get(me.ai.target ?? -1);
  const to = (foe && !foe.dead ? foe.pos : undefined) ?? boundFor(ctx, me);
  const far = to ? Math.hypot(to.x - me.pos.x, to.y - me.pos.y) : 0;
  if (me.seat !== undefined) {
    if (me.seat === m.id && far < R.own.down) me.actor.wantRide = -1;
    return false;
  }
  if (far < R.own.up || m.rider !== undefined) return false;
  const d = Math.hypot(m.pos.x - me.pos.x, m.pos.y - me.pos.y);
  if (d > R.own.fetch || d > far * 0.7) return false;
  if (d > R.reach * 0.8) return goVia(s, 'run', m.pos);
  me.actor.wantRide = m.id;
  return go(s, 'idle', null);
}

/** How far a follower looks for a spare mount (m). */
const SPARE = 25;
