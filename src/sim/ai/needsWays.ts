// Brain behaviours that meet a person's needs: eat from the bag, go where a need eases, and walk an errand (journey, hunt, way down)
import type { BehaviourDef, Vec2 } from '../../types';
import { countItem } from '../../types';
import { errandRealm, fireIn, isDark, itemDef, needSpot, pressing } from '../../content';
import { type Senses, go, goVia } from './senses';
import { engage } from './tactics';
import { dig } from './digging';
import { emptyHand } from './chores';

type Def<K extends BehaviourDef['do']> = Extract<BehaviourDef, { do: K }>;

export function sate(s: Senses, b: Def<'sate'>): boolean {
  const { me, ctx } = s;
  for (const [need] of pressing(me.actor.sheet.needs, b.above)) {
    const food = me.actor.inventory.find((st) => itemDef(ctx.content, st.id)?.use?.some((f) => f.type === 'sate' && f.need === need));
    if (food) {
      me.actor.wantUse = food.id;
      return go(s, 'idle', null);
    }
  }
  return false;
}

export function seek(s: Senses, b: Def<'seek'>): boolean {
  const { me, ctx } = s;
  const n = me.npc;
  if (!n || me.errand) return false;
  const coin = countItem(me.actor.inventory, ctx.content.rules.currency);
  // The one they set out to ease is seen to until it is half gone: turning round whenever another passes it eases none.
  const needs = me.actor.sheet.needs;
  const list = pressing(needs, b.above);
  const on = me.ai.easing;
  if (on && (needs?.[on] ?? 0) > b.above / 2) list.unshift([on, needs?.[on] ?? 0]);
  delete me.ai.easing;
  for (const [need] of list) {
    let best: Vec2 | undefined;
    let bd = Infinity;
    for (const [word, p] of Object.entries(ctx.content.needs[need]?.at ?? {})) {
      const spot = needSpot(ctx.content, n, word) ?? (p.fire && word === 'home' ? n.home : undefined);
      if (!spot || (p.pay ?? 0) > coin || (p.fire && !fireIn(ctx.content, ctx.query.near(spot.x, spot.y, ctx.content.screenFeel.cold.reach), me))) continue;
      const d = Math.hypot(spot.x - me.pos.x, spot.y - me.pos.y);
      if (d < bd) [best, bd] = [spot, d];
    }
    if (!best) continue;
    me.ai.easing = need;
    return bd > 1.5 ? goVia(s, 'goto', best) : go(s, 'idle', null);
  }
  return false;
}

/** Walks the errand's way (out forwards, back backwards); at the spot hunts its prey or potters about. */
export function errand(s: Senses, b: Def<'errand'>): boolean {
  const { me, ctx } = s;
  const er = me.errand;
  if (!er || er.stage === 'lost' || er.way.length === 0 || me.ai.tend?.job === 'rescue') return false;
  // Through the door into another realm: gone down (or up) until the world takes them over there.
  if (errandRealm(ctx.content, me) !== ctx.state.realm) return go(s, 'idle', null);
  // Off the work: the tool goes back in the bag (a weapon put away for it comes back to hand).
  if (er.stage !== 'there' && me.actor.weapon && itemDef(ctx.content, me.actor.weapon)?.category === 'tool') emptyHand(ctx, me);
  if (er.stage === 'there') {
    const prey = er.prey ? s.seen.find((o) => o.e.def === er.prey && !o.e.dead) : undefined;
    if (prey) return engage(s, prey.e, undefined);
    const spot = er.way[er.way.length - 1] as Vec2;
    const def = ctx.content.errands[er.kind];
    if (def?.dig && dig(s, spot, b.potter + 3, def.dig, def.store ?? [])) return true;
    // After dark those who made camp keep close to it.
    const r = ctx.content.errands[er.kind]?.camp && isDark(ctx.content, ctx.state.realm, ctx.state.weather) ? 2 : b.potter;
    const end = me.ai.aim ?? me.ai.goal;
    if (me.ai.mode === 'goto' && end && Math.hypot(end.x - spot.x, end.y - spot.y) < r + 1) return true;
    if (Math.hypot(spot.x - me.pos.x, spot.y - me.pos.y) > r || ctx.rng.chance(0.1)) return goVia(s, 'goto', { x: spot.x + ctx.rng.range(-r, r), y: spot.y + ctx.rng.range(-r, r) });
    return go(s, 'idle', null);
  }
  // In a party, walk in file behind the leader while they are on the same leg.
  const slot = er.band?.slot ?? 0;
  const lead = slot && er.band ? ctx.state.entities.get(er.band.lead) : undefined;
  if (lead && !lead.dead && lead.errand?.stage === er.stage) {
    er.next = lead.errand.next;
    const gap = ctx.content.rules.life.band.gap * slot;
    const spot = { x: lead.pos.x - Math.cos(lead.angle) * gap, y: lead.pos.y - Math.sin(lead.angle) * gap };
    return Math.hypot(spot.x - me.pos.x, spot.y - me.pos.y) > 1 ? goVia(s, 'goto', spot) : go(s, 'idle', null);
  }
  const at = (i: number): Vec2 | undefined => er.way[er.stage === 'out' ? i : er.way.length - 1 - i];
  let next = at(er.next);
  // The door (a barrow's way, mid-hallway) is passed only on reaching it: the realms swap there, out of sight.
  const reach = (i: number): number => (er.door !== undefined && (er.stage === 'out' ? i : er.way.length - 1 - i) === er.door ? 0.8 : 4);
  while (next && er.next < er.way.length - 1 && Math.hypot(next.x - me.pos.x, next.y - me.pos.y) < reach(er.next)) next = at(++er.next);
  return next ? goVia(s, 'goto', next) : false;
}
