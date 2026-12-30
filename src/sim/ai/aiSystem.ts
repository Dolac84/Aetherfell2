import type { AiData, Creature, Entity, SimContext, Vec2 } from '../../types';
import { drawOn, stopDrawing } from './spellDrawing';
import { rideStep } from './mounted';
import { GROUND_Z } from '../../types';
import { SWING_DIRS } from '../../types';
import { bodyOf, bodyPace, burdenCost, dirAngle, isCreature, isDark, isDisabled, isPanicking, swims, thingDef, weaponStats } from '../../content';
import { decide } from './behaviours';
import { sense } from './senses';
import { tendDoors } from './watch';
import { pathWork } from './paths';
import { flyStep } from './flocking';
import { rushStep } from './charging';
import { ramGoal, swimLevel, swimStep } from './swimming';
import { drive, facesFor, facesWhileStepping, turnBody } from './gait';
import { footing } from '../footing';
import { crewStep } from './crewing';
import { temper } from './temper';

/**
 * Every creature (animal, monster or villager) thinks the same way: now and then it senses what is
 * around and lets its brain pick a behaviour from the shared library (behaviours.ts). In between,
 * this system carries the choice out: steering around walls and trees with short feeler probes,
 * and biting or swinging when a chased target is in reach.
 *
 * This readies one step's thinking: what it answers makes one creature think, act on it and turn (gait.ts), and is
 * called for each in turn (sim/ahead.ts). Null while nobody thinks.
 */
export function thinking(ctx: SimContext): ((e: Entity) => void) | null {
  const { state } = ctx;
  // The "stop every mind" cheat: nobody thinks (sim/cheats holds them still).
  if (state.cheats?.stopAi) return null;
  const night = isDark(ctx.content, state.realm, state.weather);
  pathWork(true);
  return (e) => {
    if (!isCreature(e) || e.player) return;
    if (!e.dead && e.heldBy === null) lead(ctx, e, night);
    turnBody(ctx, e);
  };
}

/** One creature's step: it thinks when it is time to, then carries on with what it chose. */
function lead(ctx: SimContext, e: Creature, night: boolean): void {
  const { state, rng } = ctx;
  const ai = e.ai;
  const a = e.actor;
  if (isDisabled(ctx.content, e.status)) {
    // Stunned or frozen: no thinking, no coasting, and any spell being channelled is lost (sim/magic).
    e.vel.x *= 0.7;
    e.vel.y *= 0.7;
    // A flyer stunned or frozen drops out of the air.
    if (a.aloft) {
      a.aloft = false;
      ai.mode = 'idle';
    }
    if (ai.mode === 'cast') {
      ai.mode = 'idle';
      ai.think = 0;
    }
    return;
  }
  // Hitstop: held in the moment of the blow. Far from every player it sleeps (its ground may not be loaded).
  if ((e.freeze ?? 0) > 0 || !ctx.awake(e.pos.x, e.pos.y)) return;
  const def = thingDef(ctx.content, e.def);
  const brain = def.brain ? ctx.content.brains[def.brain] : undefined;
  if (!brain) return;
  const reach = weaponStats(ctx.content, def, a.weapon)?.reach ?? 1.4;
  const inArms = a.holding !== null ? ctx.state.entities.get(a.holding) : undefined;
  // Standing about with nothing to decide this step: how fast it would walk is not worked out (it is most of a town).
  const still = ai.think > 1 && (ai.mode === 'idle' || ai.mode === 'graze') && !e.crew && e.rider === undefined && !isPanicking(ctx.content, e.status);
  // The same pace rule as a traveller's: a full bag, plate, a crate in the arms, deep water or a raised guard slow it.
  const base = still ? 0 : (def.actor?.speed ?? 3) * bodyPace(ctx.content, e, { held: inArms ? thingDef(ctx.content, inArms.def) : null, swimming: !a.aloft && !!ctx.tiles.info(e.pos.x, e.pos.y).liquid && swims(ctx.tiles, e), ground: a.onGround && !a.aloft ? footing(ctx, e).step : undefined });

  // Ways found this step are shared out (rules.lod.paths cells): once spent, the rest think next step instead of all at once.
  if (--ai.think <= 0 && pathWork() > ctx.content.rules.lod.paths) ai.think = 1;
  else if (ai.think <= 0) {
    // Far from every player a brain thinks less often (rules.lod.pace); a blow or a call still wakes it at once.
    ai.think = (6 + rng.int(8)) * ctx.every(e.pos.x, e.pos.y);
    decide(sense(ctx, e, brain, night));
    temper(ctx, e);
    tendDoors(ctx, e);
  }
  if (brain.doors && ai.shut) shutBehind(ctx, e, ai.shut);
  const fly = def.actor?.fly;
  if (fly && (ai.mode === 'fly' || ai.mode === 'land')) {
    flyStep(ctx, e, fly);
    return;
  }
  // In its own water it swims; any other way of moving is on its feet.
  const sw = def.actor?.swim;
  const level = sw ? swimLevel(ctx, e, sw) : null;
  if (a.aloft && level === null) a.aloft = false;
  // A ship's crew keeps their post aboard while all is calm (sim/ai/crewing.ts).
  if (e.crew && crewStep(ctx, e, base)) return;
  if (e.rider !== undefined && rideStep(ctx, e)) return;

  if (ai.mode === 'rush') {
    rushStep(ctx, e, base);
    return;
  }

  if (ai.draw && ai.mode !== 'cast') stopDrawing(e);

  let target = ai.target !== null ? state.entities.get(ai.target) : undefined;
  if (target && (target.dead || (target.player && target.player.downed > 0))) {
    ai.target = null;
    target = undefined;
    delete a.sheet.channel;
    if (ai.mode === 'chase' || ai.mode === 'attack' || ai.mode === 'cast' || ai.mode === 'spar') {
      ai.mode = 'idle';
      ai.think = 0;
    }
  }

  let goal: Vec2 | null = null;
  let speed = sw && level !== null ? sw.speed : base;
  const pace = speed;
  switch (ai.mode) {
    case 'idle':
    case 'graze':
      speed = 0;
      break;
    case 'wander':
    case 'goto':
    case 'run':
      goal = ai.goal;
      speed = ai.mode === 'wander' ? pace * 0.35 : ai.mode === 'run' ? pace : pace * 0.6;
      break;
    case 'chase':
    case 'attack':
      if (target) goal = target.pos;
      break;
    case 'spar': {
      // Fighting: steps to a spot near the foe (tactics.ts) without striking, facing it all the while. It eases in
      // near that spot, but not while the foe draws away (running off): a slowed hunter would never close the gap.
      goal = target ? ai.goal : null;
      const gap = target ? Math.hypot(target.pos.x - e.pos.x, target.pos.y - e.pos.y) || 1 : 1;
      const away = target ? (target.vel.x * (target.pos.x - e.pos.x) + target.vel.y * (target.pos.y - e.pos.y)) / gap : 0;
      speed = goal && (Math.hypot(goal.x - e.pos.x, goal.y - e.pos.y) > 3 || away > 1) ? base : base * 0.65;
      break;
    }
    case 'flee':
      goal = ai.goal;
      speed = sw && level !== null ? sw.dash : base * (def.mind ? ctx.content.rules.sprint.jog : 1.1);
      // People run for their lives as a traveller sprints: flat out while their breath lasts.
      if (def.mind && level === null && a.sheet.stamina > 1) {
        const S = ctx.content.rules.sprint;
        speed = base * S.pace;
        a.sheet.stamina = Math.max(0, a.sheet.stamina - S.cost * (1 + burdenCost(ctx.content, e, ctx.content.rules.burden.rest)) * ctx.dt);
      }
      break;
    case 'ram':
      goal = level === null ? null : ramGoal(ctx, e);
      if (sw && ai.ram?.on) speed = sw.dash;
      if (!goal) {
        ai.mode = 'idle';
        ai.think = 0;
        delete ai.ram;
      }
      break;
    case 'cast': {
      // Channelling (sim/magic lets it go): face the target, stepping back if it is too close.
      const rule = brain.behaviours.find((b) => b.do === 'cast');
      if (!target || (!a.sheet.channel && !a.wantCast && !ai.draw) || rule?.do !== 'cast') {
        ai.mode = 'idle';
        ai.think = 0;
        break;
      }
      const dx = target.pos.x - e.pos.x;
      const dy = target.pos.y - e.pos.y;
      e.angle = Math.atan2(dy, dx);
      if (ai.draw) drawOn(ctx, e, rule.draw, Math.hypot(dx, dy));
      if (Math.hypot(dx, dy) < rule.keep) {
        const dir = steer(ctx, e, e.angle + Math.PI);
        drive(ctx, e, Math.cos(dir) * base * 0.6, Math.sin(dir) * base * 0.6);
      } else drive(ctx, e, 0, 0);
      return;
    }
  }
  // Busy with its hands: it sees that through where it stands, unless it must run or fight.
  if (a.act) {
    const busy = ai.mode === 'idle' || ai.mode === 'goto' || ai.mode === 'wander' || ai.mode === 'graze';
    // Talk needs no hands: on the road they talk as they walk, or a party leaves its talker behind.
    if ((!busy && a.act.stance !== 'blow') || (a.act.stance === 'talk' && e.errand && ai.mode === 'goto')) delete a.act;
    else {
      goal = null;
      speed = 0;
    }
  }
  if (isPanicking(ctx.content, e.status)) speed = base * 1.2;

  if (goal) {
    const dx = goal.x - e.pos.x;
    const dy = goal.y - e.pos.y;
    const d = Math.hypot(dx, dy);
    const tr = target ? bodyOf(ctx.content, ctx.state.tick, target).radius : 0;
    const onWay = ai.path !== undefined;
    const stop = ai.mode === 'spar' ? 0.3 : target && (ai.mode === 'chase' || ai.mode === 'attack') ? reach * 0.7 + tr : onWay && ai.path?.length ? (tight(ai.path[0], goal) ? 0.3 : 0.6) : 0.4;
    if (onWay || (brain.doors && d > stop)) openAhead(ctx, e, dx, dy, d);
    // Pressing on but held fast (a wall corner the straight line grazes, a beam at head height): plan again from here.
    // Judged by how far it really got, since pushing against a wall keeps its velocity up while it goes nowhere.
    if (d > stop && speed > 0 && ai.mode !== 'spar') held(ai, e.pos, ctx.state.tick);
    else ai.stuck = 0;
    if (sw && level !== null && (d > stop || target)) {
      swimStep(ctx, e, sw, level, goal, d > stop ? speed : speed * 0.35);
    } else if (d > stop) {
      const dir = steer(ctx, e, Math.atan2(dy, dx), onWay ? d : Infinity);
      drive(ctx, e, Math.cos(dir) * speed, Math.sin(dir) * speed);
      e.angle = dir;
      if (ai.mode === 'spar' && target) {
        const foe = Math.atan2(target.pos.y - e.pos.y, target.pos.x - e.pos.x);
        if (facesWhileStepping(ctx, e, dir - foe)) e.angle = foe;
      }
    } else {
      if (sw && level !== null) swimStep(ctx, e, sw, level, null, 0);
      else drive(ctx, e, 0, 0);
      if (target) e.angle = Math.atan2(dy, dx);
      if (ai.mode === 'goto' || ai.mode === 'run' || ai.mode === 'wander') {
        // Next waypoint of a found way, or arrived.
        ai.goal = ai.path?.shift() ?? null;
        if (!ai.goal) {
          delete ai.path;
          delete ai.aim;
        }
      }
    }
    // Committed to a blow: the body comes round to the foe whatever way the feet were going (gait.ts turns it).
    if (target && a.swing && !a.swing.struck && level === null) e.angle = Math.atan2(target.pos.y - e.pos.y, target.pos.x - e.pos.x);
    if (target && (ai.mode === 'chase' || ai.mode === 'attack') && d < reach + tr && !a.swing && !a.charge && a.holding === null && facesFor(e, Math.atan2(dy, dx))) {
      const wp = weaponStats(ctx.content, def, a.weapon);
      const dirs = wp?.swings && wp.swings.length ? wp.swings : SWING_DIRS;
      // Far reach favours the thrust, close quarters the sweeps; now and then a chop or a slash between.
      const w = dirs.map((s) => (s === 'thrust' ? (d > reach * 0.75 ? 3 : 1) : s === 'overhead' ? 1.2 : s === 'left' || s === 'right' ? 2.5 : 1));
      let roll = rng.range(0, w.reduce((x, y) => x + y, 0));
      let pick = dirs[0] ?? 'thrust';
      // Where the roll fell inside the chosen way (0..1) also sets how far off its exact angle the blow leans.
      let lean = 0.5;
      for (let i = 0; i < dirs.length; i++) {
        roll -= w[i] ?? 0;
        if (roll <= 0) {
          pick = dirs[i] ?? pick;
          lean = -roll / Math.max(1e-6, w[i] ?? 1);
          break;
        }
      }
      // Never quite the same angle twice: up to half-way to the next way (melee keeps it to what the weapon can do).
      a.wantSwing = dirAngle(pick) + (lean - 0.5) * 0.7;
      const ch = ctx.content.rules.combat.charge;
      if (wp?.charge && rng.chance(wp.charge)) a.wantCharge = ch.tap + 3 + rng.int(Math.max(1, ch.full - ch.tap - 2));
      e.vel.x *= 0.5;
      e.vel.y *= 0.5;
      const rule = brain.behaviours.find((b) => b.do === ai.doing);
      if (rule && 'growl' in rule && rng.chance(rule.growl)) ctx.emit({ type: 'growl', entity: e.id, x: e.pos.x, y: e.pos.y });
    }
  } else if (sw && level !== null) swimStep(ctx, e, sw, level, null, 0);
  else drive(ctx, e, 0, 0);
}

/** Counts ticks without getting a step from where it started counting; past 1.5 s the way and goal are dropped to be chosen again. */
/** A spot this near that a walker is held fast short of is let be for a while (`AiData.balk`): it waits beside it. */
const BALK_NEAR = 6;
const BALK_TICKS = 600;

function held(ai: AiData, at: Vec2, tick: number): void {
  const from = ai.held;
  if (!from || !ai.stuck || Math.hypot(at.x - from.x, at.y - from.y) > 0.7) {
    ai.held = { x: at.x, y: at.y };
    ai.stuck = 1;
    return;
  }
  if (++ai.stuck <= 30) return;
  const end = ai.aim ?? ai.goal;
  if (end && Math.hypot(end.x - at.x, end.y - at.y) < BALK_NEAR) ai.balk = { x: end.x, y: end.y, until: tick + BALK_TICKS };
  delete ai.path;
  delete ai.aim;
  delete ai.held;
  ai.goal = null;
  ai.stuck = 0;
  ai.think = 0;
}

/** Walking a found way: a shut door on the next stretch is opened the way a player does (it stays open behind). */
function openAhead(ctx: SimContext, e: Creature, dx: number, dy: number, d: number): void {
  const cell = Math.floor(e.z + 0.3);
  for (let t = 0.5; t <= Math.min(1.8, d + 0.5); t += 0.5) {
    const x = Math.floor(e.pos.x + (dx / (d || 1)) * t);
    const y = Math.floor(e.pos.y + (dy / (d || 1)) * t);
    // A leaf in the 3D layer about foot height (up a step or two to a raised house), else a door tile on the ground (GROUND_Z).
    const z = [cell, cell + 1, cell + 2, cell - 1].find((c) => ctx.matter.doorOpen(x, y, c) !== null) ?? GROUND_Z;
    if (ctx.matter.doorOpen(x, y, z) !== false) continue;
    ctx.state.queues.use.push({ player: e.id, tileX: x, tileY: y, z, entity: null });
    // Kept doors (a city gate) are the watch's to shut.
    if (!ctx.matter.info(x, y, z)?.watch) e.ai.shut = { x, y, z, through: false };
    return;
  }
}

/** A door it opened is shut again once it has gone through and nobody stands in the way; walked away from, it is left. */
function shutBehind(ctx: SimContext, e: Creature, s: NonNullable<AiData['shut']>): void {
  const d = Math.hypot(s.x + 0.5 - e.pos.x, s.y + 0.5 - e.pos.y);
  if (d < 0.8) s.through = true;
  if (d > 6 || ctx.matter.doorOpen(s.x, s.y, s.z) !== true) {
    delete e.ai.shut;
    return;
  }
  if (!s.through || d < 1.4) return;
  const inWay = ctx.query.near(s.x + 0.5, s.y + 0.5, 1.2).some((o) => {
    const r = bodyOf(ctx.content, ctx.state.tick, o).radius;
    return Math.abs(o.pos.x - s.x - 0.5) < 0.5 + r && Math.abs(o.pos.y - s.y - 0.5) < 0.5 + r && (s.z === GROUND_Z || Math.abs(o.z - s.z) < 2);
  });
  if (inWay) return;
  ctx.state.queues.use.push({ player: e.id, tileX: s.x, tileY: s.y, z: s.z, entity: null });
  delete e.ai.shut;
}

/** Feel ahead (no further than `upTo`, the next waypoint); if the way is blocked, try angles either side. */
/** The next turn of the way comes right after this one (a stair's foot, a doorway): this one is walked right up to. */
const tight = (next: Vec2 | undefined, goal: Vec2): boolean => !!next && Math.abs(next.x - goal.x) + Math.abs(next.y - goal.y) < 1.6;

/** On a found way: a flight of stairs ahead, each tread within a step of the last and room over it for the head (it would look like a wall to the probe). */
function climbs(ctx: SimContext, e: Creature, a: number, far: number): boolean {
  const v = ctx.state.volume;
  const tall = bodyOf(ctx.content, ctx.state.tick, e).height;
  let h = e.z;
  for (let d = 0.1; d <= far; d += 0.1) {
    const x = e.pos.x + Math.cos(a) * d;
    const y = e.pos.y + Math.sin(a) * d;
    const f = v.floorBelow(x, y, h + 0.55, Math.floor(h - 0.6));
    if (f > h - 0.6) h = f;
    if (v.solidBetween(x, y, h + 0.1, h + tall)) return false;
  }
  return h > e.z + 0.1;
}

/** The ways it tries, straight on first (radians off it). */
const ASIDE = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4];

function steer(ctx: SimContext, e: Creature, want: number, upTo = Infinity): number {
  const radius = bodyOf(ctx.content, ctx.state.tick, e).radius;
  const feel = Math.max(1.2, radius * 3);
  // The body's footprint, as physics tests it (a line that only grazes a tree still catches a shoulder on it).
  const r = radius * 0.8;
  const wide = (x: number, y: number): boolean => {
    const [x0, x1, y0, y1] = [Math.floor(x - r), Math.floor(x + r), Math.floor(y - r), Math.floor(y + r)];
    return ctx.tiles.blocked(x0, y0) || (x1 !== x0 && ctx.tiles.blocked(x1, y0)) || (y1 !== y0 && (ctx.tiles.blocked(x0, y1) || (x1 !== x0 && ctx.tiles.blocked(x1, y1))));
  };
  for (const o of ASIDE) {
    const a = want + o;
    // Straight on it looks no further than the next turn of the way (which may lie right by a wall).
    const probe = Math.min(o === 0 ? upTo : upTo + 0.3, feel);
    const x = e.pos.x + Math.cos(a) * probe;
    const y = e.pos.y + Math.sin(a) * probe;
    if (wide(x, y) || wide(e.pos.x + Math.cos(a) * probe * 0.5, e.pos.y + Math.sin(a) * probe * 0.5)) continue;
    // Walls, pillars and beams in the 3D layer, at about waist to head height (under the footprint too).
    const v = ctx.state.volume;
    if (v.bricks.size && !(o === 0 && e.ai.path && climbs(ctx, e, a, probe)) && (v.solidBetween(x, y, e.z + 0.6, e.z + 1.5) || v.solidBetween(x - r, y - r, e.z + 0.6, e.z + 1.5) || v.solidBetween(x + r, y - r, e.z + 0.6, e.z + 1.5) || v.solidBetween(x - r, y + r, e.z + 0.6, e.z + 1.5) || v.solidBetween(x + r, y + r, e.z + 0.6, e.z + 1.5))) continue;
    // Creatures avoid deep water (but happily cross ice).
    if (ctx.tiles.info(x, y).liquid && ctx.tiles.ground(x, y) < -0.4 && !ctx.tiles.info(e.pos.x, e.pos.y).liquid && !thingDef(ctx.content, e.def).actor?.swim) continue;
    return a;
  }
  return want + Math.PI;
}
