// Horn calls: which ship answers, setting out from its builder's yard the first time, or why none does
import type { Entity, ItemId, SimContext, ThingId } from '../../types';
import { addItem, bagOf, removeItem } from '../../types';
import { direction, thingDef } from '../../content';
import { buildCraft } from './craftBuild';
import { haulIn } from './tether';
import { wrecked } from './craftWreck';

/**
 * A horn calls the one craft whose deed it bears; a horn new from its builder has none yet, so its ship sets out from the
 * builder's yard (`called.from` m off, out of sight) and the horn takes its mark. A ship that is gone stays gone: its horn is silent.
 * A call with no horn (cheats, checks) takes the nearest of the kind.
 */
export function answer(ctx: SimContext, call: { thing: ThingId; x: number; y: number; by: number; horn?: ItemId }): void {
  const { state } = ctx;
  if (state.realm && ctx.content.realms[state.realm]?.sky === false) {
    ctx.emit({ type: 'notice', player: call.by, text: 'The call dies against the stone overhead.' });
    return;
  }
  const deed = call.horn === undefined ? undefined : /#([^@]*)/.exec(call.horn)?.[1];
  let best: Entity | null = null;
  let bd = Infinity;
  for (const e of state.entities.values()) {
    if (e.dead || e.def !== call.thing || !e.craft || (call.horn !== undefined && e.craft.deed !== deed)) continue;
    const d = Math.hypot(e.pos.x - call.x, e.pos.y - call.y);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  if (!best && deed !== undefined) {
    ctx.emit({ type: 'notice', player: call.by, text: 'You blow and blow, but no ship answers. The one this horn called is gone.' });
    return;
  }
  if (!best) {
    const caller = state.entities.get(call.by);
    const a = (caller?.angle ?? 0) + Math.PI;
    const cd = thingDef(ctx.content, call.thing).craft;
    const far = call.horn === undefined ? 140 : (cd?.flight?.called.from ?? 140);
    const x = call.x + Math.cos(a) * far;
    const y = call.y + Math.sin(a) * far;
    const z = Math.max(ctx.tiles.ground(x, y), ctx.tiles.ground(call.x, call.y)) + (cd?.flight?.called.cruise ?? 30);
    best = buildCraft(ctx, call.thing, x, y, z, a + Math.PI);
    // The new horn takes its ship's mark: from now on it calls this ship and no other.
    if (best?.craft && call.horn !== undefined && caller && removeItem(bagOf(caller), call.horn, 1)) {
      best.craft.deed = `ship${best.id}.${state.tick}`;
      const mark = `#${best.craft.deed}`;
      addItem(bagOf(caller), call.horn.replace(/(@\d+)?$/, (w) => mark + w), 1);
    }
  }
  const hull = best ? thingDef(ctx.content, best.def).craft : undefined;
  if (best && hull && wrecked(ctx, best, hull)) {
    const way = direction(call, best.pos);
    ctx.emit({ type: 'notice', player: call.by, text: `Far off to the ${way}, a horn answers, but your ${thingDef(ctx.content, best.def).name} lies broken and does not rise. Cloth and planks would mend it where it lies.` });
    return;
  }
  if (best?.craft) {
    best.craft.goal = { x: call.x, y: call.y };
    // Called away, it weighs anchor.
    haulIn(ctx, best);
    ctx.emit({ type: 'answer', entity: best.id, x: best.pos.x, y: best.pos.y });
    ctx.emit({ type: 'notice', player: call.by, text: `Far off, the ${thingDef(ctx.content, best.def).name} turns toward the call.` });
  }
}
