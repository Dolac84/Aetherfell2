// Brain behaviours for living through a fight: mending (a healing draught from the bag, or rest), taking cover out of sight, luring a foe over a trap, giving up
import { dropSwag } from '../captives';
import { beaten, quit } from '../routed';
import { alight } from '../heldReact';
import { markScore } from '../scoreMarks';
import type { BehaviourDef, Entity, Vec2 } from '../../types';
import { bagOf, countItem, removeItem } from '../../types';
import { bodyOf, itemDef, sway, thingDef, tooFull } from '../../content';
import { type Senses, go, goVia, isEnemy } from './senses';

type Def<K extends BehaviourDef['do']> = Extract<BehaviourDef, { do: K }>;

/** The enemy to mind: the nearest one in sight, else (still at it) the one it hid or lay in wait from. */
function threat(s: Senses, kind: 'cover' | 'lure'): Entity | null {
  const seen = s.seen.find((o) => isEnemy(s, o));
  if (seen) return seen.e;
  const ai = s.me.ai;
  const was = ai.doing === kind && ai.target !== null ? s.ctx.state.entities.get(ai.target) : undefined;
  return was && !was.dead && Math.hypot(was.pos.x - s.me.pos.x, was.pos.y - s.me.pos.y) < s.range ? was : null;
}

/** Eye height of a body of `height` standing at (x, y), `r` metres off from where it stands at height z, or null where it cannot stand. */
function eyeAt(s: Senses, x: number, y: number, z: number, r: number, height: number): number | null {
  const { ctx } = s;
  if (ctx.tiles.blocked(x, y)) return null;
  const g = ctx.tiles.ground(x, y);
  const stand = Math.max(g, ctx.state.volume.floorBelow(x, y, z + 0.6));
  // Up a slope it can climb, or down off a floor's edge only a short drop.
  if (stand - z > r * 0.8 + 0.6 || z - stand > 3) return null;
  if (ctx.matter.solid(x, y, stand + 0.5) || ctx.matter.solid(x, y, stand + height * 0.8)) return null;
  return stand + height * 0.85;
}

function eyeOf(s: Senses, e: Entity): number {
  return e.z + bodyOf(s.ctx.content, s.ctx.state.tick, e).height * 0.85;
}

/** Waits where it stands, facing the foe (and keeping it in mind). */
function hold(s: Senses, foe: Entity): true {
  s.me.angle = Math.atan2(foe.pos.y - s.me.pos.y, foe.pos.x - s.me.pos.x);
  return go(s, 'idle', null, foe.id);
}

/** Walks a found way to `to`, keeping the foe in mind. */
function head(s: Senses, to: Vec2, foe: Entity): true {
  goVia(s, 'run', to);
  s.me.ai.target = foe.id;
  return true;
}

export function mend(s: Senses, b: Def<'mend'>): boolean {
  const { me, ctx } = s;
  // (Down on their knees they stay there till they are let go: resting would hold them on the spot.)
  if (me.hp >= me.maxHp * b.below || me.ai.yielded) return false;
  // One that has had enough leaves the field before it rests (sim/routed.ts).
  if (me.ai.beaten && me.ai.trek && Math.hypot(me.ai.trek.x - me.pos.x, me.ai.trek.y - me.pos.y) > 10) return false;
  // Not what a full belly would refuse: they would stand with it in their hand until they bled out.
  const cure = me.actor.inventory.find((st) => {
    const use = itemDef(ctx.content, st.id)?.use;
    // One already at work in them does no more for a second swallow.
    return use?.some((f) => f.type === 'heal') && !use.some((f) => f.type === 'status' && !!me.status?.[f.id]) && !tooFull(ctx.content, me, use);
  });
  if (cure) {
    me.actor.wantUse = cure.id;
    return go(s, 'idle', null);
  }
  // Rests only where no enemy can see it. One that just hurt it counts as seeing it even past a bush or a corner:
  // resting there is only standing still to be bitten.
  const eye = eyeOf(s, me);
  // (Not while still on its way to a hiding place.)
  const hiding = me.ai.doing === 'cover' && me.ai.mode === 'run' && me.ai.goal !== null;
  const sees = (o: (typeof s.seen)[number]): boolean => o.provoked || ctx.matter.clearLine(o.e.pos.x, o.e.pos.y, eyeOf(s, o.e), me.pos.x, me.pos.y, eye);
  if (b.rest <= 0 || hiding || s.seen.some((o) => isEnemy(s, o) && sees(o))) return false;
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'heal', amount: (b.rest * me.ai.think) / 20 }], source: me.id, from: null });
  return go(s, 'idle', null);
}

export function cover(s: Senses, b: Def<'cover'>): boolean {
  const { me, ctx } = s;
  const foe = threat(s, 'cover');
  if (!foe) return false;
  const d = Math.hypot(foe.pos.x - me.pos.x, foe.pos.y - me.pos.y);
  const wants = me.hp < me.maxHp * b.below || (!!b.recharge && (me.actor.castCooldown ?? 0) > 0);
  const fe = eyeOf(s, foe);
  const hidden = !ctx.matter.clearLine(foe.pos.x, foe.pos.y, fe, me.pos.x, me.pos.y, eyeOf(s, me));
  if (!wants || d < b.near) {
    // Done hiding but out of sight: step out towards where the foe was, to fight on.
    if (hidden && me.ai.doing === 'cover' && d >= b.near) return head(s, foe.pos, foe);
    return false;
  }
  if (hidden) return hold(s, foe);
  // On its way to a hiding place already: keep going.
  const end = me.ai.aim ?? me.ai.goal;
  if (me.ai.doing === 'cover' && me.ai.mode === 'run' && end && Math.hypot(end.x - me.pos.x, end.y - me.pos.y) > 0.8) return true;
  const body = thingDef(ctx.content, me.def).body;
  const best: { at: Vec2 | null; score: number } = { at: null, score: Infinity };
  const consider = (x: number, y: number, behind: boolean): void => {
    const eye = eyeAt(s, x, y, me.z, Math.hypot(x - me.pos.x, y - me.pos.y), body.height);
    if (eye === null || Math.hypot(x - foe.pos.x, y - foe.pos.y) < b.near) return;
    // Out of sight even if the foe steps a little to either side (not just round a corner's edge).
    const l = Math.hypot(x - foe.pos.x, y - foe.pos.y) || 1;
    const px = -(y - foe.pos.y) / l;
    const py = (x - foe.pos.x) / l;
    if (!behind && [-0.8, 0, 0.8].some((k) => ctx.matter.clearLine(foe.pos.x + px * k, foe.pos.y + py * k, fe, x, y, eye))) return;
    // Nearest first, and not much nearer the foe than it is now.
    const sc = Math.hypot(x - me.pos.x, y - me.pos.y) + Math.max(0, d - Math.hypot(x - foe.pos.x, y - foe.pos.y)) * 2;
    if (sc < best.score) [best.at, best.score] = [{ x, y }, sc];
  };
  // Walls, rises and floors hide it (the same line of sight senses use)...
  for (let r = 1.5; r <= b.within; r += 1.5) {
    for (let k = 0; k < 16; k++) consider(me.pos.x + Math.cos((k * Math.PI) / 8) * r, me.pos.y + Math.sin((k * Math.PI) / 8) * r, false);
  }
  // ...and so does a big solid thing it can crouch behind (a crate, a sarcophagus).
  for (const p of s.props) {
    const pb = thingDef(ctx.content, p.e.def).body;
    if (!pb.solid || pb.height < body.height * 0.45 || p.d > b.within) continue;
    const ax = p.e.pos.x - foe.pos.x;
    const ay = p.e.pos.y - foe.pos.y;
    const l = Math.hypot(ax, ay) || 1;
    const off = pb.radius + body.radius + 0.3;
    consider(p.e.pos.x + (ax / l) * off, p.e.pos.y + (ay / l) * off, true);
  }
  return best.at ? head(s, best.at, foe) : false;
}

export function lure(s: Senses, b: Def<'lure'>): boolean {
  const { me, ctx } = s;
  const foe = threat(s, 'lure');
  if (!foe || foe.heldBy !== null) return false;
  const d = Math.hypot(foe.pos.x - me.pos.x, foe.pos.y - me.pos.y);
  const mass = thingDef(ctx.content, foe.def).body.mass;
  const busy = me.ai.doing === 'lure';
  if (d < 2.5 || (!busy && !ctx.rng.chance(b.chance))) return false;
  // The nearest armed trap the foe is heavy enough to set off, and the foe not already standing in its burst.
  let trap: { e: Entity; reach: number; radius: number } | null = null;
  for (const p of s.props) {
    const c = thingDef(ctx.content, p.e.def).contact;
    if (!c || c.cooldown < 30 || p.e.cooldown > 0 || mass < c.minMass || p.d > b.within) continue;
    if (Math.hypot(p.e.pos.x - foe.pos.x, p.e.pos.y - foe.pos.y) < c.radius + 1) continue;
    trap = { e: p.e, reach: c.reach, radius: c.radius };
    break;
  }
  if (!trap) return false;
  const t = trap.e.pos;
  const ax = t.x - foe.pos.x;
  const ay = t.y - foe.pos.y;
  const l = Math.hypot(ax, ay) || 1;
  const off = trap.radius + 1.2;
  const far = { x: t.x + (ax / l) * off, y: t.y + (ay / l) * off };
  if (Math.hypot(far.x - me.pos.x, far.y - me.pos.y) < 1) return hold(s, foe);
  // On the foe's side of it: round the trap by its flank first, never across it.
  const along = ((me.pos.x - t.x) * ax + (me.pos.y - t.y) * ay) / l;
  const aside = Math.abs((me.pos.x - t.x) * -ay + (me.pos.y - t.y) * ax) / l;
  if (along < -0.3 || (along < off * 0.5 && aside < trap.reach + 1.2)) {
    const side = (me.pos.x - t.x) * -ay + (me.pos.y - t.y) * ax >= 0 ? 1 : -1;
    return head(s, { x: t.x + (-ay / l) * off * side, y: t.y + (ax / l) * off * side }, foe);
  }
  return head(s, far, foe);
}

/** Has given up the fight: other brains leave it be. */
export function yielded(e: Entity): boolean {
  return !!e.ai?.yielded || !!e.ai?.bound;
}

export function giveUp(s: Senses, b: Def<'yield'>): boolean {
  const { me, ctx } = s;
  const ai = me.ai;
  const tick = ctx.state.tick;
  const y = ai.yielded;
  if (y) {
    if (s.seen.some((o) => isEnemy(s, o) && o.d < b.clear)) y.last = tick;
    const to = ctx.state.entities.get(y.to);
    if (tick - y.last < b.ticks) {
      me.actor.crouch = true;
      if (to) me.angle = Math.atan2(to.pos.y - me.pos.y, to.pos.x - me.pos.x);
      return go(s, 'idle', null);
    }
    // Spared: up again, glad of it, and off about its business (it has given its word for this fight).
    delete ai.yielded;
    me.actor.crouch = false;
    ai.defiant = true;
    if (to) sway(ctx.state.factions, ctx.content.rules.people.remember, me, to, b.grateful);
    if (to) markScore(ctx, me, to, ctx.content.scores.spared);
    if (to) quit(ctx, me, to);
    return false;
  }
  if (me.hp >= me.maxHp * b.below) {
    delete ai.defiant;
    return false;
  }
  if (ai.defiant) return false;
  const foe = s.seen.find((o) => isEnemy(s, o) && o.d < b.clear && (o.provoked || o.e.id === me.actor.lastAttacker));
  if (!foe) return false;
  // The fewer of its own still standing by it, the readier it is to give up.
  const own = s.seen.filter((o) => o.e.faction === me.faction && o.e.actor);
  const standing = own.filter((o) => !o.e.ai?.yielded && o.e.ai?.mode !== 'flee' && o.e.hp >= o.e.maxHp * b.below).length;
  const alone = own.length === 0 ? 1 : 1 - standing / own.length;
  if (!ctx.rng.chance(b.chance + b.alone * alone)) {
    ai.defiant = true;
    return false;
  }
  const a = me.actor;
  const drop = [];
  if (a.weapon) drop.push({ id: a.weapon, count: 1, ...alight(ctx, me, a.weapon) });
  if (a.weapon) ai.lost = a.weapon;
  a.weapon = null;
  // The torch was in hand and the weapon away: that goes down too.
  if (ai.bears && a.sheathed) {
    drop.push({ id: a.sheathed, count: 1 });
    ai.lost = a.sheathed;
    a.sheathed = null;
  }
  delete ai.bears;
  const coin = ctx.content.rules.currency;
  const purse = Math.floor(countItem(bagOf(me), coin) * b.purse);
  if (purse > 0 && removeItem(bagOf(me), coin, purse)) drop.push({ id: coin, count: purse });
  if (drop.length) ctx.dropItems(me.pos.x + Math.cos(me.angle) * 0.5, me.pos.y + Math.sin(me.angle) * 0.5, me.z + 0.4, drop);
  dropSwag(ctx, me);
  a.charge = null;
  a.wantGuard = false;
  a.crouch = true;
  ai.yielded = { at: tick, to: foe.e.id, last: tick };
  beaten(ctx, me, foe.e.id, 'yielded');
  return go(s, 'idle', null);
}
