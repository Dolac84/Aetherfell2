// The watch and its prisoners: a guard sent to every raider who gives up in or by the place, and those at its post turned loose when their time is up
import type { Creature, SimContext } from '../../types';
import { isCreature } from '../../content';
import { letOff, placeBy, postOf, sendFor } from '../captives';

/** Every `rules.after.every` ticks. */
export function lockup(ctx: SimContext): void {
  const { state, content } = ctx;
  const R = content.rules.captives;
  for (const e of ctx.query.lively()) {
    if (!isCreature(e) || e.dead || e.npc) continue;
    const b = e.ai.bound;
    if (b?.held) {
      if (state.tick < (b.until ?? 0)) continue;
      const place = e.site;
      letOff(ctx, e, state.entities.get(b.by) ?? e);
      if (place !== undefined) state.queues.places.push({ place, what: 'letGo' });
      continue;
    }
    const keeper = b ? state.entities.get(b.by) : undefined;
    const y = e.ai.yielded;
    // Whoever they gave up to has first say; a guard called off with one on the rope takes it up again.
    if (b ? !keeper?.npc || keeper.ai?.tend || keeper.npc.hired : !y || state.tick - y.at < R.leave * 20) continue;
    const l = placeBy(ctx, e);
    const post = l && postOf(ctx, l, e);
    if (!l || !post) continue;
    if (keeper && isCreature(keeper)) {
      sendFor(ctx, keeper, e, l, post);
      continue;
    }
    if (!y) continue;
    const near = ctx.query.near(e.pos.x, e.pos.y, R.call);
    if (near.some((o) => o.ai?.tend?.job === 'seize' && o.ai.tend.who === e.id)) {
      y.last = state.tick;
      continue;
    }
    const g = near.filter((o): o is Creature => isCreature(o) && !o.dead && o.npc?.locationId === l.id && content.rules.law.watch.includes(o.npc.role) && !o.ai.tend && !o.ai.arrest && !o.ai.asleep && o.ai.mode !== 'attack' && o.ai.mode !== 'chase')
      .sort((p, q) => Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) - Math.hypot(q.pos.x - e.pos.x, q.pos.y - e.pos.y))[0];
    if (!g) continue;
    sendFor(ctx, g, e, l, post);
    y.last = state.tick;
  }
}
