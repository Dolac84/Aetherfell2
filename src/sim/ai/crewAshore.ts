// A crew's ways off its ship and back: down the rope ladder or over a boat's side, to their business ashore, and aboard again
import type { CraftDef, Creature, Entity, SimContext } from '../../types';
import { swims, thingDef } from '../../content';
import { climbIn, overSide } from './boatCrew';
import { walkTo } from './crewWalk';
import { deckOf, toLocal, toWorld, walkDeck } from './deckWay';
import { drive } from './gait';

/** Metres a second up a rope ladder. */
const CLIMB = 2.4;
/** How far out from her sides a swimmer goes round her (m). */
const OUT = 1.6;

/** Lets go of the station it kept (a fight, a fire, leaving its post). */
export function release(ctx: SimContext, e: Entity): void {
  const f = e.crew?.fit !== undefined ? ctx.state.entities.get(e.crew.fit) : undefined;
  if (f?.control?.by === e.id) f.control.by = null;
}

/** The ship's rope ladder, hanging over its side. */
export const ladderOf = (ctx: SimContext, s: Entity, cd: CraftDef): Entity | undefined =>
  ctx.query.near(s.pos.x, s.pos.y, Math.hypot(cd.size[0], cd.size[1])).find((o) => o.tether?.craft === s.id && thingDef(ctx.content, o.def).links);

/**
 * Ashore while the ship waits (sim/craft/skyLive.ts sets `ashore`): over the deck to the ladder, down it, then about the
 * spot ashore (their own brain idles or wanders there). Null when there is no way down (the ladder does not reach the
 * ground: the ship is aloft): they keep their post. `near`: with business at the very spot, how close they stop (m).
 */
export function goAshore(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef, speed: number, spot: { x: number; y: number }, near = 0): boolean | null {
  const c = e.crew;
  const ladder = ladderOf(ctx, s, cd);
  const top = ladder?.tether?.top;
  if (!c) return null;
  if (c.down) {
    // Hand under hand down the ladder; at its foot, let go.
    const foot = Math.max(ladder?.z ?? -Infinity, ctx.tiles.ground(e.pos.x, e.pos.y));
    if (!ladder || e.z <= foot + 0.1) {
      c.down = false;
      return true;
    }
    e.vel.x = (ladder.pos.x - e.pos.x) * 3;
    e.vel.y = (ladder.pos.y - e.pos.y) * 3;
    e.vz = -CLIMB;
    return true;
  }
  if (cd.float && e.aboard === s.id) {
    release(ctx, e);
    return overSide(ctx, e, s, cd, speed);
  }
  if (e.aboard === s.id) {
    if (!ladder || !top || ladder.z - ctx.tiles.ground(ladder.pos.x, ladder.pos.y) > 1.5) return null;
    const [lx, ly] = toLocal(s, cd, top.x, top.y);
    if (walkDeck(ctx, e, s, cd, [lx, ly + 1.2, deckOf(cd, top.z - s.z)], speed, 0.5)) return true;
    // Over the rail and onto the ladder.
    release(ctx, e);
    c.via = null;
    c.down = true;
    e.pos.x = top.x;
    e.pos.y = top.y;
    e.vel.x = e.vel.y = e.vz = 0;
    return true;
  }
  const dx = spot.x - e.pos.x;
  const dy = spot.y - e.pos.y;
  const d = Math.hypot(dx, dy);
  // Near the spot, or ashore on a raid: their own brain leads. Else they walk there by the streets, round walls and houses.
  if (near && d < near) {
    delete c.walk;
    drive(ctx, e, 0, 0);
    e.angle = Math.atan2(dy, dx);
    return true;
  }
  if (!near && (d < 10 || (e.ai?.raid && ctx.state.tick < e.ai.raid.until))) {
    delete c.walk;
    return false;
  }
  walkTo(ctx, e, spot, speed);
  return true;
}

/** Where to swim first when her hull lies between a swimmer and the ladder: past her nearer end, then along her side; null: nothing in the way. */
function roundHull(s: Entity, cd: CraftDef, me: { x: number; y: number }, ladder: { x: number; y: number }): { x: number; y: number } | null {
  const k = cd.float?.keel;
  if (!k) return null;
  const [x0, y0, x1, y1] = [k[0] - OUT, k[1] - OUT, k[2] + OUT, k[3] + OUT];
  const [mx, my] = toLocal(s, cd, me.x, me.y);
  const [, ly] = toLocal(s, cd, ladder.x, ladder.y);
  const side = ly < (y0 + y1) / 2 ? y0 : y1;
  // Already out along the ladder's side.
  if (side === y0 ? my <= y0 + 0.4 : my >= y1 - 0.4) return null;
  const end = mx > (x0 + x1) / 2 ? x1 : x0;
  return end === x1 ? (mx >= x1 - 0.4 ? toWorld(s, cd, x1, side) : toWorld(s, cd, x1, my)) : mx <= x0 + 0.4 ? toWorld(s, cd, x0, side) : toWorld(s, cd, x0, my);
}

/** Off its ship: walk to the foot of its rope ladder and climb aboard (once the ship is low enough for the ladder to reach the ground); a boat, over her side. */
export function board(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef, speed: number): boolean {
  const c = e.crew;
  if (!c) return false;
  const wet = !!cd.float && !!ctx.tiles.info(e.pos.x, e.pos.y).liquid && swims(ctx.tiles, e);
  if (cd.float && !c.climb && climbIn(ctx, e, s, cd, speed, wet)) return true;
  const ladder = ladderOf(ctx, s, cd);
  const top = ladder?.tether?.top;
  if (!ladder || !top) return false;
  const dx = ladder.pos.x - e.pos.x;
  const dy = ladder.pos.y - e.pos.y;
  if (c.climb) {
    // Hand over hand up the ladder, held to it; at the top, over the rail onto the deck.
    // Still holding on until the deck takes them (craftMotion.ts), so a ship under way never leaves the hop behind.
    if (e.z >= top.z - 0.3) {
      const [lx, ly] = toLocal(s, cd, top.x, top.y);
      const on = toWorld(s, cd, lx, ly + 1.2);
      e.vel.x = (on.x - e.pos.x) * 3;
      e.vel.y = (on.y - e.pos.y) * 3;
      // Held at the rail till the deck takes them, brought back down to it if carried past: never up into the sky.
      e.vz = Math.max(-CLIMB, Math.min(2, (top.z + 0.8 - e.z) * 3));
      return true;
    }
    e.vel.x = (top.x - e.pos.x) * 3;
    e.vel.y = (top.y - e.pos.y) * 3;
    e.vz = CLIMB;
    return true;
  }
  const d = Math.hypot(dx, dy);
  // Far from the ship (back from the town): by a way found round walls; near it, straight to the ladder.
  if (d > 12 && !wet) {
    walkTo(ctx, e, ladder.pos, speed);
    return true;
  }
  delete c.walk;
  // Swimming on her far side or off her bow: round her, never through her.
  const round = wet && d > 2 ? roundHull(s, cd, e.pos, ladder.pos) : null;
  if (round) {
    const [rx, ry] = [round.x - e.pos.x, round.y - e.pos.y];
    const r = Math.hypot(rx, ry) || 1;
    drive(ctx, e, (rx / r) * speed, (ry / r) * speed);
    e.angle = Math.atan2(ry, rx);
    return true;
  }
  if (d > 0.45) {
    drive(ctx, e, (dx / d) * speed, (dy / d) * speed);
    e.angle = Math.atan2(dy, dx);
    return true;
  }
  drive(ctx, e, 0, 0);
  // At the foot: up, if the ladder hangs down to here.
  if (ladder.z <= e.z + 1.2 && (e.actor.onGround || wet)) c.climb = true;
  return true;
}
