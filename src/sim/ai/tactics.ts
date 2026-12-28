// How a creature fights once close to a foe (FightStyle): spacing, circling, flanking with friends, guarding, letting blows miss, hit and step back, chase a foe that runs off
import type { Entity, FightStyle } from '../../types';
import { bodyOf, thingDef, weaponStats } from '../../content';
import { type Senses, go } from './senses';

/** Smallest turn from angle `b` to angle `a`, in -PI..PI. */
function turn(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/**
 * Takes on `foe` the way `style` says (without one it just runs in and hits). Called by the behaviours that fight
 * (hunt, defend, follow), so beasts, raiders, the watch and hired hands all fight by the same rules, tuned by data.
 * Every choice reads only what the creature senses: the foe's reach and wind-up, its own health and limbs, its friends.
 */
export function engage(s: Senses, foe: Entity, given: FightStyle | undefined): true {
  // A person fights their own way unless the behaviour names one.
  const style = given ?? thingDef(s.ctx.content, s.me.def).mind?.style;
  if (!style) return go(s, 'chase', null, foe.id);
  const { me, ctx } = s;
  const { rng, content } = ctx;
  const a = me.actor;
  const ai = me.ai;
  const def = thingDef(content, me.def);
  const fdef = thingDef(content, foe.def);
  const mine = weaponStats(content, def, a.weapon)?.reach ?? 1.4;
  const theirs = foe.actor ? weaponStats(content, fdef, foe.actor.weapon)?.reach ?? 1.4 : 0;
  const dx = me.pos.x - foe.pos.x;
  const dy = me.pos.y - foe.pos.y;
  const d = Math.hypot(dx, dy);
  const bodies = bodyOf(content, ctx.state.tick, me, def).radius + bodyOf(content, ctx.state.tick, foe, fdef).radius;
  // A fight moves fast: think again soon.
  ai.think = 3 + rng.int(4);
  // Winding up its own blow: see it through.
  if (a.charge) return go(s, 'chase', null, foe.id);
  const maimed = Object.values(me.severed ?? {}).some((n) => n > 0);
  const wary = maimed || me.hp < me.maxHp * style.wary;
  const keep = wary ? 2 : 1;
  const ring = mine + bodies + rng.range(style.space[0], style.space[1]) * keep;
  let bearing = Math.atan2(dy, dx);
  const spot = (r: number): true => go(s, 'spar', { x: foe.pos.x + Math.cos(bearing) * r, y: foe.pos.y + Math.sin(bearing) * r }, foe.id);
  // Far off: close in to just out of reach (not straight into a blow).
  if (d > ring + 3) return spot(ring);
  // The foe winds a blow up or swings, close enough to land it: guard, or step out of its reach and let it miss.
  const fa = foe.actor;
  // A foe with its back to it: nothing it swings can land here, and there is no better moment (`style.behind`).
  const back = style.behind !== undefined && Math.abs(turn(bearing, foe.angle)) > 1.4;
  // One that neither guards nor waits a blow out does not mind it at all.
  const threat = !back && style.guard + style.wait > 0 && !!fa && (!!fa.charge || (!!fa.swing && !fa.swing.struck)) && d < theirs + bodies + 1.2;
  if (threat) {
    if (a.weapon !== null && rng.chance(style.guard)) {
      a.wantGuard = true;
      // Reading the wind-up: the guard goes toward the side the blow will come from (a feint changes it too late), else straight.
      const blow = fa?.charge ?? fa?.swing;
      a.wantGuardAngle = blow && blow.dir !== 'thrust' && rng.chance(style.read) ? Math.atan2(-Math.sin(blow.angle), Math.cos(blow.angle)) : null;
      return spot(d);
    }
    if (rng.chance(style.wait)) return spot(Math.max(d, theirs + bodies + 1));
  }
  // A foe that runs off past its ring is not circled: go straight after it (unless hurt enough to be glad of the gap).
  const away = d > 0 ? -(foe.vel.x * dx + foe.vel.y * dy) / d : 0;
  if (!threat && !wary && away > 1 && d > ring) return go(s, 'chase', null, foe.id);
  // Stepping in to strike: see it through unless a blow comes.
  if (ai.mode === 'chase' && !threat && !a.swing && d < ring + 1.5) return go(s, 'chase', null, foe.id);
  // An opening (its own blow done with, the foe not winding up): step in and strike.
  if (!threat && !a.swing && rng.chance(back ? style.behind! : style.press * (wary ? 0.5 : 1))) return go(s, 'chase', null, foe.id);

  // Otherwise circle at a distance. With others of its side on the same foe, fan out round it in order of where each stands.
  const mates = s.seen.filter((o) => o.e !== foe && o.e.faction === me.faction && o.e.ai?.target === foe.id);
  if (mates.length) {
    const at = (e: Entity): number => Math.atan2(e.pos.y - foe.pos.y, e.pos.x - foe.pos.x);
    let cx = Math.cos(bearing);
    let cy = Math.sin(bearing);
    for (const o of mates) {
      cx += Math.cos(at(o.e));
      cy += Math.sin(at(o.e));
    }
    const mean = Math.atan2(cy, cx);
    const rel = turn(bearing, mean);
    const rank = mates.filter((o) => turn(at(o.e), mean) < rel).length;
    const want = mean + (rank - mates.length / 2) * style.flank;
    bearing += Math.max(-0.8, Math.min(0.8, turn(want, bearing)));
  } else {
    if (ai.side === undefined || rng.chance(style.turn)) ai.side = rng.chance(0.5) ? 1 : -1;
    bearing += ai.side * 0.45;
  }
  // Hurt or maimed: give ground towards a friend.
  if (wary) {
    const friend = s.seen.find((o) => o.e !== foe && o.e.faction === me.faction);
    if (friend) bearing += Math.max(-0.6, Math.min(0.6, turn(Math.atan2(friend.e.pos.y - foe.pos.y, friend.e.pos.x - foe.pos.x), bearing)));
  }
  // Its own blow just thrown: back out of reach while it recovers.
  return spot(a.swing ? Math.max(ring, theirs + bodies + 0.6) : ring);
}
