// Who saw it: the nearest of a side's people with a clear line to a spot, near enough by day, nearer the darker the spot and behind their backs (rules.law)
import type { Entity, FactionId, SimContext } from '../types';
import { bodyOf, isDark, isMute, thingDef } from '../content';
import { lightAt, litSight } from './lightAt';
import { facingShare, sensesOf } from './sight';
import { lyingOf } from './rest';

/**
 * The first person of `side` (not a traveller, not `doer` or `but`, alive and able to talk) within `rules.law.see` metres of
 * (x, y, z), less the darker that spot is (down to `dark` times that in the black), whose eyes have a clear line to it. One near-query, a line test per
 * person in range: only asked when a deed is done, never per tick.
 */
// (Silenced folk do not count: they can raise no cry.)
export function seenBy(ctx: SimContext, x: number, y: number, z: number, doer: Entity, side: FactionId, but?: Entity): Entity | undefined {
  const range = sightRange(ctx, ctx.content.rules.law.see, x, y, z + 1);
  let best: Entity | undefined;
  let bd = range * range;
  for (const o of ctx.query.near(x, y, range)) {
    if (o === doer || o === but || o.player || o.dead || o.faction !== side || !o.actor || !thingDef(ctx.content, o.def).talk || isMute(ctx.content, o.status)) continue;
    const d = (o.pos.x - x) ** 2 + (o.pos.y - y) ** 2 + (o.z - z) ** 2;
    if (d > bd) continue;
    // A deed behind someone's back is seen from less far (their kind's arc, as creatures see).
    const s = sensesOf(ctx, o);
    if (s && d > (range * facingShare(ctx, o, s, x, y)) ** 2) continue;
    if (!sees(ctx, o, x, y, z + 0.4)) continue;
    [best, bd] = [o, d];
  }
  return best;
}

/** How far folk make out a deed at (x, y, z): `base` metres by day, down to `rules.law.dark` times that where no light falls (law and news both ask this). */
export function sightRange(ctx: SimContext, base: number, x: number, y: number, z: number): number {
  if (!isDark(ctx.content, ctx.state.realm, ctx.state.weather)) return base;
  return base * litSight(ctx.content.rules.law.dark, lightAt(ctx, x, y, z));
}

/** Whether `o` is awake and its eyes have a clear line to (x, y, z). */
export function sees(ctx: SimContext, o: Entity, x: number, y: number, z: number): boolean {
  if (lyingOf(o)) return false;
  return ctx.matter.clearLine(o.pos.x, o.pos.y, o.z + bodyOf(ctx.content, ctx.state.tick, o).height * 0.85, x, y, z);
}
