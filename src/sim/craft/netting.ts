// Nets towed astern: drawn slowly through the sea they fill with what runs there, a shoal the best of all; hauled in, the catch goes into the hold
import type { Entity, SimContext } from '../../types';
import { addItem } from '../../types';
import { shoalsNear, takers, waterAt } from '../shoals';
import { thingDef } from '../../content';
import { herdTake } from '../herds';
import { tellAboard } from './floating';

/** Ticks between looks at what has swum into it. */
const LOOK = 20;

/** The craft's net that is out in the water now (over the side and not being wound in). */
export function netOut(ctx: SimContext, ship: Entity): Entity | undefined {
  return ctx.query.near(ship.pos.x, ship.pos.y, 50).find((o) => o.tether?.craft === ship.id && thingDef(ctx.content, o.def).nets && o.aboard === undefined && o.heldBy === null && !o.tether.reel);
}

/** How full a net is of what it can hold. */
export const fishIn = (net: Entity): number => (net.stored ?? []).reduce((n, s) => n + s.count, 0);

/** Every net out behind a craft gathers for a while. */
export function drawNets(ctx: SimContext, crafts: readonly Entity[]): void {
  const N = ctx.content.rules.fishing.net;
  for (const e of crafts) {
    if ((ctx.state.tick + e.id) % LOOK !== 0 || !e.craft || e.craft.moor) continue;
    const net = netOut(ctx, e);
    if (!net) continue;
    const v = Math.hypot(e.craft.vel.x, e.craft.vel.y);
    const w = waterAt(ctx, net.pos.x, net.pos.y);
    const had = fishIn(net);
    if (!w || w.deep < 1 || had >= N.holds) continue;
    // Too slow and it hangs slack; too fast and it rides up and spills.
    const draw = Math.max(0, 1 - Math.abs(v / N.speed - 1) * 0.8);
    const kinds = takers(ctx, net.pos.x, net.pos.y, null);
    const thick = Math.min(1, kinds.reduce((n, k) => n + k.w, 0) / 8);
    const share = N.rate * draw * thick * LOOK * ctx.dt;
    const n = Math.floor(share) + (ctx.rng.chance(share % 1) ? 1 : 0);
    if (n <= 0) continue;
    let at = ctx.rng.next() * kinds.reduce((m, k) => m + k.w, 0);
    const kind = kinds.find((k) => (at -= k.w) <= 0) ?? kinds[0];
    if (!kind) continue;
    addItem((net.stored ??= []), kind.id, Math.min(n, N.holds - had));
    herdTake(ctx, kind.id, net.pos.x, net.pos.y, n);
    ctx.emit({ type: 'splash', x: net.pos.x, y: net.pos.y, z: w.level, force: 0.2 + 0.4 * thick, r: 0.7, vx: 0, vy: 0, vz: -1 });
    if (had < N.holds * 0.5 && had + n >= N.holds * 0.5) tellAboard(ctx, e, 'The net drags heavy. There is a good catch in it.');
    if (had + n >= N.holds) tellAboard(ctx, e, 'The net is full.');
  }
}

/** Hauled back aboard, it is emptied into the ship's hold (no hold: onto the deck). */
export function landNet(ctx: SimContext, ship: Entity, net: Entity): void {
  const catchOf = net.stored?.filter((s) => s.count > 0) ?? [];
  delete net.stored;
  if (!catchOf.length) return;
  const n = catchOf.reduce((k, s) => k + s.count, 0);
  const hold = holdOf(ctx, ship);
  if (hold) for (const s of catchOf) addItem((hold.stored ??= []), s.id, s.count);
  else ctx.dropItems(ship.pos.x, ship.pos.y, ship.z + 1.5, catchOf, ship.site);
  tellAboard(ctx, ship, `The net comes in with ${n} fish.`);
}

/** A ship's hold: the biggest store fitted aboard her. */
export function holdOf(ctx: SimContext, ship: Entity): Entity | undefined {
  let best: Entity | undefined;
  let most = 0;
  for (const o of ctx.query.near(ship.pos.x, ship.pos.y, 30)) {
    const slots = o.ride?.craft === ship.id && !o.dead ? (thingDef(ctx.content, o.def).store?.slots ?? 0) : 0;
    if (slots > most) [best, most] = [o, slots];
  }
  return best;
}

/** Where to draw a net from here: across the nearest shoal and round it again; none near, straight on. */
export function troll(ctx: SimContext, ship: Entity): { x: number; y: number } {
  const p = ship.pos;
  const s = shoalsNear(ctx, p.x, p.y, 170).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
  if (!s) return { x: p.x + Math.cos(ship.angle + 0.3) * 60, y: p.y + Math.sin(ship.angle + 0.3) * 60 };
  const a = Math.atan2(p.y - s.y, p.x - s.x);
  if (Math.hypot(p.x - s.x, p.y - s.y) > s.r * 1.6) return { x: s.x, y: s.y };
  return { x: s.x + Math.cos(a + 1.1) * s.r * 0.8, y: s.y + Math.sin(a + 1.1) * s.r * 0.8 };
}
