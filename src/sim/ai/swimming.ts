// Creatures of the water: how they move through it, follow shoals, stalk boats, bask on the shore and slip away
import type { BehaviourDef, Content, Creature, Entity, SimContext, SwimDef, Vec2 } from '../../types';
import { TICK_RATE } from '../../types';
import { isDark, thingDef } from '../../content';
import { herdTake } from '../herds';
import { offHull } from '../hullRoom';
import { hullLight } from '../lightAt';
import { shoalsNear } from '../shoals';
import { openWater } from '../splash';
import { seaLift } from '../swell';
import { type Senses, busy, go, isEnemy } from './senses';

type Way<K extends BehaviourDef['do']> = Extract<BehaviourDef, { do: K }>;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The water's surface at a spot deep enough for this swimmer, else null. */
export function roomAt(ctx: SimContext, sw: SwimDef, x: number, y: number): number | null {
  if (!ctx.tiles.loaded(x, y)) return null;
  const level = openWater(ctx.tiles, x, y);
  return level !== null && level - ctx.tiles.ground(x, y) >= sw.room ? level : null;
}

/** The surface over a creature that is swimming now, or null (ashore, aboard, no swimmer at all). */
export function swimLevel(ctx: SimContext, e: Creature, sw: SwimDef): number | null {
  return e.aboard === undefined ? roomAt(ctx, sw, e.pos.x, e.pos.y) : null;
}

/** Whether a swimmer can get its teeth into someone: in the water, or low enough over it (a rowboat's thwart, not a cog's deck). */
export function bites(ctx: SimContext, sw: SwimDef, o: Entity): boolean {
  const level = roomAt(ctx, sw, o.pos.x, o.pos.y);
  return level !== null && o.z < level + sw.rear;
}

const TURNS = [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2, Math.PI];

/** The way nearest to the one it wants with water enough (and no hull or pier) ahead of it. */
function clearWay(ctx: SimContext, e: Creature, sw: SwimDef, want: number, far: number, level: number): number {
  const r = thingDef(ctx.content, e.def).body.radius;
  const vol = ctx.state.volume;
  for (const t of TURNS) {
    const a = want + t;
    let clear = true;
    for (const d of [Math.min(far, r * 2 + 1), Math.min(far, r * 2 + 5)]) {
      const x = e.pos.x + Math.cos(a) * d;
      const y = e.pos.y + Math.sin(a) * d;
      if ((!sw.shore && roomAt(ctx, sw, x, y) === null) || ctx.tiles.blocked(x, y) || (vol.bricks.size > 0 && vol.solidBetween(x, y, Math.min(e.z, level - 1), level + 0.4))) clear = false;
    }
    if (clear) return a;
  }
  return want + Math.PI;
}

/** Metres of water it wants over its back just now. */
function depthNow(ctx: SimContext, e: Creature, sw: SwimDef, near: number): number {
  const m = e.ai.mode;
  if (m === 'ram') return e.ai.ram?.on ? 0.5 : sw.depth[1];
  if (m === 'chase' || m === 'attack') return near < 7 ? -sw.rear : 0;
  if (m === 'flee' || m === 'run') return sw.depth[1];
  const wave = 0.5 - 0.5 * Math.cos(((ctx.state.tick + e.id * 97) / (sw.breath * TICK_RATE)) * Math.PI * 2);
  // Mostly down, up for a breath now and then.
  return sw.depth[0] + (sw.depth[1] - sw.depth[0]) * Math.min(1, wave * 1.6);
}

/** One tick in the water, making for `goal` at `speed`: it comes round no faster than it can and swims the way it faces. */
export function swimStep(ctx: SimContext, e: Creature, sw: SwimDef, level: number, goal: Vec2 | null, speed: number): void {
  e.actor.aloft = true;
  const body = thingDef(ctx.content, e.def).body;
  const far = goal ? Math.hypot(goal.x - e.pos.x, goal.y - e.pos.y) : Infinity;
  let v = speed;
  if (goal && far > 0.3) {
    const at = Math.atan2(goal.y - e.pos.y, goal.x - e.pos.x);
    const off = wrap((e.ai.ram?.on ? at : clearWay(ctx, e, sw, at, far, level)) - e.angle);
    const most = sw.turn * ctx.dt;
    e.angle = wrap(e.angle + Math.max(-most, Math.min(most, off)));
    v *= Math.max(0.3, Math.cos(off));
  } else v = 0;
  e.vel.x += (Math.cos(e.angle) * v - e.vel.x) * 0.12;
  e.vel.y += (Math.sin(e.angle) * v - e.vel.y) * 0.12;
  const lift = level === 0 ? seaLift(ctx, e.pos.x, e.pos.y) : 0;
  const want = Math.max(ctx.tiles.ground(e.pos.x, e.pos.y) + 0.15, level + lift - depthNow(ctx, e, sw, far) - body.height);
  const vz = Math.max(-sw.climb, Math.min(sw.climb, (want - e.z) * 2.5));
  e.vz += (vz - e.vz) * 0.25;
}

/** The nearest water with room for it (or, `dry`: the nearest shore to lie on) within `reach` m, looked for round about. */
function edge(ctx: SimContext, e: Creature, sw: SwimDef, reach: number, dry: boolean, away?: number): Vec2 | null {
  const from = ctx.rng.range(0, Math.PI * 2);
  for (let d = 4; d <= reach; d += 4) for (let i = 0; i < 12; i++) {
    const a = away === undefined ? from + (i / 12) * Math.PI * 2 : away + TURNS[i % TURNS.length]!;
    const x = e.pos.x + Math.cos(a) * d;
    const y = e.pos.y + Math.sin(a) * d;
    if (!ctx.tiles.loaded(x, y)) continue;
    if (!dry) {
      if (roomAt(ctx, sw, x, y) !== null) return { x, y };
    } else if (openWater(ctx.tiles, x, y) === null && !ctx.tiles.blocked(x, y) && ctx.tiles.ground(x, y) > 0.15 && ctx.tiles.ground(x, y) < 1.4) return { x, y };
  }
  return null;
}

const swimOf = (s: Senses): SwimDef | undefined => thingDef(s.ctx.content, s.me.def).actor?.swim;

/** An open wound that stains the water. */
const bleeds = (c: Content, status: Entity['status']): boolean => Object.keys(status).some((id) => (status[id] ?? 0) > 0 && !!c.statuses[id]?.tags?.includes('wound'));

/** The nearest enemy bleeding into the water within `reach` m, whichever way it faces: blood carries. */
export function scent(s: Senses, sw: SwimDef, reach: number): Entity | undefined {
  const { ctx, me } = s;
  let best: Entity | undefined;
  let bd = reach;
  for (const o of ctx.query.near(me.pos.x, me.pos.y, reach)) {
    if (o === me || o.dead || !o.actor || !bleeds(ctx.content, o.status) || !isEnemy(s, { e: o, d: 0, feeling: ctx.content.factions[me.faction]?.feels[o.faction] ?? 0, provoked: false, alarm: 0 }) || !bites(ctx, sw, o)) continue;
    const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y);
    if (d < bd) [best, bd] = [o, d];
  }
  return best;
}

export function feed(s: Senses, b: Way<'feed'>): boolean {
  const { ctx, me } = s;
  const ai = me.ai;
  const sw = swimOf(s);
  if (!sw || swimLevel(ctx, me, sw) === null) return false;
  if (ai.fed !== undefined) {
    if (ctx.state.tick < ai.fed) return false;
    delete ai.fed;
  }
  let best: Entity | undefined;
  let bd = b.within;
  for (const o of ctx.query.near(me.pos.x, me.pos.y, b.within)) {
    if (!o.item || o.dead || o.heldBy !== null || o.aboard !== undefined || ctx.content.items[o.item.id]?.category !== 'food') continue;
    const level = roomAt(ctx, sw, o.pos.x, o.pos.y);
    const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y);
    if (level !== null && o.z < level + 0.6 && d < bd) [best, bd] = [o, d];
  }
  if (best?.item) {
    if (bd > thingDef(ctx.content, me.def).body.radius + 1.6) return go(s, 'goto', { x: best.pos.x, y: best.pos.y });
    if (--best.item.count <= 0) best.dead = true;
    ctx.emit({ type: 'splash', x: best.pos.x, y: best.pos.y, z: best.z, force: 0.6, r: 0.6, vx: 0, vy: 0, vz: 1 });
    ai.fed = ctx.state.tick + b.sated * TICK_RATE;
    return go(s, 'wander', { x: me.pos.x * 2 - best.pos.x, y: me.pos.y * 2 - best.pos.y });
  }
  const shoal = shoalsNear(ctx, me.pos.x, me.pos.y, b.within)[0];
  if (!shoal) return false;
  if (Math.hypot(shoal.x - me.pos.x, shoal.y - me.pos.y) > shoal.r * 0.5) return busy(s, 'feed', 'goto') || go(s, 'goto', { x: shoal.x + ctx.rng.range(-6, 6), y: shoal.y + ctx.rng.range(-6, 6) });
  herdTake(ctx, shoal.fish, shoal.x, shoal.y, b.eats);
  ai.fed = ctx.state.tick + b.sated * TICK_RATE;
  return false;
}

/** How plainly a hull shows to something below: the water she stirs, her lamps on it after dark, and the shape of her overhead. */
function shows(ctx: SimContext, e: Entity, b: Way<'ram'>): number {
  const c = e.craft;
  if (!c) return 0;
  const way = Math.min(1, Math.hypot(c.vel.x, c.vel.y) / 2);
  const glow = isDark(ctx.content, ctx.state.realm, ctx.state.weather) ? hullLight(ctx, e) : 0;
  return b.sight + b.noise * way + b.glow * glow;
}

export function ram(s: Senses, b: Way<'ram'>): boolean {
  const { ctx, me } = s;
  const ai = me.ai;
  const sw = swimOf(s);
  if (!sw || swimLevel(ctx, me, sw) === null || ai.fed !== undefined) return false;
  if (ai.mode === 'ram' && ai.ram) {
    ai.think = 10;
    return true;
  }
  if (ctx.state.tick < (ai.rest ?? 0)) return false;
  let best: Entity | undefined;
  let bd = Infinity;
  for (const o of ctx.query.near(me.pos.x, me.pos.y, b.within)) {
    const f = thingDef(ctx.content, o.def).craft?.float;
    if (!f || !o.craft || o.dead || (o.craft.flood ?? 0) >= 1 || roomAt(ctx, sw, o.pos.x, o.pos.y) === null) continue;
    const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y);
    if (d < bd && d < b.within * shows(ctx, o, b)) [best, bd] = [o, d];
  }
  if (!best) return false;
  ai.rest = ctx.state.tick + b.rest * TICK_RATE;
  ai.ram = { craft: best.id };
  ctx.emit({ type: 'growl', entity: me.id, x: me.pos.x, y: me.pos.y });
  return go(s, 'ram', { ...best.pos });
}

/** Metres it draws off before it turns on a hull. */
const RUN_UP = 15;

/** Where it makes for while it is after a hull: off to a distance, then at her side (sim/craft/bumping.ts lands the blow). Null: she is gone. */
export function ramGoal(ctx: SimContext, e: Creature): Vec2 | null {
  const r = e.ai.ram;
  const hull = r ? ctx.state.entities.get(r.craft) : undefined;
  const cd = hull ? thingDef(ctx.content, hull.def).craft : undefined;
  if (!r || !hull?.craft || !cd || (hull.craft.flood ?? 0) >= 1) return null;
  const off = offHull(hull, cd, e.pos.x, e.pos.y);
  const [dx, dy] = [e.pos.x - hull.pos.x, e.pos.y - hull.pos.y];
  const d = Math.hypot(dx, dy) || 1;
  if (!r.on && (off > RUN_UP * 0.8 || ctx.state.tick > (e.ai.rest ?? 0))) r.on = true;
  if (r.on) return { x: hull.pos.x + hull.craft.vel.x * 0.8, y: hull.pos.y + hull.craft.vel.y * 0.8 };
  return { x: hull.pos.x + (dx / d) * (RUN_UP + d - off), y: hull.pos.y + (dy / d) * (RUN_UP + d - off) };
}

export function prowl(s: Senses, b: Way<'prowl'>): boolean {
  const { ctx, me } = s;
  const sw = swimOf(s);
  if (!sw) return false;
  if (busy(s, 'prowl', 'wander')) return true;
  if (swimLevel(ctx, me, sw) === null) {
    const to = edge(ctx, me, sw, 60, false);
    return to ? go(s, 'goto', to) : false;
  }
  for (let i = 0; i < 5; i++) {
    const to = { x: me.ai.home.x + ctx.rng.range(-b.roam, b.roam), y: me.ai.home.y + ctx.rng.range(-b.roam, b.roam) };
    if (roomAt(ctx, sw, to.x, to.y) !== null) return go(s, 'wander', to);
  }
  return go(s, 'wander', { x: me.pos.x + ctx.rng.range(-15, 15), y: me.pos.y + ctx.rng.range(-15, 15) });
}

export function haul(s: Senses, b: Way<'haul'>): boolean {
  const { ctx, me } = s;
  const sw = swimOf(s);
  if (!sw) return false;
  if (swimLevel(ctx, me, sw) !== null) {
    if (busy(s, 'haul', 'goto')) return true;
    const to = ctx.rng.chance(b.chance) ? edge(ctx, me, sw, b.within, true) : null;
    return to ? go(s, 'goto', to) : false;
  }
  if (busy(s, 'haul', 'goto')) return true;
  // Out on the sand: it lies there till it has had enough of it.
  const now = ctx.state.tick;
  if (me.ai.rest === undefined) me.ai.rest = now + b.stay[0] + ctx.rng.int(b.stay[1] - b.stay[0] + 1);
  if (now >= me.ai.rest) {
    delete me.ai.rest;
    return false;
  }
  return go(s, 'idle', null);
}

export function dive(s: Senses, b: Way<'dive'>): boolean {
  const { ctx, me } = s;
  const sw = swimOf(s);
  if (!sw) return false;
  const from = me.ai.startled ?? s.seen.find((o) => o.provoked || (o.e.def !== me.def && o.d < b.within && o.feeling < 0.5 && thingDef(ctx.content, o.e.def).body.mass > 20))?.e.pos;
  delete me.ai.startled;
  if (!from) return false;
  const away = Math.atan2(me.pos.y - from.y, me.pos.x - from.x);
  if (swimLevel(ctx, me, sw) !== null) return go(s, 'flee', { x: me.pos.x + Math.cos(away) * b.distance, y: me.pos.y + Math.sin(away) * b.distance });
  const to = edge(ctx, me, sw, 40, false);
  return go(s, 'run', to ?? { x: me.pos.x + Math.cos(away) * b.distance, y: me.pos.y + Math.sin(away) * b.distance });
}
