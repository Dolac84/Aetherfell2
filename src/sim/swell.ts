// The open sea's swell and the surf at a spot now, for whatever floats in it that is no boat (swimmers, floats, driftwood)
import type { SimContext } from '../types';
import { TICK_RATE, swellAt, swellShare, swellWaves } from '../types';
import { rainAt } from '../content';
import { breakers } from './surf';

/** How far the water stands above its still level here (0 off the open sea). */
export function seaLift(ctx: SimContext, x: number, y: number): number {
  const R = ctx.content.rules.sea.swell;
  if (ctx.tiles.ground(x, y) >= 0) return 0;
  const share = swellShare(ctx.tiles, R, x, y);
  if (share <= 0) return breakers(ctx, x, y);
  const w = ctx.state.weather;
  return breakers(ctx, x, y) + share * swellAt(swellWaves(R, w.wind, rainAt(ctx.content.sky, w, x, y, 0), ctx.state.tick / TICK_RATE), x, y);
}
