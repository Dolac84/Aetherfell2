// People at work in a hall below ground: from one find to the next, opened, broken or picked up, and what they come by loaded onto their beast
import type { BehaviourDef } from '../../types';
import { atFind, findFor, takeUp } from '../delving';
import { type Senses, busy, go, goVia } from './senses';

export function delve(s: Senses, _: Extract<BehaviourDef, { do: 'delve' }>): boolean {
  const { me, ctx } = s;
  const k = me.ai.seek;
  if (!k?.at) return false;
  const find = findFor(ctx, me);
  if (!find) return busy(s, 'delve', 'goto') || (Math.hypot(k.at.x - me.pos.x, k.at.y - me.pos.y) > (k.reach ?? 10) && goVia(s, 'goto', k.at));
  const [dx, dy] = [find.pos.x - me.pos.x, find.pos.y - me.pos.y];
  if (Math.hypot(dx, dy) > atFind(ctx, find)) return goVia(s, 'goto', find.pos, find.z);
  me.angle = Math.atan2(dy, dx);
  takeUp(ctx, me, find);
  return go(s, 'idle', null);
}
