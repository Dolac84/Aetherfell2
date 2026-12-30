// Flying a ship by its crew: whoever keeps its helm works the wheel, throttle and lift toward the company's course, as a player would (so the levers show it)
import type { CraftData, CraftDef, Entity, AloftDef, SimContext } from '../../types';
import { thingDef } from '../../content';

/** Turn, thrust and climb (each -1..1) that take a craft to (x, y): turning to face it, easing off near it, cruising high then settling if it is to `land`. */
export function steer(e: Entity, cd: CraftDef, fl: AloftDef, c: CraftData, x: number, y: number, ground: number, rest: number, land: boolean, high = 0): { turn: number; thrust: number; climb: number; arrived: boolean } {
  const dx = x - e.pos.x;
  const dy = y - e.pos.y;
  const dist = Math.hypot(dx, dy);
  const off = Math.atan2(Math.sin(Math.atan2(dy, dx) - e.angle), Math.cos(Math.atan2(dy, dx) - e.angle));
  // Setting down it creeps right onto its spot (the open ground was judged there, not 16 m off).
  const near = land ? Math.min(fl.called.near, 2.5) : fl.called.near;
  const arrived = dist < near;
  const turn = arrived ? 0 : Math.max(-1, Math.min(1, off * 2));
  const thrust = arrived ? 0 : Math.max(0, Math.cos(off)) * Math.max(land ? 0.08 : 0.2, Math.min(1, (dist - near) / 30));
  // Up in the clouds until near enough to sink back down to its cruise (or rest) by the time it gets there.
  const down = ((high - ground) / Math.max(0.5, fl.climb.rate)) * cd.thrust.speed * (1 + fl.air.speed);
  const cruise = Math.max(ground + fl.called.cruise, dist > down + fl.called.near ? high : 0);
  const want = !Number.isFinite(ground) ? e.z : !land || dist > fl.called.near * 3 ? cruise : rest;
  const climb = Math.max(-1, Math.min(1, (want - e.z) / 4));
  return { turn, thrust, climb, arrived: arrived && Math.hypot(c.vel.x, c.vel.y) < 0.6 };
}

/**
 * A crewed ship bound somewhere (`course`) flies there only while one of its crew keeps the helm: the helmsman sets the
 * wheel and the levers it reaches each tick, unless a player stands at one. Nobody at the helm: the levers are left as they are.
 */
export function crewHelm(ctx: SimContext, e: Entity, cd: CraftDef, fl: AloftDef, c: CraftData, posts: readonly Entity[], ground: number, rest: number): void {
  const course = c.course;
  if (!course || c.goal) return;
  const { state, content } = ctx;
  const helm = posts.find((o) => o.control?.by != null && thingDef(content, o.def).station?.works && state.entities.get(o.control.by)?.crew?.craft === e.id);
  if (!helm) return;
  const s = steer(e, cd, fl, c, course.x, course.y, ground, rest, course.land, course.high);
  const want = new Map([[cd.turn.channel, s.turn], [cd.thrust.channel, s.thrust], [fl.climb.channel, s.climb]]);
  for (const o of posts) {
    const ctl = o.control;
    const ch = thingDef(content, o.def).station?.channel;
    const v = ch ? want.get(ch) : undefined;
    if (!ctl || v === undefined || (ctl.by !== null && ctl.by !== helm.control?.by && state.entities.get(ctl.by)?.player)) continue;
    ctl.v = v;
  }
}
