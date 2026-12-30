// Flight: an airship's speed, climb and turn from its levers, its fuel, the wind and the thin air, and the ground it must not meet
import type { CraftDef, Entity, AloftDef, SimContext } from '../../types';
import { thingDef } from '../../content';
import { aboard } from '../hullRoom';
import { haulIn } from './tether';
import { crewHelm, steer } from './crewHelm';
import { broken, crash, falling, holdsUp, stormOn } from './craftWreck';

/** Speed, climb and turn for one tick, from the stations (or the call it is answering), the wind and the thin air. */
export function fly(ctx: SimContext, e: Entity, cd: CraftDef, fl: AloftDef, posts: readonly Entity[], near: boolean, get: (channel: string) => number): void {
  const { state, content, dt } = ctx;
  const c = e.craft;
  if (!c) return;
  const tanks = posts.filter((o) => thingDef(content, o.def).station?.channel === fl.fuel);
  // The highest ground anywhere under it, while anyone is near enough for it to be loaded.
  const ground = near ? groundNow(ctx, e, cd) : -Infinity;
  const rest = ground + cd.clearance;
  crewHelm(ctx, e, cd, fl, c, posts, ground, rest);
  const fuel = tanks.reduce((s, t) => s + (t.control?.v ?? 0), 0);
  // A broken frame answers nothing: it comes down as an unpowered one does.
  const powered = fuel > 0 && !broken(ctx, e, cd);
  let thrust = get(cd.thrust.channel);
  let turn = get(cd.turn.channel);
  let climb = get(fl.climb.channel);
  if (cd.weigh && get(cd.weigh) > 0.95) haulIn(ctx, e);

  if (c.goal && powered) {
    const s = steer(e, cd, fl, c, c.goal.x, c.goal.y, ground, rest, true);
    ({ turn, thrust, climb } = s);
    if (s.arrived && e.z - rest < 0.3) c.goal = null;
  }
  if (!powered) {
    thrust = 0;
    turn = 0;
    climb = 0;
  }
  if (!holdsUp(ctx, e, cd)) climb = Math.min(climb, 0);
  const moored = e.z <= rest + 0.05;
  // Come down a wreck, its levers go slack: mended, it lies there until someone works them.
  if (moored && (!holdsUp(ctx, e, cd) || broken(ctx, e, cd))) for (const o of posts) {
    const ch = o.control ? thingDef(content, o.def).station?.channel : undefined;
    if (o.control && ch && [cd.thrust.channel, cd.turn.channel, fl.climb.channel].includes(ch)) o.control.v = 0;
  }
  const thin = Math.max(0, Math.min(1, (e.z - fl.air.base) / fl.air.span));
  const speed = cd.thrust.speed * (1 + thin * fl.air.speed);
  // Answering a call it flies straight in, the wind ignored, until it touches down. Low over the ground (landing, landed) the wind leaves it be.
  const low = Math.max(0, Math.min(1, (e.z - rest - fl.still) / fl.still));
  const storm = moored ? 0 : stormOn(ctx, e) * low;
  const drift = moored || c.goal ? 0 : fl.wind * (1 - thin * fl.air.calm) * low * (1 + (cd.storm?.push ?? 0) * storm);
  const w = state.weather.wind;
  // Resting on the ground it drags to a stop.
  const k = Math.min(1, (moored ? 4 : 1) * cd.thrust.accel * dt);
  c.vel.x += (Math.cos(e.angle) * thrust * speed + w.x * drift - c.vel.x) * k;
  c.vel.y += (Math.sin(e.angle) * thrust * speed + w.y * drift - c.vel.y) * k;
  c.spin = turn * cd.turn.rate;
  const was = c.vz;
  const fall = falling(ctx, e, cd);
  const vz = powered ? climb * fl.climb.rate : -fl.sink;
  c.vz = (fall > 0 ? Math.min(vz, -fall) : vz) - (cd.storm?.down ?? 0) * storm;
  // Past everybody's reach its ground isn't known: with nothing driving it, it holds where it is rather than sink through the land.
  if (!near && !powered) c.vz = 0;
  // Never into the ground, never above the top of the air: rising ground it cannot climb over in time stops it like a wall.
  if (near && Number.isFinite(ground) && e.z - ground < HIGH) {
    const ahead = groundUnder(ctx, cd, e.pos.x + c.vel.x * dt, e.pos.y + c.vel.y * dt, e.angle + c.spin * dt) + cd.clearance;
    if (ahead > Math.max(rest, e.z) + fl.climb.rate * dt) {
      const v = Math.hypot(c.vel.x, c.vel.y);
      const fore = cd.size[0] - cd.pivot[0];
      // A ship answering a call feels its way in; anything else flown into a hillside strikes it.
      if (v > 0 && !c.goal) crash(ctx, e, cd, v, e.pos.x + (c.vel.x / v) * fore, e.pos.y + (c.vel.y / v) * fore, e.z + 1);
      c.vel.x = 0;
      c.vel.y = 0;
      c.spin = 0;
    }
  }
  if (e.z + c.vz * dt < rest) {
    crash(ctx, e, cd, -was, e.pos.x, e.pos.y, e.z + 0.5);
    c.vz = (rest - e.z) / dt;
  }
  // Over land higher than that (or called up to it) it still rides at its cruise above the peaks, never pressed down into them.
  const lid = Math.max(fl.air.top, Math.max(rest, c.goal ? ctx.tiles.ground(c.goal.x, c.goal.y) : rest) + fl.called.cruise);
  if (e.z + c.vz * dt > lid) c.vz = Math.max(-fl.climb.rate, (lid - e.z) / dt);

  // Fuel burns while it flies under its own power.
  if (powered && (Math.abs(thrust) > 0.02 || Math.abs(turn) > 0.02 || Math.abs(climb) > 0.02)) {
    let left = dt;
    for (const t of tanks) {
      if (!t.control || left <= 0) continue;
      const take = Math.min(t.control.v, left);
      t.control.v -= take;
      left -= take;
    }
  }
}

/** Metres over the ground beyond which a craft is high: its ground is looked for only every `SPARE` ticks, and nothing ahead can stop it within a tick. */
const HIGH = 8;
const SPARE = 5;
const under = new WeakMap<Entity, { g: number; x: number; y: number; a: number }>();

/** The highest ground under the craft now: every tick while low and moving, now and then while high over the land or still. */
function groundNow(ctx: SimContext, e: Entity, cd: CraftDef): number {
  const had = under.get(e);
  const still = had && Math.abs(had.x - e.pos.x) + Math.abs(had.y - e.pos.y) < 0.02 && Math.abs(had.a - e.angle) < 0.002;
  if (had && (still || e.z - had.g > HIGH) && (ctx.state.tick + e.id) % SPARE) return had.g;
  const g = groundUnder(ctx, cd, e.pos.x, e.pos.y, e.angle);
  under.set(e, { g, x: e.pos.x, y: e.pos.y, a: e.angle });
  return g;
}

/** The highest ground or building under the craft's whole box (every metre across it), were it at (x, y) turned to `yaw`. */
export function groundUnder(ctx: SimContext, cd: CraftDef, x: number, y: number, yaw: number): number {
  const at = { pos: { x, y }, angle: yaw };
  const [x0, y0] = cd.low ?? [0, 0];
  const nx = Math.ceil(cd.size[0] - x0);
  const ny = Math.ceil(cd.size[1] - y0);
  let g = -Infinity;
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= ny; j++) {
      const p = aboard(at, cd, x0 + ((cd.size[0] - x0) * i) / nx, y0 + ((cd.size[1] - y0) * j) / ny);
      // Buildings count as ground: it rests on their roofs and, unable to climb over one in time, stops against it.
      g = Math.max(g, ctx.tiles.ground(p.x, p.y), ctx.state.volume.worldTop(p.x, p.y));
    }
  }
  return g;
}
