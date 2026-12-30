// What a death does to the living world round it: where no sun comes, blood feeds the ground and grave caps come up out of it
import type { SimContext } from '../../types';
import { hash3, thingDef } from '../../content';

/** The least a body weighs (kg) to feed the ground, and how much of it feeds each further tile. */
const LEAST = 5;
const EACH = 45;

export function feedGround(ctx: SimContext): void {
  const { state, tiles } = ctx;
  if (!state.queues.kills.length || ctx.content.realms[state.realm]?.ground === 'surface') return;
  for (const k of state.queues.kills) {
    const dead = state.entities.get(k.victim);
    const def = thingDef(ctx.content, k.def);
    if (!dead || !def.bleeds || def.body.mass < LEAST) continue;
    const n = Math.min(4, 1 + Math.floor(def.body.mass / EACH));
    for (let i = 0; i < n; i++) {
      // The spot it fell on first, then beside it.
      const a = hash3(state.seed + 907, k.victim, i, state.tick) * Math.PI * 2;
      const [x, y] = [Math.floor(dead.pos.x + (i ? Math.cos(a) * 1.3 : 0)), Math.floor(dead.pos.y + (i ? Math.sin(a) * 1.3 : 0))];
      const { feeds } = tiles.info(x, y);
      if (feeds !== undefined && Math.abs(tiles.ground(x, y) - dead.z) < 1.5) tiles.setKind(x, y, feeds);
    }
  }
}
