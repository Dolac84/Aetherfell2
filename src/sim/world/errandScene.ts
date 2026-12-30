// What someone out on an errand is found doing when the party comes upon them at the spot: their camp laid, their quarry about
import type { Entity, SimContext } from '../../types';
import { rollLoot, thingDef } from '../../content';
import { herdLeft, herdTake, isHerd } from '../herds';

/** Laid once per errand, the first time the live world has them at the spot (arriving there, or woken there). */
export function meetScene(ctx: SimContext, e: Entity): void {
  const er = e.errand;
  const def = er ? ctx.content.errands[er.kind] : undefined;
  const spot = er?.way[er.way.length - 1];
  if (!er || !def || !spot || er.met) return;
  // Only where they were bound for: never round somebody still in the street.
  if (Math.hypot(e.pos.x - spot.x, e.pos.y - spot.y) > ctx.content.rules.life.scene) return;
  er.met = true;
  // The party's camp and quarry are laid once, by its leader.
  if (er.band?.slot) return;
  const { tiles, state, rng, content } = ctx;
  if (def.camp) {
    const x = spot.x + rng.range(-1.5, 1.5);
    const y = spot.y + rng.range(-1.5, 1.5);
    if (!tiles.blocked(x, y)) {
      const z = state.volume.standAt(x, y, tiles.ground(x, y), thingDef(content, def.camp).body.height);
      // Belongs to their place, so it sleeps with it when nobody is near.
      ctx.spawn(def.camp, x, y, { z, prevZ: z, ...(e.site !== undefined ? { site: e.site } : {}) });
    }
  }
  if (!er.prey || !def.quarry) return;
  const hab = content.habitats.find((h) => h.thing === er.prey);
  const [lo, hi] = def.quarry;
  // Only what the land still holds: a hunted-out wood shows the hunters little.
  const herd = isHerd(ctx, er.prey);
  const roll = lo + rng.int(hi - lo + 1);
  for (let n = herd ? Math.min(roll, Math.floor(herdLeft(ctx, er.prey, e.pos.x, e.pos.y))) : roll; n > 0; n--) {
    for (let tries = 0; tries < 6; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(12, 22);
      const x = e.pos.x + Math.cos(a) * d;
      const y = e.pos.y + Math.sin(a) * d;
      if (tiles.blocked(x, y) || tiles.info(x, y).liquid || (hab && tries < 5 && !hab.tiles.includes(tiles.kind(x, y)))) continue;
      const z = tiles.ground(x, y);
      ctx.spawn(er.prey, x, y, { z, prevZ: z });
      if (herd) herdTake(ctx, er.prey, x, y, 1);
      break;
    }
  }
}

/** On the road in front of the party, the one leading pulls the errand's cart behind them (it sleeps away with them, see placeSleep). */
export function roadCart(ctx: SimContext, e: Entity): void {
  const er = e.errand;
  const cart = er ? ctx.content.errands[er.kind]?.cart : undefined;
  if (!er || !cart || !e.actor || er.stage === 'there' || er.band?.slot || e.actor.towing != null) return;
  const gap = thingDef(ctx.content, cart.thing).hitch?.gap ?? 1.7;
  const x = e.pos.x - Math.cos(e.angle) * gap;
  const y = e.pos.y - Math.sin(e.angle) * gap;
  if (ctx.tiles.blocked(x, y)) return;
  const z = ctx.state.volume.standAt(x, y, ctx.tiles.ground(x, y), thingDef(ctx.content, cart.thing).body.height);
  const o = ctx.spawn(cart.thing, x, y, { z, prevZ: z, angle: e.angle });
  o.stored = rollLoot(ctx.content, cart.loot, ctx.rng);
  o.towedBy = e.id;
  e.actor.towing = o.id;
}
