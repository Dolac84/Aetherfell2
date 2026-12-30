// The charge of a heavy beast (behaviour `charge`): it warns whoever comes near, runs them down in a straight line if they will not go, overshoots, and gets its breath back
import { flameOver } from './firelight';
import type { BehaviourDef, Creature, Effect, Entity, SimContext } from '../../types';
import { TICK_RATE } from '../../types';
import { bodyOf, thingDef } from '../../content';
import { act } from '../acting';
import { drive } from './gait';
import { type Senses, type Seen, go, isEnemy } from './senses';

type Way = Extract<BehaviourDef, { do: 'charge' }>;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const wayOf = (ctx: SimContext, e: Entity): Way | undefined => ctx.content.brains[thingDef(ctx.content, e.def).brain ?? '']?.behaviours.find((b): b is Way => b.do === 'charge');

export function charge(s: Senses, b: Way): boolean {
  const { me, ctx } = s;
  const ai = me.ai;
  const { tick } = ctx.state;
  const r = ai.rush;
  if (r && r.stage !== 'warn') {
    const on = s.seen.find((o) => o.e.id === r.on);
    if (r.stage === 'run') {
      if (ai.mode === 'rush') return true;
      delete ai.rush;
      return false;
    }
    if (tick < r.until) {
      // It has made its point: whoever lies still or backs off is let be, whoever strikes it is not.
      if (r.stage === 'content') {
        if (!on?.provoked) {
          if (on && on.d < b.warn) return go(s, 'wander', { x: me.pos.x * 2 - on.e.pos.x, y: me.pos.y * 2 - on.e.pos.y });
          return false;
        }
      } else {
        // Blown after its run: the moment to strike or be gone.
        if (on) me.angle = Math.atan2(on.e.pos.y - me.pos.y, on.e.pos.x - me.pos.x);
        ai.think = 4;
        return go(s, 'idle', null);
      }
    }
    delete ai.rush;
  }
  const foe = s.seen.find((o) => o.d < (o.provoked ? b.warn * 1.6 : b.warn) && !o.e.actor?.aloft && (o.provoked || isEnemy(s, o)) && !(o.e.player && o.e.player.downed > 0));
  if (!foe) {
    delete ai.rush;
    return false;
  }
  if (!foe.provoked && s.night && flameOver(ctx, foe.e.pos, foe.e.z, 0.4)) return false;
  const bodies = bodyOf(ctx.content, ctx.state.tick, me).radius + bodyOf(ctx.content, ctx.state.tick, foe.e).radius;
  // Too close to get up any speed: teeth and claws (the behaviours after this one).
  if (foe.d < b.least + bodies) return false;
  ai.think = 3;
  const to = Math.atan2(foe.e.pos.y - me.pos.y, foe.e.pos.x - me.pos.x);
  me.angle = to;
  if (ai.rush?.on !== foe.e.id) {
    // Angry already, the warning is only as long as it takes to see it coming.
    ai.rush = { stage: 'warn', on: foe.e.id, at: tick, until: tick + (foe.provoked ? b.brace : b.patience) * TICK_RATE, dir: to };
    ctx.emit({ type: 'growl', entity: me.id, x: me.pos.x, y: me.pos.y });
    return warn(s, b);
  }
  const w = ai.rush;
  if (tick % 30 < 4) ctx.emit({ type: 'growl', entity: me.id, x: me.pos.x, y: me.pos.y });
  // Whoever backs away is given the time to; whoever comes on is not.
  if (foe.d < b.near) w.until = Math.min(w.until, tick + b.brace * TICK_RATE);
  if (tick < w.until || !clear(ctx, me, foe)) return warn(s, b);
  ctx.emit({ type: 'growl', entity: me.id, x: me.pos.x, y: me.pos.y });
  // A run in a straight line at where they will be: stepping aside late is the way out of it.
  const lead = Math.min(0.5, foe.d / (b.speed * (thingDef(ctx.content, me.def).actor?.speed ?? 5))) * 0.5;
  const dir = Math.atan2(foe.e.pos.y + foe.e.vel.y * lead - me.pos.y, foe.e.pos.x + foe.e.vel.x * lead - me.pos.x);
  ai.rush = { stage: 'run', on: foe.e.id, at: tick, until: tick + Math.round(((foe.d + b.over) / (b.speed * (thingDef(ctx.content, me.def).actor?.speed ?? 5))) * TICK_RATE * 1.15), dir, hit: [] };
  delete me.actor.act;
  return go(s, 'rush', null);
}

function warn(s: Senses, b: Way): true {
  act(s.ctx.state, s.me, b.stance, 1);
  return go(s, 'idle', null);
}

const clear = (ctx: SimContext, me: Entity, foe: Seen): boolean => ctx.matter.clearLine(me.pos.x, me.pos.y, me.z + 0.6, foe.e.pos.x, foe.e.pos.y, foe.e.z + 0.6);

/** One step of the run (sim/ai/aiSystem.ts): it only bends a little after them, bowls over whatever it meets, and stops short, dazed, at what it cannot. */
export function rushStep(ctx: SimContext, e: Creature, base: number): void {
  const { state } = ctx;
  const r = e.ai.rush;
  const b = wayOf(ctx, e);
  if (!r || r.stage !== 'run' || !b) {
    e.ai.mode = 'idle';
    e.ai.think = 0;
    return;
  }
  const def = thingDef(ctx.content, e.def);
  const on = state.entities.get(r.on);
  const hit = (r.hit ??= []);
  if (on && !hit.includes(on.id)) {
    const off = wrap(Math.atan2(on.pos.y - e.pos.y, on.pos.x - e.pos.x) - r.dir);
    if (Math.abs(off) < 1) r.dir += Math.max(-b.bend, Math.min(b.bend, off));
  }
  const ran = state.tick - r.at;
  const speed = base * b.speed * Math.min(1, 0.4 + ran * 0.08);
  const [cx, cy] = [Math.cos(r.dir), Math.sin(r.dir)];
  const went = r.last ? (e.pos.x - r.last.x) * cx + (e.pos.y - r.last.y) * cy : Infinity;
  r.last = { x: e.pos.x, y: e.pos.y };
  e.angle = r.dir;
  drive(ctx, e, cx * speed, cy * speed);
  for (const o of ctx.query.near(e.pos.x, e.pos.y, def.body.radius + 1.6)) {
    if (o === e || o.dead || o.item || hit.includes(o.id) || o.faction === e.faction || Math.abs(o.z - e.z) > def.body.height) continue;
    const od = bodyOf(ctx.content, ctx.state.tick, o);
    const [dx, dy] = [o.pos.x - e.pos.x, o.pos.y - e.pos.y];
    if ((!od.solid && !o.actor) || Math.hypot(dx, dy) > def.body.radius + od.radius + 0.45 || dx * cx + dy * cy < 0) continue;
    hit.push(o.id);
    bowl(ctx, e, o, b, r.dir, od.mass);
  }
  const done = state.tick >= r.until;
  // Brought up short by a wall, a tree, a rock: it takes its own weight in the skull.
  const stopped = ran > 8 && went < speed * ctx.dt * 0.4 && (e.freeze ?? 0) <= 0;
  if (stopped) state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: b.stunned, source: null, from: { x: e.pos.x + cx, y: e.pos.y + cy } });
  if (!done && !stopped) return;
  const felled = on !== undefined && hit.includes(on.id);
  const content = b.content !== undefined && felled && e.actor.lastAttacker !== on.id;
  e.ai.rush = { stage: content ? 'content' : 'blown', on: r.on, at: state.tick, until: state.tick + Math.round((content ? (b.content ?? 0) : b.rest) * TICK_RATE), dir: r.dir };
  e.ai.mode = 'idle';
  e.ai.think = 0;
}

/** Runs into `o`: a guard held toward it takes the weight, else whoever is not much heavier goes down. */
function bowl(ctx: SimContext, e: Creature, o: Entity, b: Way, dir: number, mass: number): void {
  const facing = Math.abs(wrap(Math.atan2(e.pos.y - o.pos.y, e.pos.x - o.pos.x) - o.angle)) < 1.1;
  const held = !!o.actor?.guard && facing;
  const falls = !held && !!o.actor && mass < thingDef(ctx.content, e.def).body.mass * 1.5;
  const effects: Effect[] = [{ type: 'damage', amount: b.harm, kind: b.kind }, { type: 'push', force: b.force, angle: dir }];
  if (falls) effects.push({ type: 'status', id: 'floored', ticks: b.floor });
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: o.id }, effects, source: e.id, from: { x: e.pos.x, y: e.pos.y }, swing: 'thrust', charge: 0.8, ...(b.aim ? { aim: b.aim } : {}) });
}
