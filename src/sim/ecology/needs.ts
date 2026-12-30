// People's needs in the live world: they grow by the hour and ease where the person is, paying or earning coin by the hour
import type { NeedPlace, SimContext } from '../../types';
import { addItem, countItem, removeItem } from '../../types';
import { growNeeds, needSpot, ticksPerHour } from '../../content';

export function liveNeeds(ctx: SimContext): void {
  const { state, content } = ctx;
  const every = content.rules.life.every;
  if (state.tick % every !== 0) return;
  const tph = ticksPerHour(content);
  const hours = every / tph;
  const coin = content.rules.currency;
  // Whole coins this step for a rate per hour, from the clock (no dice): over an hour they add up to the rate.
  const coins = (perHour: number): number => Math.floor((state.tick * perHour) / tph) - Math.floor(((state.tick - every) * perHour) / tph);
  for (const e of ctx.query.lively()) {
    const needs = e.actor?.sheet.needs;
    const bag = e.actor?.inventory;
    // A traveller's needs are their own (sim/world/travelNeeds.ts).
    if (!needs || !bag || e.dead || e.player) continue;
    growNeeds(content, needs, hours);
    const n = e.npc;
    if (!n || e.errand) continue;
    for (const [id, def] of Object.entries(content.needs)) {
      let eased = false;
      const ease = (p: NeedPlace): void => {
        eased = true;
        needs[id] = Math.max(0, (needs[id] ?? 0) - p.ease * hours);
        const earned = p.earn ? coins(p.earn) : 0;
        if (earned > 0) addItem(bag, coin, earned);
      };
      for (const [word, p] of Object.entries(def.at ?? {})) {
        const spot = needSpot(content, n, word);
        if (!spot || Math.hypot(spot.x - e.pos.x, spot.y - e.pos.y) > 3) continue;
        // Somewhere that costs: only while they have coin to pay with.
        if (p.pay && (countItem(bag, coin) <= 0 || !removeItem(bag, coin, Math.min(countItem(bag, coin), coins(p.pay))))) continue;
        ease(p);
      }
      // Not only at the one spot: good company and honest work count wherever they are found.
      if (!eased && def.busy && !e.ai?.asleep && (e.ai?.doing === 'chores' || e.ai?.doing === 'tend' || e.actor?.working)) ease(def.busy);
      const near = eased || e.ai?.asleep ? undefined : def.among;
      if (near && ctx.query.near(e.pos.x, e.pos.y, near.reach).some((o) => o !== e && o.npc && !o.dead && !o.ai?.asleep && o.faction === e.faction)) ease(near);
    }
  }
}
