// The watch: keepers tend their doors (tile `watch`: a city gate and its guards) and go to stop whoever their place is owed by (rules.law)
import type { BehaviourDef, Creature, SimContext } from '../../types';
import { KEEPERS, coloursOf, isNight, keptDoorNear, sway } from '../../content';
import { type Senses, go, goVia } from './senses';
import { knowFace } from '../looks';
import { speakTo } from '../scenes';

/** How far (m) from a kept door another keeper's hold on it, or their use of it, counts as the same door. */
const HOLD_REACH = 10;

/**
 * A keeper (a role some door tile names as its `watch`) standing within a few metres of one of its doors uses it the
 * way anyone does: shuts it at night (unless they agreed to let someone through) and opens it by day. Nobody near, it
 * stays as it was: a gate whose guards are dead stays open all night. Keepers never undo one another.
 */
export function tendDoors(ctx: SimContext, e: Creature): void {
  const n = e.npc;
  if (!n || !KEEPERS.has(n.role)) return;
  const night = isNight(ctx.content.rules.day, ctx.state.weather);
  if (night && (n.letThrough ?? 0) > ctx.state.tick) return;
  // Still on the way to their post (perhaps through this very door): they see to it once there.
  if ((e.ai?.path?.length ?? 0) > 0) return;
  const spot = keptDoorNear(ctx.matter, e.pos.x, e.pos.y, Math.floor(e.z), 4, n.role, night);
  if (!spot) return;
  // The gate is one door: if another keeper already sees to it this tick, or holds it up (agreed to let someone through,
  // or is walking through it), the rest leave it alone rather than undo them.
  const near = (x: number, y: number): boolean => Math.abs(x - spot[0]) + Math.abs(y - spot[1]) <= HOLD_REACH;
  if (ctx.state.queues.use.some((u) => u.entity === null && near(u.tileX, u.tileY))) return;
  const tick = ctx.state.tick;
  if (night && ctx.query.near(spot[0] + 0.5, spot[1] + 0.5, HOLD_REACH).some((o) => o !== e && o.npc?.role === n.role && (o.npc.letThrough ?? 0) > tick)) return;
  ctx.state.queues.use.push({ player: e.id, tileX: spot[0], tileY: spot[1], z: spot[2], entity: null });
}

/**
 * Sent to stop a traveller who owes their place (sim/social/law.ts sets `ai.arrest`): goes to them, stands before them
 * and tells them once what they owe. Once its time is up unpaid, it hates them (its `hunt` takes over). Hurt, its `defend`
 * answers first; paid, the law takes the arrest off.
 */
export function arrest(s: Senses, b: Extract<BehaviourDef, { do: 'arrest' }>): boolean {
  const { me, ctx } = s;
  const a = me.ai.arrest;
  if (!a) return false;
  const who = ctx.state.entities.get(a.who);
  if (!who || who.dead || s.seen.some((o) => o.provoked)) {
    if (!who || who.dead) delete me.ai.arrest;
    return false;
  }
  const T = ctx.content.talk.law;
  if (a.colours && !coloursOf(ctx.content, who)) {
    if (a.said) ctx.emit({ type: 'say', speaker: me.id, text: T.stripped[me.id % T.stripped.length] ?? '' });
    delete me.ai.arrest;
    return false;
  }
  if (ctx.state.tick >= a.until) {
    // Defied, it becomes a deed on the slate like any other, so paying squares it.
    if (a.colours && me.npc && who.player) ctx.state.queues.places.push({ place: me.npc.locationId, what: 'colours', by: who.player.name, fine: a.fine });
    delete me.ai.arrest;
    sway(ctx.state.factions, ctx.content.rules.people.remember, me, who, -2);
    if (a.said && T.fight.length) ctx.emit({ type: 'say', speaker: me.id, text: T.fight[me.id % T.fight.length] ?? '' });
    return false;
  }
  const d = Math.hypot(who.pos.x - me.pos.x, who.pos.y - me.pos.y);
  if (d > b.near) return goVia(s, d > b.near * 4 ? 'run' : 'goto', { x: who.pos.x, y: who.pos.y });
  me.angle = Math.atan2(who.pos.y - me.pos.y, who.pos.x - me.pos.x);
  if (!a.said && T.stop.length) {
    a.said = true;
    knowFace(me, who);
    if (a.colours) return ctx.emit({ type: 'say', speaker: me.id, text: T.strip[me.id % T.strip.length] ?? '' }), go(s, 'idle', null);
    speakTo(me, 'arrest', who.id);
  }
  return go(s, 'idle', null);
}
