// Following a trail: a creature that reads prints (SenseDef.trail) picks up the freshest of someone it dislikes and walks it print by print
import type { BehaviourDef, Entity } from '../../types';
import { feelingOf } from '../../content';
import { lightAt, litSight } from '../lightAt';
import { printNear } from '../trails';
import { type Senses, busy, goVia } from './senses';

/** Metres round it that it reads prints now: by nose any time; by eye only as far as the light at its feet lets it. */
function trailReach(s: Senses): number {
  const S = s.brain.senses;
  if (!S.trail || !S.trailByEye || !s.night) return S.trail;
  return S.trail * litSight(S.dark, lightAt(s.ctx, s.me.pos.x, s.me.pos.y, s.me.z + 0.2));
}

/** Its next print: a newer one of the walker it follows, else the freshest of anyone it dislikes. */
function nextPrint(s: Senses): boolean {
  const { me, ctx } = s;
  const t = me.ai.trail;
  const sides = ctx.state.factions;
  const follow = t ? (w: Entity): boolean => w.id === t.by
    : (w: Entity): boolean => w !== me && w.faction !== me.faction && !w.player?.cheats?.unseen && feelingOf(sides, me, w) < 0;
  const p = printNear(ctx, me.pos.x, me.pos.y, trailReach(s), t?.print ?? -1, follow);
  if (!p) return false;
  me.ai.trail = { x: p.x, y: p.y, at: ctx.state.tick, by: p.by, print: p.at };
  return true;
}

export function track(s: Senses, b: Extract<BehaviourDef, { do: 'track' }>): boolean {
  const { me, ctx } = s;
  // Someone sent on a job, out on an errand, marching with a band or at a ship's post keeps to it.
  if (me.ai.tend || me.ai.arrest || me.errand || me.ai.band !== undefined || me.crew) return false;
  if (me.ai.trail && ctx.state.tick - me.ai.trail.at > b.ticks) delete me.ai.trail;
  const t = me.ai.trail;
  if (t && Math.hypot(t.x - me.pos.x, t.y - me.pos.y) >= 1.5) return busy(s, 'track', 'goto') || goVia(s, 'goto', { x: t.x, y: t.y });
  // At the print (or on no trail yet): look round for the next one; none fresh enough and the trail is lost.
  if (!nextPrint(s)) {
    if (t) delete me.ai.trail;
    return false;
  }
  const n = me.ai.trail;
  return !!n && goVia(s, 'goto', { x: n.x, y: n.y });
}
