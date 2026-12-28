// The water a ship draws down after her as she goes under: whoever swims close by is pulled in over her
import type { SimContext, Vec2 } from '../types';

/** Adds the pull at a spot in the water to `out` (m/s). */
export function undertow(ctx: SimContext, x: number, y: number, out: Vec2): void {
  const R = ctx.content.rules.sea.sinking;
  for (const f of ctx.state.volume.frames.values()) {
    const e = ctx.state.entities.get(f.id);
    const t = e?.craft?.sunk;
    if (!e || t === undefined || t * ctx.dt > R.pull.last) continue;
    const reach = (f.x1 - f.x0) / 2 + R.pull.past;
    const [dx, dy] = [e.pos.x - x, e.pos.y - y];
    const d = Math.hypot(dx, dy);
    if (d > reach || d < 0.3) continue;
    const k = (R.pull.speed * (1 - d / reach) * (1 - (t * ctx.dt) / R.pull.last)) / d;
    out.x += dx * k;
    out.y += dy * k;
  }
}
