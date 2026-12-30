// Children at play: up to another small one (or a traveller they like) at a run, a hop and a laugh, and off again with them after
import type { BehaviourDef } from '../../types';
import { isNight, isYoung } from '../../content';
import { act, actingFor } from '../acting';
import { type Senses, busy, go, goVia } from './senses';

export function play(s: Senses, b: Extract<BehaviourDef, { do: 'play' }>): boolean {
  const { me, ctx } = s;
  const { rng, state } = ctx;
  const on = me.ai.doing === 'play';
  if (isNight(ctx.content.rules.day, state.weather) || s.fire.count > 0 || rng.chance(on ? 0.03 : 1 - b.chance)) return false;
  // Friends their own size first; a traveller will do.
  const mate = s.seen.find((o) => o.d < b.near && !!o.e.npc && isYoung(o.e) && !o.e.ai?.asleep) ?? s.seen.find((o) => o.d < b.near && !!o.e.player && !o.e.player.rest && o.feeling > 0.1);
  if (!mate) return false;
  if (actingFor(state, me, 'play') >= 0) return go(s, 'idle', null);
  const at = mate.e.pos;
  if (mate.d < 1.8 && !busy(s, 'play', 'run')) {
    if (rng.chance(0.6)) {
      me.angle = Math.atan2(at.y - me.pos.y, at.x - me.pos.x);
      act(state, me, 'play', 1.2);
      // Caught: the other one is it now, and thinks what to do about it.
      if (mate.e.ai && mate.e.ai.mode === 'idle') mate.e.ai.think = 0;
      return go(s, 'idle', null);
    }
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(3, 6);
    return goVia(s, 'run', { x: me.pos.x + Math.cos(a) * r, y: me.pos.y + Math.sin(a) * r });
  }
  if (busy(s, 'play', 'run')) return true;
  return goVia(s, 'run', { x: at.x + ((me.pos.x - at.x) / mate.d) * 0.9, y: at.y + ((me.pos.y - at.y) / mate.d) * 0.9 });
}
