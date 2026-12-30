// Creatures that eat what lies and grows about them, and ones that shut themselves up when anyone comes too close
import type { BehaviourDef, Entity, Vec2 } from '../../types';
import { TICK_RATE } from '../../types';
import { isShut, looksDangerous, sway, thingDef } from '../../content';
import { freeSteed } from '../steeds';
import { wronged } from '../groupGoods';
import { type Senses, busy, go, goVia } from './senses';

type Way<K extends BehaviourDef['do']> = Extract<BehaviourDef, { do: K }>;

/** Whether this loose thing is among what it eats: named outright, by a tag, or by its category. */
function edible(s: Senses, eats: readonly string[], o: Entity): boolean {
  if (!o.item || o.dead || o.heldBy !== null) return false;
  const def = s.ctx.content.items[o.item.id];
  return !!def && (eats.includes(o.item.id) || eats.includes(def.category) || !!def.tags?.some((t) => eats.includes(t)));
}

/** The nearest tile of its food it could walk straight to, or null. */
function crop(s: Senses, b: Way<'forage'>): Vec2 | null {
  const { me, ctx } = s;
  const { tiles } = ctx;
  const [cx, cy, r] = [Math.floor(me.pos.x), Math.floor(me.pos.y), Math.floor(b.within)];
  const found: { x: number; y: number; d: number }[] = [];
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++) {
      if (!b.tiles?.includes(tiles.info(x, y).id) || tiles.fire(x, y) > 0) continue;
      const d = Math.hypot(x + 0.5 - me.pos.x, y + 0.5 - me.pos.y);
      if (d <= b.within) found.push({ x: x + 0.5, y: y + 0.5, d });
    }
  found.sort((a, z) => a.d - z.d);
  const z = me.z + 0.5;
  return found.slice(0, 6).find((t) => ctx.matter.clearLine(me.pos.x, me.pos.y, z, t.x, t.y, tiles.ground(t.x, t.y) + 0.5)) ?? null;
}

/** Fed by hand: it warms to whoever put its food there, and its own kind that saw it half as much. */
function thank(s: Senses, food: Entity): void {
  const { me, ctx } = s;
  const who = food.gift !== undefined ? ctx.state.entities.get(food.gift) : undefined;
  if (!who?.player) return;
  const r = ctx.content.rules.people;
  sway(ctx.state.factions, r.remember, me, who, r.fed);
  for (const o of s.seen) if (o.e.def === me.def) sway(ctx.state.factions, r.remember, o.e, who, r.fed / 2);
  if (me.actor?.lastAttacker === who.id) me.actor.lastAttacker = null;
}

export function amble(s: Senses, b: Way<'amble'>): boolean {
  if (busy(s, 'amble', 'goto')) return true;
  const to = s.seen.find((o) => o.e.player && !o.provoked && o.feeling >= b.trust && o.d < b.within && o.d > b.near);
  // Fed into it, a led beast is whoever's hand it eats from.
  if (to && s.me.ai.keeper !== undefined) {
    wronged(s.ctx, s.me, to.e);
    freeSteed(s.ctx, s.me);
  }
  return !!to && s.ctx.rng.chance(b.chance) && goVia(s, 'goto', to.e.pos, to.e.z);
}

export function forage(s: Senses, b: Way<'forage'>): boolean {
  const { me, ctx } = s;
  const { ai } = me;
  const { tick } = ctx.state;
  if (ai.fed !== undefined) {
    if (tick < ai.fed) return false;
    delete ai.fed;
  }
  const reach = thingDef(ctx.content, me.def).body.radius + 0.8;
  const eat = (act: 'crop' | 'gnaw', at: Vec2): true => {
    const [lo, hi] = b.ticks;
    ai.think = lo + ctx.rng.int(hi - lo + 1);
    ai.fed = tick + ai.think + b.sated * TICK_RATE;
    me.angle = Math.atan2(at.y - me.pos.y, at.x - me.pos.x);
    ctx.emit({ type: 'living', act, entity: me.id, x: me.pos.x, y: me.pos.y, z: me.z });
    return go(s, 'graze', null);
  };
  let best: Entity | undefined;
  let bd = b.within;
  if (b.eats.length)
    for (const o of ctx.query.near(me.pos.x, me.pos.y, b.within)) {
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y);
      if (d < bd && edible(s, b.eats, o) && ctx.matter.clearLine(me.pos.x, me.pos.y, me.z + 0.5, o.pos.x, o.pos.y, o.z + 0.4)) [best, bd] = [o, d];
    }
  if (best?.item) {
    if (bd > reach) return goVia(s, 'goto', best.pos, best.z);
    thank(s, best);
    if (--best.item.count <= 0) best.dead = true;
    return eat(ctx.content.items[best.item.id]?.tags?.includes('meat') ? 'gnaw' : 'crop', best.pos);
  }
  if (!b.tiles) return false;
  const on = busy(s, 'forage', 'goto') ? (ai.aim ?? ai.goal) : null;
  const to = on && b.tiles.includes(ctx.tiles.info(on.x, on.y).id) ? on : ctx.rng.chance(b.chance) ? crop(s, b) : null;
  if (!to) return false;
  if (Math.hypot(to.x - me.pos.x, to.y - me.pos.y) > reach) return goVia(s, 'goto', to);
  const { breaksInto } = ctx.tiles.info(to.x, to.y);
  if (breaksInto === undefined) return false;
  ctx.tiles.setKind(Math.floor(to.x), Math.floor(to.y), breaksInto);
  return eat('crop', to);
}

export function curl(s: Senses, b: Way<'curl'>): boolean {
  const { me, ctx } = s;
  const scary = s.seen.find((o) => (o.provoked && o.d < b.within * 2) || (o.d < b.within && o.e.faction !== me.faction && o.feeling - o.alarm < b.trust && looksDangerous(ctx.content, o.e)));
  if (!scary) return false;
  if (!isShut(ctx.content, me.status)) ctx.emit({ type: 'living', act: 'shut', entity: me.id, x: me.pos.x, y: me.pos.y, z: me.z });
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'status', id: 'curled', ticks: b.ticks }], source: null, from: null });
  me.ai.think = Math.ceil(b.ticks * 0.6);
  return go(s, 'idle', null);
}
