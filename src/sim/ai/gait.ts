// Bodies with weight: creatures gather speed and slow down at their own rate, keep less of it sideways and backwards, and turn no faster than their body can (content/motion.ts)
import type { Creature, MotionDef, SimContext, SimSystem } from '../../types';
import { headingShare, isCreature, motionOf, motionScale, thingDef } from '../../content';
import { footing } from '../footing';

const DEG = Math.PI / 180;
const wrap = (a: number): number => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/** Its motion row and how much quicker than the row its own mass makes it. */
export function bodyMotion(ctx: SimContext, e: Creature): [MotionDef, number] {
  const def = thingDef(ctx.content, e.def);
  const m = motionOf(ctx.content, def);
  return [m, motionScale(m, def.body.mass)];
}

/**
 * Moves a creature's velocity toward (wx, wy) m/s as a body can: no quicker than its `accel` (`brake` when slowing
 * or turning back), and only part of the speed when going aside of or behind the way its body faces now.
 */
export function drive(ctx: SimContext, e: Creature, wx: number, wy: number): void {
  if (e.seat !== undefined) {
    // In the saddle the legs are the mount's: the wish goes to the reins (sim/ai/mounted.ts), as a share of their own pace.
    const own = thingDef(ctx.content, e.def).actor?.speed ?? 3;
    e.actor.reins = { x: wx / own, y: wy / own };
    return;
  }
  // Standing, and to stand on.
  if (wx === 0 && wy === 0 && e.vel.x === 0 && e.vel.y === 0) {
    e.vel.x = e.vel.y = 0;
    return;
  }
  const [m, k] = bodyMotion(ctx, e);
  // Feet on ice and frost hold their momentum as a player's do (the pace the ground allows is in bodyPace).
  const f = e.actor.onGround && !e.actor.aloft ? footing(ctx, e) : null;
  const ws = Math.hypot(wx, wy);
  if (ws > 0) {
    const f = headingShare(m, Math.atan2(wy, wx) - (e.ai.yaw ?? e.angle));
    wx *= f;
    wy *= f;
  }
  const v2 = e.vel.x * e.vel.x + e.vel.y * e.vel.y;
  const rate = (wx * e.vel.x + wy * e.vel.y < v2 ? m.brake : m.accel) * k * ctx.dt;
  let dx = wx - e.vel.x;
  let dy = wy - e.vel.y;
  const dv = Math.hypot(dx, dy);
  if (dv > rate) {
    dx *= rate / dv;
    dy *= rate / dv;
  }
  e.vel.x += dx * (1 - (f?.keep ?? 0));
  e.vel.y += dy * (1 - (f?.keep ?? 0));
  if (ws === 0 && Math.abs(e.vel.x) + Math.abs(e.vel.y) < 0.05) e.vel.x = e.vel.y = 0;
}

/** Least share of its speed a body steps at while still facing its foe; slower than that, it turns the way it goes and watches the foe over its shoulder. */
const STEP_FACING = 0.6;

/** Whether, going `rel` radians off the way to its foe, it keeps facing the foe (a person sidesteps) or turns to go (a wolf circles). */
export function facesWhileStepping(ctx: SimContext, e: Creature, rel: number): boolean {
  return headingShare(bodyMotion(ctx, e)[0], rel) >= STEP_FACING;
}

/**
 * After every system had its say on where a creature faces (its brain, a fight, a talk), its body turns that way no
 * faster than it can: quick standing, wider at a run. The way it faced last is a brain note (`ai.yaw`), never sent.
 */
/** How far off a foe a body may still face and strike: a blow starts only once it has come round (radians). */
const STRIKE_CONE = 0.7;
/** How much faster a body turns while winding up a blow. */
const LUNGE = 2;

/** Whether the body (its turned facing, not just the way it wants to face) is round toward `ang` enough to strike. */
export function facesFor(e: Creature, ang: number): boolean {
  return Math.abs(wrap(ang - (e.ai.yaw ?? e.angle))) < STRIKE_CONE;
}

/** Turn already spent this tick by each body (radians), so a second pass the same tick only spends what is left. */
const spent = new WeakMap<SimContext, { tick: number; by: Map<number, number> }>();

/**
 * Turns each creature's body toward where its brain faced it, by at most its body's turn rate (content/motion.ts).
 * Runs right after the brains (so blows and steps go where the body faces) and again last (talk, crafting and
 * the like face others later in the tick): the two passes share one tick's turning.
 */
export const turnSystem: SimSystem = (ctx: SimContext) => {
  for (const e of ctx.query.lively()) if (isCreature(e) && !e.player) turnBody(ctx, e);
};

/** One body's turn toward where its brain faced it (`turnSystem`). */
export function turnBody(ctx: SimContext, e: Creature): void {
  const ai = e.ai;
  if (e.dead || e.heldBy !== null || e.actor.aloft || ai.yaw === undefined) {
    ai.yaw = e.angle;
    return;
  }
  const d = wrap(e.angle - ai.yaw);
  if (d === 0) return;
  let used = spent.get(ctx);
  if (!used || used.tick !== ctx.state.tick) spent.set(ctx, (used = { tick: ctx.state.tick, by: new Map() }));
  const [m, k] = bodyMotion(ctx, e);
  const def = thingDef(ctx.content, e.def);
  const run = Math.min(1, Math.hypot(e.vel.x, e.vel.y) / Math.max(0.5, def.actor?.speed ?? 3));
  // Winding up a blow the whole body twists into it: a lunge comes round faster than a walk.
  const sw = e.actor.swing;
  const lunge = sw && !sw.struck ? LUNGE : 1;
  const gone = used.by.get(e.id) ?? 0;
  const most = Math.max(0, (m.turn + (m.turnRun - m.turn) * run) * k * lunge * DEG * ctx.dt - gone);
  const step = Math.max(-most, Math.min(most, d));
  e.angle = wrap(ai.yaw + step);
  ai.yaw = e.angle;
  if (step !== 0) used.by.set(e.id, gone + Math.abs(step));
}
