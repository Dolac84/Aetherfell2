// Robbers who would sooner be paid than fight: one walks up to a traveller and names a price while the rest stand round with weapons out (the talk itself: sim/social/sceneTalk.ts)
import type { BehaviourDef } from '../../types';
import { hash3 } from '../../content';
import { odds } from '../odds';
import { speakTo } from '../scenes';
import { type Senses, go, goVia, isEnemy } from './senses';

type Demand = Extract<BehaviourDef, { do: 'demand' }>;

/** Everyone standing over the same traveller. */
function drop(s: Senses, who: number): void {
  for (const o of s.ctx.query.lively()) {
    if (o.ai?.demand?.who !== who || o.faction !== s.me.faction) continue;
    delete o.ai.demand;
    o.ai.think = 0;
  }
}

export function demand(s: Senses, b: Demand): boolean {
  const { me, ctx } = s;
  const { ai } = me;
  const tick = ctx.state.tick;
  const D = ai.demand;
  if (D) {
    const who = ctx.state.entities.get(D.who);
    // Struck, or kept waiting: that was the answer.
    if (!who || who.dead || !who.player || who.player.downed > 0 || s.seen.some((o) => o.provoked) || tick > D.until) {
      drop(s, D.who);
      return false;
    }
    const d = Math.hypot(who.pos.x - me.pos.x, who.pos.y - me.pos.y);
    if (!D.lead) {
      me.angle = Math.atan2(who.pos.y - me.pos.y, who.pos.x - me.pos.x);
      return d > b.ring ? go(s, 'goto', { x: who.pos.x, y: who.pos.y }) : go(s, 'idle', null);
    }
    if (d > ctx.content.scenes.near) return goVia(s, d > b.ring * 1.5 ? 'run' : 'goto', { x: who.pos.x, y: who.pos.y });
    me.angle = Math.atan2(who.pos.y - me.pos.y, who.pos.x - me.pos.x);
    if (!D.said) {
      D.said = true;
      speakTo(me, 'holdUp', who.id);
    }
    return go(s, 'idle', null);
  }
  if (me.hp < me.maxHp * b.fresh || !me.actor.weapon || me.crew || me.aboard !== undefined || ai.beaten) return false;
  const mark = s.seen.find((o) => !!o.e.player && !o.provoked && o.d < b.within && isEnemy(s, o));
  const p = mark?.e;
  if (!mark || !p || ai.asked?.includes(p.id) || p.aboard !== undefined || p.seat !== undefined) return false;
  if ((ai.raid && ai.raid.prey !== p.id) || me.scores?.some((x) => x.with === p.player?.name)) return false;
  const mates = ctx.query.near(me.pos.x, me.pos.y, b.within).filter((o) => o !== me && !!o.ai && !o.dead && o.def === me.def && o.faction === me.faction && !o.ai.yielded && !o.ai.beaten);
  // Some fight already going on, or somebody who has asked: no time for words.
  if (mates.some((o) => o.ai?.asked?.includes(p.id) || o.actor?.lastAttacker === p.id)) return false;
  // Not every robber talks first, and none who thinks they would lose.
  (ai.asked ??= []).push(p.id);
  if (hash3(ctx.state.seed, me.id, p.id, 71) > b.chance || odds(ctx, me, p) < b.dares) return false;
  for (const o of mates) {
    if (!o.ai) continue;
    (o.ai.asked ??= []).push(p.id);
    o.ai.demand = { who: p.id, until: tick + b.ticks };
    o.ai.think = 0;
  }
  ai.demand = { who: p.id, until: tick + b.ticks, lead: true };
  return goVia(s, 'goto', { x: p.pos.x, y: p.pos.y });
}
