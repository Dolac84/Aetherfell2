// Flyers: boid flocking in the air, coming down to perch on the ground, roofs or treetops, and bolting when spooked
import type { BehaviourDef, Creature, FlyDef, SimContext, Vec2 } from '../../types';
import { TICK_RATE } from '../../types';
import { isCreature, thingDef } from '../../content';
import { shoalsNear } from '../shoals';
import { type Senses, runAlong } from './senses';

type Way<K extends BehaviourDef['do']> = Extract<BehaviourDef, { do: K }>;

/** Most flockmates one bird steers by: boids need only a few neighbours. */
const MATES = 7;

/** Height of the highest thing under a flyer at height z: the ground, a treetop or rock, the top of the 3D layer (a roof), or under a roof the floor beneath. */
function under(ctx: SimContext, x: number, y: number, z: number): number {
  const g = Math.max(ctx.tiles.ground(x, y), ctx.tiles.waterLevel(x, y));
  // Under a roof (a cave, a bridge, a house) the column's top is the roof itself: steer by the floor beneath instead.
  if (covered(ctx, x, y, z)) return Math.max(g, ctx.state.volume.floorBelow(x, y, z + 0.5));
  let h = Math.max(g, ctx.state.volume.topAt(x, y));
  if (ctx.tiles.blocked(x, y)) {
    const t = ctx.tiles.info(x, y).height;
    h = Math.max(h, g + (t > 0 ? t : 4));
  }
  return h;
}

const covered = (ctx: SimContext, x: number, y: number, z: number): boolean => Number.isFinite(ctx.state.volume.ceilingAbove(x, y, z));

/** Where a bird can sit here, or NaN (open water, a wall with no top). */
function perchAt(ctx: SimContext, x: number, y: number, z: number): number {
  const g = ctx.tiles.ground(x, y);
  if (covered(ctx, x, y, z)) {
    if (ctx.tiles.blocked(x, y)) return NaN;
    const f = ctx.state.volume.floorBelow(x, y, z + 0.5);
    return f > g ? f : ctx.tiles.info(x, y).liquid ? NaN : g;
  }
  const top = ctx.state.volume.topAt(x, y);
  if (ctx.tiles.blocked(x, y)) {
    const t = ctx.tiles.info(x, y).height;
    return t > 0 ? Math.max(top, g + t) : NaN;
  }
  if (top > g) return top;
  return ctx.tiles.info(x, y).liquid ? NaN : g;
}

/** Takes to the air off whatever it sat on, heading `far` metres along (dx, dy). */
function takeOff(e: Creature, f: FlyDef, dx: number, dy: number, far: number): true {
  const l = Math.hypot(dx, dy) || 1;
  e.actor.aloft = true;
  e.vz = Math.max(e.vz, f.climb);
  e.ai.mode = 'fly';
  e.ai.goal = { x: e.pos.x + (dx / l) * far, y: e.pos.y + (dy / l) * far };
  e.ai.target = null;
  delete e.ai.path;
  delete e.ai.aim;
  delete e.ai.perch;
  return true;
}

const flying = (e: Creature): boolean => e.ai.mode === 'fly' || e.ai.mode === 'land';

/** Rock or a wall of cells a flyer at height z (h tall) would fly into at (x, y). */
function walled(ctx: SimContext, x: number, y: number, z: number, h: number): boolean {
  if (ctx.tiles.blocked(x, y)) {
    const t = ctx.tiles.info(x, y).height;
    if (ctx.tiles.ground(x, y) + (t > 0 ? t : 4) > z) return true;
  }
  return ctx.state.volume.solidBetween(x, y, z + 0.05, z + h);
}

const TURNS = [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI];

/** Heading into a wall it cannot clear (rock up to a cave's roof, a house side), it turns to the nearest clear way and makes that its goal. */
function steerClear(ctx: SimContext, e: Creature, h: number): void {
  const goal = e.ai.goal;
  if (!goal) return;
  const dx = goal.x - e.pos.x;
  const dy = goal.y - e.pos.y;
  const far = Math.hypot(dx, dy);
  if (far < 0.5) return;
  const a = Math.atan2(dy, dx);
  const clear = (b: number, d: number): boolean => !walled(ctx, e.pos.x + Math.cos(b) * d, e.pos.y + Math.sin(b) * d, e.z, h);
  if (clear(a, 1.2)) return;
  for (const t of TURNS) {
    const b = a + t;
    if (!clear(b, 1.2) || !clear(b, 3)) continue;
    const go = Math.max(far, 6);
    e.ai.goal = { x: e.pos.x + Math.cos(b) * go, y: e.pos.y + Math.sin(b) * go };
    return;
  }
}

/** Bolts from a fright; its own kind close by catch it a moment later. */
export function spook(s: Senses, b: Way<'spook'>): boolean {
  const { me, ctx } = s;
  const { rng } = ctx;
  let from: Vec2 | undefined = me.ai.startled;
  delete me.ai.startled;
  if (!from && s.fire.count > 0) from = { x: me.pos.x + s.fire.x, y: me.pos.y + s.fire.y };
  if (!from) from = s.seen.find((o) => o.provoked || (o.e.def !== me.def && o.d < b.within && o.feeling < 1))?.e.pos;
  if (!from) return false;
  let dx = me.pos.x - from.x;
  let dy = me.pos.y - from.y;
  if (Math.hypot(dx, dy) < 0.1) [dx, dy] = [rng.range(-1, 1), rng.range(-1, 1)];
  const scare = { x: from.x, y: from.y };
  for (const o of ctx.query.near(me.pos.x, me.pos.y, b.spread)) {
    if (o === me || o.def !== me.def || o.dead || !isCreature(o) || flying(o) || o.ai.startled) continue;
    o.ai.startled = scare;
    o.ai.think = Math.min(o.ai.think, 1 + rng.int(5));
  }
  const fly = thingDef(ctx.content, me.def).actor?.fly;
  if (!fly) return runAlong(s, dx, dy, b.distance);
  if (!flying(me)) return takeOff(me, fly, dx, dy, b.distance);
  const l = Math.hypot(dx, dy) || 1;
  me.ai.mode = 'fly';
  me.ai.goal = { x: me.pos.x + (dx / l) * b.distance, y: me.pos.y + (dy / l) * b.distance };
  delete me.ai.perch;
  return true;
}

/** Flies with its flock, now and then comes down to perch, and takes off again with the others. */
export function flock(s: Senses, b: Way<'flock'>): boolean {
  const { me, ctx } = s;
  const { rng } = ctx;
  const ai = me.ai;
  const fly = thingDef(ctx.content, me.def).actor?.fly;
  if (!fly) return false;
  if (ai.mode === 'land') return true;
  const mates = ctx.query.near(me.pos.x, me.pos.y, fly.near).filter((o): o is Creature => o !== me && o.def === me.def && !o.dead && isCreature(o));
  if (ai.mode !== 'fly') {
    // Perched: once the whole flock is down, now and then one lifts off and the rest go with it.
    if (!mates.some(flying) && rng.chance(b.lift)) {
      const a = rng.range(0, Math.PI * 2);
      const to = { x: me.pos.x + Math.cos(a) * b.roam, y: me.pos.y + Math.sin(a) * b.roam };
      for (const o of mates) if (!flying(o)) takeOff(o, fly, to.x - o.pos.x, to.y - o.pos.y, Math.hypot(to.x - o.pos.x, to.y - o.pos.y));
      return takeOff(me, fly, to.x - me.pos.x, to.y - me.pos.y, b.roam);
    }
    ai.mode = 'idle';
    ai.goal = null;
    ai.think = b.stay[0] + rng.int(b.stay[1] - b.stay[0] + 1);
    return true;
  }
  // Flockmates coming down or already down draw the rest down beside them.
  const down = mates.find((o) => o.ai.mode !== 'fly');
  // One heading for the flock: the oldest bird in the air picks it, the rest take it up.
  const lead = mates.reduce<Creature>((l, o) => (o.ai.mode === 'fly' && o.id < l.id ? o : l), me);
  if (!down && lead !== me && lead.ai.goal) {
    ai.goal = { x: lead.ai.goal.x, y: lead.ai.goal.y };
    return true;
  }
  const end = ai.goal;
  if (!down && end && Math.hypot(end.x - me.pos.x, end.y - me.pos.y) > 3) return true;
  if (down || rng.chance(b.land)) {
    const spot = perchSpot(s, b, down);
    if (spot) {
      ai.mode = 'land';
      ai.goal = { x: spot.x, y: spot.y };
      ai.perch = spot.z;
      return true;
    }
  }
  const home = ai.home;
  const catchAt = b.shoals ? feeding(s, b.shoals) : null;
  if (catchAt) {
    ai.goal = { x: catchAt.x + rng.range(-12, 12), y: catchAt.y + rng.range(-12, 12) };
    ai.mode = 'fly';
    return true;
  }
  ai.goal = { x: home.x + rng.range(-b.roam, b.roam), y: home.y + rng.range(-b.roam, b.roam) };
  ai.mode = 'fly';
  return true;
}

/** Where fish are to be had near a flock: a boat with a catch in her net or on her deck, else the nearest shoal. */
function feeding(s: Senses, reach: number): Vec2 | null {
  const { me, ctx } = s;
  const near = (a: Vec2, b: Vec2): number => Math.hypot(a.x - me.pos.x, a.y - me.pos.y) - Math.hypot(b.x - me.pos.x, b.y - me.pos.y);
  const nets = ctx.query.near(me.pos.x, me.pos.y, reach).filter((o) => o.stored?.length && thingDef(ctx.content, o.def).nets);
  return nets.sort((a, b) => near(a.pos, b.pos))[0]?.pos ?? shoalsNear(ctx, me.pos.x, me.pos.y, reach).sort(near)[0] ?? null;
}

/** Where to come down: beside a flockmate already down, by food in sight, else a few spots round about (high ones with chance `high`). */
function perchSpot(s: Senses, b: Way<'flock'>, down: Creature | undefined): { x: number; y: number; z: number } | null {
  const { me, ctx } = s;
  const { rng } = ctx;
  const near = (x: number, y: number, r: number): { x: number; y: number; z: number } | null => {
    for (let i = 0; i < 4; i++) {
      const px = x + rng.range(-r, r);
      const py = y + rng.range(-r, r);
      const z = perchAt(ctx, px, py, me.z);
      if (Number.isFinite(z)) return { x: px, y: py, z };
    }
    return null;
  };
  const at = down?.ai.mode === 'land' ? down.ai.goal : down?.pos;
  if (at) return near(at.x, at.y, 1.2);
  if (b.lure) {
    const food = ctx.query.near(me.pos.x, me.pos.y, s.range).find((o) => o.item && !o.dead && o.heldBy === null && ctx.content.items[o.item.id]?.category === b.lure);
    if (food) return near(food.pos.x, food.pos.y, 1);
  }
  const high = rng.chance(b.high);
  let best: { x: number; y: number; z: number } | null = null;
  for (let i = 0; i < 6; i++) {
    const spot = near(me.pos.x + me.vel.x, me.pos.y + me.vel.y, 8);
    if (spot && (!best || (high && spot.z > best.z))) best = spot;
    if (best && !high) break;
  }
  return best;
}

/** One tick in the air: flock (keep apart, match, close in), head for its goal, keep its height over what is below, and land. */
export function flyStep(ctx: SimContext, e: Creature, f: FlyDef): void {
  const ai = e.ai;
  e.actor.aloft = true;
  if (!ai.flock || (ctx.state.tick + e.id) % 5 === 0) {
    ai.flock = [];
    for (const o of ctx.query.near(e.pos.x, e.pos.y, f.near)) {
      if (o === e || o.def !== e.def || o.dead || o.ai?.mode !== 'fly') continue;
      ai.flock.push(o.id);
      if (ai.flock.length >= MATES) break;
    }
  }
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let ax = 0;
  let ay = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let n = 0;
  for (const id of ai.flock) {
    const o = ctx.state.entities.get(id);
    if (!o || o.dead) continue;
    const dx = e.pos.x - o.pos.x;
    const dy = e.pos.y - o.pos.y;
    const dz = e.z - o.z;
    const d = Math.hypot(dx, dy, dz) || 0.01;
    if (d < f.space) {
      const k = (f.space - d) / (f.space * d);
      sx += dx * k;
      sy += dy * k;
      sz += dz * k;
    }
    ax += o.vel.x;
    ay += o.vel.y;
    cx += o.pos.x;
    cy += o.pos.y;
    cz += o.z;
    n++;
  }
  const landing = ai.mode === 'land';
  if (!landing && (ctx.state.tick + e.id) % 4 === 0 ) steerClear(ctx, e, thingDef(ctx.content, e.def).body.height);
  const goal = ai.goal;
  let vx = 0;
  let vy = 0;
  let gd = 0;
  if (goal) {
    gd = Math.hypot(goal.x - e.pos.x, goal.y - e.pos.y);
    if (gd > 0.01) {
      vx = ((goal.x - e.pos.x) / gd) * f.speed;
      vy = ((goal.y - e.pos.y) / gd) * f.speed;
    }
  }
  if (n && !landing) {
    vx += (ax / n - e.vel.x) * 0.3 + (cx / n - e.pos.x) * 0.4;
    vy += (ay / n - e.vel.y) * 0.3 + (cy / n - e.pos.y) * 0.4;
  }
  vx += sx * f.speed;
  vy += sy * f.speed;
  const top = landing ? Math.min(f.speed, gd * 1.5 + 0.4) : f.speed;
  const sp = Math.hypot(vx, vy);
  if (sp > top) {
    vx *= top / sp;
    vy *= top / sp;
  }
  // Keep its own height over what is under it and just ahead (a tree, a roof); landing, come down onto the perch.
  const floor = Math.max(under(ctx, e.pos.x, e.pos.y, e.z), under(ctx, e.pos.x + e.vel.x * 0.4, e.pos.y + e.vel.y * 0.4, e.z));
  const [lo, hi] = f.height;
  let want = floor + lo + ((e.id % 7) / 6) * (hi - lo);
  if (n && !landing) want = (want + cz / n) * 0.5;
  if (landing) want = gd < 2.5 ? (ai.perch ?? floor) : Math.max(ai.perch ?? floor, floor) + lo * 0.5;
  // Never up into a roof: under one it flies in the room left between floor and ceiling.
  const roof = ctx.state.volume.ceilingAbove(e.pos.x, e.pos.y, e.z + 0.05) - thingDef(ctx.content, e.def).body.height - 0.3;
  if (want > roof) want = Math.max(floor + 0.3, roof);
  const vz = Math.max(-f.climb * 1.5, Math.min(f.climb, (want - e.z) * 1.5 + sz * f.speed));
  e.vel.x += (vx - e.vel.x) * 0.2;
  e.vel.y += (vy - e.vel.y) * 0.2;
  e.vz += (vz - e.vz) * 0.3;
  if (!landing && e.z < floor + 0.3) e.vz = Math.max(e.vz, f.climb * 0.5);
  if (e.vz > 0 && e.z + e.vz / TICK_RATE > roof) e.vz = Math.max(0, (roof - e.z) * TICK_RATE);
  if (Math.hypot(e.vel.x, e.vel.y) > 0.2) e.angle = Math.atan2(e.vel.y, e.vel.x);
  if (landing && goal && gd < 0.4 && Math.abs(e.z - (ai.perch ?? e.z)) < 0.4) {
    e.pos.x = goal.x;
    e.pos.y = goal.y;
    e.z = Math.max(e.z, ai.perch ?? e.z);
    e.vel.x = e.vel.y = e.vz = 0;
    e.actor.aloft = false;
    ai.mode = 'idle';
    ai.goal = null;
    ai.think = 0;
    delete ai.perch;
  }
}
