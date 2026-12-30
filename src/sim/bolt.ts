// A bolt of lightning coming down: seen and heard, and whatever stands highest there burnt and jolted.
import type { SimContext } from '../types';

export function bolt(ctx: SimContext, x: number, y: number): void {
  const S = ctx.content.sky.lightning.land;
  ctx.emit({ type: 'thunder', x, y });
  ctx.state.queues.effects.push({ target: { kind: 'area', x, y, z: Math.max(ctx.tiles.ground(x, y), ctx.state.volume.topAt(x, y)), radius: S.radius }, effects: S.effects, source: null, from: { x, y } });
}
